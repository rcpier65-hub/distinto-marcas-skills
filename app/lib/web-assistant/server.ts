import 'server-only'
import {pricePayload,priceAnswer} from '@/lib/web-prices/assistant'
import type {CatalogItem} from '@/lib/web-prices/model'
import {isWebAssistantOwner} from './access'
import {createHash} from 'node:crypto'
import type {SupabaseClient} from '@supabase/supabase-js'
import {getUser} from '@/lib/auth/get-user'
import {createServiceClient} from '@/lib/supabase/service'
import {getOpenAIApiKey} from '@/lib/integrations/openai'
import {buildPayload, draftSchema, MODEL, REQUEST_TOKENS, usageFromResponse, validateAnswer, type Answer, type PilotState, type RequestRow} from './model'

export class WebAssistantError extends Error {
  constructor(public code: string, public status = 400) { super(code) }
}
const messages: Record<string,string> = {
  unauthorized: 'Inicia sesión para usar el asistente.', forbidden: 'No tienes acceso a este asistente.',
  pilot_disabled: 'El piloto todavía no está activado para esta marca.', not_found: 'No se encontró esa solicitud.',
  monthly_limit: 'El cupo disponible no alcanza para esta solicitud. Podrás continuar al renovarse el mes.',
  request_limit: 'Esta solicitud supera el límite de 20.000 tokens. Divídela en cambios más pequeños.',
  context_limit: 'La conversación ya es muy larga. Empieza una nueva solicitud con un cambio concreto.',
  busy: 'Ya hay una solicitud en proceso para esta marca. Espera a que termine.',
  rate_limit: 'Espera unos segundos antes de enviar otra solicitud.',
  id_conflict: 'El identificador ya pertenece a otra solicitud. Inicia una nueva.',
  stale_draft: 'El borrador cambió después de preparar esta propuesta. Pide una propuesta nueva.',
  already_decided: 'Esta propuesta ya se resolvió.', invalid_proposal: 'No hay un cambio válido para aplicar.',
  no_key: 'Falta configurar la conexión de IA. Contacta a la agencia.',
  origin: 'Origen no permitido.', invalid: 'Revisa los datos de tu solicitud.',
  unavailable: 'No se pudo completar la operación. Inténtalo de nuevo.',
}
export function publicError(e:unknown) {
  const err = e instanceof WebAssistantError ? e : new WebAssistantError('unavailable',503)
  return Response.json({error: messages[err.code] ?? messages.unavailable, code:err.code}, {status:err.status,headers:{'Cache-Control':'no-store'}})
}
export function checkOrigin(req:Request) {
  const origin=req.headers.get('origin')
  try { if (!origin || new URL(origin).host !== (req.headers.get('host') || new URL(req.url).host) || !['http:','https:'].includes(new URL(origin).protocol)) throw new Error() }
  catch {throw new WebAssistantError('origin',403)}
}
function db() {return createServiceClient() as unknown as SupabaseClient}
function checkDB(error:{message:string}|null) {
  if (!error) return
  const known=Object.keys(messages).find(k=>error.message===k)
  throw new WebAssistantError(known ?? 'unavailable',known ? 409 : 503)
}
export async function webActor(brandId:string) {
  const user=await getUser()
  if(!user) throw new WebAssistantError('unauthorized',401)
  const service=db()
  const team=await service.from('team_members').select('email,activo').eq('auth_user_id',user.id).maybeSingle()
  checkDB(team.error)
  const owner=isWebAssistantOwner(team.data)
  if(team.data && !owner) throw new WebAssistantError('forbidden',403)
  if(!owner) {
    const link=await service.from('marca_clientes').select('marca_id').eq('auth_user_id',user.id).eq('marca_id',brandId).maybeSingle()
    checkDB(link.error)
    if(!link.data) throw new WebAssistantError('forbidden',403)
  }
  const [brand,config]=await Promise.all([
    service.from('marcas').select('id,nombre,slug').eq('id',brandId).eq('activa',true).maybeSingle(),
    service.from('web_assistant_brands').select('*').eq('brand_id',brandId).maybeSingle(),
  ])
  checkDB(brand.error);checkDB(config.error)
  if(!brand.data || !config.data || (!owner && !config.data.enabled)) throw new WebAssistantError('pilot_disabled',404)
  return {service,userId:user.id,owner,brand:brand.data as PilotState['brand'],config:config.data}
}
export type WebActor=Awaited<ReturnType<typeof webActor>>
const columns='id,user_id,prompt,status,result,input_tokens,cached_tokens,output_tokens,reserved_tokens,created_at,base_revision,base_draft,error_code,decision'
export async function loadPilot(a:WebActor):Promise<PilotState> {
  // Period comes from the database clock, same source as the reservation.
  const {data:month,error:monthError}=await a.service.rpc('web_assistant_month')
  checkDB(monthError)
  const [totals,history,current]=await Promise.all([
    a.service.rpc('web_assistant_usage',{p_brand:a.brand.id}),
    a.service.from('web_assistant_requests').select(columns).eq('brand_id',a.brand.id).eq('user_id',a.userId).order('created_at',{ascending:false}).limit(30),
    a.service.from('web_assistant_brands').select('*').eq('brand_id',a.brand.id).single(),
  ])
  checkDB(totals.error);checkDB(history.error);checkDB(current.error)
  const used=Number(totals.data.used),reserved=Number(totals.data.reserved)
  return {enabled:current.data.enabled,owner:a.owner,brand:a.brand,draft:draftSchema.parse(current.data.draft),revision:current.data.revision,
    month,used,reserved,remaining:Math.max(0,current.data.monthly_tokens-used-reserved),monthlyLimit:current.data.monthly_tokens,
    requestLimit:REQUEST_TOKENS,requests:((history.data??[]) as RequestRow[]).map(r=>r.status==='processing'&&Date.now()-Date.parse(r.created_at)>120000?{...r,status:'uncertain'}:r)}
}

export async function sendMessage(a:WebActor, id:string, prompt:string, parentId:string|null, priceCatalog?:CatalogItem[]) {
  const hash=createHash('sha256').update(JSON.stringify({prompt,parentId})).digest('hex')
  const existing=await a.service.from('web_assistant_requests').select('brand_id,user_id,payload_hash').eq('id',id).maybeSingle()
  checkDB(existing.error)
  if(existing.data) {
    if(existing.data.brand_id!==a.brand.id || existing.data.user_id!==a.userId || existing.data.payload_hash!==hash) throw new WebAssistantError('id_conflict',409)
    return
  }
  const history:{prompt:string;result:Answer|null}[]=[]
  if(parentId) {
    const prev=await a.service.from('web_assistant_requests').select('prompt,result,status').eq('id',parentId).eq('brand_id',a.brand.id).eq('user_id',a.userId).maybeSingle()
    checkDB(prev.error)
    if(!prev.data || prev.data.status!=='ready') throw new WebAssistantError('not_found',404)
    history.push({prompt:prev.data.prompt,result:prev.data.result})
  }
  const before=draftSchema.parse(a.config.draft)
  let prepared:ReturnType<typeof buildPayload | typeof pricePayload>
  try {prepared=priceCatalog?pricePayload(prompt,priceCatalog):buildPayload(a.brand.nombre,before,prompt,history)} catch {throw new WebAssistantError('context_limit')}
  const key=await getOpenAIApiKey()
  if(!key) throw new WebAssistantError('no_key',503)
  const reserved=await a.service.rpc('web_assistant_reserve',{
    p_id:id,p_brand:a.brand.id,p_user:a.userId,p_hash:hash,p_prompt:prompt,p_model:MODEL,
    p_tokens:prepared.reservation,p_revision:a.config.revision,p_owner:a.owner,
  })
  checkDB(reserved.error)
  if(!reserved.data.created) return
  let status='uncertain', input:number|null=null,cached:number|null=null,output:number|null=null,result:Answer|null=null,provider:string|null=null,errorCode:string|null='interrupted'
  try {
    const response=await fetch('https://api.openai.com/v1/responses',{
      method:'POST', headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`,'X-Client-Request-Id':id},
      body:JSON.stringify(prepared.payload),signal:AbortSignal.timeout(55_000),cache:'no-store',
    })
    const body=await response.json()
    if(!response.ok) {
      // Explicit rejected requests are not generations. A 5xx/timeout remains
      // reserved: outcome may be unknown; never auto-submit another generation.
      if([400,401,403,404,422,429].includes(response.status)) {status='failed';input=0;cached=0;output=0}
      errorCode=(body.error?.type==='insufficient_quota'||['insufficient_quota','credit_balance_exhausted'].includes(body.error?.code)) ? 'provider_quota' : `provider_${response.status}`
    } else {
      const usage=usageFromResponse(body.usage)
      if(usage.total>prepared.reservation) throw new Error('usage_limit')
      input=usage.input;cached=usage.cached;output=usage.output;provider=typeof body.id==='string'?body.id:null
      status='failed';errorCode='invalid_response'
      if(body.status==='completed') {
        const content=(body.output??[]).flatMap((item:{type:string;content?:{type:string;text?:string}[]})=>item.type==='message'?item.content??[]:[])
        const text=content.filter((c:{type:string})=>c.type==='output_text').map((c:{text?:string})=>c.text??'').join('')
        result=priceCatalog?priceAnswer(JSON.parse(text),prompt,priceCatalog):validateAnswer(JSON.parse(text),before)
        status='ready';errorCode=null
      } else errorCode='incomplete_response'
    }
  } catch {
    if(input===null) {status='uncertain';errorCode='unknown_outcome'}
  }
  const settled=await a.service.rpc('web_assistant_settle',{
    p_id:id,p_brand:a.brand.id,p_user:a.userId,p_status:status,p_input:input,p_cached:cached,p_output:output,
    p_result:result,p_provider:provider,p_error:errorCode,
  })
  checkDB(settled.error)
}

export async function decide(a:WebActor,id:string,action:'apply'|'discard'|'review') {
  const result=await a.service.rpc('web_assistant_decide',{p_id:id,p_brand:a.brand.id,p_user:a.userId,p_action:action})
  checkDB(result.error)
}
export async function setEnabled(a:WebActor,enabled:boolean) {
  if(!a.owner) throw new WebAssistantError('forbidden',403)
  const result=await a.service.from('web_assistant_brands').update({enabled,updated_at:new Date().toISOString()}).eq('brand_id',a.brand.id)
  checkDB(result.error)
}
export async function ownerWebActor() {
  const user=await getUser()
  if(!user) throw new WebAssistantError('unauthorized',401)
  const service=db()
  const {data,error}=await service.from('team_members').select('email,activo').eq('auth_user_id',user.id).maybeSingle()
  checkDB(error)
  if(!isWebAssistantOwner(data)) throw new WebAssistantError('forbidden',403)
  return {service,userId:user.id}
}
export async function ownerPilotBrands() {
  const {service}=await ownerWebActor()
  const rows=await service.from('web_assistant_brands').select('brand_id,enabled,marcas!inner(id,nombre,slug)')
  checkDB(rows.error)
  return rows.data??[]
}

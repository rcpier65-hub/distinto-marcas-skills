import 'server-only'
import {ownerWebActor,WebAssistantError} from './server'
import {isWebAssistantOwner} from './access'
import type {AdminBrand,AdminHistory,Review} from './admin-model'
import type {RequestRow} from './model'
type Actor=Awaited<ReturnType<typeof ownerWebActor>>
function check(error:unknown) {if(error)throw new WebAssistantError('unavailable',503)}
export async function adminSummary(a:Actor):Promise<AdminBrand[]> {
  const r=await a.service.rpc('web_assistant_admin_summary');check(r.error);return r.data??[]
}
export async function adminHistory(a:Actor,brandId:string,page:number):Promise<AdminHistory> {
  const brand=await a.service.from('marcas').select('id').eq('id',brandId).eq('activa',true).maybeSingle();check(brand.error)
  if(!brand.data)throw new WebAssistantError('not_found',404)
  const rows=await a.service.from('web_assistant_requests').select('id,user_id,prompt,status,result,input_tokens,cached_tokens,output_tokens,reserved_tokens,created_at,base_revision,base_draft,error_code,decision',{count:'exact'}).eq('brand_id',brandId).order('created_at',{ascending:false}).order('id',{ascending:false}).range(page*25,page*25+24)
  check(rows.error)
  const items=(rows.data??[]) as RequestRow[]
  if(!items.length)return {requests:[],total:rows.count??0,page}
  const ids=[...new Set(items.map(r=>r.user_id))]
  const [clients,team,reviews]=await Promise.all([
    a.service.from('marca_clientes').select('auth_user_id,nombre,email').eq('marca_id',brandId).in('auth_user_id',ids),
    a.service.from('team_members').select('auth_user_id,nombre,email,activo').in('auth_user_id',ids),
    a.service.from('web_assistant_reviews').select('request_id,state,note,updated_at').in('request_id',items.map(r=>r.id)),
  ]);check(clients.error);check(team.error);check(reviews.error)
  return {total:rows.count??0,page,requests:items.map(r=>{
    const t=team.data?.find(t=>t.auth_user_id===r.user_id),c=clients.data?.find(c=>c.auth_user_id===r.user_id)
    const review=reviews.data?.find(v=>v.request_id===r.id)
    return {...r,author:t?.nombre||c?.nombre||c?.email||'Cliente',is_owner:isWebAssistantOwner(t),review:review?{state:review.state,note:review.note,updated_at:review.updated_at} as Review:null}
  })}
}
export async function saveReview(a:Actor,brandId:string,requestId:string,state:Review['state'],note:string) {
  const request=await a.service.from('web_assistant_requests').select('id').eq('id',requestId).eq('brand_id',brandId).maybeSingle();check(request.error)
  if(!request.data)throw new WebAssistantError('not_found',404)
  const saved=await a.service.from('web_assistant_reviews').upsert({request_id:requestId,state,note,updated_by:a.userId,updated_at:new Date().toISOString()});check(saved.error)
}

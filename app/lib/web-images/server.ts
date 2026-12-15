import 'server-only'
import sharp from 'sharp'
import {imageBanner} from '@/lib/diseno/banners'
import {StrategyError} from '@/lib/estrategia/access'
import type {SupabaseClient} from '@supabase/supabase-js'
import {getUser} from '@/lib/auth/get-user'
import {createServiceClient} from '@/lib/supabase/service'
import {strategyDB,transaction} from '@/lib/estrategia/db'
import {isWebAssistantOwner} from '@/lib/web-assistant/access'
import {getValidAccessToken} from '@/lib/integrations/google-calendar'
import {JDH_BRAND,driveLink,intentSchema,supportedImage,orderedBannerTarget,type ImageTarget,type ImageRequest,type ImageValue} from './model'
import {ImageError,catalog,current,setImage,uploadImage} from './wordpress'
const BUCKET='web-image-changes'
export async function imageAccess(){
 const user=await getUser();if(!user)return null
 const service=createServiceClient() as unknown as SupabaseClient
 const {data:m,error}=await service.from('team_members').select('id,activo,email,marcas_acceso').eq('auth_user_id',user.id).maybeSingle()
 if(error||!m?.activo)return null
 const owner=isWebAssistantOwner(m)
 if(!owner){
  const {rows}=await strategyDB().query('select 1 from web_image_grants where member_id=$1 and brand_id=$2 and enabled',[m.id,JDH_BRAND])
  if(!rows.length||(m.marcas_acceso&&!m.marcas_acceso.includes(JDH_BRAND)))return null
 }
 const {data:b}=await service.from('marcas').select('id').eq('id',JDH_BRAND).eq('activa',true).maybeSingle()
 return b?{user,service,owner,memberId:m.id}:null
}
export async function imageActor(req?:Request){
 if(req&&req.method!=='GET'){
  const origin=req.headers.get('origin'),host=req.headers.get('host')||new URL(req.url).host
  try{if(!origin||new URL(origin).host!==host||!['http:','https:'].includes(new URL(origin).protocol))throw Error()}catch{throw new ImageError('Origen no permitido.',403)}
 }
 const a=await imageAccess();if(!a)throw new ImageError('No tienes acceso al chat de imágenes de JDH.',403);return a
}
export type ImageActor=Awaited<ReturnType<typeof imageActor>>
let cached:{at:number;targets:ImageTarget[]}|null=null
export function invalidateTargets(){cached=null}
export async function targets(refresh=false){if(!refresh&&cached&&Date.now()-cached.at<60000)return cached.targets;const list=await catalog();cached={at:Date.now(),targets:list};return list}
export async function history(a:ImageActor){
 const {rows}=await strategyDB().query(`select r.*,coalesce(trim(m.nombre),'Equipo') author from web_image_requests r left join team_members m on m.auth_user_id=r.user_id where r.batch_id is null and r.brand_id=$1 and ($2::boolean or r.user_id=$3) order by r.created_at desc limit 60`,[JDH_BRAND,a.owner,a.user.id])
 return Promise.all(rows.map(async r=>{
  let preview:string|null=null
  if(r.asset_path){const s=await a.service.storage.from(BUCKET).createSignedUrl(r.asset_path,600);preview=s.data?.signedUrl??null}
  const stalled=['processing','applying'].includes(r.status)&&Date.now()-Date.parse(r.updated_at)>180000
  return {id:r.id,prompt:r.prompt,reply:r.reply,status:stalled?'uncertain':r.status,target:r.target,preview,created_at:r.created_at,author:r.author,source_name:r.source_name,new_media:r.new_media,design_snapshot:r.design_snapshot} as ImageRequest
 }))
}
async function driveGet(id:string,fields:string,token:string){
 const r=await fetch(`https://www.googleapis.com/drive/v3/files/${id}?supportsAllDrives=true&fields=${encodeURIComponent(fields)}`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal:AbortSignal.timeout(15000)})
 if(!r.ok)throw new ImageError('No se puede abrir ese archivo. Comparte el enlace con la cuenta de Drive de la agencia.',400)
 return r.json()
}
export async function privateDriveEnabled(){const {data}=await createServiceClient().from('google_oauth_tokens').select('scope').eq('id',1).maybeSingle<{scope:string}>();return /https:\/\/www.googleapis.com\/auth\/drive(?:\.readonly)?(?:\s|$)/.test(data?.scope??'')}
async function driveToken(){if(!await privateDriveEnabled())throw new ImageError('Para carpetas o archivos privados, Pedro debe conectar Drive desde este chat. Por ahora pega el enlace directo de una foto ya compartida.');const t=await getValidAccessToken();if(!t)throw new ImageError('Google Drive necesita reconectarse.',503);return t}
export async function folderFiles(id:string){
 if(!/^[\w-]{10,150}$/.test(id))throw new ImageError('Enlace de Drive inválido.')
 const token=await driveToken(),f=await driveGet(id,'id,mimeType',token)
 if(f.mimeType!=='application/vnd.google-apps.folder')throw new ImageError('El enlace no es una carpeta.')
 const q=encodeURIComponent(`'${id}' in parents and trashed=false and (mimeType='image/jpeg' or mimeType='image/png' or mimeType='image/webp')`)
 const r=await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name),nextPageToken&pageSize=100&supportsAllDrives=true&includeItemsFromAllDrives=true&orderBy=name_natural`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal:AbortSignal.timeout(15000)})
 if(!r.ok)throw new ImageError('No se pudieron leer las fotos de la carpeta.')
 const d=await r.json();return {files:d.files as {id:string;name:string}[],more:!!d.nextPageToken}
}
export async function sourceFile(prompt:string,chosen?:string){
 const link=driveLink(prompt);if(!link)return null
 let id=link.id,name='Foto de Drive',r:Response
 if(await privateDriveEnabled()){
  const token=await driveToken()
  if(link.folder){if(!chosen)throw new ImageError('Elige una foto de esa carpeta para continuar.');id=chosen}
  else if(chosen&&chosen!==id)throw new ImageError('La imagen no corresponde al enlace.')
  const f=await driveGet(id,'id,name,mimeType,size,parents,trashed',token)
  if(f.trashed||!['image/jpeg','image/png','image/webp'].includes(f.mimeType))throw new ImageError('Usa una foto JPG, PNG o WebP; no documentos ni videos.')
  if(link.folder&&!f.parents?.includes(link.id))throw new ImageError('Esa imagen no está dentro de la carpeta indicada.',403)
  if(Number(f.size)>12*1024*1024)throw new ImageError('La foto supera 12 MB. Exporta una versión más liviana.')
  name=String(f.name).slice(0,200)
  r=await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal:AbortSignal.timeout(30000)})
 }else{
  if(link.folder)throw new ImageError('Para abrir carpetas, Pedro debe conectar Drive. Puedes pegar el enlace directo de una foto ya compartida.')
  if(chosen&&chosen!==id)throw new ImageError('La imagen no corresponde al enlace.')
  // Same public download mechanism as the existing publication covers. No sharing
  // permissions are changed, and no OAuth credential is sent to this host.
  r=await fetch(`https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`,{cache:'no-store',signal:AbortSignal.timeout(30000),redirect:'error'})
  if(!r.ok||!['image/png','image/jpeg','image/webp'].includes((r.headers.get('content-type')??'').split(';')[0])){await r.body?.cancel();throw new ImageError('No se puede leer esta foto. Usa un archivo ya compartido o pide a Pedro conectar Drive para acceder a archivos privados.')}
 }
 if(!r.ok||!r.body)throw new ImageError('Drive no pudo descargar esa foto.')
 const reader=r.body.getReader(),parts:Uint8Array[]=[];let n=0
 try{for(;;){const c=await reader.read();if(c.done)break;n+=c.value.length;if(n>12*1024*1024){await reader.cancel();throw new ImageError('La foto supera 12 MB.')}parts.push(c.value)}}finally{reader.releaseLock()}
 const original=Buffer.concat(parts);if(!supportedImage(original))throw new ImageError('El archivo no es una foto JPG, PNG o WebP válida.')
 let bytes:Buffer
 try{bytes=await sharp(original,{limitInputPixels:40000000,animated:false}).rotate().resize({width:4000,height:4000,fit:'inside',withoutEnlargement:true}).webp({quality:90}).toBuffer()}catch{throw new ImageError('El archivo no se pudo validar como una foto JPG, PNG o WebP.')}
 return {bytes,name}
}
async function intent(prompt:string,list:ImageTarget[],selected?:string){
 // A selected destination + one Drive URL is already an exact command. No AI
 // inference or paid fallback is necessary; it remains usable during quota limits.
 if(selected&&list.some(t=>t.key===selected)&&driveLink(prompt)&&/^https:\/\/\S+$/.test(prompt.trim()))return {allowed:true,targetKey:selected,reply:'Imagen seleccionada.'}

 const url=process.env.WEB_IMAGES_AGENT_URL,secret=process.env.WEB_IMAGES_AGENT_SECRET
 if(!url||!secret)throw new ImageError('El asistente necesita revisión del administrador.',503)
 const words=prompt.toLowerCase().replace(/https:\/\/\S+/g,'').split(/\W+/).filter(x=>x.length>3)
 const options=[...list].sort((a,b)=>Number(b.key===selected)-Number(a.key===selected)||words.filter(w=>b.name.toLowerCase().includes(w)).length-words.filter(w=>a.name.toLowerCase().includes(w)).length).slice(0,100).map(t=>({key:t.key,name:t.name}))
 const r=await fetch(url,{method:'POST',headers:{Authorization:`Bearer ${secret}`,'Content-Type':'application/json'},body:JSON.stringify({prompt,selected: selected||null,targets:options}),signal:AbortSignal.timeout(115000)})
 if(!r.ok){const err=await r.json().catch(()=>({}));throw new ImageError(err.error==='usage_limit'?'Claude agotó su cupo. Puedes continuar eligiendo una imagen y enviando únicamente el enlace de Drive.':r.status===429?'El asistente está atendiendo otra consulta. Intenta en un momento.':'La IA no pudo responder. Puedes elegir una imagen y enviar únicamente su enlace de Drive.',503)}
 const d=intentSchema.safeParse(await r.json());if(!d.success)throw new ImageError('La IA no devolvió una selección válida. Elige la imagen y vuelve a intentar.',502)
 if(d.data.targetKey&&!list.some(t=>t.key===d.data.targetKey))throw new ImageError('La imagen sugerida no pertenece a JDH.',403)
 return d.data
}
export async function chat(a:ImageActor,id:string,prompt:string,selected?:string,file?:string,designPiece?:string){
 let fresh=false
 await transaction(async db=>{
  await db.query('select pg_advisory_xact_lock(hashtext($1))',[`image-chat:${a.user.id}`])
  const existing=await db.query('select user_id,prompt,design_piece_id from web_image_requests where id=$1',[id])
  if(existing.rows.length){if(existing.rows[0].user_id!==a.user.id||existing.rows[0].prompt!==prompt||existing.rows[0].design_piece_id!==(designPiece??null))throw new ImageError('Solicitud inválida.',409);return}
  const recent=await db.query(`select count(*) from web_image_requests where user_id=$1 and created_at>now()-interval '1 hour'`,[a.user.id])
  if(Number(recent.rows[0].count)>=20)throw new ImageError('Alcanzaste 20 solicitudes por hora. Intenta más tarde.',429)
  await db.query(`insert into web_image_requests(id,brand_id,user_id,prompt,status) values($1,$2,$3,$4,'processing')`,[id,JDH_BRAND,a.user.id,prompt]);fresh=true
 })
 if(!fresh)return
 try{
  const list=await targets()
  const piece=designPiece?await imageBanner(JDH_BRAND,designPiece):null
  const sourcePrompt=piece?.drive_url??prompt
  if(piece&&driveLink(prompt)&&driveLink(prompt)?.id!==driveLink(sourcePrompt)?.id)throw new ImageError('Actualiza el enlace del banner en Diseño para usar otra foto. El chat utiliza el archivo guardado en esa tarea.')
  const mapped=piece?orderedBannerTarget(list,piece.position):null
  if(piece&&!mapped)throw new ImageError(`No hay una única portada de Inicio ${piece.position} en JDH. Pedro debe revisar esa posición; no se cambiará otra imagen por su cuenta.`,409)
  const answer=piece?{allowed:true,targetKey:mapped!.key,reply:'Banner de Diseño seleccionado.'}:await intent(prompt,list,selected)
  const t=answer.allowed?list.find(x=>x.key===answer.targetKey):null
  if(!t||!driveLink(sourcePrompt)){
   await strategyDB().query(`update web_image_requests set status='reply',reply=$2,updated_at=now() where id=$1`,[id,!answer.allowed?'Este chat solo cambia portadas y fotos de JDH. Para otros cambios, solicita ayuda a Pedro.':answer.reply+(t?' Pega el enlace de Drive de la nueva imagen.':'')]);return
  }
  if(selected&&t.key!==selected)throw new ImageError('La solicitud apunta a otra imagen. Selecciona el destino correcto.')
  const source=await sourceFile(sourcePrompt,piece?undefined:file);if(!source)throw new ImageError('Falta el enlace de Drive.')
  const old=await current(t);t.revision=old.revision;t.image=old.image
  const path=`${JDH_BRAND}/${a.user.id}/${id}.webp`
  const uploaded=await a.service.storage.from(BUCKET).upload(path,source.bytes,{contentType:'image/webp',upsert:false})
  if(uploaded.error)throw new ImageError('No se pudo guardar la vista previa.',503)
  await strategyDB().query(`update web_image_requests set status='ready',reply=$2,target=$3,before_value=$4,asset_path=$5,source_name=$6,design_piece_id=$7,design_snapshot=$8,updated_at=now() where id=$1`,[id,`Preparé el cambio de ${t.name}. Revisa la foto y pulsa «Publicar imagen» para colocarla en la web.`,JSON.stringify(t),JSON.stringify(old.image),path,source.name,piece?.id??null,piece?JSON.stringify({taskId:piece.task_id,taskName:piece.task_name,position:piece.position,version:piece.updated_at}):null])
 }catch(e){await strategyDB().query(`update web_image_requests set status='failed',reply=$2,updated_at=now() where id=$1 and status='processing'`,[id,e instanceof ImageError||e instanceof StrategyError?e.message:'No se pudo preparar el cambio. Intenta nuevamente.'])}
}
export async function decide(a:ImageActor,id:string,action:'apply'|'revert'|'cancel'){
 const db=await strategyDB().connect();let locked=false
 try{
  const l=await db.query('select pg_try_advisory_lock(hashtext($1)) ok',[`web-image-site:${JDH_BRAND}`]);locked=l.rows[0].ok
  if(!locked)throw new ImageError('Hay otro cambio de imagen en curso. Espera un momento.',409)
  const {rows}=await db.query('select * from web_image_requests where id=$1 and brand_id=$2',[id,JDH_BRAND]),r=rows[0]
  if(!r||(!a.owner&&r.user_id!==a.user.id))throw new ImageError('Solicitud no encontrada.',404)
  if(r.batch_id)throw new ImageError('Publica o restaura esta tarea completa desde su vista previa de banners.',409)
  if(action==='cancel'){
   if(r.status!=='ready')throw new ImageError('Esta solicitud ya se procesó.',409)
   await db.query(`update web_image_requests set status='cancelled',updated_at=now() where id=$1`,[id]);return
  }
  if(action==='apply'&&r.status==='applied'||action==='revert'&&r.status==='reverted')return
  if(action==='apply'&&r.status!=='ready'||action==='revert'&&r.status!=='applied')throw new ImageError('La solicitud no está lista para esta acción. Los cambios sin confirmar requieren revisión de Pedro.',409)
  if(!r.target||!r.asset_path)throw new ImageError('Solicitud incompleta.',409)
  if(action==='apply'&&r.design_piece_id)throw new ImageError('Revisa y aprueba todos los banners de la tarea desde su vista previa conjunta.',409)
  if(action==='apply'&&r.design_snapshot)throw new ImageError('Revisa y aprueba la tarea desde su vista previa conjunta.',409)
  const target=r.target as ImageTarget,old=await current(target),expected=action==='apply'?target.revision:r.after_revision
  if(old.revision!==expected)throw new ImageError('La web cambió desde esta solicitud. Prepara otra vista previa para conservar esos cambios.',409)
  await db.query(`update web_image_requests set status='applying',updated_at=now() where id=$1`,[id])
  let next:ImageValue
  try{
   if(action==='apply'){
    const asset=await a.service.storage.from(BUCKET).download(r.asset_path);if(asset.error||!asset.data)throw new ImageError('No se pudo recuperar la foto aprobada.',503)
    next=r.new_media??await uploadImage(id,new Uint8Array(await asset.data.arrayBuffer()))
    await db.query('update web_image_requests set new_media=$2,updated_at=now() where id=$1',[id,JSON.stringify(next)])
   }else next=r.before_value
   const after=await setImage(target,next,expected)
   await db.query('update web_image_requests set status=$2,reply=$3,after_revision=$4,updated_at=now() where id=$1',[id,action==='apply'?'applied':'reverted',!after.visible?'WordPress guardó el cambio. Revisa la portada porque no se pudo verificar la imagen pública.':action==='apply'?`Imagen publicada en ${target.name}.`:`Se restauró la imagen anterior de ${target.name}.`,after.revision])
   cached=null
  }catch(e){await db.query(`update web_image_requests set status='uncertain',reply=$2,updated_at=now() where id=$1`,[id,'No se pudo confirmar el cambio en JDH. No se repetirá automáticamente. Pedro puede revisar el historial y la web.']);throw e}
 }finally{if(locked)await db.query('select pg_advisory_unlock(hashtext($1))',[`web-image-site:${JDH_BRAND}`]);db.release()}
}
export function failure(e:unknown){return Response.json({error:e instanceof ImageError||e instanceof StrategyError?e.message:'No se pudo completar la solicitud. Intenta nuevamente.'},{status:e instanceof ImageError||e instanceof StrategyError?e.status:503,headers:{'Cache-Control':'no-store'}})}

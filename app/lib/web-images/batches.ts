import 'server-only'
import {randomUUID} from 'node:crypto'
import {strategyDB,transaction} from '@/lib/estrategia/db'
import {JDH_BRAND,SITE,driveLink,type ImageTarget,type ImageValue} from './model'
import {positionsFrom,webPlanSchema,type WebPlan} from '@/lib/diseno/banner-model'
import {isDeepStrictEqual} from 'node:util'
import {sourceFile,invalidateTargets,type ImageActor} from './server'
import {readHome,readCarousel,setHomeImages,uploadImage,ImageError} from './wordpress'
import {PUBLIC_CHECK_WARNING,type BannerBatch,type BannerPublishData} from './batch-model'
import type {PoolClient} from 'pg'
const BUCKET='web-image-changes'
type Piece={id:string;position:number;drive_url:string|null;ready_at:string|null;version:string}
type Task={id:string;nombre:string;quantity:number;web_plan:WebPlan|null;estado_tarea:string;archived_at:string|null;destination:string;pieces:Piece[]}
async function taskState(id:string,db:Pick<PoolClient,'query'>=strategyDB(),lock=false):Promise<Task>{
 const {rows}=await db.query(`select p.id,p.nombre,p.estado_tarea,p.archived_at,t.quantity,t.web_plan,c.destination from publicaciones p join diseno_banner_tasks t on t.task_id=p.id join diseno_banner_categories c on c.id=t.category_id join marcas m on m.id=p.marca_id where p.id=$1 and p.marca_id=$2 and p.es_tarea_diseno and m.activa ${lock?'for update of p,t':''}`,[id,JDH_BRAND])
 if(!rows.length)throw new ImageError('Tarea web de JDH no encontrada.',404)
 const pieces=await db.query(`select id,position,drive_url,ready_at,updated_at::text version from diseno_banner_pieces where task_id=$1 order by position ${lock?'for update':''}`,[id])
 return {...rows[0],pieces:pieces.rows}
}
function reason(t:Task){
 if(t.destination!=='web')return 'Esta tarea no es un banner para la web.'
 if(t.archived_at||t.estado_tarea!=='listo')return 'Marca la tarea como Lista en Diseño para preparar la publicación.'
 if(t.pieces.length!==t.quantity||t.pieces.some((p,i)=>p.position!==i+1))return 'Revisa la cantidad y el orden de los banners en Diseño.'
 if(t.pieces.some(p=>!p.ready_at||!p.drive_url||!driveLink(p.drive_url)||driveLink(p.drive_url)?.folder))return 'Guarda el archivo y marca Listo para usar en todos los banners.'
 return null
}
function getPlan(t:Task,count:number){
 const plan=t.web_plan??{mode:'replace',count,positions:positionsFrom(1,t.quantity)}
 if(!webPlanSchema.safeParse(plan).success||plan.positions.length!==t.quantity)
  throw new ImageError('Las posiciones solicitadas no están disponibles en Inicio. Revisa la tarea en Diseño.',409)
 if(plan.count!==count)
  throw new ImageError(`La tarea se preparó para ${plan.count} banners y ahora hay ${count}. Revisa las posiciones en Diseño antes de publicar.`,409)
 return plan
}
function assertReady(t:Task){const error=reason(t);if(error)throw new ImageError(error,409)}
async function readBatch(a:ImageActor,id:string):Promise<BannerBatch|null>{
 const {rows}=await strategyDB().query(`select id,task_name,status,reply,created_at,updated_at,approved_at,preserved_positions,carousel_plan from web_banner_batches where id=$1 and brand_id=$2 and ($3::boolean or user_id=$4)`,[id,JDH_BRAND,a.owner,a.user.id])
 if(!rows[0])return null
 const pieces=await strategyDB().query(`select id,target,asset_path,design_snapshot from web_image_requests where batch_id=$1 order by (design_snapshot->>'position')::int`,[id])
 const items=await Promise.all(pieces.rows.map(async p=>({id:p.id,position:p.design_snapshot.destination??p.design_snapshot.position,target:p.target,preview:p.asset_path?(await a.service.storage.from(BUCKET).createSignedUrl(p.asset_path,600)).data?.signedUrl??null:null})))
 const row=rows[0],stalled=['processing','applying'].includes(row.status)&&Date.now()-Date.parse(row.updated_at)>300000
 return {...row,items,status:stalled?'uncertain':row.status,reply:stalled?'El proceso no pudo confirmarse. Pedro debe revisar antes de repetir.':row.reply}
}
export async function bannerPublishData(a:ImageActor,taskId:string):Promise<BannerPublishData>{
 const t=await taskState(taskId),why=reason(t)
 // A discarded or failed refresh must not hide the last reversible publication.
 const {rows}=await strategyDB().query(`with history as (
  select id,status,created_at,approved_at from web_banner_batches
  where task_id=$1 and brand_id=$2 and ($3::boolean or user_id=$4)
 ), latest as (select * from history order by created_at desc limit 1)
 select coalesce(
  case when latest.status in ('cancelled','failed') then
   (select id from history where status='applied' order by approved_at desc limit 1)
  end, latest.id
 ) as id from latest`,[taskId,JDH_BRAND,a.owner,a.user.id])
 return {taskId,name:t.nombre,quantity:t.quantity,canPrepare:!why,reason:why,batch:rows[0]?await readBatch(a,rows[0].id):null}
}
export async function prepareBanners(a:ImageActor,id:string,taskId:string){
 const t=await taskState(taskId);assertReady(t)
 let fresh=false
 await transaction(async db=>{
  await db.query('select pg_advisory_xact_lock(hashtext($1))',[`image-chat:${a.user.id}`])
  const existing=(await db.query('select user_id,task_id from web_banner_batches where id=$1',[id])).rows[0]
  if(existing){if(existing.user_id!==a.user.id||existing.task_id!==taskId)throw new ImageError('Solicitud inválida.',409);return}
  const recent=await db.query(`select count(*) from web_image_requests where user_id=$1 and created_at>now()-interval '1 hour'`,[a.user.id])
  if(Number(recent.rows[0].count)+t.quantity>40)throw new ImageError('Demasiadas vistas previas en una hora. Intenta más tarde.',429)
  await db.query(`insert into web_banner_batches(id,task_id,brand_id,user_id,task_name,status) values($1,$2,$3,$4,$5,'processing')`,[id,taskId,JDH_BRAND,a.user.id,t.nombre]);fresh=true
 })
 if(!fresh)return readBatch(a,id)
 const paths:string[]=[]
 try{
  const {images,revision,prefix,homeId}=await readCarousel()
  const plan=getPlan(t,images.length)
  const preserved=positionsFrom(1,images.length+(plan.mode==='insert'?t.quantity:0)).filter(n=>!plan.positions.includes(n))
  // Sequential bounded preparation; no WordPress media or page writes here.
  for(let i=0;i<t.pieces.length;i++){
   const p=t.pieces[i],destination=plan.positions[i],slot=prefix+(destination-1)
   const previous=plan.mode==='replace'?images[destination-1]:null
   const target:ImageTarget={kind:'home',id:homeId,slot,key:`home:${homeId}:${slot}`,name:`Portada de Inicio ${destination}`,link:SITE,revision,image:previous??{id:0,url:''}}
   const source=await sourceFile(p.drive_url!);if(!source)throw new ImageError('Falta una foto del banner.')
   const requestId=randomUUID(),path=`${JDH_BRAND}/${a.user.id}/${requestId}.webp`
   const uploaded=await a.service.storage.from(BUCKET).upload(path,source.bytes,{contentType:'image/webp',upsert:false})
   if(uploaded.error)throw new ImageError('No se pudo preparar una de las fotos.',503)
   paths.push(path)
   await strategyDB().query(`insert into web_image_requests(id,brand_id,user_id,prompt,status,target,before_value,asset_path,source_name,design_piece_id,design_snapshot,batch_id) values($1,$2,$3,$4,'processing',$5,$6,$7,$8,$9,$10,$11)`,[requestId,JDH_BRAND,a.user.id,`Banner ${destination} · ${t.nombre}`,JSON.stringify(target),previous?JSON.stringify(previous):null,path,`Banner ${destination}`,p.id,JSON.stringify({taskId,taskName:t.nombre,position:p.position,destination,version:p.version}),id])
  }
  await transaction(async db=>{
   const freshTask=await taskState(taskId,db,true);assertReady(freshTask)
   if(!isDeepStrictEqual(freshTask.web_plan,t.web_plan)||freshTask.pieces.some((p,i)=>p.id!==t.pieces[i]?.id||p.version!==t.pieces[i]?.version))throw new ImageError('Un banner cambió durante la preparación. Prepara otra vista previa.',409)
   await db.query(`update web_banner_batches set status='ready',reply=$2,expected_revision=$3,preserved_positions=$4,carousel_plan=$5,updated_at=now() where id=$1`,[id,`Revisa el orden completo y aprueba la publicación en Inicio.`,revision,preserved,{...plan,before:images}])
   await db.query(`update web_image_requests set status='ready',updated_at=now() where batch_id=$1`,[id])
  })
 }catch(e){
  await transaction(async db=>{
   await db.query(`update web_banner_batches set status='failed',reply=$2,updated_at=now() where id=$1`,[id,e instanceof ImageError?e.message:'No se pudo preparar el conjunto. Vuelve a intentarlo.'])
   await db.query(`update web_image_requests set status='failed',asset_path=null,updated_at=now() where batch_id=$1`,[id])
  })
  if(paths.length)await a.service.storage.from(BUCKET).remove(paths)
 }
 return readBatch(a,id)
}
export async function decideBanners(a:ImageActor,id:string,action:'apply'|'revert'|'cancel'){
 const db=await strategyDB().connect();let locked=false,inTransaction=false,started=false
 try{
  locked=(await db.query('select pg_try_advisory_lock(hashtext($1)) ok',[`web-image-site:${JDH_BRAND}`])).rows[0].ok
  if(!locked)throw new ImageError('Hay otro cambio en la web. Espera un momento.',409)
  const r=(await db.query('select * from web_banner_batches where id=$1 and brand_id=$2',[id,JDH_BRAND])).rows[0]
  if(!r||(!a.owner&&r.user_id!==a.user.id))throw new ImageError('Vista previa no encontrada.',404)
  if(action==='apply'&&r.status==='applied'||action==='revert'&&r.status==='reverted'||action==='cancel'&&r.status==='cancelled')return await readBatch(a,id)
  if(action==='cancel'){
   if(r.status!=='ready')throw new ImageError('Esta solicitud ya fue procesada.',409)
   await db.query('BEGIN');inTransaction=true
   await db.query(`update web_banner_batches set status='cancelled',updated_at=now() where id=$1`,[id]);await db.query(`update web_image_requests set status='cancelled',updated_at=now() where batch_id=$1`,[id]);await db.query('COMMIT');inTransaction=false
   return await readBatch(a,id)
  }
  if(action==='apply'&&r.status!=='ready'||action==='revert'&&r.status!=='applied')throw new ImageError('La publicación no está lista. Si quedó sin confirmar, Pedro debe revisar la web antes de repetir.',409)
  await db.query('BEGIN');inTransaction=true
  const children=(await db.query(`select * from web_image_requests where batch_id=$1 order by (design_snapshot->>'position')::int for update`,[id])).rows
  if(!children.length||children.some(c=>!c.target||!c.asset_path))throw new ImageError('Vista previa incompleta.',409)
  const plan:BannerBatch['carousel_plan']=r.carousel_plan
  if(plan&&(plan.positions.length!==children.length||children.some((c,i)=>c.design_snapshot.destination!==plan.positions[i]||!c.target.slot.endsWith('.settings.carousel.'+(plan.positions[i]-1)))))throw new ImageError('El orden cambió. Vuelve a preparar la vista previa.',409)
  if(action==='apply'){
   if(!r.task_id)throw new ImageError('La tarea ya no existe.',409)
   const t=await taskState(r.task_id,db,true);assertReady(t)
   if(plan){
    const {before,...snapshot}=plan
    if(!isDeepStrictEqual(snapshot,getPlan(t,before.length)))throw new ImageError('El orden de la tarea cambió. Actualiza la vista previa.',409)
    if(plan.mode==='insert'&&(await db.query("select 1 from web_banner_batches where task_id=$1 and status in ('applied','applying','uncertain') limit 1",[r.task_id])).rows.length)
     throw new ImageError('Esta tarea ya se publicó o está en revisión. Comprueba Inicio para evitar banners duplicados.',409)
   }else if(t.web_plan)throw new ImageError('Vuelve a preparar la vista previa para comprobar el orden.',409)
   if(children.length!==t.quantity||children.some((c,i)=>c.design_piece_id!==t.pieces[i]?.id||c.design_snapshot.version!==t.pieces[i]?.version))throw new ImageError('Los banners cambiaron en Diseño. Prepara otra vista previa para aprobar la versión actual.',409)
  }
  const expected=action==='apply'?r.expected_revision:r.after_revision
  const live=await readHome()
  if(live.revision!==expected)throw new ImageError('La web cambió desde esta vista previa. Actualízala para conservar los cambios.',409)
  // Persist the in-progress receipt separately while retaining locks on task/pieces.
  await strategyDB().query(`update web_banner_batches set status='applying',updated_at=now() where id=$1`,[id]);started=true
  const changes:{target:ImageTarget;value:ImageValue}[]=[]
  for(const c of children){
   let value:ImageValue=plan?.mode==='insert'?c.new_media:c.before_value
   if(action==='apply'){
    const asset=await a.service.storage.from(BUCKET).download(c.asset_path)
    if(asset.error||!asset.data)throw new ImageError('No se pudo leer una foto aprobada.',503)
    value=c.new_media??await uploadImage(c.id,new Uint8Array(await asset.data.arrayBuffer()))
    await db.query('update web_image_requests set new_media=$2 where id=$1',[c.id,JSON.stringify(value)])
   }
   changes.push({target:c.target,value})
  }
  const operation=plan?.mode==='insert'?(action==='apply'?'insert':'remove'):'replace'
  const after=await setHomeImages(changes,expected,operation,action==='revert'?r.expected_revision:undefined),status=action==='apply'?'applied':'reverted'
  const warning=after.visible?'':`WordPress ${action==='apply'?'guardó':'restauró'} los banners. ${PUBLIC_CHECK_WARNING}`
  await db.query(`update web_image_requests set status=$2,after_revision=$3,reply=$4,updated_at=now() where batch_id=$1`,[id,status,after.revision,warning||(action==='apply'?'Publicado con la tarea completa.':'Restaurado con la tarea completa.')])
  await db.query(`update web_banner_batches set status=$2,after_revision=$3,reply=$4,approved_by=case when $5 then $6 else approved_by end,approved_at=case when $5 then now() else approved_at end,updated_at=now() where id=$1`,[id,status,after.revision,warning||(action==='apply'?(children.length===1?'Banner publicado en la página web.':`${children.length} banners publicados en la página web.`):'Se restauraron los banners anteriores.'),action==='apply',a.user.id])
  await db.query('COMMIT');inTransaction=false;invalidateTargets()
 }catch(e){
  if(inTransaction){await db.query('ROLLBACK');inTransaction=false}
  if(started){await db.query(`update web_image_requests set status='uncertain',updated_at=now() where batch_id=$1`,[id]);await db.query(`update web_banner_batches set status='uncertain',reply='No se pudo confirmar la publicación completa. Pedro debe revisar la web antes de repetir.',updated_at=now() where id=$1`,[id])}
  throw e
 }finally{
  if(inTransaction)await db.query('ROLLBACK')
  if(locked)await db.query('select pg_advisory_unlock(hashtext($1))',[`web-image-site:${JDH_BRAND}`])
  db.release()
 }
 return readBatch(a,id)
}

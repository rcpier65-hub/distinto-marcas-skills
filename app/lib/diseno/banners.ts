import 'server-only'
import {isDeepStrictEqual} from 'node:util'
import {actor,type Actor,StrategyError} from '@/lib/estrategia/access'
import {strategyDB,transaction} from '@/lib/estrategia/db'
import {driveLink} from '@/lib/web-images/model'
import {bannerConfigSchema,type BannerPiece,type BannerConfig,type BannerCategory} from './banner-model'
import {z} from 'zod'
export function requireDesign(a:Actor){if(a.client||(!a.access.owner&&a.permisos.diseno?.acceso!==true))throw new StrategyError('No tienes acceso a Diseño.',403)}
export async function designActor(req?:Request){if(req&&req.method!=='GET'&&!req.headers.get('origin'))throw new StrategyError('Origen no permitido.',403);const a=await actor(req);requireDesign(a);return a}
export async function taskAccess(a:Actor,id:string){
 z.string().uuid().parse(id);requireDesign(a)
 const {rows}=await strategyDB().query(`select p.id,p.marca_id,p.nombre,p.drive_resultado_url,p.fecha_publicacion from publicaciones p join marcas m on m.id=p.marca_id where p.id=$1 and p.es_tarea_diseno and m.activa and ($2::uuid[] is null or p.marca_id=any($2::uuid[]))`,[id,a.brands])
 if(!rows.length)throw new StrategyError('Tarea de diseño no encontrada para tus marcas.',404)
 return rows[0]
}
export async function categories(){return (await strategyDB().query<BannerCategory>('select id,name,destination from diseno_banner_categories order by created_at,name')).rows}
export async function validateBannerConfig(a:Actor,brandId:string,config:BannerConfig){
 requireDesign(a);bannerConfigSchema.parse(config)
 if(a.brands&&!a.brands.includes(brandId))throw new StrategyError('Sin acceso a esta marca.',403)
 const category=(await categories()).find(c=>c.id===config.categoryId)
 if(!category)throw new StrategyError('Selecciona una categoría válida.')
 if(category.destination==='web'&&!config.webPlan)throw new StrategyError('Elige si quieres añadir o reemplazar banners y selecciona las posiciones.')
 if(category.destination!=='web'&&config.webPlan)throw new StrategyError('El orden del carrusel solo se usa en banners web.')
}
export async function configureBanners(a:Actor,taskId:string,config:BannerConfig){
 const task=await taskAccess(a,taskId);await validateBannerConfig(a,task.marca_id,config)
 if(task.fecha_publicacion)throw new StrategyError('Esta tarea ya está vinculada a una publicación. Crea una tarea Banner independiente.')
 await transaction(async db=>{
  const locked=await db.query('select marca_id from publicaciones where id=$1 for update',[taskId])
  if(a.brands&&!a.brands.includes(locked.rows[0]?.marca_id))throw new StrategyError('La tarea cambió de marca. Recarga para continuar.',403)
  if((await db.query('select 1 from diseno_entregables where tarea_id=$1 limit 1',[taskId])).rows.length)throw new StrategyError('Esta tarea tiene entregables de redes. Crea otra tarea Banner para conservarlos.')
  const existing=await db.query('select * from diseno_banner_tasks where task_id=$1',[taskId])
  if(existing.rows.length){const e=existing.rows[0];if(e.category_id!==config.categoryId||e.quantity!==config.quantity||!isDeepStrictEqual(e.web_plan,config.webPlan??null))throw new StrategyError('Esta tarea ya tiene banners configurados. Se conservan sus piezas y enlaces.',409);return}
  await db.query('insert into diseno_banner_tasks(task_id,category_id,quantity,web_plan) values($1,$2,$3,$4)',[taskId,config.categoryId,config.quantity,config.webPlan??null])
  // One existing final file can be reused when organizing a legacy one-piece task.
  const link=driveLink(task.drive_resultado_url??'')
  await db.query(`insert into diseno_banner_pieces(task_id,position,drive_url,updated_by) select $1,n,case when $2=1 then $3 else null end,$4 from generate_series(1,$2) n`,[taskId,config.quantity,link&&!link.folder?task.drive_resultado_url:null,a.user.id])
  await db.query(`update publicaciones set tipo_contenido=array['BANNER'],updated_by=$2 where id=$1`,[taskId,a.user.id])
 })
}
const SELECT=`select b.id,b.task_id,p.nombre task_name,b.position,t.web_plan,b.drive_url,b.ready_at,b.updated_at::text,c.name category,c.destination,r.status publication_status,r.updated_at::text published_at,r.design_snapshot->>'version' published_version
 from diseno_banner_pieces b join diseno_banner_tasks t on t.task_id=b.task_id join diseno_banner_categories c on c.id=t.category_id join publicaciones p on p.id=t.task_id join marcas m on m.id=p.marca_id
 left join lateral (select status,updated_at,design_snapshot from web_image_requests where design_piece_id=b.id and status in ('applied','reverted','applying','uncertain') order by updated_at desc limit 1) r on true`
export async function taskBanners(a:Actor,id:string){await taskAccess(a,id);return (await strategyDB().query<BannerPiece>(`${SELECT} where b.task_id=$1 order by b.position`,[id])).rows}
export async function brandBanners(brandId:string){return (await strategyDB().query<BannerPiece>(`${SELECT} where p.marca_id=$1 and m.activa and p.es_tarea_diseno and c.destination='web' order by p.created_at desc,b.position`,[brandId])).rows}
export async function imageBanner(brandId:string,pieceId:string){
 z.string().uuid().parse(pieceId)
 const {rows}=await strategyDB().query<BannerPiece>(`${SELECT} where p.marca_id=$1 and b.id=$2 and m.activa and p.es_tarea_diseno and c.destination='web'`,[brandId,pieceId])
 const p=rows[0];if(!p)throw new StrategyError('Este banner no corresponde a la marca web autorizada.',404)
 if(p.web_plan)throw new StrategyError('Usa la vista previa completa para publicar los banners en el orden aprobado.',409)
 if(!p.ready_at||!p.drive_url)throw new StrategyError('Termina el banner y márcalo Listo en Diseño antes de publicarlo.',409)
 const link=driveLink(p.drive_url);if(!link||link.folder)throw new StrategyError('El banner necesita el enlace directo de su foto de Drive.')
 return p
}
export async function savePiece(a:Actor,id:string,url:string,ready:boolean,version:string){
 const {rows}=await strategyDB().query('select task_id from diseno_banner_pieces where id=$1',[id]);if(!rows[0])throw new StrategyError('Banner no encontrado.',404)
 await taskAccess(a,rows[0].task_id)
 const link=driveLink(url);if(url&&(!/^https:\/\/drive\.google\.com\/\S+$/.test(url)||!link||link.folder)||ready&&!url)throw new StrategyError('Pega el enlace directo de la foto de Drive para este banner, no una carpeta.')
 const saved=await strategyDB().query(`update diseno_banner_pieces set drive_url=$2,ready_at=case when $3 then coalesce(ready_at,now()) else null end,updated_at=now(),updated_by=$4 where id=$1 and updated_at=$5::timestamptz returning id`,[id,url||null,ready,a.user.id,version])
 if(!saved.rows.length)throw new StrategyError('Otro cambio actualizó este banner. Recarga para conservarlo.',409)
 return rows[0].task_id as string
}

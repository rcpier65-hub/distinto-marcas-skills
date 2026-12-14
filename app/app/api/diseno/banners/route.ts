import {designActor,categories,configureBanners,savePiece,taskBanners} from '@/lib/diseno/banners'
import {bannerCommand} from '@/lib/diseno/banner-model'
import {strategyDB} from '@/lib/estrategia/db'
import {failure,StrategyError} from '@/lib/estrategia/access'
import {revalidatePath} from 'next/cache'
export async function GET(req:Request){try{const a=await designActor(req),id=new URL(req.url).searchParams.get('task');return Response.json({categories:await categories(),pieces:id?await taskBanners(a,id):[]},{headers:{'Cache-Control':'no-store'}})}catch(e){return failure(e)}}
export async function POST(req:Request){try{
 const a=await designActor(req),text=await req.text();if(text.length>8000)throw new StrategyError('Solicitud demasiado grande.',413)
 const d=bannerCommand.parse(JSON.parse(text));let taskId:string|undefined
 if(d.action==='category'){
  const {rows}=await strategyDB().query(`insert into diseno_banner_categories(name,destination,created_by) values($1,$2,$3) on conflict (lower(trim(name))) do nothing returning id`,[d.name,d.destination,a.user.id])
  if(!rows.length)throw new StrategyError('Ya existe una categoría con ese nombre. Selecciónala en la lista.',409)
  return Response.json({categories:await categories(),created:rows[0].id})
 }else if(d.action==='configure'){await configureBanners(a,d.taskId,d.config);taskId=d.taskId}
 else taskId=await savePiece(a,d.id,d.url,d.ready,d.version)
 revalidatePath('/diseno');revalidatePath(`/diseno/${taskId}`);revalidatePath('/asistente-imagenes')
 return Response.json({pieces:await taskBanners(a,taskId)})
}catch(e){return failure(e)}}

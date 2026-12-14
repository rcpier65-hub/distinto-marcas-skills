import {z} from 'zod'
import {revalidatePath} from 'next/cache'
import {imageActor,failure} from '@/lib/web-images/server'
import {ImageError} from '@/lib/web-images/wordpress'
import {batchCommand} from '@/lib/web-images/batch-model'
import {bannerPublishData,prepareBanners,decideBanners} from '@/lib/web-images/batches'
export const runtime='nodejs'
export const maxDuration=300
export async function GET(req:Request){try{
 const a=await imageActor(req),id=z.string().uuid().safeParse(new URL(req.url).searchParams.get('task'))
 if(!id.success)throw new ImageError('Selecciona una tarea válida.')
 return Response.json(await bannerPublishData(a,id.data),{headers:{'Cache-Control':'no-store'}})
}catch(e){return failure(e)}}
export async function POST(req:Request){try{
 const a=await imageActor(req),text=await req.text()
 if(text.length>2000)throw new ImageError('Solicitud demasiado grande.',413)
 const parsed=batchCommand.safeParse(JSON.parse(text));if(!parsed.success)throw new ImageError('Revisa y aprueba los banners antes de publicar.')
 const d=parsed.data,batch=d.action==='prepare'?await prepareBanners(a,d.id,d.taskId):await decideBanners(a,d.id,d.action)
 revalidatePath('/diseno');revalidatePath('/asistente-imagenes')
 return Response.json({batch},{headers:{'Cache-Control':'no-store'}})
}catch(e){return failure(e)}}

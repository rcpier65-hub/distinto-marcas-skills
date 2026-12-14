import {brandBanners} from '@/lib/diseno/banners'
import {JDH_BRAND} from '@/lib/web-images/model'
import {imageActor,history,targets,folderFiles,privateDriveEnabled,chat,decide,failure} from '@/lib/web-images/server'
import {requestSchema} from '@/lib/web-images/model'
import {ImageError} from '@/lib/web-images/wordpress'
export const runtime='nodejs'
export const maxDuration=180
export async function GET(req:Request){try{
 const a=await imageActor(req),url=new URL(req.url)
 if(url.searchParams.has('folder'))return Response.json(await folderFiles(url.searchParams.get('folder')!),{headers:{'Cache-Control':'no-store'}})
 const messages=await history(a);let items:Awaited<ReturnType<typeof targets>>=[],connectionError=''
 try{items=await targets(url.searchParams.has('refresh'))}catch(e){connectionError=e instanceof ImageError?e.message:'No se pudo consultar JDH.'}
 return Response.json({messages,banners:await brandBanners(JDH_BRAND),targets:items,owner:a.owner,drivePrivate:await privateDriveEnabled(),connectionError},{headers:{'Cache-Control':'no-store'}})
}catch(e){return failure(e)}}
export async function POST(req:Request){try{
 const a=await imageActor(req)
 if(Number(req.headers.get('content-length'))>16000)throw new ImageError('Solicitud demasiado grande.',413)
 const text=await req.text();if(text.length>16000)throw new ImageError('Solicitud demasiado grande.',413)
 const parsed=requestSchema.safeParse(JSON.parse(text));if(!parsed.success)throw new ImageError('Revisa los datos de la solicitud.')
 const d=parsed.data
 if(d.action==='chat')await chat(a,d.id,d.prompt,d.target,d.file,d.designPiece);else await decide(a,d.id,d.action)
 return Response.json({messages:await history(a)},{headers:{'Cache-Control':'no-store'}})
}catch(e){return failure(e)}}

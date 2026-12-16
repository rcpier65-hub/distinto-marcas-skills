import {JDH_BRAND} from '@/lib/web-images/model'
import {z} from 'zod'
import {inputSchema} from '@/lib/web-assistant/model'
import {checkOrigin,decide,loadPilot,publicError,sendMessage,setEnabled,webActor,WebAssistantError} from '@/lib/web-assistant/server'
export const runtime='nodejs'
export const dynamic='force-dynamic'
const json=(body:unknown)=>Response.json(body,{headers:{'Cache-Control':'no-store'}})
export async function GET(req:Request) {
  try {
    const brand=z.uuid().safeParse(new URL(req.url).searchParams.get('brandId'))
    if(!brand.success) throw new WebAssistantError('invalid')
    if(brand.data===JDH_BRAND)throw new WebAssistantError('forbidden',403)
    return json(await loadPilot(await webActor(brand.data)))
  } catch(e) {return publicError(e)}
}
export async function POST(req:Request) {
  try {
    checkOrigin(req)
    if(!req.headers.get('content-type')?.startsWith('application/json')) throw new WebAssistantError('invalid')
    // Bound the stream itself; Content-Length can be missing or forged.
    const reader=req.body?.getReader();let raw='',bytes=0
    if(!reader) throw new WebAssistantError('invalid')
    const decoder=new TextDecoder()
    while(true) {const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>16000){await reader.cancel();throw new WebAssistantError('invalid',413)}raw+=decoder.decode(value,{stream:true})}
    raw+=decoder.decode()
    let parsed:unknown;try{parsed=JSON.parse(raw)}catch{throw new WebAssistantError('invalid')}
    const body=inputSchema.safeParse(parsed)
    if(!body.success) throw new WebAssistantError('invalid')
    const b=body.data,a=await webActor(b.brandId)
    if(b.brandId===JDH_BRAND&&b.action!=='toggle')throw new WebAssistantError('forbidden',403)
    if(b.action==='message') await sendMessage(a,b.requestId,b.text,b.parentId)
    else if(b.action==='toggle') await setEnabled(a,b.enabled)
    else await decide(a,b.requestId,b.action)
    return json(await loadPilot(a))
  } catch(e) {return publicError(e)}
}

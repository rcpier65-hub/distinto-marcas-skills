import {z} from 'zod'
import {checkOrigin,ownerWebActor,publicError,WebAssistantError} from '@/lib/web-assistant/server'
import {adminHistory,adminSummary,saveReview} from '@/lib/web-assistant/admin-server'
export const dynamic='force-dynamic'
export const runtime='nodejs'
const json=(body:unknown)=>Response.json(body,{headers:{'Cache-Control':'no-store'}})
export async function GET(req:Request) {
  try {
    const a=await ownerWebActor(),params=new URL(req.url).searchParams
    if(!params.has('brandId'))return json({brands:await adminSummary(a)})
    const id=z.uuid().parse(params.get('brandId')),page=z.coerce.number().int().min(0).max(10000).parse(params.get('page')??0)
    return json(await adminHistory(a,id,page))
  }catch(e){return publicError(e instanceof z.ZodError?new WebAssistantError('invalid'):e)}
}
export async function POST(req:Request) {
  try {
    checkOrigin(req);const a=await ownerWebActor()
    if(!req.headers.get('content-type')?.startsWith('application/json'))throw new WebAssistantError('invalid')
    const reader=req.body?.getReader();if(!reader)throw new WebAssistantError('invalid')
    const decoder=new TextDecoder();let text='',bytes=0
    while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>12000){await reader.cancel();throw new WebAssistantError('invalid',413)}text+=decoder.decode(value,{stream:true})}text+=decoder.decode()
    let raw:unknown;try{raw=JSON.parse(text)}catch{throw new WebAssistantError('invalid')}
    const b=z.object({brandId:z.uuid(),requestId:z.uuid(),state:z.enum(['pending','reviewing','resolved']),note:z.string().trim().max(2000)}).strict().parse(raw)
    await saveReview(a,b.brandId,b.requestId,b.state,b.note)
    return json({ok:true})
  }catch(e){return publicError(e instanceof z.ZodError?new WebAssistantError('invalid'):e)}
}

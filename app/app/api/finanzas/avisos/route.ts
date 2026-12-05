import { actor, failure, FinanceError } from '@/lib/finanzas/server';
import { noticeHistory, prepareNotice } from '@/lib/finanzas/payment-notice-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function GET(req:Request) {
  try {await actor(req);return Response.json(await noticeHistory(new URL(req.url).searchParams.get('before')),{headers});}
  catch(e){return failure(e);}
}
export async function POST(req:Request) {
  try {
    const a=await actor(req);
    const length=Number(req.headers.get('content-length'));
    if(!Number.isFinite(length)||length<=0||length>8.5*1024*1024) throw new FinanceError('Adjunta un archivo de hasta 8 MB.',413);
    return Response.json(await prepareNotice(a.id,await req.formData()),{headers});
  }catch(e){return failure(e);}
}

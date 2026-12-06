import { z } from 'zod';
import { actor, failure, readBody, FinanceError } from '@/lib/finanzas/server';
import { getNotice, sendNotice } from '@/lib/finanzas/payment-notice-server';
import { strategyDB } from '@/lib/estrategia/db';
import { paymentNoticeEmail } from '@/lib/finanzas/payment-notice-email';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function GET(req:Request,ctx:{params:Promise<{id:string}>}) {
  try {
    await actor(req);const {id}=await ctx.params;z.string().uuid().parse(id);
    if(new URL(req.url).searchParams.get('vista')==='1') {
      const {rows}=await strategyDB().query('SELECT subject,message,file_data,mime_type,filename FROM finance_payment_notices WHERE id=$1',[id]);
      if(!rows[0])throw new FinanceError('Comprobante no encontrado',404);
      const {html}=await paymentNoticeEmail(rows[0],true);
      return new Response(html,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'self'; sandbox",'Referrer-Policy':'no-referrer'}});
    }
    if(new URL(req.url).searchParams.get('archivo')==='1') {
      const {rows}=await strategyDB().query('SELECT file_data,mime_type,filename FROM finance_payment_notices WHERE id=$1',[id]);
      if(!rows[0])throw new FinanceError('Comprobante no encontrado',404);
      return new Response(new Uint8Array(rows[0].file_data),{headers:{...headers,'Content-Type':rows[0].mime_type,'Content-Disposition':`attachment; filename="${rows[0].filename}"`,'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
    }
    return Response.json(await getNotice(id),{headers});
  }catch(e){return failure(e);}
}
export async function POST(req:Request,ctx:{params:Promise<{id:string}>}) {
  try {const a=await actor(req);z.object({confirmed:z.literal(true)}).strict().parse(await readBody(req));return Response.json(await sendNotice((await ctx.params).id,a.id),{headers});}
  catch(e){return failure(e);}
}

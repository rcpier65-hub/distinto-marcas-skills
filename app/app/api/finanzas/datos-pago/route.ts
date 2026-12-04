import {z} from 'zod';
import {actor, failure, FinanceError, readBody} from '@/lib/finanzas/server';
import {paymentProfile, savePaymentProfile} from '@/lib/finanzas/payment-profile-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function GET(req:Request) {
  try {
    const a=await actor(req,true);
    const target=new URL(req.url).searchParams.get('memberId')||a.id;
    if(target!==a.id && !a.manager)throw new FinanceError('Solo puedes consultar tus propios datos de pago',403);
    return Response.json(await paymentProfile(z.string().uuid().parse(target)),{headers});
  }catch(e){return failure(e);}
}
export async function PUT(req:Request) {
  try {
    const a=await actor(req,true);
    const target=new URL(req.url).searchParams.get('memberId');
    if(target && target!==a.id)throw new FinanceError('Cada integrante edita sus propios datos de pago',403);
    await savePaymentProfile(a.id,await readBody(req));
    return Response.json(await paymentProfile(a.id),{headers});
  }catch(e){return failure(e);}
}

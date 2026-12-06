import 'server-only';
import { strategyDB, transaction } from '@/lib/estrategia/db';
import { FinanceError } from './server';
import { paymentProfileInput, type PaymentProfile, type PaymentProfileInput } from './payment-profile-model';

export async function paymentProfile(memberId: string): Promise<PaymentProfile> {
  const {rows}=await strategyDB().query(`SELECT t.id,t.nombre,p.destinations,p.preferred,p.version,p.updated_at,p.payment_email
    FROM team_members t LEFT JOIN finance_member_payment_profiles p ON p.member_id=t.id WHERE t.id=$1`,[memberId]);
  if(!rows[0])throw new FinanceError('Integrante no encontrado',404);
  const r=rows[0];
  return {memberId:r.id,name:r.nombre,email:r.payment_email??'',destinations:r.destinations??[],preferred:r.preferred??null,version:r.version??0,updatedAt:r.updated_at?.toISOString()??null};
}
export async function savePaymentProfile(memberId:string, raw:unknown):Promise<PaymentProfileInput> {
  const input=paymentProfileInput.parse(raw);
  return transaction(async c=>{
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))",['rh-payment-profile:'+memberId]);
    const {rows}=await c.query('SELECT version FROM finance_member_payment_profiles WHERE member_id=$1 FOR UPDATE',[memberId]);
    if((rows[0]?.version??0)!==input.version)throw new FinanceError('Tus datos cambiaron en otra ventana. Cierra el formulario y pulsa Actualizar datos para revisarlos antes de guardar.',409);
    const version=input.version+1;
    await c.query(`INSERT INTO finance_member_payment_profiles(member_id,destinations,preferred,version,payment_email)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT(member_id) DO UPDATE SET destinations=EXCLUDED.destinations,
      preferred=EXCLUDED.preferred,version=EXCLUDED.version,updated_at=now(),
      payment_email=CASE WHEN $5::text IS NULL THEN finance_member_payment_profiles.payment_email ELSE EXCLUDED.payment_email END`,[memberId,JSON.stringify(input.destinations),input.preferred,version,input.email??null]);
    // Auditoría de quién cambió el perfil; no duplicar números privados en logs.
    await c.query('INSERT INTO finance_audit(member_id,action,record_id,detail) VALUES($1,$2,$1,$3)',[memberId,'paymentProfile',JSON.stringify({version,methods:input.destinations.map(d=>d.kind),preferred:input.preferred,emailUpdated:input.email!==undefined})]);
    return {...input,version};
  });
}

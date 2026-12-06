import 'server-only';
import { createHash } from 'node:crypto';
import nodemailer from 'nodemailer';
import { paymentNoticeEmail } from './payment-notice-email';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { strategyDB as db, transaction } from '@/lib/estrategia/db';
import { FinanceError } from './server';
import { FINANCE_SENDER, MAX_NOTICE_FILE, noticeInput, noticeMime, noticeSendFailure, type NoticeList, type PaymentNotice, type PaymentNoticeContext } from './payment-notice-model';

export const financeMailConfigured = () => process.env.FINANCE_MAIL_RELAY_ENABLED === '1';
const columns = `n.id,n.charge_id,n.movement_id,n.recipient,n.subject,n.message,n.filename,n.mime_type,octet_length(n.file_data) AS size_bytes,
 CASE WHEN n.status='sending' AND n.updated_at<now()-interval '2 minutes' THEN 'uncertain' ELSE n.status END AS status,
 n.attempts,n.created_at,n.updated_at,n.sent_at,creator.nombre AS created_by_name,sender.nombre AS sent_by_name`;
const joins = `LEFT JOIN team_members creator ON creator.id=n.created_by LEFT JOIN team_members sender ON sender.id=n.sent_by`;
export async function noticePaymentContext(chargeId: string, movementId?: string | null, client: Pick<PoolClient, 'query'> = db()): Promise<PaymentNoticeContext> {
  z.string().uuid().parse(chargeId);
  if (movementId) z.string().uuid().parse(movementId);
  const charge = (await client.query(`SELECT c.id,c.title,c.currency,c.due::text,c.prior_credit,t.nombre,p.payment_email
    FROM finance_charges c LEFT JOIN team_members t ON t.id=c.member_id LEFT JOIN finance_member_payment_profiles p ON p.member_id=c.member_id
    WHERE c.id=$1 AND c.kind='expense' AND c.state<>'void'`, [chargeId])).rows[0];
  if (!charge) throw new FinanceError('Pago no encontrado', 404);
  const payments = await client.query(`SELECT id,amount,credit,date::text FROM finance_movements WHERE charge_id=$1 AND kind='expense' AND void_reason IS NULL AND ($2::uuid IS NULL OR id=$2) ORDER BY date DESC,created_at DESC`, [chargeId,movementId||null]);
  if (movementId && !payments.rowCount) throw new FinanceError('El pago está anulado o no corresponde a este comprobante', 409);
  const paid = payments.rows.reduce((sum,r)=>sum+Number(r.amount)+Number(r.credit),0)+(movementId?0:Number(charge.prior_credit));
  if (paid<=0) throw new FinanceError('Primero registra el pago realizado; después podrás enviar su comprobante', 409);
  return {chargeId,movementId:movementId||null,title:charge.title,recipient:charge.payment_email||'',memberName:charge.nombre||'',currency:charge.currency,
    amount:payments.rows.reduce((sum,r)=>sum+Number(r.amount),0)+(movementId?0:Number(charge.prior_credit)),credit:payments.rows.reduce((sum,r)=>sum+Number(r.credit),0),date:payments.rows[0]?.date||charge.due};
}
export async function noticeHistory(before?: string | null, chargeId?: string | null, movementId?: string | null): Promise<NoticeList> {
  // Cursor points to a row, so two rows with the same timestamp are never skipped.
  if (before) z.string().uuid().parse(before);
  if(movementId&&!chargeId)throw new FinanceError('Selecciona el pago correspondiente');
  const payment=chargeId?await noticePaymentContext(chargeId,movementId):undefined;
  const { rows } = await db().query<PaymentNotice>(`SELECT ${columns} FROM finance_payment_notices n ${joins}
    WHERE ($1::uuid IS NULL OR (n.created_at,n.id)<(SELECT created_at,id FROM finance_payment_notices WHERE id=$1)) AND ($2::uuid IS NULL OR n.charge_id=$2)
    ORDER BY n.created_at DESC,n.id DESC LIMIT 31`, [before || null,chargeId||null]);
  return { configured: financeMailConfigured(), sender: FINANCE_SENDER, notices: rows.slice(0,30), next: rows.length>30 ? rows[29].id : null, ...(payment?{payment}:{}) };
}
export async function getNotice(id: string) {
  z.string().uuid().parse(id);
  const { rows } = await db().query<PaymentNotice>(`SELECT ${columns} FROM finance_payment_notices n ${joins} WHERE n.id=$1`, [id]);
  if (!rows[0]) throw new FinanceError('Aviso no encontrado',404);
  return rows[0];
}
export async function prepareNotice(memberId: string, form: FormData) {
  for (const key of form.keys()) if (!['to','subject','message','file','charge_id','movement_id'].includes(key) || form.getAll(key).length!==1) throw new FinanceError('Formulario inválido');
  const chargeId=form.get('charge_id')?z.string().uuid().parse(form.get('charge_id')):null;
  const movementId=form.get('movement_id')?z.string().uuid().parse(form.get('movement_id')):null;
  if(movementId&&!chargeId)throw new FinanceError('Selecciona el pago correspondiente');
  const input = noticeInput.parse({ to:form.get('to'), subject:form.get('subject'), message:form.get('message') });
  const file = form.get('file');
  if (!(file instanceof File) || !file.size || file.size>MAX_NOTICE_FILE) throw new FinanceError('Adjunta una imagen o PDF de hasta 8 MB.');
  const bytes = Buffer.from(await file.arrayBuffer()), detected = noticeMime(bytes);
  if (!detected) throw new FinanceError('Usa una captura JPG, PNG, WebP o un PDF.');
  const deliveryKey = createHash('sha256').update(JSON.stringify(input)).update(bytes).update(chargeId?JSON.stringify([chargeId,movementId]):'').digest('hex');
  const id = await transaction(async c => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext('finance-payment-notices'))");
    if(chargeId){await c.query('SELECT id FROM finance_charges WHERE id=$1 FOR UPDATE',[chargeId]);await noticePaymentContext(chargeId,movementId,c);}
    const existing = (await c.query('SELECT id FROM finance_payment_notices WHERE delivery_key=$1',[deliveryKey])).rows[0];
    if (existing) return existing.id as string;
    const count = (await c.query("SELECT count(*)::int AS n FROM finance_payment_notices WHERE created_at>now()-interval '24 hours'")).rows[0].n;
    if(count>=100) throw new FinanceError('Se alcanzó el límite diario de 100 avisos.',429);
    const { rows } = await c.query(`INSERT INTO finance_payment_notices(delivery_key,recipient,subject,message,filename,mime_type,file_data,created_by,charge_id,movement_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,[deliveryKey,input.to,input.subject,input.message,`comprobante.${detected.extension}`,detected.mime,bytes,memberId,chargeId,movementId]);
    return rows[0].id as string;
  });
  return getNotice(id);
}
export async function sendNotice(id: string, memberId: string) {
  z.string().uuid().parse(id);
  if(!financeMailConfigured()) throw new FinanceError('El envío privado está pendiente de activar. El comprobante se conserva.',503);
  const notice=await getNotice(id);
  if(notice.charge_id && ['draft','failed'].includes(notice.status))await noticePaymentContext(notice.charge_id,notice.movement_id);
  // Claim before any network activity. Concurrent requests cannot deliver twice.
  const { rows } = await db().query(`UPDATE finance_payment_notices SET status='sending',sent_by=$2,updated_at=now(),attempts=attempts+1
    WHERE id=$1 AND status IN ('draft','failed') AND attempts<3 RETURNING *`,[id,memberId]);
  if(!rows[0]) return getNotice(id);
  const row = rows[0], messageId = `<finanzas-${id}@distintostudio.com>`;
  // Deliberately independent from SMTP_USER/SMTP_PASS (the shared Gmail account).
  const transport = nodemailer.createTransport({
    host:'smtp-relay.gmail.com',port:587,secure:false,requireTLS:true,
    name:'app.distintostudio.com',tls:{minVersion:'TLSv1.2',rejectUnauthorized:true},
    connectionTimeout:15000,greetingTimeout:15000,socketTimeout:30000,
    disableFileAccess:true,disableUrlAccess:true,
  });
  let status: 'sent' | 'failed' | 'uncertain' = 'uncertain';
  let deliveryStarted = false;
  try {
    const content = await paymentNoticeEmail(row);
    deliveryStarted = true;
    const result = await transport.sendMail({
      from:{name:'Finanzas · Distinto',address:FINANCE_SENDER},replyTo:FINANCE_SENDER,
      envelope:{from:FINANCE_SENDER,to:[row.recipient]},to:row.recipient,
      subject:row.subject,messageId,...content,
    });
    status = result.accepted.length===1 ? 'sent' : 'failed';
  } catch(e) { status=deliveryStarted ? noticeSendFailure(e) : 'failed'; }
  finally { transport.close(); }
  // A DB failure here leaves 'sending'; it becomes 'uncertain', never auto-retried.
  await db().query(`UPDATE finance_payment_notices SET status=$2,updated_at=now(),sent_at=CASE WHEN $2='sent' THEN now() ELSE NULL END,message_id=$3 WHERE id=$1`,[id,status,messageId]);
  return getNotice(id);
}

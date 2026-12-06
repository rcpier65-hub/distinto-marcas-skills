import 'server-only';
import { createHash } from 'node:crypto';
import nodemailer from 'nodemailer';
import { paymentNoticeEmail } from './payment-notice-email';
import { z } from 'zod';
import { strategyDB as db, transaction } from '@/lib/estrategia/db';
import { FinanceError } from './server';
import { FINANCE_SENDER, MAX_NOTICE_FILE, noticeInput, noticeMime, noticeSendFailure, type NoticeList, type PaymentNotice } from './payment-notice-model';

export const financeMailConfigured = () => process.env.FINANCE_MAIL_RELAY_ENABLED === '1';
const columns = `n.id,n.recipient,n.subject,n.message,n.filename,n.mime_type,octet_length(n.file_data) AS size_bytes,
 CASE WHEN n.status='sending' AND n.updated_at<now()-interval '2 minutes' THEN 'uncertain' ELSE n.status END AS status,
 n.attempts,n.created_at,n.updated_at,n.sent_at,creator.nombre AS created_by_name,sender.nombre AS sent_by_name`;
const joins = `LEFT JOIN team_members creator ON creator.id=n.created_by LEFT JOIN team_members sender ON sender.id=n.sent_by`;
export async function noticeHistory(before?: string | null): Promise<NoticeList> {
  // Cursor points to a row, so two rows with the same timestamp are never skipped.
  if (before) z.string().uuid().parse(before);
  const { rows } = await db().query<PaymentNotice>(`SELECT ${columns} FROM finance_payment_notices n ${joins}
    WHERE ($1::uuid IS NULL OR (n.created_at,n.id)<(SELECT created_at,id FROM finance_payment_notices WHERE id=$1))
    ORDER BY n.created_at DESC,n.id DESC LIMIT 31`, [before || null]);
  return { configured: financeMailConfigured(), sender: FINANCE_SENDER, notices: rows.slice(0,30), next: rows.length>30 ? rows[29].id : null };
}
export async function getNotice(id: string) {
  z.string().uuid().parse(id);
  const { rows } = await db().query<PaymentNotice>(`SELECT ${columns} FROM finance_payment_notices n ${joins} WHERE n.id=$1`, [id]);
  if (!rows[0]) throw new FinanceError('Aviso no encontrado',404);
  return rows[0];
}
export async function prepareNotice(memberId: string, form: FormData) {
  for (const key of form.keys()) if (!['to','subject','message','file'].includes(key) || form.getAll(key).length!==1) throw new FinanceError('Formulario inválido');
  const input = noticeInput.parse({ to:form.get('to'), subject:form.get('subject'), message:form.get('message') });
  const file = form.get('file');
  if (!(file instanceof File) || !file.size || file.size>MAX_NOTICE_FILE) throw new FinanceError('Adjunta una imagen o PDF de hasta 8 MB.');
  const bytes = Buffer.from(await file.arrayBuffer()), detected = noticeMime(bytes);
  if (!detected) throw new FinanceError('Usa una captura JPG, PNG, WebP o un PDF.');
  const deliveryKey = createHash('sha256').update(JSON.stringify(input)).update(bytes).digest('hex');
  const id = await transaction(async c => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext('finance-payment-notices'))");
    const existing = (await c.query('SELECT id FROM finance_payment_notices WHERE delivery_key=$1',[deliveryKey])).rows[0];
    if (existing) return existing.id as string;
    const count = (await c.query("SELECT count(*)::int AS n FROM finance_payment_notices WHERE created_at>now()-interval '24 hours'")).rows[0].n;
    if(count>=100) throw new FinanceError('Se alcanzó el límite diario de 100 avisos.',429);
    const { rows } = await c.query(`INSERT INTO finance_payment_notices(delivery_key,recipient,subject,message,filename,mime_type,file_data,created_by)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,[deliveryKey,input.to,input.subject,input.message,`comprobante.${detected.extension}`,detected.mime,bytes,memberId]);
    return rows[0].id as string;
  });
  return getNotice(id);
}
export async function sendNotice(id: string, memberId: string) {
  z.string().uuid().parse(id);
  if(!financeMailConfigured()) throw new FinanceError('El envío privado está pendiente de activar. El comprobante se conserva.',503);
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

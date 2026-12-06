import { z } from 'zod';

export const FINANCE_SENDER = 'finanzas@distintostudio.com';
export const MAX_NOTICE_FILE = 8 * 1024 * 1024;
export const noticeInput = z.object({
  to: z.string().trim().toLowerCase().max(180).email('Escribe un correo válido.').refine(v => !/[\r\n,;]/.test(v), 'Usa un solo destinatario.'),
  subject: z.string().trim().min(1, 'Escribe el asunto.').max(160).refine(v => !/[\r\n]/.test(v), 'El asunto debe ocupar una línea.'),
  message: z.string().trim().min(1, 'Escribe el mensaje.').max(3000),
}).strict();
export type NoticeInput = z.infer<typeof noticeInput>;
export type NoticeStatus = 'draft' | 'sending' | 'sent' | 'failed' | 'uncertain';
export type PaymentNotice = {
  charge_id?: string | null; movement_id?: string | null;
  id: string; recipient: string; subject: string; message: string;
  filename: string; mime_type: string; size_bytes: number; status: NoticeStatus;
  created_at: string; updated_at: string; sent_at: string | null;
  created_by_name: string | null; sent_by_name: string | null; attempts: number;
};
export type PaymentNoticeContext = { chargeId: string; movementId: string | null; title: string; recipient: string; memberName: string; amount: number; credit: number; currency: string; date: string };
export type NoticeList = { configured: boolean; sender: string; notices: PaymentNotice[]; next: string | null; payment?: PaymentNoticeContext };
export const noticeStatusLabels: Record<NoticeStatus, string> = {
  draft: 'Por enviar', sending: 'Enviando', sent: 'Enviado', failed: 'No enviado', uncertain: 'Envío por verificar',
};
export function noticeMime(bytes: Uint8Array): { mime: string; extension: string } | null {
  const s = (a: number, b: number) => String.fromCharCode(...bytes.slice(a, b));
  if (s(0, 5) === '%PDF-') return { mime: 'application/pdf', extension: 'pdf' };
  if ([137,80,78,71,13,10,26,10].every((v,i) => bytes[i] === v)) return { mime: 'image/png', extension: 'png' };
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return { mime: 'image/jpeg', extension: 'jpg' };
  if (s(0,4) === 'RIFF' && s(8,12) === 'WEBP') return { mime: 'image/webp', extension: 'webp' };
  return null;
}
// Only definite negative SMTP replies or failures before submission are retryable.
// An interrupted DATA transaction might already have been accepted by Google.
export function noticeSendFailure(e: unknown): 'failed' | 'uncertain' {
  const error = e as { responseCode?: number; command?: string; code?: string };
  if (error.responseCode && error.responseCode >= 400 && error.responseCode <= 599) return 'failed';
  if (['CONN', 'CONNECT', 'EHLO', 'HELO', 'STARTTLS', 'MAIL FROM', 'RCPT TO'].includes(error.command ?? '')) return 'failed';
  if (['EDNS', 'ENOTFOUND', 'ECONNREFUSED'].includes(error.code ?? '')) return 'failed';
  return 'uncertain';
}

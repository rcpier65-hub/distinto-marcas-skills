import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { FINANCE_SENDER } from './payment-notice-model';

type EmailNotice = { subject: string; message: string; filename: string; mime_type: string; file_data: Buffer };
const LOGO_CID = 'distinto-logo@distintostudio.com';
const RECEIPT_CID = 'distinto-comprobante@distintostudio.com';
const escape = (s: string) => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
let logo: Promise<Buffer> | undefined;
function brandLogo() {
  // Fixed, bundled brand asset: no remote fetches or caller-supplied paths.
  return logo ??= readFile(path.join(process.cwd(), 'public/brand/logo-h-color-tight.png')).catch(e => { logo=undefined; throw e; });
}

export async function paymentNoticeEmail(notice: EmailNotice, preview = false) {
  const logoBytes = await brandLogo();
  let image = notice.mime_type === 'image/png' || notice.mime_type === 'image/jpeg'
    ? { bytes: notice.file_data, mime: notice.mime_type, filename: notice.filename } : null;
  if (notice.mime_type === 'image/webp') {
    try {
      // Email clients often cannot display WebP. Keep the original download too.
      image = { bytes: await sharp(notice.file_data, {limitInputPixels: 40_000_000}).rotate().resize({width:1200,withoutEnlargement:true}).png().toBuffer(), mime: 'image/png', filename: 'vista-comprobante.png' };
    } catch { /* A broken/oversized image remains downloadable, never prevents delivery. */ }
  }
  const logoSrc = preview ? `data:image/png;base64,${logoBytes.toString('base64')}` : `cid:${LOGO_CID}`;
  const receiptSrc = image ? (preview ? `data:${image.mime};base64,${image.bytes.toString('base64')}` : `cid:${RECEIPT_CID}`) : '';
  const paragraphs = notice.message.split(/\n\s*\n/).map(p => `<p style="margin:0 0 16px;font-size:16px;line-height:1.7;color:#423c50;overflow-wrap:anywhere;word-break:break-word;">${escape(p).replace(/\n/g,'<br>')}</p>`).join('');
  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escape(notice.subject)}</title>
<style>@media only screen and (max-width:480px){.outer{padding:16px 8px!important}.content{padding-left:22px!important;padding-right:22px!important}.headline{font-size:28px!important}.brand{width:170px!important}.receipt{padding:18px!important}}body{margin:0;padding:0}table{border-collapse:collapse}img{border:0;max-width:100%;height:auto}</style></head>
<body style="margin:0;background:#f4f2f7;font-family:Arial,Helvetica,sans-serif;color:#21172f;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escape(notice.subject)} · Mensaje y comprobante de Finanzas Distinto.</div>
<table role="presentation" width="100%" style="background:#f4f2f7;"><tr><td class="outer" align="center" style="padding:36px 16px;">
<!--[if mso]><table role="presentation" width="600"><tr><td><![endif]-->
<table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border:1px solid #e8e2ee;border-radius:20px;overflow:hidden;">
<tr><td><table role="presentation" width="100%"><tr><td width="80%" height="5" style="background:#a53df2;font-size:0;line-height:0;">&nbsp;</td><td height="5" style="background:#f3cf24;font-size:0;line-height:0;">&nbsp;</td></tr></table></td></tr>
<tr><td class="content" style="padding:32px 36px 28px;background:#ffffff;"><img class="brand" src="${logoSrc}" width="204" alt="Distinto · Agencia de Marketing" style="display:block;width:204px;height:auto;"></td></tr>
<tr><td class="content" style="padding:30px 36px;background:#f7f2fc;border-top:1px solid #eee6f5;border-bottom:1px solid #eee6f5;">
<p style="margin:0 0 12px;font-size:11px;font-weight:700;letter-spacing:2px;color:#7936bb;">FINANZAS · DISTINTO</p>
<h1 class="headline" style="margin:0;font-size:34px;line-height:1.15;letter-spacing:-1px;color:#241433;font-weight:700;">Confirmación de pago</h1>
<p style="margin:12px 0 0;font-size:15px;line-height:1.6;color:#6c6078;">Tu comprobante y los detalles, en un solo lugar.</p></td></tr>
<tr><td class="content" style="padding:32px 36px 14px;">${paragraphs}</td></tr>
<tr><td class="content" style="padding:0 36px 32px;"><table role="presentation" width="100%" style="border:1px solid #e7dfef;border-radius:14px;overflow:hidden;"><tr><td class="receipt" style="padding:22px;background:#fbf9fd;">
<p style="margin:0 0 6px;font-size:16px;font-weight:700;color:#33253f;">Comprobante de pago</p>
<p style="margin:0;font-size:13px;line-height:1.6;color:#74677e;">${image ? 'Puedes ver la imagen aquí y guardar el archivo desde los adjuntos.' : 'El archivo está adjunto a este correo para que puedas abrirlo y guardarlo.'}</p>
${image ? `<img src="${receiptSrc}" width="482" alt="Comprobante del pago enviado por Finanzas Distinto" style="display:block;width:100%;max-width:482px;height:auto;margin-top:20px;border-radius:8px;">` : `<p style="margin:18px 0 0;padding:16px;background:#ffffff;border:1px solid #e7dfef;border-radius:8px;font-size:14px;color:#503a66;">${notice.mime_type === 'application/pdf' ? 'Documento PDF' : 'Archivo de imagen'} · ${escape(notice.filename)}</p>`}
</td></tr></table></td></tr>
<tr><td class="content" style="padding:0 36px 32px;"><p style="margin:0 0 16px;font-size:14px;line-height:1.7;color:#6c6078;">¿Necesitas consultar este pago? Responde a este correo y lo revisaremos contigo.</p>
<a href="mailto:${FINANCE_SENDER}" style="display:inline-block;background:#7c37c8;border:1px solid #7c37c8;border-radius:9px;padding:13px 20px;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;">Contactar a Finanzas</a></td></tr>
<tr><td class="content" style="padding:24px 36px;background:#f9f7fb;border-top:1px solid #eee6f5;"><p style="margin:0 0 5px;font-size:14px;font-weight:700;color:#30213d;">Gracias por ser parte de Distinto.</p><p style="margin:0;font-size:12px;line-height:1.7;color:#80738c;">Equipo de Finanzas<br><a href="mailto:${FINANCE_SENDER}" style="color:#7936bb;text-decoration:none;">${FINANCE_SENDER}</a></p></td></tr>
</table><!--[if mso]></td></tr></table><![endif]-->
<p style="max-width:540px;margin:20px 0 0;font-size:11px;line-height:1.6;color:#8b8194;">Esta comunicación y su comprobante están dirigidos al destinatario de este correo.</p>
</td></tr></table></body></html>`;
  return {
    html,
    text: `DISTINTO · FINANZAS\nConfirmación de pago\n\n${notice.message}\n\nComprobante adjunto: ${notice.filename}\n\nPara consultar este pago, responde a ${FINANCE_SENDER}.`,
    attachments: [
      {filename:notice.filename,content:notice.file_data,contentType:notice.mime_type,contentDisposition:'attachment' as const},
      {filename:'distinto-logo.png',content:logoBytes,contentType:'image/png',cid:LOGO_CID,contentDisposition:'inline' as const},
      // Retain a normal attachment as well: some mail apps cannot save inline images.
      ...(image ? [{filename:image.filename,content:image.bytes,contentType:image.mime,cid:RECEIPT_CID,contentDisposition:'inline' as const}] : []),
    ],
  };
}

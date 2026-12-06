import { z } from 'zod';
export const paymentKinds = ['yape', 'interbank', 'bcp'] as const;
export type PaymentKind = typeof paymentKinds[number];
export const paymentNames: Record<PaymentKind, string> = { yape: 'Yape', interbank: 'Interbank', bcp: 'BCP' };
const holder = z.string().trim().min(2, 'Escribe el nombre del titular').max(120, 'Titular demasiado largo');
const digits = z.string().max(60).transform(s => s.trim().replace(/[\s-]/g, ''));
const account = digits.refine(s => !s || /^\d{6,30}$/.test(s), 'Revisa el número de cuenta: solo números, sin espacios ni guiones');
const cci = digits.refine(s => !s || /^\d{20}$/.test(s), 'El CCI debe tener 20 dígitos');
const bank = {holder, account, cci, currency: z.enum(['PEN', 'USD'])};
const destination = z.discriminatedUnion('kind', [
  z.object({kind:z.literal('yape'), holder, phone:digits.transform(s => s.replace(/^(?:\+51|51)(?=9\d{8}$)/, '')).refine(s => /^9\d{8}$/.test(s), 'Ingresa el celular Yape de 9 dígitos')}).strict(),
  z.object({kind:z.literal('interbank'), ...bank}).strict(),
  z.object({kind:z.literal('bcp'), ...bank}).strict(),
]);
export const paymentProfileInput = z.object({
  version:z.number().int().min(0),
  // Older clients may omit this field. The server then preserves the saved address.
  email:z.string().trim().toLowerCase().max(180).email('Escribe un correo válido para recibir tus comprobantes').optional(),
  destinations:z.array(destination).max(3),
  preferred:z.enum(paymentKinds).nullable(),
}).strict().superRefine((v,ctx) => {
  const kinds=v.destinations.map(d=>d.kind);
  if(new Set(kinds).size!==kinds.length)ctx.addIssue({code:'custom',message:'Registra cada medio de pago una sola vez',path:['destinations']});
  if(v.destinations.length && (!v.preferred || !kinds.includes(v.preferred)))ctx.addIssue({code:'custom',message:'Elige una opción registrada como preferida',path:['preferred']});
  if(!v.destinations.length && v.preferred)ctx.addIssue({code:'custom',message:'Agrega los datos de la opción preferida',path:['preferred']});
  v.destinations.forEach((d,i)=>{if(d.kind!=='yape' && !d.account && !d.cci)ctx.addIssue({code:'custom',message:`Completa la cuenta o el CCI de ${paymentNames[d.kind]}`,path:['destinations',i,'account']});});
});
export type PaymentDestination = z.infer<typeof destination>;
export type PaymentProfileInput = z.infer<typeof paymentProfileInput>;
export type PaymentProfile = PaymentProfileInput & {email:string; memberId:string; name:string; updatedAt:string|null};

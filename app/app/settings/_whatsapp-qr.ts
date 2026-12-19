// app/app/settings/_whatsapp-qr.ts
//
// Estado y QR del WhatsApp de la agencia (19/12/2026, Pedro: «el QR y todo, pero en la app de Distinto, conectarlo
// ahí directo»). La llave del servidor nunca sale al navegador: solo el estado y la imagen del QR.
'use server'

import { requireUser } from '@/lib/auth/get-user'
import { requirePermisoModulo } from '@/lib/team/permisos-helper'
import { waQrActivo, waQrEstado, waQrImagen } from '@/lib/integrations/wa-qr'

export type EstadoWhatsapp =
  | { ok: true; conectado: boolean; telefono: string | null; qr: string | null }
  | { ok: false; error: string }

export async function estadoWhatsapp(): Promise<EstadoWhatsapp> {
  await requireUser()
  try {
    await requirePermisoModulo('settings')
  } catch {
    return { ok: false, error: 'No tienes acceso a Settings' }
  }
  if (!waQrActivo()) return { ok: false, error: 'Falta configurar el servidor de WhatsApp' }
  const e = await waQrEstado()
  if (!e.ok) return { ok: false, error: 'El servidor de WhatsApp no contesta. Intenta en un minuto.' }
  if (e.data.conectado) return { ok: true, conectado: true, telefono: e.data.telefono, qr: null }
  const q = await waQrImagen()
  return { ok: true, conectado: false, telefono: null, qr: q.ok ? q.data : null }
}

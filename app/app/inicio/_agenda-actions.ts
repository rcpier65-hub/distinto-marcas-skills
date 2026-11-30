// app/app/inicio/_agenda-actions.ts
'use server'

/* Asistente "Agendar reunión": el usuario escribe/dicta "agenda para Manrique
   mañana 10am" → interpretarAgenda parsea (marca + fecha + hora); tras confirmar,
   agendarReunion crea el evento en Google Calendar (con Meet + invitados) y
   Google MANDA la invitación por correo al cliente. Requiere permiso de agenda. */

import { requireUser } from '@/lib/auth/get-user'
import { createServiceClient } from '@/lib/supabase/service'
import { getCurrentMemberPermisos } from '@/lib/team/permisos-helper'
import { getCalendarAccess } from '@/lib/calendario/access-server'
import { correoCalendarioDe } from '@/lib/calendario/staff'
import { contactoDesdeTexto, modalidadDesdeTexto, type ClienteNuevo } from '@/lib/reuniones/cliente-nuevo'
import { ejecutarAgendarClienteNuevo } from '@/lib/calendario/agendar-cliente-nuevo'
import { parseAgenda } from '@/lib/reuniones/parse-agenda'
import { ejecutarAgendarGrabacion, ejecutarAgendarReunion } from '@/lib/calendario/agendar-web'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Service = any

async function puedeAgendar(): Promise<boolean> {
  try {
    return (await getCalendarAccess()).schedule
  } catch { return false }
}

/* Quien agenda y no es director queda invitado solo → le aparece en su
   Google Calendar personal. */
async function correoPropioSiNoDirector(): Promise<string | null> {
  const p = await getCurrentMemberPermisos().catch(() => null)
  if (!p || p.member.rol_base === 'director' || p.member.rol_base === 'admin') return null
  return correoCalendarioDe(p.member.nombre, p.member.email)
}

export type MarcaAgenda = { id: string; slug: string; nombre: string; emoji: string | null; correos: string[] }

/* Lo que se entendió de la frase. La tarjeta de confirmación deja completar o
   corregir todo (tipo, marca, fecha, hora, duración) antes de agendar —
   Pedro 24-sep-2026: "grabación para el día 10 de octubre a las 11am" no dice
   la marca → ahora se elige en la tarjeta en vez de dar error. */
export type AgendaPreview =
  | {
      ok: true
      tipo: 'reunion' | 'grabacion'
      clienteNuevo: boolean
      modalidad: 'virtual' | 'presencial' | null
      contacto: Pick<ClienteNuevo, 'nombre' | 'correo'>
      marcaId: string | null
      fecha: string | null   // YYYY-MM-DD
      hora: string | null    // HH:MM (24h)
      durationMin: number
      titulo: string         // '' = usar el título por defecto según tipo/marca
      marcas: MarcaAgenda[]
    }
  | { ok: false; error: string }

export async function interpretarAgenda(texto: string): Promise<AgendaPreview> {
  await requireUser()
  if (!(await puedeAgendar())) return { ok: false, error: 'No tienes permiso para agendar.' }
  const t = (texto ?? '').trim()
  if (!t) return { ok: false, error: 'Escribe qué agendar. Ej: "grabación con Kintu el 10 de octubre a las 11am".' }

  const service = createServiceClient() as Service
  const { data: marcasRaw } = await service.from('marcas').select('id, slug, nombre, emoji_marca, correos_clientes').order('nombre')
  const permisos = await getCurrentMemberPermisos()
  const marcas = ((marcasRaw ?? []) as Array<{ id: string; slug: string; nombre: string; emoji_marca: string | null; correos_clientes: string[] | null }>).filter(m => !permisos?.marcasAcceso || permisos.marcasAcceso.includes(m.id))

  const parsed = await parseAgenda(t, marcas.map((m) => ({ slug: m.slug, nombre: m.nombre })))
  const marca = parsed.marcaSlug ? marcas.find((m) => m.slug === parsed.marcaSlug) : null
  /* El título genérico de la IA ("Reunión con X") no sirve para una grabación:
     lo dejamos vacío y la tarjeta arma "Grabación – {marca}". */
  const generico = /^reuni[oó]n( con .*)?$/i.test(parsed.titulo.trim())
  const titulo = parsed.tipo === 'grabacion' && generico ? '' : generico && !marca ? '' : parsed.titulo

  return {
    ok: true,
    tipo: parsed.tipo,
    clienteNuevo: !!parsed.clienteNuevo,
    modalidad: modalidadDesdeTexto(t),
    contacto: contactoDesdeTexto(t),
    marcaId: marca?.id ?? null,
    fecha: parsed.fecha,
    hora: parsed.hora,
    durationMin: parsed.durationMin,
    titulo,
    marcas: marcas.map((m) => ({
      id: m.id as string,
      slug: m.slug as string,
      nombre: m.nombre as string,
      emoji: (m.emoji_marca ?? null) as string | null,
      correos: ((m.correos_clientes ?? []) as string[]).filter(Boolean),
    })),
  }
}

/* Crea una GRABACIÓN desde el asistente: queda en Grabaciones de la marca y
   en Google Calendar (persistirGrabacion ya invita a los correos de la marca). */
export async function agendarGrabacion(
  input: Parameters<typeof ejecutarAgendarGrabacion>[0],
): Promise<Awaited<ReturnType<typeof ejecutarAgendarGrabacion>>> {
  await requireUser()
  if (!(await puedeAgendar())) return { ok: false, error: 'No tienes permiso para agendar grabaciones.' }
  const propio = await correoPropioSiNoDirector()
  return ejecutarAgendarGrabacion(propio ? { ...input, invitados: [...new Set([...input.invitados, propio])] } : input)
}

export async function agendarReunion(
  input: Parameters<typeof ejecutarAgendarReunion>[0],
): Promise<Awaited<ReturnType<typeof ejecutarAgendarReunion>>> {
  await requireUser()
  if (!(await puedeAgendar())) return { ok: false, error: 'No tienes permiso para agendar reuniones.' }
  const propio = await correoPropioSiNoDirector()
  return ejecutarAgendarReunion(propio
    ? { ...input, correosGuardar: input.correosGuardar ?? input.correos, correos: [...new Set([...input.correos, propio])] }
    : input)
}

export async function agendarClienteNuevo(input: Parameters<typeof ejecutarAgendarClienteNuevo>[0]) {
  const user = await requireUser()
  if (!(await puedeAgendar())) return { ok: false as const, error: 'No tienes permiso para agendar reuniones.' }
  const propio = await correoPropioSiNoDirector()
  return ejecutarAgendarClienteNuevo(propio ? { ...input, invitados: [...new Set([...input.invitados, propio])] } : input, user.id)
}

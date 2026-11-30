import 'server-only'
import { createHash } from 'node:crypto'
import { Client } from 'pg'
import { revalidatePath } from 'next/cache'
import { createReunionEvent, getGoogleCalendarStatus, deleteCalendarEvent } from '@/lib/integrations/google-calendar'
import { validarClienteNuevo, type AgendarClienteNuevoInput } from '@/lib/reuniones/cliente-nuevo'

/** El caller exige sesión y calendario.schedule. No crea marcas ni cambia sus correos. */
export async function ejecutarAgendarClienteNuevo(input: AgendarClienteNuevoInput, actorId: string): Promise<
  { ok: true; id: string; meetLink: string | null; invitados: number } | { ok: false; error: string }
> {
  const error = validarClienteNuevo(input)
  if (error) return { ok: false, error }
  const cliente = {
    nombre: input.cliente.nombre.trim(), correo: input.cliente.correo.trim().toLowerCase(),
    empresa: input.cliente.empresa.trim(), telefono: input.cliente.telefono.trim(),
  }
  const invitados = [...new Set([cliente.correo, ...input.invitados.map(c => c.trim().toLowerCase())])].sort()
  const titulo = input.titulo.trim() || `Reunión inicial con ${cliente.empresa || cliente.nombre}`
  const modalidad = input.modalidad ?? 'virtual'
  const ubicacion = modalidad === 'presencial' ? input.ubicacion!.trim() : ''
  const huella = createHash('sha256').update(JSON.stringify({ cliente, invitados, titulo, fecha: input.fecha, hora: input.hora, duracion: input.durationMin, notas: input.notas.trim(), ...(input.modalidad ? { modalidad, ubicacion } : {}) })).digest('hex')
  const db = new Client({ connectionString: process.env.SUPABASE_DB_URL || process.env.SUPABASE_DB_URL_DIRECT, connectionTimeoutMillis: 7000, query_timeout: 20000 })
  try {
    await db.connect()
    // Un doble clic/reintento no genera otra fila ni otra invitación.
    await db.query('select pg_advisory_lock(hashtextextended($1,0))', [`cliente-nuevo:${input.solicitudId}`])
    const anterior = (await db.query('select * from marca_reuniones where id=$1', [input.solicitudId])).rows[0]
    if (anterior && (!anterior.cliente_nuevo || anterior.cliente_nuevo.actorId !== actorId || anterior.cliente_nuevo.huella !== huella)) {
      return { ok: false, error: 'Esta solicitud ya se guardó con otros datos. Revísala en el historial antes de preparar otra reunión.' }
    }
    if (anterior?.estado === 'cancelada') return { ok: false, error: 'Esta reunión ya fue cancelada. Prepara una nueva reunión.' }
    if (anterior?.cliente_nuevo?.sincronizacion === 'confirmada') return { ok: true, id: anterior.id, meetLink: anterior.modalidad === 'presencial' ? null : anterior.lugar_enlace, invitados: invitados.length }
    if (!(await getGoogleCalendarStatus()).connected) return { ok: false, error: 'Conecta Google Calendar antes de enviar la invitación.' }
    const googleId = `cn${input.solicitudId.replaceAll('-', '').toLowerCase()}`
    if (!anterior) {
      await db.query(`insert into marca_reuniones(id,marca_id,titulo,fecha_hora,duracion_min,notas,google_event_id,cliente_nuevo,modalidad,lugar_enlace)
        values($1,null,$2,$3,$4,$5,$6,$7,$8,$9)`, [input.solicitudId, titulo, `${input.fecha}T${input.hora}:00-05:00`, input.durationMin, input.notas.trim() || null, googleId,
        JSON.stringify({ ...cliente, invitados, actorId, huella, sincronizacion: 'pendiente' }), modalidad, ubicacion || null])
    }
    const gen = await createReunionEvent({
      eventId: googleId, summary: `📌 ${titulo}`, fecha: input.fecha, hora: input.hora, durationMin: input.durationMin,
      description: `Reunión con cliente nuevo · ${cliente.nombre}${cliente.empresa ? ` · ${cliente.empresa}` : ''}\n${input.notas.trim()}`,
      attendees: invitados, enviarInvitacion: true, conMeet: modalidad === 'virtual', ubicacion: ubicacion || undefined,
    })
    if (!gen.ok) return { ok: false, error: `La reunión quedó en el historial con invitación pendiente. ${gen.error}. Puedes reintentar sin duplicarla.` }
    await db.query(`update marca_reuniones set lugar_enlace=$2,cliente_nuevo=jsonb_set(cliente_nuevo,'{sincronizacion}','"confirmada"'::jsonb) where id=$1`, [input.solicitudId, modalidad === 'presencial' ? ubicacion : gen.meetLink])
    return { ok: true, id: input.solicitudId, meetLink: modalidad === 'presencial' ? null : gen.meetLink, invitados: invitados.length }
  } catch {
    return { ok: false, error: 'No se pudo confirmar el envío. Conserva esta tarjeta y reintenta; la solicitud no se duplicará. También puedes revisar el historial.' }
  } finally {
    await db.end().catch(() => {}) // Libera el lock de sesión, incluso ante error.
    revalidatePath('/inicio')
    revalidatePath('/grabaciones/calendario')
    revalidatePath('/grabaciones/calendario/clientes-nuevos')
  }
}

/** Comparte el lock con el envío: cancelar nunca deja una invitación creándose detrás. */
export async function cancelarClienteNuevo(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) return { ok: false, error: 'Reunión inválida.' }
  const db = new Client({ connectionString: process.env.SUPABASE_DB_URL || process.env.SUPABASE_DB_URL_DIRECT, connectionTimeoutMillis: 7000, query_timeout: 20000 })
  try {
    await db.connect()
    await db.query('select pg_advisory_lock(hashtextextended($1,0))', [`cliente-nuevo:${id}`])
    const row = (await db.query('select * from marca_reuniones where id=$1', [id])).rows[0]
    if (!row?.cliente_nuevo) return { ok: false, error: 'No se encontró esta reunión de cliente nuevo.' }
    if (row.google_event_id) {
      const google = await deleteCalendarEvent(row.google_event_id)
      if (!google.ok) return { ok: false, error: 'No se pudo cancelar en Google Calendar. Reintenta; el historial se conserva.' }
    }
    await db.query("update marca_reuniones set estado='cancelada' where id=$1", [id])
    return { ok: true }
  } catch { return { ok: false, error: 'No se pudo confirmar la cancelación. Actualiza y vuelve a intentarlo.' } }
  finally { await db.end().catch(() => {}) }
}

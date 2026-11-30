import 'server-only'
import { agendaInicio } from './agenda'
import { createServiceClient } from '@/lib/supabase/service'
import type { PermisosEfectivos } from '@/lib/team/permisos-helper'
import { tieneAcceso, type ModuloPermiso } from '@/lib/team/types'
import { calendarAccess } from '@/lib/calendario/access'
import { cargarAgendaCalendario } from '@/lib/calendario/cargar-agenda'
import { reunionesInicio, type ReunionPublicacion } from './reuniones'

/** Misma fuente y permisos en SSR y refresco; nunca comparte caché entre miembros. */
export async function cargarReunionesInicio(p: PermisosEfectivos | null, ahora = new Date()) {
  const hoy = ahora.toLocaleDateString('en-CA', { timeZone: 'America/Lima' })
  const hasta = new Date(`${hoy}T12:00:00Z`)
  hasta.setUTCDate(hasta.getUTCDate() + 30)
  const access = calendarAccess(p ? { activo: p.member.activo, rolBase: p.member.rol_base, permisos: p.permisos } : null)
  const agendaPromise = access.view ? cargarAgendaCalendario({ desde: hoy, hasta: hasta.toISOString().slice(0, 10), marcasAcceso: p?.marcasAcceso ?? null })
    .then(agenda => ({ agenda, error: agenda.reunionesError || agenda.grabError || agenda.gcalError || null }))
    .catch(() => ({ agenda: null, error: 'No se pudieron actualizar las reuniones.' }))
    : Promise.resolve({ agenda: null, error: null })
  let error: string | null = null
  let publicaciones: ReunionPublicacion[] = []
  if (!p || p.member.rol_base === 'director' || ['publicaciones', 'editor', 'diseno'].some(m => tieneAcceso(p.permisos, m as ModuloPermiso))) {
    let query = createServiceClient().from('publicaciones')
      .select('id,nombre,fecha_publicacion,reunion_hora,marca:marcas(slug,nombre,color_primario_hex)')
      .not('reunion_hora', 'is', null).gte('fecha_publicacion', hoy)
      .order('fecha_publicacion').order('reunion_hora').limit(30)
    if (p?.marcasAcceso) query = query.in('marca_id', p.marcasAcceso)
    const res = await query
    if (res.error) error = 'No se pudieron actualizar todas las reuniones.'
    const rows = (res.data ?? []) as unknown as Array<Omit<ReunionPublicacion, 'marca'> & { marca: ReunionPublicacion['marca'] | NonNullable<ReunionPublicacion['marca']>[] }>
    publicaciones = rows.map(r => ({ ...r, marca: Array.isArray(r.marca) ? r.marca[0] ?? null : r.marca }))
  }
  const result = await agendaPromise
  const slugs = p?.marcasAcceso ? new Set(result.agenda?.marcasTodas.filter(m => p.marcasAcceso!.includes(m.id)).map(m => m.slug)) : null
  const eventos = (result.agenda?.eventos ?? []).filter(e => !!e.clienteNuevo || !slugs || !!e.marcaSlug && slugs.has(e.marcaSlug))
  return { reuniones: reunionesInicio(eventos, publicaciones, hoy, ahora), agenda: agendaInicio(eventos, publicaciones, hoy, ahora), hoy, error: error || result.error }
}

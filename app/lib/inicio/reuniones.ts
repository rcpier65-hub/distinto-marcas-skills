import type { AgendaEvento } from '../../app/grabaciones/calendario/_components/agenda-calendar'
import { formatHora12 } from '../utils/format-hora'

export type ReunionInicio = {
  id: string
  titulo: string
  marca: string
  marcaColor: string
  cuando: string
  hora: string
  esHoy: boolean
  href: string
}

export type ReunionPublicacion = {
  id: string
  nombre: string | null
  fecha_publicacion: string
  reunion_hora: string | null
  marca: { slug: string; nombre: string; color_primario_hex: string | null } | null
}

/** La agenda ya aplica permisos y deduplica Google; no unir reuniones por título. */
export function reunionesInicio(eventos: AgendaEvento[], publicaciones: ReunionPublicacion[], hoy: string): ReunionInicio[] {
  const cancelados = new Set(['cancelada', 'cancelado', 'cancelled', 'canceled'])
  const agenda = eventos
    .filter(e => e.tipo === 'reunion' && e.fecha >= hoy && !cancelados.has((e.estado ?? '').toLowerCase()))
    .map(e => ({
      id: `agenda:${e.id}`, titulo: e.titulo, marca: e.marcaNombre ?? 'Agenda del equipo',
      marcaColor: e.color, fecha: e.fecha, hora: e.hora,
      href: `/grabaciones/calendario?${new URLSearchParams({ vista: 'dia', desde: e.fecha, hasta: e.fecha, tipo: 'reunion' })}`,
    }))
  const anteriores = publicaciones
    .filter(p => p.fecha_publicacion >= hoy && p.reunion_hora)
    .map(p => ({
      id: `publicacion:${p.id}`, titulo: p.nombre ?? 'Reunión',
      marca: p.marca?.nombre ?? p.marca?.slug ?? '—', marcaColor: p.marca?.color_primario_hex ?? '#737373',
      fecha: p.fecha_publicacion, hora: p.reunion_hora, href: `/publicaciones/${p.id}`,
    }))
  return [...new Map([...agenda, ...anteriores].map(r => [r.id, r])).values()]
    .sort((a, b) => `${a.fecha}T${a.hora ?? ''}`.localeCompare(`${b.fecha}T${b.hora ?? ''}`))
    .slice(0, 6)
    .map(({ fecha, hora, ...r }) => ({
      ...r, esHoy: fecha === hoy, hora: formatHora12(hora ?? ''),
      cuando: fecha === hoy ? 'Hoy' : new Date(`${fecha}T12:00:00-05:00`).toLocaleDateString('es-PE', {
        timeZone: 'America/Lima', weekday: 'long', day: 'numeric', month: 'short',
      }),
    }))
}

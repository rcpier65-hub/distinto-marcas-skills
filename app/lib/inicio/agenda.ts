import type { AgendaEvento } from '../../app/grabaciones/calendario/_components/agenda-calendar'
import type { ReunionPublicacion } from './reuniones'
import { enlaceMeet, enlaceUbicacion } from '../calendario/enlaces'
import { formatHora12 } from '../utils/format-hora'

export type AgendaInicioItem = {
  id: string; titulo: string; marca: string; color: string; fecha: string; hora: string; horaFin: string | null
  tipo: 'reunion' | 'grabacion'; href: string; meetLink: string | null; ubicacion: string | null; ubicacionHref: string | null
  estado: 'en_curso' | 'pasado' | 'realizado' | 'proximo'; todoElDia: boolean
}

/** Conserva lo que ocurrió HOY en orden, sin confundir hora pasada con realizado. */
export function agendaInicio(eventos: AgendaEvento[], publicaciones: ReunionPublicacion[], hoy: string, ahora: Date): AgendaInicioItem[] {
  const canceladas = new Set(['cancelada', 'cancelado', 'cancelled', 'canceled'])
  const realizadas = new Set(['realizada', 'cumplida', 'completada', 'completed'])
  const rows = eventos.filter(e => e.fecha >= hoy && !canceladas.has((e.estado ?? '').toLowerCase()) &&
    (e.tipo === 'reunion' || e.tipo === 'grabacion' || e.tipo === 'gcal' && !!enlaceMeet(e.meetLink)))
    .map(e => ({
      id: `agenda:${e.id}`, titulo: e.titulo, marca: e.marcaNombre || e.clienteNuevo?.empresa || e.clienteNuevo?.nombre || 'Agenda del equipo',
      color: e.color, fecha: e.fecha, hm: e.hora, duracion: e.duracionMin ?? (e.tipo === 'grabacion' ? 120 : 45),
      tipo: e.tipo === 'grabacion' ? 'grabacion' as const : 'reunion' as const,
      href: `/grabaciones/calendario?${new URLSearchParams({ vista: 'dia', desde: e.fecha, hasta: e.fecha, tipo: e.tipo === 'grabacion' ? 'grabacion' : 'reunion' })}`,
      meetLink: e.modalidad === 'presencial' ? null : enlaceMeet(e.meetLink),
      ubicacion: e.ubicacion ?? null, realizado: realizadas.has((e.estado ?? '').toLowerCase()),
    }))
  const legacy = publicaciones.filter(p => p.fecha_publicacion >= hoy && p.reunion_hora).map(p => ({
    id: `publicacion:${p.id}`, titulo: p.nombre || 'Reunión', marca: p.marca?.nombre || 'Agenda del equipo',
    color: p.marca?.color_primario_hex || '#8b5cf6', fecha: p.fecha_publicacion, hm: p.reunion_hora, duracion: 45,
    tipo: 'reunion' as const, href: `/publicaciones/${p.id}`, meetLink: null, ubicacion: null, realizado: false,
  }))
  return [...new Map([...rows, ...legacy].map(e => [e.id, e])).values()]
    .sort((a, b) => `${a.fecha}T${a.hm ?? ''}`.localeCompare(`${b.fecha}T${b.hm ?? ''}`) || a.id.localeCompare(b.id))
    .map(({ hm, duracion, realizado, ...e }) => {
      const start = hm ? Date.parse(`${e.fecha}T${hm.slice(0, 5)}:00-05:00`) : NaN
      const end = start + Math.max(1, duracion) * 60000
      return { ...e, hora: hm ? formatHora12(hm) : 'Todo el día', todoElDia: !hm,
        horaFin: Number.isFinite(end) ? new Date(end).toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: 'numeric', minute: '2-digit', hour12: true }) : null,
        ubicacionHref: enlaceUbicacion(e.ubicacion),
        estado: realizado ? 'realizado' as const : end <= ahora.getTime() ? 'pasado' as const : start <= ahora.getTime() && end > ahora.getTime() ? 'en_curso' as const : 'proximo' as const,
      }
    })
}

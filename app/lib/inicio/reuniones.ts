import type { AgendaEvento } from '../../app/grabaciones/calendario/_components/agenda-calendar'
import { formatHora12 } from '../utils/format-hora'
import { enlaceMeet, enlaceUbicacion } from '../calendario/enlaces'

export type ReunionInicio = {
  id: string
  titulo: string
  marca: string
  marcaColor: string
  cuando: string
  hora: string
  esHoy: boolean
  href: string
  meetLink: string | null
  modalidad: 'virtual' | 'presencial' | null
  ubicacion: string | null
  ubicacionHref: string | null
  inicio: string | null
  fin: string | null
  enCurso: boolean
}

export type ReunionPublicacion = {
  id: string
  nombre: string | null
  fecha_publicacion: string
  reunion_hora: string | null
  marca: { slug: string; nombre: string; color_primario_hex: string | null } | null
}

/** La agenda ya aplica permisos y deduplica Google; no unir reuniones por título. */
export function reunionesInicio(eventos: AgendaEvento[], publicaciones: ReunionPublicacion[], hoy: string, ahora = new Date(`${hoy}T00:00:00-05:00`)): ReunionInicio[] {
  const terminados = new Set(['cancelada', 'cancelado', 'cancelled', 'canceled', 'realizada', 'cumplida', 'completada', 'completed'])
  const agenda = eventos
    .filter(e => (e.tipo === 'reunion' || e.tipo === 'gcal' && enlaceMeet(e.meetLink)) && e.fecha >= hoy && !terminados.has((e.estado ?? '').toLowerCase()))
    .map(e => ({
      id: `agenda:${e.id}`, titulo: e.titulo, marca: e.marcaNombre ?? e.clienteNuevo?.empresa ?? e.clienteNuevo?.nombre ?? 'Agenda del equipo',
      marcaColor: e.color, fecha: e.fecha, hora: e.hora, duracion: e.duracionMin ?? 45,
      href: `/grabaciones/calendario?${new URLSearchParams({ vista: 'dia', desde: e.fecha, hasta: e.fecha, tipo: 'reunion' })}`,
      meetLink: e.modalidad === 'presencial' ? null : enlaceMeet(e.meetLink),
      modalidad: e.modalidad ?? (enlaceMeet(e.meetLink) ? 'virtual' as const : null),
      ubicacion: e.modalidad === 'presencial' ? e.ubicacion ?? null : null,
    }))
  const anteriores = publicaciones
    .filter(p => p.fecha_publicacion >= hoy && p.reunion_hora)
    .map(p => ({
      id: `publicacion:${p.id}`, titulo: p.nombre ?? 'Reunión',
      marca: p.marca?.nombre ?? p.marca?.slug ?? '—', marcaColor: p.marca?.color_primario_hex ?? '#737373',
      fecha: p.fecha_publicacion, hora: p.reunion_hora, href: `/publicaciones/${p.id}`, duracion: 45,
      meetLink: null, modalidad: null, ubicacion: null,
    }))
  return [...new Map([...agenda, ...anteriores].map(r => [r.id, r])).values()]
    .sort((a, b) => `${a.fecha}T${a.hora ?? ''}`.localeCompare(`${b.fecha}T${b.hora ?? ''}`))
    .map(({ fecha, hora, duracion, ...r }) => {
      const ms = hora ? Date.parse(`${fecha}T${hora.slice(0, 5)}:00-05:00`) : NaN
      const fin = ms + Math.max(1, duracion) * 60000
      return {
        ...r, esHoy: fecha === hoy, hora: hora ? formatHora12(hora) : 'Todo el día',
        inicio: Number.isFinite(ms) ? new Date(ms).toISOString() : null,
        fin: Number.isFinite(fin) ? new Date(fin).toISOString() : null,
        enCurso: ms <= ahora.getTime() && fin > ahora.getTime(),
        ubicacionHref: enlaceUbicacion(r.ubicacion),
        cuando: fecha === hoy ? 'Hoy' : new Date(`${fecha}T12:00:00-05:00`).toLocaleDateString('es-PE', {
          timeZone: 'America/Lima', weekday: 'long', day: 'numeric', month: 'short',
        }),
      }
    })
    .filter(r => !r.fin || Date.parse(r.fin) > ahora.getTime())
    .slice(0, 6)
}

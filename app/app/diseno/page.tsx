// Tablero de asignaciones explícitas e historial de diseño terminado.

import {imageAccess} from '@/lib/web-images/server'
import {JDH_BRAND} from '@/lib/web-images/model'
import { bocetosDeDisenos } from '@/lib/diseno/boceto'
import { actor } from '@/lib/estrategia/access'
import { disenosParaReunion } from '@/lib/reuniones/diseno'
import { DisenoReunionProvider } from '@/components/diseno/reunion-button'
import { requireUser } from '@/lib/auth/get-user'
import { createServiceClient } from '@/lib/supabase/service'
import { DisenoView } from '@/components/views/DisenoView'
import type { DisenoEntry, EstadoPub } from '@/lib/diseno/types'
import { DESIGN_BOARD_FILTER } from '@/lib/diseno/board'
import { readPublicationPages } from '@/lib/publicaciones/read-pages'
import { normalizeSubEstado } from '@/lib/diseno/types'
import { colorDeMarca } from '@/lib/marcas/branding'
import { DisenoFechasShell, type FechaTablero } from '@/components/views/DisenoFechasShell'

export const dynamic = 'force-dynamic'

const DESDE = '2026-05-01'
const HASTA = '2026-06-30'

function normalizeEstado(estadoBD: string | null | undefined): EstadoPub {
  const s = (estadoBD ?? '').toLowerCase().trim()
  if (s.startsWith('disen') || s.startsWith('diseñ')) return 'disenar'  // disenar, disenando, diseñar…
  if (s.includes('editar') || s === 'edicion' || s === 'editando') return 'editar'
  if (s.includes('aprobar') || s === 'revisar') return 'aprobar'
  if (s.includes('programar') || s === 'agendar') return 'programar'
  if (s.includes('publicar')) return 'publicar'
  if (s.includes('publicado') || s === 'enviado') return 'publicado'
  return 'borrador'
}

function abbreviatePlataforma(p: string): string {
  const u = p.toLowerCase()
  if (u.includes('insta')) return 'IG'
  if (u.includes('face')) return 'FB'
  if (u.includes('tik')) return 'TT'
  if (u.includes('linke')) return 'LI'
  if (u.includes('you')) return 'YT'
  return p.slice(0, 2).toUpperCase()
}

type SP = { nuevo?: string; marca?: string }

export default async function DisenoPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireUser()
  /* Route guard: Pieer (editor) o Lorena (CM) sin acceso a diseño */
  const { ensureAccesoModulo } = await import('@/lib/team/permisos-helper')
  await ensureAccesoModulo('diseno')

  /* Pedro: el botón 'Diseñar para esta marca' en /grilla manda con
     ?nuevo=1&marca=slug. Si llega así, abrimos el modal de nueva
     tarea con la marca pre-seleccionada. */
  const sp = await searchParams
  const initialNuevo = sp.nuevo === '1' ? { marcaSlug: sp.marca ?? '' } : null

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const service = createServiceClient() as any

  const SELECT = `
    id, marca_id, nombre, descripcion,
    fecha_publicacion, fecha_diseno, fecha_entrega,
    estado, estado_tarea, diseno_terminado_at,
    plataformas, tipo_contenido,
    fecha_marcada_para_disenar, marcas_extra,
    started_at, archived_at,
    marca:marcas(slug, nombre, color_primario_hex, emoji_marca)
  `
  const FALLBACK_SELECT = `
    id, marca_id, nombre,
    fecha_publicacion, fecha_diseno,
    estado, estado_tarea, diseno_terminado_at,
    plataformas, tipo_contenido,
    marca:marcas(slug, nombre, color_primario_hex, emoji_marca)
  `

  // El sello recupera diseños históricos desasignados al completarse. Cambiar
  // únicamente la etapa de una publicación no la incorpora al tablero.
  const read = (columns: string) => readPublicationPages((from, to) => service
    .from('publicaciones').select(columns).or(DESIGN_BOARD_FILTER)
    .order('fecha_diseno', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false }).order('id').range(from, to))
  let migrationPendiente = false
  let rows
  try {
    rows = await read(SELECT)
  } catch (error) {
    const e = error as { code?: string; message?: string }
    if (e.code !== '42703' && !/descripcion|fecha_entrega|fecha_marcada_para_disenar|marcas_extra/i.test(e.message ?? '')) throw error
    migrationPendiente = true
    rows = await read(FALLBACK_SELECT)
  }

  /* Marcas para el modal de nueva tarea — activas, sin "interno"
     (bucket default cuando NO eligen marca). Alineado con /diseno/[id]
     para que RETOZ y el resto aparezcan igual al crear y al editar. */
  const marcasResult = await service
    .from('marcas')
    .select('id, slug, nombre, color_primario_hex, emoji_marca')
    .eq('activa', true)
    .neq('slug', 'interno')
    .order('nombre')

  /* Fechas importantes de marcas — Ailyn las necesita en su tablero para
     planificar contenido (Pedro 132c5a66). Misma fuente que /fechas-importantes
     y el calendario de publicaciones; solo lectura aquí. */
  const fechasResult = await service
    .from('fechas_importantes')
    .select('id, marca_id, titulo, fecha, nota, categoria, contenido')
    .order('fecha')

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const allRows = rows as any[]

  /* Lookup de marca por id, para resolver las etiquetas extra (marcas_extra). */
  const marcaById = new Map<string, { slug: string; nombre: string; color: string; emoji: string | null }>()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const m of ((marcasResult.data ?? []) as any[])) {
    marcaById.set(m.id, {
      slug: m.slug, nombre: m.nombre,
      color: m.color_primario_hex ?? '#737373', emoji: m.emoji_marca ?? null,
    })
  }

  /* Conteo de entregables por tarea (Historia 1/2/3…). */
  const entregablesPorTarea = new Map<string, { total: number; listos: number }>()
  const webBannerTasks = new Set<string>()
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ids = (allRows as any[]).map((r) => r.id as string)
    // Lotes cortos evitan URLs demasiado largas al incluir el historial.
    for (let start = 0; start < ids.length; start += 100) {
      const batch = ids.slice(start, start + 100)
      const ents = await readPublicationPages((from, to) => service.from('diseno_entregables')
        .select('id, tarea_id, listo_at').in('tarea_id', batch).order('id').range(from, to))
      const {data: bannerTasks} = await service.from('diseno_banner_tasks').select('task_id,category:diseno_banner_categories(destination)').in('task_id',batch)
      for (const task of bannerTasks ?? []) {
        const category=Array.isArray(task.category)?task.category[0]:task.category
        if(category?.destination==='web')webBannerTasks.add(task.task_id)
      }
      const {data: bannerPieces} = await service.from('diseno_banner_pieces').select('task_id,ready_at').in('task_id',batch)
      for (const b of bannerPieces ?? []) {
        const c=entregablesPorTarea.get(b.task_id)??{total:0,listos:0};c.total++;if(b.ready_at)c.listos++;entregablesPorTarea.set(b.task_id,c)
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const e of (ents ?? []) as any[]) {
        const c = entregablesPorTarea.get(e.tarea_id) ?? { total: 0, listos: 0 }
        c.total++; if (e.listo_at) c.listos++
        entregablesPorTarea.set(e.tarea_id, c)
      }
    }
  } catch { /* sin tabla todavía */ }

  const bocetos = await bocetosDeDisenos(await actor(), allRows.map(r => r.id))
  const canPublishWeb=!!await imageAccess()
  const entries: DisenoEntry[] = allRows.map((r) => {
    const marca = Array.isArray(r.marca) ? r.marca[0] : r.marca
    const slug = marca?.slug ?? 'unknown'
    const primaryTag = {
      slug, nombre: marca?.nombre ?? slug,
      color: marca?.color_primario_hex ?? '#737373', emoji: marca?.emoji_marca ?? null,
    }
    // Etiquetas extra (marcas_extra = uuid[]) resueltas a info de marca.
    const extrasIds: string[] = Array.isArray(r.marcas_extra) ? r.marcas_extra : []
    const extrasTags = extrasIds.map((eid) => marcaById.get(eid)).filter(Boolean) as { slug: string; nombre: string; color: string; emoji: string | null }[]
    return {
      id: r.id,
      bocetoHref: bocetos.get(r.id),
      marcaSlug: slug,
      marcaNombre: marca?.nombre ?? slug,
      marcaColor: marca?.color_primario_hex ?? '#737373',
      marcaEmoji: marca?.emoji_marca ?? null,
      marcasTags: [primaryTag, ...extrasTags],
      esInterno: slug === 'interno',
      canPublishWeb: canPublishWeb && r.marca_id===JDH_BRAND && webBannerTasks.has(r.id),
      nombreTarea: r.nombre,
      descripcion: r.descripcion ?? null,
      fechaPublicacion: r.fecha_publicacion ?? null,
      fechaDiseno: r.fecha_diseno ?? null,
      fechaEntrega: r.fecha_entrega ?? null,
      estado: normalizeEstado(r.estado),
      subEstado: normalizeSubEstado(r.estado_tarea),
      plataformas: (r.plataformas ?? []).map(abbreviatePlataforma),
      tipoContenido: r.tipo_contenido ?? [],
      entregables: entregablesPorTarea.get(r.id) ?? null,
      fechaMarcadaParaDisenar: r.fecha_marcada_para_disenar ?? null,
      startedAt: r.started_at ?? null,
      archivedAt: r.archived_at ?? null,
    }
  })

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const marcas = (marcasResult.data ?? []) as any[]

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fechasImportantes: FechaTablero[] = ((fechasResult?.data ?? []) as any[]).map((f) => {
    const mi = marcaById.get(f.marca_id)
    const slug = mi?.slug ?? 'unknown'
    return {
      id: f.id as string,
      titulo: f.titulo as string,
      fecha: (typeof f.fecha === 'string' ? f.fecha.slice(0, 10) : f.fecha) as string,
      nota: (f.nota ?? null) as string | null,
      categoria: (f.categoria ?? 'otro') as string,
      contenido: (f.contenido ?? null) as string | null,
      marcaNombre: mi?.nombre ?? 'Marca',
      marcaSlug: slug,
      color: mi ? colorDeMarca(slug, mi.color) : '#7170ff',
    }
  })

  const reunionIds = await disenosParaReunion(await actor())

  return (
    <DisenoReunionProvider initialIds={reunionIds}>
    <DisenoFechasShell fechas={fechasImportantes}>
      <DisenoView
        entries={entries}
        marcas={marcas.map((m) => ({
          slug: m.slug,
          nombre: m.nombre,
          color: m.color_primario_hex ?? '#737373',
          emoji: m.emoji_marca ?? null,
        }))}
        migrationPendiente={migrationPendiente}
        rangoDesde={DESDE}
        rangoHasta={HASTA}
        initialNuevo={initialNuevo}
      />
    </DisenoFechasShell>
    </DisenoReunionProvider>
  )
}

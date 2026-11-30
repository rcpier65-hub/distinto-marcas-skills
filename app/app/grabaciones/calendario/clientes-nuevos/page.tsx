import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth/get-user'
import { getCalendarAccess } from '@/lib/calendario/access-server'
import { createServiceClient } from '@/lib/supabase/service'
import { contactoVisible } from '@/lib/reuniones/cliente-nuevo'
import type { AgendaEvento } from '../_components/agenda-calendar'
import { HistorialClientes } from './historial'

export const dynamic = 'force-dynamic'
const TAMANO = 30
type ReunionRow = { id: string; titulo: string; fecha_hora: string; estado: string; duracion_min: number | null; lugar_enlace: string | null; modalidad: string | null; notas: string | null; cliente_nuevo: unknown }

export default async function ClientesNuevosPage({ searchParams }: { searchParams: Promise<{ pagina?: string }> }) {
  await requireUser()
  const acceso = await getCalendarAccess()
  if (!acceso.view) redirect('/inicio')
  const params = await searchParams
  const pagina = Math.max(1, Math.min(10000, Number.parseInt(params.pagina ?? '1', 10) || 1))
  const service = createServiceClient()
  const { data, error, count } = await service.from('marca_reuniones')
    .select('id,titulo,fecha_hora,duracion_min,modalidad,lugar_enlace,notas,estado,cliente_nuevo,created_at', { count: 'exact' })
    .not('cliente_nuevo', 'is', null).order('fecha_hora', { ascending: false }).order('id')
    .range((pagina - 1) * TAMANO, pagina * TAMANO - 1)
  const eventos: AgendaEvento[] = ((data ?? []) as ReunionRow[]).map(r => {
    const fecha = new Date(r.fecha_hora)
    return {
      id: r.id, tipo: 'reunion', titulo: r.titulo, estado: r.estado,
      fecha: fecha.toLocaleDateString('en-CA', { timeZone: 'America/Lima' }),
      hora: fecha.toLocaleTimeString('en-GB', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false }),
      modalidad: r.modalidad === 'presencial' ? 'presencial' : 'virtual',
      ubicacion: r.modalidad === 'presencial' ? r.lugar_enlace : null,
      duracionMin: r.duracion_min, meetLink: r.modalidad !== 'presencial' && typeof r.lugar_enlace === 'string' && /^https:\/\//.test(r.lugar_enlace) ? r.lugar_enlace : null,
      notas: r.notas, clienteNuevo: contactoVisible(r.cliente_nuevo), marcaSlug: null, marcaNombre: null, marcaEmoji: null,
      color: '#7c3aed', videosGrabados: null,
    }
  })
  return <main className="mx-auto w-full max-w-5xl p-4 sm:p-6 space-y-5">
    <Link href="/grabaciones/calendario?tipo=reunion" className="text-sm text-violet-700">← Volver al calendario</Link>
    <header className="space-y-1"><h1 className="text-2xl font-bold">Historial de clientes nuevos</h1>
      <p className="text-sm text-muted-foreground">Contacto, horarios y notas de cada reunión. Las canceladas se conservan aquí.</p></header>
    {error ? <p role="alert" className="rounded-xl border border-amber-200 p-4">No pudimos cargar el historial. Actualiza para volver a intentarlo.</p>
      : <HistorialClientes eventos={eventos} puedeEditar={acceso.manage} />}
    {!error && (count ?? 0) > TAMANO && <nav aria-label="Páginas del historial" className="flex items-center justify-between text-sm">
      {pagina > 1 ? <Link href={`?pagina=${pagina - 1}`}>← Anterior</Link> : <span />}
      <span>Página {pagina} de {Math.ceil((count ?? 0) / TAMANO)}</span>
      {pagina * TAMANO < (count ?? 0) ? <Link href={`?pagina=${pagina + 1}`}>Siguiente →</Link> : <span />}
    </nav>}
  </main>
}

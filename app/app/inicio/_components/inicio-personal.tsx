import { ReunionesRapidas } from './reuniones-rapidas'
import { MisTareasInicio } from './mis-tareas-inicio'
import type { ReunionInicio } from '@/lib/inicio/reuniones'
import type { AgendaInicioItem } from '@/lib/inicio/agenda'
import type { TareaFlotante } from '@/app/tareas/_floating-actions'
import type { PendienteInicio } from '@/lib/hoy/trabajo-de-hoy'

export function InicioPersonal({ nombre, saludo, hoy, memberId, reuniones, agenda, errorAgenda, tareas, errorTareas, anotaciones, verAgenda }: {
  nombre: string; saludo: string; hoy: string; memberId: string | null; reuniones: ReunionInicio[]; agenda: AgendaInicioItem[]
  errorAgenda: string | null; tareas: TareaFlotante[]; errorTareas: string | null; anotaciones: PendienteInicio[]; verAgenda: boolean
}) {
  return <main className="mx-auto w-full max-w-5xl px-4 pb-28 pt-5 sm:px-6 sm:pt-7">
    <header className="mb-5"><p className="mb-1 text-xs font-medium capitalize text-slate-500">{new Date(`${hoy}T12:00:00-05:00`).toLocaleDateString('es-PE', { timeZone: 'America/Lima', weekday: 'long', day: 'numeric', month: 'long' })}</p><h1 className="text-2xl font-bold tracking-tight text-slate-900">{saludo}, <span className="text-violet-600">{nombre}</span></h1></header>
    {verAgenda && <ReunionesRapidas reuniones={reuniones} agendaInicial={agenda} hoyInicial={hoy} errorInicial={errorAgenda} compact />}
    <MisTareasInicio iniciales={tareas} memberId={memberId} errorInicial={errorTareas} anotaciones={anotaciones} />
  </main>
}

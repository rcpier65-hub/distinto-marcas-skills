'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, CalendarDays, Clapperboard, MapPin, Video } from 'lucide-react'
import type { AgendaInicioItem } from '@/lib/inicio/agenda'

export function AgendaLista({ eventos, hoy, error }: { eventos: AgendaInicioItem[]; hoy: string; error?: string | null }) {
  const [todos, setTodos] = useState(false)
  const visibles = todos ? eventos : eventos.slice(0, 8)
  const fechas = [...new Set([hoy, ...visibles.map(e => e.fecha)])]
  return <section aria-label="Reuniones y grabaciones" className="mb-5 overflow-hidden rounded-3xl border border-violet-100 bg-white/80 shadow-sm">
    <header className="flex items-center justify-between gap-2 border-b border-violet-50 px-4 py-3 sm:px-5">
      <h2 className="flex items-center gap-2 text-base font-bold text-slate-900"><CalendarDays size={18} className="text-violet-600" />Tu agenda</h2>
      <Link href="/grabaciones/calendario" className="flex min-h-10 items-center gap-1 text-xs font-semibold text-violet-700">Ver calendario <ArrowUpRight size={14} /></Link>
    </header>
    <p className="px-4 pt-3 text-xs text-slate-500 sm:px-5">Reuniones y grabaciones · Hora de Lima</p>
    {fechas.map(fecha => <div key={fecha}>
      <h3 className={`px-4 pb-1 pt-4 text-sm font-semibold capitalize sm:px-5 ${fecha === hoy ? 'text-violet-700' : 'text-slate-700'}`}>
        {fecha === hoy ? 'Hoy · ' : ''}{new Date(`${fecha}T12:00:00-05:00`).toLocaleDateString('es-PE', { timeZone: 'America/Lima', weekday: 'long', day: 'numeric', month: 'short' })}
      </h3>
      {!visibles.some(e => e.fecha === fecha) && <p className="px-4 py-4 text-sm text-slate-500 sm:px-5">{error ? 'No pudimos comprobar la agenda de hoy. Usa Actualizar reuniones para reintentar.' : 'No tienes reuniones ni grabaciones para hoy.'}</p>}
      <ul className="px-4 sm:px-5">
        {visibles.filter(e => e.fecha === fecha).map(e => <li key={e.id} className="flex items-center gap-3 border-b border-slate-100 py-3 last:border-0">
          <span className="w-1 self-stretch rounded-full" style={{ backgroundColor: e.color || '#8b5cf6' }} aria-hidden />
          <div className={`min-w-0 flex-1 ${e.estado === 'pasado' || e.estado === 'realizado' ? 'text-slate-500' : 'text-slate-900'}`}>
            <Link href={e.href} className="block text-sm font-semibold leading-snug hover:text-violet-700">{e.titulo}</Link>
            <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-500">{e.tipo === 'grabacion' ? <Clapperboard size={13} /> : <Video size={13} />}{e.tipo === 'grabacion' ? 'Grabación' : 'Reunión'} · {e.marca}
              {e.estado === 'en_curso' && <span className="rounded bg-emerald-50 px-1.5 text-emerald-700">En curso</span>}
              {e.estado === 'pasado' && <span>· Horario transcurrido</span>}
              {e.estado === 'realizado' && <span>· Realizada</span>}
            </p>
            {e.ubicacion && <p className="mt-1 line-clamp-1 text-xs text-slate-500">{e.ubicacion}</p>}
            <div className="mt-1.5 flex flex-wrap gap-2">
              {e.meetLink && <a href={e.meetLink} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-violet-50 px-2.5 text-xs font-semibold text-violet-700"><Video size={13} />Entrar a Meet</a>}
              {e.ubicacionHref && <a href={e.ubicacionHref} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-sky-50 px-2.5 text-xs font-semibold text-sky-800"><MapPin size={13} />Ubicación</a>}
              {!e.meetLink && !e.ubicacionHref && <Link href={e.href} className="inline-flex min-h-9 items-center text-xs font-semibold text-violet-700">Ver detalle <ArrowUpRight size={13} /></Link>}
            </div>
          </div>
          <div className="shrink-0 self-start pt-0.5 text-right text-xs tabular-nums text-slate-700"><p className="font-semibold">{e.hora}</p>{e.horaFin && <p className="mt-1 text-slate-400">{e.horaFin}</p>}</div>
        </li>)}
      </ul>
    </div>)}
    {eventos.length > 8 && <button type="button" onClick={() => setTodos(!todos)} className="min-h-11 w-full border-t border-violet-50 text-sm font-semibold text-violet-700">{todos ? 'Mostrar menos' : `Ver ${eventos.length - 8} eventos más`}</button>}
    <div className="h-3" />
  </section>
}

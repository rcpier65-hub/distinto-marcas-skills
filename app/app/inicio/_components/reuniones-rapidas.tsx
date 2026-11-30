'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, CalendarDays, Clock3, MapPin, RefreshCw, Video } from 'lucide-react'
import type { ReunionInicio } from '@/lib/inicio/reuniones'
import type { AgendaInicioItem } from '@/lib/inicio/agenda'
import { AgendaLista } from './agenda-lista'

export function ReunionesRapidas({ reuniones, errorInicial, agendaInicial, hoyInicial = '', compact = false }: { reuniones: ReunionInicio[]; errorInicial?: string | null; agendaInicial?: AgendaInicioItem[]; hoyInicial?: string; compact?: boolean }) {
  const [agenda, setAgenda] = useState(agendaInicial ?? [])
  const [hoy, setHoy] = useState(hoyInicial)
  const [items, setItems] = useState(reuniones)
  const [error, setError] = useState(errorInicial ?? null)
  const [cargando, setCargando] = useState(false)
  const enVuelo = useRef<AbortController | null>(null)
  const actualizar = useCallback(async () => {
    if (enVuelo.current || document.hidden || !navigator.onLine) return
    const controller = new AbortController()
    enVuelo.current = controller
    setCargando(true)
    const timeout = setTimeout(() => controller.abort(), 20000)
    try {
      const r = await fetch('/api/inicio/reuniones', { cache: 'no-store', signal: controller.signal })
      if (!r.ok) throw new Error()
      const data = await r.json()
      if (!Array.isArray(data.reuniones)) throw new Error()
      // Un fallo parcial no borra enlaces ya cargados; se avisa y se puede reintentar.
      if (!data.error) {
        setItems(data.reuniones)
        if (Array.isArray(data.agenda)) setAgenda(data.agenda)
        if (typeof data.hoy === 'string') setHoy(data.hoy)
      }
      setError(data.error ?? null)
    } catch {
      if (enVuelo.current === controller) setError('No pudimos actualizar. Se muestra la última agenda cargada.')
    } finally {
      clearTimeout(timeout)
      if (enVuelo.current === controller) { enVuelo.current = null; setCargando(false) }
    }
  }, [])
  useEffect(() => {
    const timer = setInterval(actualizar, 30000)
    window.addEventListener('focus', actualizar)
    window.addEventListener('online', actualizar)
    document.addEventListener('visibilitychange', actualizar)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', actualizar)
      window.removeEventListener('online', actualizar)
      document.removeEventListener('visibilitychange', actualizar)
      const controller = enVuelo.current
      enVuelo.current = null
      controller?.abort()
    }
  }, [actualizar])

  return <><section aria-label="Tus próximas reuniones" className="mb-6 min-w-0 rounded-3xl border border-violet-200/70 bg-gradient-to-br from-violet-100/80 via-white/70 to-sky-100/60 p-4 shadow-[0_8px_36px_-20px_rgba(109,40,217,0.4)] sm:p-5">
    <div className="mb-3 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 text-violet-950"><CalendarDays size={20} /><h2 className="text-base font-bold">Tus próximas reuniones</h2></div>
      <button type="button" onClick={actualizar} disabled={cargando} aria-label="Actualizar reuniones" className="flex size-11 shrink-0 items-center justify-center rounded-full border border-white bg-white/60 text-violet-700 hover:bg-white focus-visible:outline-2 focus-visible:outline-violet-600"><RefreshCw size={16} className={cargando ? 'animate-spin' : ''} /></button>
    </div>
    {error && <p role="status" className="mb-3 text-xs text-amber-900">{error} <Link href="/grabaciones/calendario?tipo=reunion" className="underline">Ver calendario</Link></p>}
    {items.length ? <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 [scrollbar-width:thin]">
      {items.map(r => <article key={r.id} className={`flex shrink-0 snap-start flex-col rounded-2xl border border-white/90 bg-white/75 shadow-sm backdrop-blur-xl sm:w-[calc(50%-6px)] xl:w-[calc(33.333%-8px)] ${compact ? 'w-[82%] p-3' : 'w-[86%] p-4'}`}>
        <div className={`flex flex-wrap items-center gap-2 text-xs font-semibold ${compact ? 'mb-2' : 'mb-3'}`}>
          <span className="rounded-full bg-violet-100 px-2.5 py-1 capitalize text-violet-800">{r.cuando}</span>
          {r.enCurso && <span className="rounded-full bg-emerald-100 px-2 py-1 text-emerald-800">En curso</span>}
          <span className="inline-flex items-center gap-1 text-slate-600"><Clock3 size={13} />{r.hora}</span>
        </div>
        <h3 className="mb-1 line-clamp-2 text-base font-bold leading-snug text-slate-900" title={r.titulo}>{r.titulo}</h3>
        <p className="mb-3 truncate text-xs text-slate-600">{r.marca}</p>
        {(!compact || r.modalidad === 'presencial') && <p className="mb-3 flex items-start gap-1.5 text-xs text-slate-600">{r.modalidad === 'presencial' ? <MapPin size={14} className="shrink-0" /> : <Video size={14} className="shrink-0" />}<span className="line-clamp-2">{r.modalidad === 'presencial' ? r.ubicacion || 'Ubicación por confirmar' : r.meetLink ? 'Virtual · Google Meet' : 'Consulta los detalles de la reunión'}</span></p>}
        <div className="mt-auto flex items-center gap-2">
          {r.meetLink || r.ubicacionHref ? <>
            <a href={r.meetLink || r.ubicacionHref!} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-violet-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-violet-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-700">{r.meetLink ? <Video size={17} /> : <MapPin size={17} />}{r.meetLink ? 'Entrar a Meet' : 'Ver ubicación'}</a>
            <Link href={r.href} aria-label={`Ver detalles de ${r.titulo}`} className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-violet-100 bg-white/80 text-violet-700"><ArrowUpRight size={18} /></Link>
          </> : <Link href={r.href} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-violet-200 bg-white/80 px-3 py-2 text-sm font-semibold text-violet-800">Ver detalle <ArrowUpRight size={17} /></Link>}
        </div>
      </article>)}
    </div> : <p className="py-2 text-sm text-slate-600">{error ? 'Consulta el calendario o vuelve a actualizar.' : 'No tienes reuniones próximas en los siguientes 30 días.'}</p>}
    <div className="mt-2 flex items-center justify-between gap-2 text-xs"><span className="text-slate-500">Hora de Lima{items.length > 1 ? ' · Desliza para ver más' : ''}</span><Link href="/grabaciones/calendario?tipo=reunion" className="inline-flex min-h-9 items-center gap-1 font-semibold text-violet-700">Ver agenda <ArrowUpRight size={14} /></Link></div>
  </section>{agendaInicial !== undefined && <AgendaLista eventos={agenda} hoy={hoy} error={error} />}</>
}

'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, Check, CheckCircle2, Loader2, Plus, X } from 'lucide-react'
import { completarTarea, crearTarea } from '@/app/tareas/_actions'
import { listarTareasFlotantes, type TareaFlotante } from '@/app/tareas/_floating-actions'
import type { PendienteInicio } from '@/lib/hoy/trabajo-de-hoy'

export function MisTareasInicio({ iniciales, memberId, errorInicial, anotaciones = [] }: {
  iniciales: TareaFlotante[]; memberId: string | null; errorInicial?: string | null; anotaciones?: PendienteInicio[]
}) {
  const [tareas, setTareas] = useState(iniciales)
  const [error, setError] = useState(errorInicial ?? null)
  const [aviso, setAviso] = useState('')
  const [texto, setTexto] = useState('')
  const [errorForm, setErrorForm] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [completando, setCompletando] = useState<string | null>(null)
  const [todos, setTodos] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const busy = useRef(false)
  const revision = useRef(0)
  const fetching = useRef(false)
  const mounted = useRef(true)
  const bodyOverflow = useRef('')
  const focoAnterior = useRef<HTMLElement | null>(null)
  const actualizar = useCallback(async () => {
    if (fetching.current || busy.current || dialog.current?.open || document.hidden || !navigator.onLine) return
    fetching.current = true
    const version = revision.current
    try {
      const data = await listarTareasFlotantes()
      if (mounted.current && version === revision.current) { setTareas(data); setError(null) }
    } catch { if (mounted.current) setError('No pudimos actualizar tus tareas. Conservamos la última lista.') }
    finally { fetching.current = false }
  }, [])
  useEffect(() => {
    mounted.current = true
    const dialogElement = dialog.current
    const timer = setInterval(actualizar, 45000)
    window.addEventListener('focus', actualizar)
    window.addEventListener('online', actualizar)
    document.addEventListener('visibilitychange', actualizar)
    return () => {
      mounted.current = false
      clearInterval(timer)
      window.removeEventListener('focus', actualizar)
      window.removeEventListener('online', actualizar)
      document.removeEventListener('visibilitychange', actualizar)
      if (dialogElement?.open) document.body.style.overflow = bodyOverflow.current
    }
  }, [actualizar])
  function abrir() {
    if (!memberId || dialog.current?.open) return
    focoAnterior.current = document.activeElement as HTMLElement
    setErrorForm('')
    bodyOverflow.current = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.current?.showModal()
    input.current?.focus()
  }
  function cerrar() {
    if (busy.current) return
    dialog.current?.close()
  }
  async function guardar(e: React.FormEvent) {
    e.preventDefault()
    if (!texto.trim() || !memberId || busy.current) return
    busy.current = true; revision.current++; setGuardando(true); setErrorForm('')
    try {
      const r = await crearTarea(texto.trim(), memberId)
      if (!r.ok) { setErrorForm(r.error); return }
      setTareas(prev => [{ id: r.tarea.id, texto: r.tarea.texto, categoria: r.tarea.categoria, estado: 'sin_empezar', en_proceso_desde: null, tiempo_seg: 0 }, ...prev.filter(t => t.id !== r.tarea.id)])
      setTexto(''); setAviso('Tarea guardada. Ya está en tus pendientes y en Tareas.'); setError(null)
      dialog.current?.close()
    } catch { setErrorForm('No pudimos confirmar el guardado. Tu texto sigue aquí; revisa Tareas antes de reintentar.') }
    finally { busy.current = false; revision.current++; setGuardando(false) }
  }
  async function completar(id: string) {
    if (busy.current) return
    busy.current = true; revision.current++; setCompletando(id); setError(null)
    try {
      const r = await completarTarea(id, true)
      if (!r.ok) { setError(r.error ?? 'No pudimos completar la tarea.'); return }
      setTareas(prev => prev.filter(t => t.id !== id)); setAviso('Tarea completada.')
    } catch { setError('No pudimos confirmar el cambio. Actualiza la lista para comprobar el estado.') }
    finally { busy.current = false; revision.current++; setCompletando(null) }
  }
  return <>
    <section aria-label="Mis tareas pendientes" className="overflow-hidden rounded-3xl border border-violet-100 bg-white/80 shadow-sm">
      <header className="flex items-center justify-between gap-2 border-b border-violet-50 px-4 py-3 sm:px-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900"><CheckCircle2 size={18} className="text-violet-600" />Mis tareas pendientes <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs text-violet-700">{tareas.length}</span></h2>
        <button type="button" onClick={abrir} disabled={!memberId} className="flex min-h-10 shrink-0 items-center gap-1 text-xs font-semibold text-violet-700 disabled:opacity-40"><Plus size={16} />Nueva</button>
      </header>
      {error && <p role="alert" className="px-4 py-3 text-sm text-amber-800">{error} <button type="button" onClick={actualizar} className="underline">Actualizar</button></p>}
      <p role="status" className={aviso ? 'px-4 pt-3 text-sm text-emerald-700' : 'sr-only'}>{aviso}</p>
      <ul className="px-4 sm:px-5">{(todos ? tareas : tareas.slice(0, 8)).map(t => <li key={t.id} className="flex items-center gap-2 border-b border-slate-100 py-2 last:border-0">
        <button type="button" aria-label={`Completar ${t.texto}`} disabled={!!completando} onClick={() => completar(t.id)} className="flex size-11 shrink-0 items-center justify-center rounded-xl text-violet-600 hover:bg-violet-50 disabled:opacity-40">{completando === t.id ? <Loader2 size={20} className="animate-spin" /> : <span className="flex size-6 items-center justify-center rounded-full border-2 border-violet-200"><Check size={14} className="opacity-0 hover:opacity-100" /></span>}</button>
        <Link href={`/tareas?tarea=${encodeURIComponent(t.id)}`} className="min-w-0 flex-1 py-1 text-sm font-medium leading-snug text-slate-800 hover:text-violet-700"><span className="block break-words">{t.texto}</span><span className="mt-1 block text-xs font-normal text-slate-500">{t.en_proceso_desde ? 'En curso · ' : ''}{t.categoria}</span></Link>
        <ArrowUpRight size={15} className="shrink-0 text-slate-400" />
      </li>)}</ul>
      {!tareas.length && !error && <p className="px-5 py-5 text-sm text-slate-500">No tienes tareas pendientes. Usa el + para agregar una.</p>}
      {tareas.length > 8 && <button type="button" onClick={() => setTodos(!todos)} className="min-h-11 w-full text-sm font-semibold text-violet-700">{todos ? 'Mostrar menos' : `Ver ${tareas.length - 8} tareas más`}</button>}
      <Link href="/tareas" className="flex min-h-12 items-center justify-center gap-1 border-t border-violet-50 text-sm font-semibold text-violet-700">Ir a Tareas <ArrowUpRight size={15} /></Link>
    </section>
    {anotaciones.length > 0 && <details className="mt-4 rounded-2xl border border-slate-100 bg-white/60 px-4 py-3 text-sm text-slate-600"><summary className="cursor-pointer">Anotaciones anteriores · {anotaciones.length}</summary><p className="mt-3 text-xs">Se conservan tus notas anteriores. Las nuevas tareas se guardan en Tareas.</p><ul className="mt-2 list-disc space-y-2 pl-4">{anotaciones.map(a => <li key={a.id}>{a.titulo}{a.descripcion && <p className="text-xs">{a.descripcion}</p>}</li>)}</ul></details>}
    <button type="button" aria-label="Crear tarea" title="Crear tarea" onClick={abrir} disabled={!memberId} className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-50 flex size-14 items-center justify-center rounded-full border border-white/70 bg-violet-600 text-white shadow-lg shadow-violet-300/40 hover:bg-violet-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-700 disabled:opacity-40"><Plus size={28} /></button>
    <dialog ref={dialog} aria-labelledby="nueva-tarea-title" onCancel={e => { if (busy.current) e.preventDefault() }} onClose={() => { document.body.style.overflow = bodyOverflow.current; focoAnterior.current?.focus() }} onClick={e => { if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) cerrar() } }} className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-auto rounded-3xl border border-violet-100 bg-white p-5 text-slate-900 shadow-2xl backdrop:bg-slate-950/35 backdrop:backdrop-blur-sm">
      <form onSubmit={guardar}>
        <div className="mb-4 flex items-center justify-between gap-2"><h2 id="nueva-tarea-title" className="text-xl font-bold">Nueva tarea</h2><button type="button" aria-label="Cerrar nueva tarea" onClick={cerrar} disabled={guardando} className="flex size-10 items-center justify-center rounded-full bg-slate-50"><X size={20} /></button></div>
        <label htmlFor="nueva-tarea-texto" className="mb-2 block text-sm font-semibold">¿Qué tarea necesitas hacer?</label>
        <textarea ref={input} id="nueva-tarea-texto" autoFocus rows={3} maxLength={600} value={texto} onChange={e => setTexto(e.target.value)} disabled={guardando} placeholder="Ej.: Preparar la propuesta de Manrique" className="w-full resize-none rounded-2xl border border-violet-200 bg-violet-50/40 p-3 text-base outline-none focus:ring-2 focus:ring-violet-400" />
        <p className="mt-2 text-xs text-slate-500">Se asignará a ti y aparecerá directamente en Tareas.</p>
        {errorForm && <p role="alert" className="mt-3 text-sm text-red-700">{errorForm}</p>}
        <div className="mt-5 flex gap-2"><button type="button" disabled={guardando} onClick={cerrar} className="min-h-12 flex-1 rounded-xl border border-slate-200 text-sm font-semibold">Cancelar</button><button type="submit" disabled={!texto.trim() || guardando} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-violet-600 text-sm font-semibold text-white disabled:opacity-40">{guardando ? <><Loader2 size={16} className="animate-spin" />Guardando…</> : 'Guardar tarea'}</button></div>
      </form>
    </dialog>
  </>
}

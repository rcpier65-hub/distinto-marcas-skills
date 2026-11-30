'use client'
import { useState } from 'react'
import type { AgendaEvento } from '../_components/agenda-calendar'
import { EventoModal } from '../_components/evento-modal'

export function HistorialClientes({ eventos, puedeEditar }: { eventos: AgendaEvento[]; puedeEditar: boolean }) {
  const [seleccion, setSeleccion] = useState<AgendaEvento | null>(null)
  if (!eventos.length) return <div className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">Todavía no hay reuniones con clientes nuevos. Puedes prepararlas desde el calendario.</div>
  return <>
    <div className="grid gap-3 sm:grid-cols-2">
      {eventos.map(e => <button key={e.id} type="button" onClick={() => setSeleccion(e)} className="rounded-2xl border bg-card p-4 text-left space-y-2 hover:border-violet-400 focus-visible:outline-violet-600 break-words">
        <div className="flex flex-wrap gap-2 text-xs text-violet-700">
          <span>{e.fecha.split('-').reverse().join('/')} · {e.hora} · Lima</span>
          <span className="capitalize rounded-full bg-violet-50 px-2">{e.estado === 'cancelada' ? 'Cancelada' : e.clienteNuevo?.sincronizacion === 'pendiente' ? 'Invitación pendiente' : e.estado}</span>
        </div>
        <h2 className="font-semibold">{e.titulo}</h2>
        <p className="text-sm">{e.clienteNuevo?.nombre}{e.clienteNuevo?.empresa ? ` · ${e.clienteNuevo.empresa}` : ''}</p>
        <p className="text-sm text-muted-foreground break-all">{e.clienteNuevo?.correo}</p>
        <span className="inline-block text-xs font-medium text-violet-700">Ver detalles →</span>
      </button>)}
    </div>
    {seleccion && <EventoModal e={seleccion} esDirector={puedeEditar} onCerrar={() => setSeleccion(null)} />}
  </>
}

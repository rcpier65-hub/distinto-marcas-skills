import { ArrowRight, RotateCcw, RefreshCw, CheckCircle2 } from 'lucide-react'
import { useState } from 'react'
import { money, modes, type Prices, type Proposal } from '@/lib/web-prices/model'

export const secondary =
  'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-violet-200 bg-white px-3 py-2 text-sm font-medium text-violet-800 hover:bg-violet-50 disabled:opacity-50'
export const primary =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-violet-800 disabled:opacity-50'
export const states: Record<Proposal['status'], string> = {
  preview: 'En revisión',
  applying: 'Publicando',
  applied: 'Publicado y verificado',
  reverted: 'Restaurado',
  reverting: 'Restaurando',
  stale: 'El producto cambió',
  uncertain: 'Resultado por verificar',
  partial: 'Solo algunas variantes cambiaron',
  failed: 'Sin cambios confirmados',
}
function Value({ value }: { value: Prices }) {
  return (
    <div className="tabular-nums">
      {value.sale !== null && <span className="block text-xs text-slate-500">Normal {money(value.regular)}</span>}
      <strong>{money(value.sale ?? value.regular)}</strong>
      {value.sale !== null && <span className="ml-1 text-xs">oferta</span>}
    </div>
  )
}
export function PriceCard({
  entry,
  selection,
  onSelect,
  busy,
  onDecide,
}: {
  entry: Proposal
  selection?: number[]
  onSelect?: (ids: number[]) => void
  busy: boolean
  onDecide?: (action: 'verify' | 'revert') => void
}) {
  const [confirm, setConfirm] = useState(false)
  const changes = entry.changes.filter((c) => !entry.selected || entry.selected.includes(c.id))
  const all = changes.map((c) => c.id)
  const groups = new Map<string, typeof changes>()
  for (const c of changes) {
    const key = JSON.stringify([c.before, c.after])
    groups.set(key, [...(groups.get(key) ?? []), c])
  }
  const preview = !!onSelect,
    undo = entry.status === 'reverted' || confirm
  return (
    <article className="min-w-0 space-y-3 rounded-2xl border border-violet-100 bg-white p-3.5 text-sm shadow-sm">
      <header>
        <div className="flex items-start justify-between gap-2">
          <h4 className="break-words font-semibold">{entry.product_name}</h4>
          <span className="shrink-0 text-xs text-slate-500">#{entry.product_id}</span>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          {modes[entry.mode]} · {preview ? selection?.length + ' de ' : ''}
          {changes.length} {changes.length === 1 ? 'variante' : 'variantes'}
        </p>
        {!preview && (
          <p className="mt-1 text-xs text-slate-500">
            {new Date(entry.updated_at).toLocaleString('es-PE', {
              dateStyle: 'medium',
              timeStyle: 'short',
              timeZone: 'America/Lima',
            })}{' '}
            · {entry.mine ? 'Tú' : 'Cliente JDH'} ·{' '}
            {entry.source === 'pdf' ? 'PDF' : entry.source === 'chat' ? 'Chat' : 'Catálogo'}
          </p>
        )}
      </header>
      {preview && (
        <label className="flex min-h-9 items-center gap-2 font-medium">
          <input
            className="size-4 accent-violet-700"
            type="checkbox"
            disabled={busy}
            checked={selection?.length === all.length}
            onChange={(e) => onSelect(e.target.checked ? all : [])}
          />
          Todas las variantes de la lista
        </label>
      )}
      {[...groups.entries()].map(([key, group]) => {
        const c = group[0]
        return (
          <div key={key} className="rounded-xl bg-slate-50 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex-1">
                <p className="mb-1 text-xs text-slate-500">{confirm ? 'Publicado' : 'Antes'}</p>
                <Value value={undo ? c.after : c.before} />
              </div>
              <ArrowRight size={16} className="text-slate-400" />
              <div className="flex-1 text-violet-800">
                <p className="mb-1 text-xs">
                  {confirm
                    ? 'Restaurar'
                    : undo
                      ? 'Restaurado'
                      : entry.status === 'applied'
                        ? 'Publicado'
                        : 'Propuesto'}
                </p>
                <Value value={undo ? c.before : c.after} />
              </div>
            </div>
            {preview && c.before.sale !== null && entry.mode === 'regular' && (
              <p className="mt-2 text-xs text-amber-800">
                La oferta seguirá visible. Solo cambia el precio normal.
              </p>
            )}
            <details open={preview && selection?.length !== all.length} className="mt-2">
              <summary className="cursor-pointer py-1 text-xs font-medium text-violet-700">
                {preview ? 'Elegir' : 'Ver'} tallas y colores ({group.length})
              </summary>
              <div className="mt-1 max-h-56 overflow-y-auto">
                {group.map((v) => (
                  <label
                    key={v.id}
                    className="flex min-h-9 items-center gap-2 border-t border-slate-200 py-1.5 text-xs"
                  >
                    {preview && selection && (
                      <input
                        className="size-4 accent-violet-700"
                        disabled={busy}
                        type="checkbox"
                        checked={selection.includes(v.id)}
                        onChange={(e) =>
                          onSelect(e.target.checked ? [...selection, v.id] : selection.filter((x) => x !== v.id))
                        }
                      />
                    )}
                    {v.label}
                    {entry.status === 'partial' && (
                      <span className="ml-auto font-medium">
                        {entry.verified?.includes(v.id) ? 'Publicado' : 'Sin cambio'}
                      </span>
                    )}
                  </label>
                ))}
              </div>
            </details>
          </div>
        )
      })}
      {!preview && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={
                'inline-flex items-center gap-1 text-xs font-medium ' +
                (['applied', 'reverted'].includes(entry.status) ? 'text-emerald-700' : 'text-amber-800')
              }
            >
              {entry.status === 'applied' && <CheckCircle2 size={14} />}
              {states[entry.status]}
            </span>
            {['applied', 'partial'].includes(entry.status) && !confirm && (
              <button disabled={busy} className={secondary} onClick={() => setConfirm(true)}>
                <RotateCcw size={15} />
                Revertir
              </button>
            )}
            {['applying', 'reverting', 'partial', 'uncertain'].includes(entry.status) && (
              <button disabled={busy} className={secondary} onClick={() => onDecide?.('verify')}>
                <RefreshCw size={14} />
                Comprobar
              </button>
            )}
          </div>
          {confirm && (
            <div className="space-y-2">
              <p className="text-xs">
                Se restaurarán los precios anteriores de las variantes cambiadas si siguen como se publicaron.
              </p>
              <div className="flex flex-wrap gap-2">
                <button className={secondary} disabled={busy} onClick={() => setConfirm(false)}>
                  Cancelar
                </button>
                <button
                  className={primary}
                  disabled={busy}
                  onClick={() => {
                    setConfirm(false)
                    onDecide?.('revert')
                  }}
                >
                  Confirmar reversión
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </article>
  )
}

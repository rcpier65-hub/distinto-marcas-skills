'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUp,
  Check,
  FileUp,
  History,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react'
import {
  cents,
  interpret,
  modes,
  money,
  normalized,
  type CatalogItem,
  type Draft,
  type Mode,
  type Proposal,
} from '@/lib/web-prices/model'
import { readPricePDF } from '@/lib/web-prices/pdf'
import { JDH_BRAND } from '@/lib/web-images/model'
import { primary, secondary, PriceCard, states } from './preview'

const endpoint = '/api/cliente/mantenimiento'
const field =
  'min-h-11 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-base outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100'
const iconButton =
  'flex size-10 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 disabled:opacity-40'
const empty: Draft = { amount: '', product: 0, line: '', mode: 'regular', source: 'manual', selectVariants: false }
type Access = { enabled: boolean; owner: boolean }
type Step = 'compose' | 'edit' | 'preview' | 'history' | 'other'
async function api<T>(body?: Record<string, unknown>, path = endpoint): Promise<T> {
  const r = await fetch(path, {
    cache: 'no-store',
    ...(body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {}),
  })
  const data = await r.json()
  if (!r.ok) throw Error(data?.error || 'No se pudo consultar JDH.')
  return data
}
function EditRow({
  row,
  items,
  change,
  remove,
}: {
  row: Draft
  items: CatalogItem[]
  change: (patch: Partial<Draft>) => void
  remove: () => void
}) {
  const product = items.find((p) => p.id === row.product)
  return (
    <article className="space-y-2 rounded-2xl border border-violet-100 bg-white p-3 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="break-words text-xs text-slate-500">{row.line || 'Producto de la tienda'}</p>
        <button type="button" className={iconButton} aria-label="Quitar fila" onClick={remove}>
          <Trash2 size={16} />
        </button>
      </div>
      <select
        aria-label="Producto"
        className={field + ' text-sm ' + (!product ? 'border-amber-400' : '')}
        value={row.product}
        onChange={(e) => change({ product: Number(e.target.value) })}
      >
        <option value={0}>Elige el producto de JDH…</option>
        {items.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} · #{p.id}
          </option>
        ))}
      </select>
      {product && (
        <p className="text-xs text-slate-500">
          {cents(product.price) ? 'Desde ' + money(cents(product.price)!) : 'Consultar precio'}{' '}
          {product.onSale ? ' · En oferta' : ''}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="Tipo de precio"
          className={field + ' flex-1 basis-36 text-sm'}
          value={row.mode}
          onChange={(e) => change({ mode: e.target.value as Mode })}
        >
          {Object.entries(modes).map(([key, value]) => (
            <option key={key} value={key}>
              {value}
            </option>
          ))}
        </select>
        {row.mode !== 'clear' && (
          <label className="flex w-32 items-center gap-1 rounded-xl border bg-white px-2 text-sm text-slate-500">
            S/{' '}
            <input
              className="min-h-11 w-full min-w-0 text-base text-slate-950"
              inputMode="decimal"
              aria-label="Nuevo precio en soles"
              placeholder="0.00"
              value={row.amount}
              onChange={(e) => change({ amount: e.target.value })}
            />
          </label>
        )}
      </div>
      {product?.onSale && row.mode === 'regular' && (
        <p className="text-xs text-amber-800">
          El precio normal conserva la oferta. Elige «Precio único» para quitarla.
        </p>
      )}
    </article>
  )
}

export default function Maintenance({
  embedded = false,
  onVisibilityChange,
}: {
  embedded?: boolean
  onVisibilityChange?: () => void
}) {
  const [access, setAccess] = useState<Access | null>(null),
    [open, setOpen] = useState(embedded)
  const [step, setStep] = useState<Step>('compose'),
    [text, setText] = useState(''),
    [search, setSearch] = useState('')
  const [items, setItems] = useState<CatalogItem[]>([]),
    [rows, setRows] = useState<Draft[]>([]),
    [ignored, setIgnored] = useState<string[]>([])
  const [preview, setPreview] = useState<Proposal[]>([]),
    [selection, setSelection] = useState<Record<string, number[]>>({}),
    [approved, setApproved] = useState(false)
  const [history, setHistory] = useState<Proposal[]>([]),
    [loading, setLoading] = useState(''),
    [notice, setNotice] = useState(''),
    [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null),
    scroll = useRef<HTMLDivElement>(null),
    file = useRef<HTMLInputElement>(null),
    flight = useRef(false)
  const run = useCallback(async (work: () => Promise<void>, label = 'Consultando JDH…') => {
    if (flight.current) return
    flight.current = true
    setError('')
    setNotice('')
    setLoading(label)
    try {
      await work()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo conectar. Revisa el historial.')
    } finally {
      flight.current = false
      setLoading('')
    }
  }, [])
  useEffect(() => {
    let active = true
    api<Access>()
      .then((a) => {
        if (active) setAccess(a)
      })
      .catch((e) => {
        if (active && embedded) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [embedded])
  useEffect(() => {
    if (embedded || !access) return
    if (open && !dialog.current?.open) dialog.current?.showModal()
    else if (!open && dialog.current?.open) dialog.current.close()
  }, [open, embedded, access])
  useEffect(() => {
    if (!open || !access || items.length || step !== 'compose') return
    let active = true
    api<CatalogItem[]>(undefined, endpoint + '?view=catalog')
      .then((list) => {
        if (!active) return
        if (list.length) setItems(list)
        else setError('No hay productos disponibles en el catálogo de JDH.')
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [open, access, items.length, step])
  useEffect(() => {
    scroll.current?.scrollTo(0, 0)
  }, [step])
  const busy = !!loading
  const matches = items.filter((p) => normalized(p.name + ' ' + p.id + ' ' + p.sku).includes(normalized(search)))
  const total = preview.reduce((acc, p) => acc + (selection[p.id]?.length ?? 0), 0)
  const reset = () => {
    setText('')
    setRows([])
    setPreview([])
    setIgnored([])
    setSelection({})
    setApproved(false)
    setSearch('')
    setError('')
    setNotice('')
    setStep('compose')
  }
  const edit = (drafts: Draft[]) => {
    setRows(drafts)
    setStep('edit')
    setApproved(false)
  }
  const loadHistory = async () => {
    setHistory(await api<Proposal[]>(undefined, endpoint + '?view=history'))
    setStep('history')
  }
  const read = async (f: File) => {
    const parsed = await readPricePDF(f)
    const result = interpret(parsed.text, items, 'pdf')
    if (result.rows.length > 100) throw Error('Hay más de 100 filas. Divide la lista en documentos más pequeños.')
    if (!result.rows.length)
      throw Error('No encontré precios junto a los productos. Prueba con una fila por producto o pega el texto.')
    setIgnored(result.skipped)
    edit(result.rows)
    setNotice(
      f.name +
        ' · ' +
        result.rows.length +
        ' filas para revisar.' +
        (parsed.empty.length ? ' Páginas sin texto legible (' + parsed.empty.join(', ') + ').' : ''),
    )
  }
  function parse() {
    const result = interpret(text, items, 'chat')
    if (result.rows.length > 100) throw Error('Revisa hasta 100 filas por lista.')
    edit(result.rows)
    setIgnored([])
  }
  async function ai() {
    const r = await api<{ reply: string; suggestions: Draft[] }>({
      action: 'interpret',
      text,
      id: crypto.randomUUID(),
    })
    if (r.suggestions.length) edit(r.suggestions)
    setNotice(r.reply)
  }
  async function prepare() {
    const ids = new Set<number>()
    for (const [i, row] of rows.entries()) {
      if (!row.product || (row.mode !== 'clear' && !cents(row.amount)))
        throw Error('Completa el producto y el importe de la fila ' + (i + 1) + '.')
      if (ids.has(row.product))
        throw Error('Hay un producto repetido en la fila ' + (i + 1) + '. Revisa los precios antes de continuar.')
      ids.add(row.product)
    }
    const next: Proposal[] = [],
      selected: Record<string, number[]> = {},
      unchanged: string[] = []
    for (const [i, row] of rows.entries()) {
      const name = items.find((p) => p.id === row.product)?.name ?? '#' + row.product
      setLoading('Revisando ' + (i + 1) + ' de ' + rows.length + '…')
      try {
        const p = await api<Proposal | null>({
          action: 'preview',
          product: row.product,
          amount: row.mode === 'clear' ? null : cents(row.amount),
          mode: row.mode,
          source: row.source,
        })
        if (!p) {
          unchanged.push(name)
          continue
        }
        selected[p.id] = row.selectVariants ? [] : p.changes.map((v) => v.id)
        next.push(p)
      } catch (e) {
        throw Error(name + ' · ' + (e instanceof Error ? e.message : 'No se pudo consultar.'))
      }
    }
    if (unchanged.length) setNotice('Ya tenían ese precio · ' + unchanged.join(', '))
    if (next.length) {
      setPreview(next)
      setSelection(selected)
      setApproved(false)
      setStep('preview')
    }
  }
  async function apply() {
    if (!approved || !total) return
    setApproved(false)
    const chosen = preview.filter((p) => selection[p.id]?.length)
    let complete = 0
    try {
      for (const p of chosen) {
        setLoading('Publicando ' + (complete + 1) + ' de ' + chosen.length + '…')
        const result = await api<Proposal>({
          action: 'apply',
          id: p.id,
          selection: selection[p.id],
          approved: true,
        })
        if (result.status !== 'applied')
          throw Error(
            p.product_name +
              ' · ' +
              states[result.status] +
              '. Comprueba el historial antes de volver a intentar.',
          )
        complete++
      }
      setNotice(
        'WooCommerce confirmó ' +
          total +
          (total === 1 ? ' precio.' : ' precios.') +
          ' Puedes revertir cada producto desde el historial.',
      )
    } catch (e) {
      setError(
        'Se confirmaron ' +
          complete +
          ' de ' +
          chosen.length +
          ' productos. ' +
          (e instanceof Error ? e.message : 'Revisa el historial.'),
      )
    } finally {
      setItems([])
      setStep('history')
      setPreview([])
      setText('')
      setRows([])
      setHistory([])
      await loadHistory()
    }
  }
  async function decide(id: string, action: 'verify' | 'revert') {
    const result = await api<Proposal>({ action, id, ...(action === 'revert' ? { approved: true } : {}) })
    if (action === 'revert' && result.status !== 'reverted')
      setError('No se pudo confirmar la reversión completa. ' + states[result.status] + '.')
    else setNotice(states[result.status])
    setItems([])
    await loadHistory()
  }
  const panel = (
    <>
      <header className="flex shrink-0 items-center gap-2 border-b border-violet-100 bg-white p-4">
        {step === 'compose' ? (
          <span className="rounded-2xl bg-violet-100 p-2.5 text-violet-700">
            <Sparkles size={20} />
          </span>
        ) : (
          <button
            className={iconButton}
            aria-label="Volver"
            disabled={busy}
            onClick={() => {
              if (step === 'preview') edit(rows)
              else reset()
            }}
          >
            <ArrowLeft size={20} />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold" id="jdh-maintenance">
            {step === 'history'
              ? 'Historial de precios'
              : step === 'preview'
                ? 'Antes de publicar'
                : step === 'edit'
                  ? 'Revisar productos'
                  : step === 'other'
                    ? 'Otro cambio'
                    : 'Mantenimiento web'}
          </h2>
          <p className="text-xs text-slate-500">JDH Outdoor · WooCommerce</p>
        </div>
        {step === 'compose' && (
          <button
            className={iconButton}
            title="Historial de precios"
            aria-label="Historial de precios"
            disabled={busy}
            onClick={() => void run(loadHistory)}
          >
            <History size={19} />
          </button>
        )}
        {step === 'history' && (
          <button
            className={iconButton}
            aria-label="Actualizar historial"
            disabled={busy}
            onClick={() => void run(loadHistory)}
          >
            <RefreshCw size={18} />
          </button>
        )}
        {!embedded && (
          <button className={iconButton} aria-label="Cerrar asistente" onClick={() => setOpen(false)}>
            <X size={20} />
          </button>
        )}
      </header>
      <div
        ref={scroll}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-gradient-to-b from-violet-50/70 via-white to-white p-4"
      >
        {step === 'compose' && (
          <>
            {access?.owner && (
              <label className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-violet-200 bg-white px-3 text-sm">
                Habilitar mantenimiento al cliente
                <input
                  className="size-4 accent-violet-700"
                  type="checkbox"
                  checked={access.enabled}
                  disabled={busy}
                  onChange={(e) => {
                    const enabled = e.target.checked
                    void run(async () => {
                      await api({ brandId: JDH_BRAND, action: 'toggle', enabled }, '/api/cliente/asistente-web')
                      setAccess({ ...access, enabled })
                      onVisibilityChange?.()
                    })
                  }}
                />
              </label>
            )}
            <div className="rounded-2xl rounded-tl-sm border border-violet-100 bg-white p-4 text-sm leading-relaxed shadow-sm">
              <h3 className="mb-1 text-base font-semibold">¿Qué precio cambiamos?</h3>Escribe un producto y su
              nuevo precio en soles por línea o adjunta la lista en PDF. Te mostraré las tallas y colores antes de
              publicar.
            </div>
            <div className="flex flex-wrap gap-2">
              <button className={secondary} disabled={busy || !items.length} onClick={() => file.current?.click()}>
                <FileUp size={16} />
                Subir PDF
              </button>
              <button
                className={secondary}
                disabled={busy}
                onClick={() => {
                  setText('')
                  setStep('other')
                  setError('')
                  setNotice('')
                }}
              >
                Otro cambio
              </button>
            </div>
            <input
              hidden
              ref={file}
              type="file"
              accept=".pdf,application/pdf"
              aria-label="Lista de precios PDF"
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void run(() => read(f), 'Leyendo el PDF en tu dispositivo…')
              }}
            />
            <p className="text-xs leading-relaxed text-slate-500">
              PDF con texto seleccionable, hasta 12 MB. El archivo se lee en tu dispositivo.
            </p>
            <div className="flex items-center justify-between gap-2 pt-2 text-sm font-semibold">
              <span>Catálogo {items.length ? '· ' + items.length : ''}</span>
              <button
                className={iconButton}
                aria-label="Actualizar catálogo"
                disabled={busy}
                onClick={() =>
                  void run(async () => setItems(await api<CatalogItem[]>(undefined, endpoint + '?view=catalog')))
                }
              >
                <RefreshCw size={16} />
              </button>
            </div>
            <label className="flex items-center gap-2 rounded-xl border bg-white px-3 text-slate-500">
              <Search size={17} />
              <input
                type="search"
                className="min-h-11 w-full min-w-0 text-base text-slate-900 outline-none"
                placeholder="Buscar producto o código"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <div className="divide-y divide-slate-100">
              {matches.slice(0, search ? 100 : 5).map((p) => (
                <button
                  key={p.id}
                  disabled={busy}
                  className="flex min-h-14 w-full items-center justify-between gap-3 rounded-lg px-1 py-2 text-left text-sm hover:bg-violet-50"
                  onClick={() => {
                    edit([{ ...empty, product: p.id }])
                    setNotice('')
                    setError('')
                  }}
                >
                  <span>
                    <strong className="block font-medium">{p.name}</strong>
                    <span className="text-xs text-slate-500">
                      #{p.id} {p.onSale ? ' · En oferta' : ''}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-xs text-slate-500">
                    Desde
                    <br />
                    <strong className="text-sm text-violet-700">
                      {cents(p.price) ? money(cents(p.price)!) : 'Consultar'}
                    </strong>
                  </span>
                </button>
              ))}
            </div>
            {!items.length && !error && !busy && (
              <p role="status" className="text-sm text-violet-700">
                Cargando catálogo…
              </p>
            )}
            {items.length > 0 && search && !matches.length && (
              <p className="text-sm text-slate-500">
                No encontré ese producto. Busca una palabra del nombre o su código.
              </p>
            )}
          </>
        )}
        {step === 'other' && (
          <p className="rounded-2xl bg-white p-4 text-sm leading-relaxed">
            Describe lo que necesitas. Distinto lo recibirá en su panel de revisión. Solo los cambios de precios se
            publican directamente desde aquí.
          </p>
        )}
        {step === 'edit' && (
          <>
            <p className="text-sm">
              Verifica cada producto y el tipo de precio. En el siguiente paso podrás elegir tallas y colores.
            </p>
            {notice && <p className="text-xs text-slate-600">{notice}</p>}
            {ignored.length > 0 && (
              <details className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
                <summary className="cursor-pointer">
                  {ignored.length}{' '}
                  {ignored.length === 1 ? 'línea sin precio reconocido' : 'líneas sin precio reconocido'} · Revisar
                </summary>
                <div className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap">{ignored.join('\n')}</div>
              </details>
            )}
            <fieldset disabled={busy} className="min-w-0 space-y-3">
              {rows.map((row, i) => (
                <EditRow
                  key={i}
                  row={row}
                  items={items}
                  change={(patch) => setRows(rows.map((r, j) => (i === j ? { ...r, ...patch } : r)))}
                  remove={() => setRows(rows.filter((_, j) => j !== i))}
                />
              ))}
              <button
                className={secondary}
                disabled={rows.length >= 100}
                onClick={() => setRows([...rows, empty])}
              >
                <Plus size={16} />
                Otro producto
              </button>
            </fieldset>
          </>
        )}
        {step === 'preview' && (
          <>
            <p className="text-sm">
              Solo se publicarán las variantes marcadas. Las que ya tenían ese precio se conservan.
            </p>
            {preview.map((p) => (
              <PriceCard
                key={p.id}
                entry={p}
                selection={selection[p.id]}
                busy={busy}
                onSelect={(ids) => {
                  setSelection({ ...selection, [p.id]: ids })
                  setApproved(false)
                }}
              />
            ))}
          </>
        )}
        {step === 'history' && (
          <>
            {!busy && !history.length && (
              <p className="py-5 text-sm text-slate-500">Aquí verás los precios publicados y sus reversiones.</p>
            )}
            {history.map((p) => (
              <PriceCard
                key={p.id}
                entry={p}
                busy={busy}
                onDecide={(action) =>
                  void run(() => decide(p.id, action), action === 'revert' ? 'Restaurando…' : 'Verificando…')
                }
              />
            ))}
          </>
        )}
      </div>
      <footer className="shrink-0 space-y-2 border-t bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {error && (
          <p role="alert" className="max-h-28 overflow-auto rounded-xl bg-red-50 p-3 text-sm text-red-800">
            {error}
          </p>
        )}
        {notice && step !== 'edit' && (
          <p
            role="status"
            className="max-h-24 overflow-y-auto rounded-xl bg-violet-50 p-3 text-sm text-violet-900"
          >
            {notice}
          </p>
        )}
        {busy && (
          <p role="status" className="flex items-center gap-2 text-sm text-violet-800">
            <RefreshCw size={15} className="animate-spin" />
            {loading}
          </p>
        )}
        {(step === 'compose' || step === 'other') && (
          <>
            <div className="flex items-end gap-2 rounded-2xl border border-violet-200 p-2 shadow-sm focus-within:ring-2 focus-within:ring-violet-200">
              <textarea
                disabled={busy}
                aria-label="Mensaje al asistente"
                rows={2}
                maxLength={1800}
                className="min-w-0 flex-1 resize-none p-1.5 text-base outline-none"
                placeholder={
                  step === 'other' ? 'Describe el cambio para Distinto…' : 'Cambia la chaqueta Misti a S/ 279'
                }
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              {step === 'compose' && (
                <button
                  title="Preparar precios"
                  aria-label="Preparar precios"
                  className="rounded-full bg-violet-700 p-2.5 text-white disabled:opacity-35"
                  disabled={busy || !text.trim() || !items.length}
                  onClick={() => void run(async () => parse())}
                >
                  <ArrowUp size={21} />
                </button>
              )}
            </div>
            {step === 'compose' && text.trim() && (
              <button
                className={secondary + ' w-full'}
                disabled={busy || !items.length}
                onClick={() => void run(ai, 'Interpretando el mensaje…')}
              >
                <Sparkles size={15} />
                Interpretar mensaje con Claude
              </button>
            )}
            {step === 'other' && (
              <button
                className={primary + ' w-full'}
                disabled={busy || text.trim().length < 2}
                onClick={() =>
                  void run(async () => {
                    await api({ action: 'review', id: crypto.randomUUID(), text })
                    reset()
                    setNotice('Guardé tu pedido para que Distinto lo revise.')
                  })
                }
              >
                Enviar a revisión de Distinto
              </button>
            )}
          </>
        )}
        {step === 'edit' && (
          <button
            className={primary + ' w-full'}
            disabled={busy || !rows.length}
            onClick={() => void run(prepare)}
          >
            Ver cambios ({rows.length})
          </button>
        )}
        {step === 'preview' && (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-violet-700"
                disabled={busy || !total}
                checked={approved}
                onChange={(e) => setApproved(e.target.checked)}
              />
              Apruebo los precios y las variantes marcadas
            </label>
            <button
              className={primary + ' w-full'}
              disabled={busy || !approved || !total}
              onClick={() => void run(apply, 'Publicando en JDH…')}
            >
              <Check size={16} />
              Publicar en la tienda ({total})
            </button>
          </>
        )}
        {step === 'history' && (
          <button className={secondary + ' w-full'} disabled={busy} onClick={reset}>
            <Tag size={16} />
            Nuevo cambio
          </button>
        )}
      </footer>
    </>
  )
  if (embedded)
    return (
      <section className="flex h-[min(860px,86dvh)] min-h-[490px] flex-col overflow-hidden rounded-3xl border border-violet-200 text-slate-950">
        {panel}
      </section>
    )
  if (!access) return null
  return (
    <>
      <button
        className="fixed right-4 z-40 flex min-h-12 items-center gap-2 rounded-full bg-violet-700 px-4 text-sm font-semibold text-white shadow-lg"
        style={{ bottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
        aria-label="Abrir asistente web de mantenimiento"
        onClick={() => setOpen(true)}
      >
        <MessageCircle size={19} />
        Asistente web · Precios
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-labelledby="jdh-maintenance"
        className="fixed inset-0 m-0 h-[100dvh] max-h-[100dvh] w-full max-w-none bg-transparent p-0 text-slate-950 backdrop:bg-slate-900/30 sm:left-auto sm:right-3 sm:top-3 sm:h-[calc(100dvh-1.5rem)] sm:max-w-[500px]"
      >
        <div className="flex h-full min-h-0 flex-col overflow-hidden bg-white shadow-2xl sm:rounded-3xl">
          {panel}
        </div>
      </dialog>
    </>
  )
}

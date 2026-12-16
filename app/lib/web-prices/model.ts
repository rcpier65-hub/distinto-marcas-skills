export type CatalogItem = { id: number; name: string; sku: string; price: string; onSale: boolean }
export const modes = {
  regular: 'Precio normal',
  sale: 'Precio de oferta',
  clear: 'Quitar oferta',
  final: 'Precio único, quitar oferta',
}
export type Mode = keyof typeof modes
export type Source = 'pdf' | 'chat' | 'manual'
export type Prices = { regular: number; sale: number | null }
export type Variant = { id: number; label: string; before: Prices }
export type Change = Variant & { after: Prices }
export type Draft = {
  product: number
  mode: Mode
  amount: string
  line: string
  source: Source
  selectVariants: boolean
}
export type Proposal = {
  id: string
  product_id: number
  product_name: string
  source: Source
  mode: Mode
  changes: Change[]
  status:
    | 'preview'
    | 'applying'
    | 'applied'
    | 'partial'
    | 'uncertain'
    | 'stale'
    | 'reverting'
    | 'reverted'
    | 'failed'
  selected: number[] | null
  verified: number[] | null
  updated_at: string
  mine: boolean
}
export const money = (cents: number) => 'S/ ' + (cents / 100).toFixed(2)
export function cents(raw: string) {
  const s = raw.trim().replace(/^(?:s\s*\/\.?|pen)\s*/i, '')
  if (!/^\d{1,6}(?:[.,]\d{1,2})?$/.test(s)) return null
  const [units, decimal = ''] = s.split(/[.,]/)
  const result = Number(units) * 100 + Number(decimal.padEnd(2, '0'))
  return result > 0 ? result : null
}
export class PriceError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}
export function plan(variants: Variant[], mode: Mode, amount: number | null) {
  if (mode !== 'clear' && (!Number.isSafeInteger(amount) || !amount || amount < 1 || amount > 99999999))
    throw new PriceError('Introduce un importe válido en soles.')
  return variants
    .map((v) => {
      const { regular, sale } = v.before
      const after = {
        regular: mode === 'regular' || mode === 'final' ? amount! : regular,
        sale: mode === 'sale' ? amount : mode === 'regular' ? sale : null,
      }
      if (after.sale !== null && after.sale >= after.regular)
        throw new PriceError(
          'La oferta debe ser menor que el precio normal. Para retirar la oferta y fijar el precio usa «Precio único».',
        )
      return { ...v, after }
    })
    .filter((v) => !same(v.before, v.after))
}
export function same(a: Prices, b: Prices) {
  return a.regular === b.regular && a.sale === b.sale
}
export function batchPayload(changes: Change[], undo: boolean) {
  return {
    update: changes.map((c) => {
      const to = undo ? c.before : c.after
      return {
        id: c.id,
        ...(c.before.regular !== c.after.regular ? { regular_price: (to.regular / 100).toFixed(2) } : {}),
        ...(c.before.sale !== c.after.sale
          ? { sale_price: to.sale === null ? '' : (to.sale / 100).toFixed(2) }
          : {}),
      }
    }),
  }
}
// Verify each variant, including its identity, before writing or showing success.
export function classify(changes: Change[], live: Variant[]) {
  const current = new Map(live.map((v) => [v.id, v]))
  const before: number[] = [],
    after: number[] = [],
    conflict: number[] = []
  for (const c of changes) {
    const v = current.get(c.id)
    if (!v || c.label !== v.label) conflict.push(c.id)
    else if (same(c.before, v.before)) before.push(c.id)
    else if (same(c.after, v.before)) after.push(c.id)
    else conflict.push(c.id)
  }
  return { before, after, conflict }
}
export function normalized(s: string) {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}
function matchProduct(name: string, items: CatalogItem[]) {
  const clean = (s: string) =>
    normalized(s)
      .replace(
        /\b(jdh|de|el|la|los|las|un|una|a|en|al|por|para|del|precio|precios|poner|pon|ponle|cambiar|cambia|cambiale|sube|baja|fija|deja|dejalo|quiero|que|actualiza|actualizar|quitar|quita|oferta|promocion|promo|producto|normal|nuevo|nueva|cuesta|cueste|soles|favor|sku|id|s|pen)\b/g,
        ' ',
      )
      .replace(/\s+/g, ' ')
      .trim()
  const key = clean(name)
  if (!key) return 0
  const exact = items.filter((p) => String(p.id) === key || normalized(p.sku) === key || clean(p.name) === key)
  if (exact.length === 1) return exact[0].id
  if (/^\d+$/.test(key)) return 0
  const possible = items.filter((p) => key.split(' ').every((word) => clean(p.name).split(' ').includes(word)))
  return possible.length === 1 ? possible[0].id : 0
}
export function interpret(text: string, items: CatalogItem[], source: Source) {
  const rows: Draft[] = [],
    skipped: string[] = []
  for (const raw of text.split(/[\n;]+/)) {
    const line = raw.trim()
    if (!line) continue
    const lower = normalized(line)
    const mode: Mode = /\b(quita|quitar|elimina|retira|sin)\b.*\b(oferta|promocion|promo)\b/.test(lower)
      ? 'clear'
      : /\b(oferta|promo|promocion)\b/.test(lower)
        ? 'sale'
        : 'regular'
    const explicit = [...line.matchAll(/(?:s\s*\/\.?|\bpen)\s*(\d[\d.,]*)/gi)]
    const trailing = line.match(/(?:^|[\s:=])([0-9][\d.,]*)\s*(?:soles|pen)?[.!]?$/i)
    if (source === 'pdf' && !explicit.length && !trailing && mode !== 'clear') {
      skipped.push(line)
      continue
    }
    const token = explicit[0] ?? trailing
    const number = token?.[1]?.replace(/\.$/, '') ?? ''
    const bad =
      /[%$€]|\busd\b|\bd[oó]lares\b|\bmenos\b|\bdescuento\b|\b(?:sube|baja|aumenta|reduce)\s+en\b/i.test(line) ||
      explicit.length > 1 ||
      /[-−+]\s*(?:s\s*\/\.?\s*|pen\s*)?\d/i.test(line) ||
      /\b(?:antes|desde|ahora|de)\s*\d[\d.,]*\s+(?:a|→|por|ahora)\s/i.test(line)
    const left = token ? line.slice(0, token.index) : line
    const right = token ? line.slice((token.index ?? 0) + token[0].length) : ''
    const name = left + ' ' + right
    const product = bad || (mode === 'clear' && !!token) ? 0 : matchProduct(name, items)
    const ambiguous =
      bad ||
      (!explicit.length && !!matchProduct(line, items)) ||
      !!right.match(/\d/) ||
      (/\d/.test(left) && !product && !/^\s*#\d+\s*$/.test(left))
    rows.push({
      product,
      amount: mode === 'clear' || ambiguous || !cents(number) ? '' : number,
      mode,
      line,
      source,
      selectVariants: /\b(talla|color|solo|excepto|tallas|colores|variante)\b/.test(lower),
    })
  }
  return { rows, skipped }
}

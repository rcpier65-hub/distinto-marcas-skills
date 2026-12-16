import 'server-only'
import { z } from 'zod'
import { SITE } from '@/lib/web-images/model'
import { batchPayload, cents, PriceError, type CatalogItem, type Variant, type Change } from './model'

const id = z.number().int().positive()
const name = z.string().trim().min(1)
const product = z.object({
  id,
  name,
  status: z.literal('publish'),
  type: z.literal('variable'),
  variations: z.array(id),
})
const variant = z.object({
  id,
  parent_id: id,
  status: z.literal('publish'),
  regular_price: z.string(),
  sale_price: z.string(),
  price: z.string(),
  date_on_sale_from_gmt: z.nullable(z.string()),
  date_on_sale_to_gmt: z.nullable(z.string()),
  attributes: z.array(z.object({ name, option: z.string() })),
})
async function request(path: string, data?: ReturnType<typeof batchPayload>) {
  const user = process.env.JDH_WP_USER,
    secret = process.env.JDH_WP_APP_PASSWORD
  if (!user || !secret) throw new PriceError('La conexión de JDH necesita revisión.', 503)
  if (data && !/^products\/\d+\/variations\/batch$/.test(path))
    throw new PriceError('Operación no permitida.', 403)
  const r = await fetch(SITE + '/wp-json/wc/v3/' + path, {
    method: data ? 'POST' : 'GET',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(data ? 60000 : 22000),
    headers: {
      Authorization: 'Basic ' + Buffer.from(user + ':' + secret).toString('base64'),
      'User-Agent': 'curl/8.10.1',
      ...(data ? { 'Content-Type': 'application/json' } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  })
  if (!r.ok) throw new PriceError('WooCommerce no pudo completar la consulta. Revisa la conexión de JDH.', 502)
  return r.json()
}
async function checkCurrency() {
  const setting = await request('settings/general/woocommerce_currency')
  if (setting?.value !== 'PEN') throw new PriceError('La moneda de JDH no se pudo confirmar en soles.', 409)
}
export async function products(): Promise<CatalogItem[]> {
  const list: CatalogItem[] = []
  await checkCurrency()
  for (let page = 1; page <= 10; page++) {
    const rows = z
      .array(
        z.object({
          id,
          name,
          price: z.string(),
          sku: z.string(),
          on_sale: z.boolean(),
          status: z.literal('publish'),
          type: z.literal('variable'),
        }),
      )
      .parse(
        await request(
          'products?per_page=100&orderby=id&order=asc&type=variable&status=publish&page=' +
            page +
            '&_fields=id,name,price,sku,on_sale,status,type',
        ),
      )
    list.push(...rows.map((x) => ({ id: x.id, name: x.name, sku: x.sku, price: x.price, onSale: x.on_sale })))
    if (rows.length < 100) return list.sort((a, b) => a.name.localeCompare(b.name, 'es'))
  }
  throw new PriceError('No se pudo leer el catálogo completo.', 502)
}
export async function readProduct(productId: number) {
  id.parse(productId)
  const path = 'products/' + productId
  const [info, rows] = await Promise.all([
    request(path + '?context=edit&_fields=id,type,name,status,variations'),
    request(
      path +
        '/variations?per_page=100&status=publish&context=edit&_fields=id,parent_id,status,regular_price,sale_price,price,attributes,date_on_sale_from_gmt,date_on_sale_to_gmt',
    ),
    checkCurrency(),
  ])
  const p = product.safeParse(info),
    v = z.array(variant).nonempty().safeParse(rows)
  if (
    !p.success ||
    !v.success ||
    p.data.id !== productId ||
    p.data.variations.length !== v.data.length ||
    new Set(v.data.map((x) => x.id)).size !== v.data.length
  )
    throw new PriceError(
      'No pude comprobar todas las variantes publicadas de este producto. Pide revisión a Distinto.',
      409,
    )
  const variants: Variant[] = v.data.map((x) => {
    const regular = cents(x.regular_price),
      sale = x.sale_price === '' ? null : cents(x.sale_price)
    if (
      x.parent_id !== productId ||
      !p.data.variations.includes(x.id) ||
      !regular ||
      (x.sale_price !== '' && !sale) ||
      x.date_on_sale_from_gmt ||
      x.date_on_sale_to_gmt ||
      (sale !== null && sale >= regular) ||
      cents(x.price) !== (sale ?? regular)
    )
      throw new PriceError(
        'Este producto tiene precios especiales, incompletos o programados. Pide revisión a Distinto.',
        409,
      )
    return {
      id: x.id,
      label: x.attributes.map((a) => a.name + ' ' + (a.option || 'cualquiera')).join(' · ') || '#' + x.id,
      before: { regular, sale },
    }
  })
  return {
    name: p.data.name,
    variants: variants.sort((a, b) => a.label.localeCompare(b.label, 'es', { numeric: true })),
  }
}
export async function writeProduct(productId: number, changes: Change[], undo: boolean) {
  id.parse(productId)
  if (!changes.length || changes.length > 100) throw new PriceError('Revisa la selección de variantes.')
  // A batch can succeed only in part. The caller always verifies the actual prices on a fresh read.
  await request('products/' + productId + '/variations/batch', batchPayload(changes, undo))
}

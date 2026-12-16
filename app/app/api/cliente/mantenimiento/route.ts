import { z } from 'zod'
import { checkOrigin, publicError, WebAssistantError } from '@/lib/web-assistant/server'
import { suggestPrices } from '@/lib/web-prices/assistant'
import { PriceError } from '@/lib/web-prices/model'
import { priceActor, prepare, decidePrice, history, requestReview } from '@/lib/web-prices/server'
import { products } from '@/lib/web-prices/woocommerce'
import { JDH_BRAND } from '@/lib/web-images/model'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const id = z.number().int().positive().max(2147483647)
const input = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('preview'),
      product: id,
      source: z.enum(['pdf', 'manual', 'chat']),
      mode: z.enum(['regular', 'sale', 'clear', 'final']),
      amount: z.number().int().min(1).max(99999999).nullable(),
    })
    .strict(),
  z
    .object({
      action: z.literal('apply'),
      id: z.uuid(),
      approved: z.literal(true),
      selection: z.array(id).min(1).max(100),
    })
    .strict(),
  z.object({ action: z.literal('revert'), id: z.uuid(), approved: z.literal(true) }).strict(),
  z.object({ action: z.literal('verify'), id: z.uuid() }).strict(),
  z
    .object({ action: z.enum(['interpret', 'review']), id: z.uuid(), text: z.string().trim().min(2).max(1800) })
    .strict(),
])
const fail = (e: unknown) => (e instanceof PriceError ? json({ error: e.message }, e.status) : publicError(e))
export async function GET(req: Request) {
  try {
    const a = await priceActor()
    const view = new URL(req.url).searchParams.get('view')
    if (view === 'catalog') return json(await products())
    if (view === 'history') return json(await history(a))
    return json({ enabled: !!a.config.enabled, owner: a.owner })
  } catch (e) {
    return fail(e)
  }
}
export async function POST(req: Request) {
  try {
    checkOrigin(req)
    if (!req.headers.get('content-type')?.startsWith('application/json')) throw new WebAssistantError('invalid')
    const reader = req.body?.getReader()
    if (!reader) throw new WebAssistantError('invalid')
    const chunks: Uint8Array[] = []
    let n = 0
    while (true) {
      const r = await reader.read()
      if (r.done) break
      n += r.value.length
      if (n > 10000) {
        await reader.cancel()
        throw new WebAssistantError('invalid', 413)
      }
      chunks.push(r.value)
    }
    const result = input.safeParse(JSON.parse(Buffer.concat(chunks).toString('utf8')))
    if (!result.success) throw new WebAssistantError('invalid')
    const b = result.data,
      a = await priceActor()
    if (b.action === 'preview') return json(await prepare(a, b.product, b.mode, b.amount, b.source))
    if (b.action === 'review') {
      await requestReview(a, b.id, b.text)
      return json({ ok: true })
    }
    if (b.action === 'interpret') {
      await suggestPrices(a, b.id, b.text, await products())
      const { data } = await a.service
        .from('web_assistant_requests')
        .select('result')
        .eq('id', b.id)
        .eq('user_id', a.userId)
        .eq('brand_id', JDH_BRAND)
        .single()
      if (!data?.result)
        throw new PriceError(
          'La IA no está disponible. Puedes usar el buscador o escribir el producto y su precio en una línea.',
          503,
        )
      return json(data.result)
    }
    if (b.action === 'apply' || b.action === 'revert' || b.action === 'verify')
      return json(await decidePrice(a, b.id, b.action, b.action === 'apply' ? b.selection : undefined))
    throw new WebAssistantError('invalid')
  } catch (e) {
    return fail(e instanceof SyntaxError ? new WebAssistantError('invalid') : e)
  }
}

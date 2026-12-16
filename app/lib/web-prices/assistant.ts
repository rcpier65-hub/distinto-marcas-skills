import { z } from 'zod'
import 'server-only'
import { createHash } from 'node:crypto'
import { type WebActor, checkDB, WebAssistantError } from '@/lib/web-assistant/server'
import { REQUEST_TOKENS, usageFromResponse, type Answer } from '@/lib/web-assistant/model'
import { cents, type CatalogItem, type Draft } from './model'

// Optional language help for typed requests. It cannot take actions or receive PDF files.
const schema = z
  .object({
    reply: z.string().min(1).max(500),
    items: z
      .array(
        z
          .object({ product: z.number().int(), amount: z.string(), mode: z.enum(['regular', 'sale', 'clear']) })
          .strict(),
      )
      .max(15),
  })
  .strict()
export function priceAnswer(
  raw: unknown,
  prompt: string,
  items: CatalogItem[],
): Answer & { suggestions: Draft[] } {
  const result = schema.parse(raw)
  const numbers: string[] = prompt.match(/\d+(?:[.,]\d+)?/g) ?? []
  if (result.items.length && /[%$€]|\busd\b|\bd[oó]lares\b|[-−+]\s*(?:s\s*\/\.?\s*|pen\s*)?\d/i.test(prompt))
    throw Error('invalid_response')
  const suggestions = result.items.map((s) => {
    if (
      !items.some((p) => p.id === s.product) ||
      (s.mode === 'clear'
        ? s.amount !== '' ||
          !/\b(quita|quitar|elimina|retira|sin|desactiva)\b.*\b(oferta|promoci[oó]n|promo)\b/i.test(prompt)
        : !cents(s.amount) || !numbers.includes(s.amount))
    )
      throw Error('invalid_response')
    return { ...s, line: prompt, source: 'chat' as const, selectVariants: true }
  })
  return { reply: result.reply, kind: 'question', changes: [], suggestions }
}

// The existing, isolated JDH service has no tools or store credentials.
// Per-brand reservations and settlement are shared with the client portal.
export async function suggestPrices(a: WebActor, id: string, prompt: string, items: CatalogItem[]) {
  const url = process.env.WEB_IMAGES_AGENT_URL,
    secret = process.env.WEB_IMAGES_AGENT_SECRET
  if (!url || !secret) throw new WebAssistantError('no_key', 503)
  const payload = JSON.stringify({ prompt, targets: items.map(({ id, name }) => ({ id, name })) })
  if (items.length > 100 || Buffer.byteLength(payload) > 12500) throw new WebAssistantError('context_limit')
  const reserved = await a.service.rpc('web_assistant_reserve', {
    p_id: id,
    p_brand: a.brand.id,
    p_user: a.userId,
    p_hash: createHash('sha256')
      .update('jdh-prices:' + prompt)
      .digest('hex'),
    p_prompt: prompt,
    p_model: 'claude-sonnet',
    p_tokens: REQUEST_TOKENS,
    p_revision: a.config.revision,
    p_owner: a.owner,
  })
  checkDB(reserved.error)
  if (!reserved.data.created) return
  let status = 'uncertain',
    result: ReturnType<typeof priceAnswer> | null = null
  let usage: ReturnType<typeof usageFromResponse> | null = null,
    errorCode: string | null = 'unknown_outcome'
  try {
    const r = await fetch(new URL('/prices', url), {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
      body: payload,
      redirect: 'error',
      signal: AbortSignal.timeout(115000),
      cache: 'no-store',
    })
    const data = await r.json()
    if (!r.ok) {
      if ([400, 401, 403, 404, 413, 429].includes(r.status)) {
        status = 'failed'
        usage = { input: 0, cached: 0, output: 0, total: 0 }
      }
      errorCode = data.error === 'usage_limit' ? 'provider_quota' : 'provider_' + r.status
    } else {
      const value = usageFromResponse(data.usage)
      if (value.total > REQUEST_TOKENS) throw Error('usage_limit')
      usage = value
      status = 'failed'
      errorCode = 'invalid_response'
      result = priceAnswer(
        JSON.parse(data.text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')),
        prompt,
        items,
      )
      status = 'ready'
      errorCode = null
    }
  } catch {
    /* Unknown usage retains the reservation and never triggers an automatic retry. */
  }
  const settled = await a.service.rpc('web_assistant_settle', {
    p_id: id,
    p_brand: a.brand.id,
    p_user: a.userId,
    p_status: status,
    p_input: usage?.input ?? null,
    p_cached: usage?.cached ?? null,
    p_output: usage?.output ?? null,
    p_result: result,
    p_provider: null,
    p_error: errorCode,
  })
  checkDB(settled.error)
}

import 'server-only'
import { randomUUID } from 'node:crypto'
import { strategyDB, transaction } from '@/lib/estrategia/db'
import { getClienteActual } from '@/lib/cliente/get-cliente'
import { webActor, WebAssistantError } from '@/lib/web-assistant/server'
import { JDH_BRAND } from '@/lib/web-images/model'
import { classify, plan, PriceError, type Mode, type Source, type Proposal } from './model'
import { readProduct, writeProduct } from './woocommerce'
import type { PoolClient } from 'pg'

export async function priceActor() {
  const actor = await webActor(JDH_BRAND)
  if (actor.brand.slug !== 'jdh-outdoor' || (!actor.owner && (await getClienteActual())?.marcaId !== JDH_BRAND))
    throw new WebAssistantError('forbidden', 403)
  await confirmAccess(actor)
  return actor
}
type Actor = Awaited<ReturnType<typeof webActor>>
async function confirmAccess(a: Actor, db: Pick<PoolClient, 'query'> = strategyDB()) {
  if (a.owner) return
  const r = await db.query(
    `SELECT 1 FROM web_price_grants g
 JOIN marca_clientes c ON c.id=g.link_id AND c.auth_user_id=g.user_id AND c.marca_id=g.brand_id
 JOIN web_assistant_brands b ON b.brand_id=g.brand_id AND b.enabled
 JOIN marcas m ON m.id=g.brand_id AND m.activa
 WHERE g.brand_id=$1 AND g.user_id=$2`,
    [JDH_BRAND, a.userId],
  )
  if (!r.rowCount) throw new WebAssistantError('forbidden', 403)
}
const fields = 'id,product_id,product_name,mode,source,status,changes,selected,verified,updated_at'
export async function history(a: Actor) {
  const { rows } = await strategyDB().query(
    `select ${fields},user_id=$2 as mine from web_price_changes
 where brand_id=$1 and (user_id=$2 or $3) and status not in ('preview','stale') order by updated_at desc limit 80`,
    [JDH_BRAND, a.userId, a.owner],
  )
  return rows as Proposal[]
}
export async function prepare(a: Actor, product: number, mode: Mode, amount: number | null, source: Source) {
  const count = await strategyDB().query(
    "select 1 from web_price_changes where user_id=$1 and created_at>now()-interval '1 hour' offset 149 limit 1",
    [a.userId],
  )
  if (count.rowCount) throw new WebAssistantError('rate_limit', 429)
  const data = await readProduct(product),
    changes = plan(data.variants, mode, amount)
  if (!changes.length) return null
  const { rows } = await strategyDB().query(
    `insert into web_price_changes(id,brand_id,user_id,product_id,product_name,source,mode,changes) values($1,$2,$3,$4,$5,$6,$7,$8) returning ${fields},true as mine`,
    [randomUUID(), JDH_BRAND, a.userId, product, data.name, source, mode, JSON.stringify(changes)],
  )
  return rows[0] as Proposal
}
export async function requestReview(a: Actor, id: string, text: string) {
  await transaction(async (db) => {
    await db.query('select pg_advisory_xact_lock(hashtext($1))', [a.userId])
    if (
      (
        await db.query(
          "select 1 from web_assistant_requests where brand_id=$1 and user_id=$2 and created_at>now()-interval '1 hour' offset 19 limit 1",
          [JDH_BRAND, a.userId],
        )
      ).rowCount
    )
      throw new WebAssistantError('rate_limit', 429)
    const result = {
      kind: 'agency_review',
      reply: 'Recibido en Distinto para revisión. La tienda sigue igual.',
      changes: [],
    }
    await db.query(
      `insert into web_assistant_requests(id,brand_id,user_id,month,payload_hash,prompt,model,base_draft,base_revision,status,reserved_tokens,input_tokens,output_tokens,result,finished_at,decision,decided_at)
 select $1,b.brand_id,$2,web_assistant_month(),md5($3),$3,'maintenance-review',b.draft,b.revision,'ready',1,0,0,$4,now(),'review',now()
 from web_assistant_brands b where b.brand_id=$5 on conflict(id) do nothing`,
      [id, a.userId, text, JSON.stringify(result), JDH_BRAND],
    )
  })
}
export async function decidePrice(
  a: Actor,
  id: string,
  action: 'apply' | 'revert' | 'verify',
  selection?: number[],
) {
  const db = await strategyDB().connect()
  let locked = false
  try {
    locked = (await db.query('select pg_try_advisory_lock(hashtext($1)) ok', ['web-image-site:' + JDH_BRAND]))
      .rows[0].ok
    if (!locked) throw new PriceError('Hay una actualización de JDH en curso. Espera a que termine.', 409)
    const q = await db.query(
      `select ${fields},user_id=$2 as mine,created_at,confirmed_at,reverted_at,undo_requested from web_price_changes where id=$1 and brand_id=$3 and (user_id=$2 or $4)`,
      [id, a.userId, JDH_BRAND, a.owner],
    )
    const r: Proposal = q.rows[0]
    if (!r) throw new WebAssistantError('not_found', 404)
    const undo = action === 'revert'
    if ((undo && r.status === 'reverted') || (action === 'apply' && r.status === 'applied')) return r
    if (
      (action === 'apply' && (!r.mine || r.status !== 'preview')) ||
      (undo && !['applied', 'partial'].includes(r.status)) ||
      (action === 'verify' && !['uncertain', 'applying', 'reverting', 'partial'].includes(r.status))
    )
      throw new WebAssistantError('already_decided', 409)
    const selected = action === 'apply' ? selection : r.selected
    const changes = r.changes.filter((c) => selected?.includes(c.id))
    if (!changes.length || selected?.length !== changes.length)
      throw new PriceError('Selecciona las variantes de la vista previa.')
    const update = async (status: Proposal['status'], verified: number[] | null = null) => {
      const { rows } = await db.query(
        `update web_price_changes set status=$2,verified=$4,updated_at=now(),reverted_at=case when $2='reverted' then now() else reverted_at end where id=$1 returning ${fields},user_id=$3 as mine`,
        [id, status, a.userId, verified],
      )
      return rows[0] as Proposal
    }
    const read = async () => {
      const live = await readProduct(r.product_id)
      if (live.name !== r.product_name)
        throw new PriceError('El producto cambió desde la revisión. Prepara una nueva solicitud.', 409)
      return classify(changes, live.variants)
    }
    const verify = async () => {
      const result = await read()
      if (result.conflict.length) return update('uncertain')
      if (result.after.length === changes.length) return update('applied')
      if (result.before.length === changes.length)
        return update(undo || q.rows[0].undo_requested ? 'reverted' : 'failed')
      return update('partial', result.after)
    }
    if (action === 'verify') return verify()
    if (!undo && Date.now() - Date.parse(q.rows[0].created_at) > 30 * 60 * 1000)
      throw new PriceError('La vista previa venció. Revisa los precios de nuevo.', 409)
    const live = await read()
    if (
      live.conflict.length ||
      (!undo && live.after.length) ||
      (undo && r.status === 'applied' && live.before.length) ||
      (undo && r.status === 'partial' && live.after.some((id) => !r.verified?.includes(id)))
    ) {
      if (!undo) await update('stale')
      throw new PriceError(
        'Los precios o las variantes cambiaron. Vuelve a revisar el producto antes de continuar.',
        409,
      )
    }
    const writing = undo ? changes.filter((c) => live.after.includes(c.id)) : changes
    if (!writing.length) return update('reverted')
    await confirmAccess(a, db)
    await db.query(
      `update web_price_changes set status=$2,selected=$3,confirmed_at=coalesce(confirmed_at,now()),updated_at=now(),undo_requested=$4,decided_by=$5 where id=$1`,
      [id, undo ? 'reverting' : 'applying', selected, undo, a.userId],
    )
    try {
      await writeProduct(r.product_id, writing, undo)
      return await verify()
    } catch {
      // A dropped connection may hide a completed write. Never retry automatically.
      return update('uncertain')
    }
  } finally {
    try {
      if (locked) await db.query('select pg_advisory_unlock(hashtext($1))', ['web-image-site:' + JDH_BRAND])
    } catch {
      db.release(true)
      locked = false
      throw new PriceError('Revisa el historial para confirmar el resultado.', 503)
    }
    db.release()
  }
}

// GET /api/v1/anuncios/metricas?cuenta=<id>&desde=AAAA-MM-DD&hasta=AAAA-MM-DD
// Métricas de Meta por anuncio, día y plataforma, para que OTRO sistema (el de Oral Beauty) las muestre sin conectarse a
// Meta por su cuenta (Pedro, 17-dic-2026: «un desarrollo tipo webhook para que se use Distinto, que ya tiene todo
// conectado»). La autorización de Meta se queda acá: se usa la de la agencia (metaAccessToken) y solo salen números.
// Auth: dst_live_ con alcance owner (o sesión). Solo cuentas que Distinto ya maneja: la de una marca a la que la persona
// tiene acceso, o las del reporte 360 de Oral Beauty.
import { NextResponse } from 'next/server'
import { apiJsonError, requireSessionMember } from '@/lib/api/session-member'
import { metaAccessToken } from '@/lib/meta-mcp/server'
import { createServiceClient } from '@/lib/supabase/service'
import { SEDES } from '@/lib/oral-beauty/modelo360'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const VER = 'v26.0'
const DIA = /^\d{4}-\d{2}-\d{2}$/
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }

type Fila = {
  ad_id: string; dia: string; plataforma: string; gasto: number; impresiones: number; clics: number; conversaciones: number
  anuncio: string | null; campana: string | null; conjunto: string | null; estado: string | null
}

async function graph(url: string, token: string) {
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(25000) })
  const j = await r.json().catch(() => null)
  if (!r.ok || !j || j.error) throw new Error(String(j?.error?.message ?? `Meta respondió ${r.status}`).slice(0, 200))
  return j
}

export async function GET(request: Request) {
  const auth = await requireSessionMember(request)
  if ('response' in auth) return auth.response
  const member = auth.member
  const q = new URL(request.url).searchParams
  const cuenta = String(q.get('cuenta') ?? '').replace(/^act_/, '')
  const desde = String(q.get('desde') ?? ''), hasta = String(q.get('hasta') ?? '')
  if (!/^\d{5,25}$/.test(cuenta)) return apiJsonError('Cuenta inválida', 400)
  if (!DIA.test(desde) || !DIA.test(hasta) || desde > hasta) return apiJsonError('Fechas inválidas', 400)
  if (Date.parse(hasta) - Date.parse(desde) > 120 * 86400000) return apiJsonError('Máximo 120 días por pedido', 400)

  // ¿Distinto maneja esta cuenta y la persona puede verla?
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const service = createServiceClient() as any
  const { data: vinculos } = await service.from('meta_brand_accounts').select('marca_id').eq('ad_account_id', cuenta)
  const marcas = ((vinculos ?? []) as { marca_id: string }[]).map((v) => v.marca_id)
  // Ver métricas exige el módulo Métricas (o dirección) en ambos caminos, no solo el acceso a la marca.
  const puedeVer = member.esDirector || member.puedeMetricas
  const porMarca = puedeVer && marcas.some((m) => member.marcasAcceso === null || member.marcasAcceso.includes(m))
  const por360 = puedeVer && SEDES.some((s) => s.cuenta === cuenta)
  if (!porMarca && !por360) return apiJsonError('Esta cuenta de anuncios no está en Distinto o no tienes acceso', 403)

  try {
    const token = await metaAccessToken()
    const info = await graph(`https://graph.facebook.com/${VER}/act_${cuenta}?fields=name,currency`, token)
    // Estado de cada anuncio (activo, pausado…): lo último que dice Meta.
    const estado = new Map<string, string>()
    let url: string | null = `https://graph.facebook.com/${VER}/act_${cuenta}/ads?${new URLSearchParams({ fields: 'id,effective_status', limit: '500' })}`
    for (let p = 0; url && p < 10; p++) {
      const j = await graph(url, token)
      for (const a of j.data ?? []) estado.set(String(a.id), String(a.effective_status ?? ''))
      const next: unknown = j.paging?.next
      url = typeof next === 'string' && next.startsWith('https://graph.facebook.com/') ? next : null
    }
    const filas: Fila[] = []
    url = `https://graph.facebook.com/${VER}/act_${cuenta}/insights?${new URLSearchParams({
      level: 'ad', time_increment: '1', breakdowns: 'publisher_platform', limit: '500',
      time_range: JSON.stringify({ since: desde, until: hasta }),
      fields: 'ad_id,ad_name,adset_name,campaign_name,spend,impressions,inline_link_clicks,actions',
    })}`
    for (let p = 0; url && p < 30; p++) {
      const j = await graph(url, token)
      for (const f of j.data ?? []) {
        const msj = (f.actions ?? []).find((a: { action_type: string }) => a.action_type === 'onsite_conversion.messaging_conversation_started_7d')
        filas.push({
          ad_id: String(f.ad_id), dia: String(f.date_start), plataforma: String(f.publisher_platform ?? ''),
          gasto: num(f.spend), impresiones: num(f.impressions), clics: num(f.inline_link_clicks), conversaciones: num(msj?.value),
          anuncio: f.ad_name ?? null, campana: f.campaign_name ?? null, conjunto: f.adset_name ?? null,
          estado: estado.get(String(f.ad_id)) ?? null,
        })
      }
      const next: unknown = j.paging?.next
      url = typeof next === 'string' && next.startsWith('https://graph.facebook.com/') ? next : null
    }
    return NextResponse.json(
      { cuenta, nombre: String(info.name ?? ''), moneda: String(info.currency ?? 'USD'), desde, hasta, filas },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch (e) {
    return apiJsonError(`No se pudo traer de Meta: ${e instanceof Error ? e.message : 'error'}`, 502)
  }
}

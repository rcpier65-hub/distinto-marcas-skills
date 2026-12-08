// app/lib/integrations/meta-ads.ts
//
// Meta (Facebook) Ads — solo lectura — para el reporte de TypHouse / Little
// Joe. Cuenta TEAM LITTLE JOE; cuentan TODAS sus campañas menos las de
// "Mil Ideas" (Pedro 02-oct-2026). Requiere en variables de entorno:
//   META_ADS_TOKEN        token de acceso con permiso ads_read
//   META_LITTLEJOE_ACCOUNT  (opcional, por defecto 1206507377876940)
// Si no hay META_ADS_TOKEN usa el token central de la agencia (Configuración →
// Meta, el mismo de Publicidad y Reportes de redes). Si tampoco hay, devuelve
// null y el reporte pide cargar esos datos a mano.

import 'server-only'
import { metaAccessToken } from '@/lib/meta-mcp/server'
import { isMilIdeas } from '@/lib/ads/brand-scope'

const VERSION = 'v26.0'
const CUENTA_DEF = '1206507377876940'
const ACCION_WPP = 'onsite_conversion.messaging_conversation_started_7d'

export type ResumenMeta = {
  gastoUsd: number
  gastoWhatsAppUsd: number   // gasto de las campañas que generan conversaciones
  leads: number              // conversaciones de WhatsApp iniciadas
  topAnuncios: { nombre: string; conversaciones: number; costoUsd: number }[]
}

/** Token de Meta: el de la variable de entorno o, si falta, el central. */
async function tokenMeta(): Promise<string | null> {
  if (process.env.META_ADS_TOKEN) return process.env.META_ADS_TOKEN
  try { return await metaAccessToken() } catch { return null }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function insights(nivel: 'campaign' | 'ad', mes: string, token: string): Promise<any[]> {
  const [y, m] = mes.split('-').map(Number)
  const until = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
  const cuenta = process.env.META_LITTLEJOE_ACCOUNT || CUENTA_DEF
  const params = new URLSearchParams({
    level: nivel,
    fields: nivel === 'ad' ? 'ad_name,campaign_name,spend,actions' : 'campaign_name,spend,actions',
    time_range: JSON.stringify({ since: `${mes}-01`, until }),
    limit: '500',
  })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const filas: any[] = []
  let url: string | null = `https://graph.facebook.com/${VERSION}/act_${cuenta}/insights?${params}`
  for (let i = 0; i < 20 && url; i++) {
    const r: Response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(30000) })
    const j = await r.json()
    if (!r.ok) throw new Error(`Meta Ads: ${j?.error?.message ?? r.status}`)
    filas.push(...(j.data ?? []))
    url = j.paging?.next ?? null
  }
  if(url) throw new Error('Meta no entregó todas las campañas. Se conserva la lectura anterior.');
  return filas
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function conversaciones(f: any): number {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return Number((f.actions ?? []).find((a: any) => a.action_type === ACCION_WPP)?.value ?? 0)
}

/* Qué campañas cuentan para cada marca (misma cuenta TEAM LITTLE JOE). Pedro
   20-nov-2026: «C1 | INTERACCIÓN» es Little Joe; las de Mil Ideas son de Mil Ideas. */
export type FiltroCampana = (nombre: string) => boolean
export const SOLO_LITTLE_JOE: FiltroCampana = (n) => !isMilIdeas(n)
export const SOLO_MIL_IDEAS: FiltroCampana = (n) => isMilIdeas(n)

export async function resumenMesMeta(mes: string, filtro: FiltroCampana = SOLO_LITTLE_JOE): Promise<ResumenMeta | null> {
  const token = await tokenMeta()
  if (!token) return null
  const campanas = (await insights('campaign', mes, token)).filter((c) => filtro(String(c.campaign_name ?? '')))
  const res: ResumenMeta = { gastoUsd: 0, gastoWhatsAppUsd: 0, leads: 0, topAnuncios: [] }
  for (const c of campanas) {
    const gasto = Number(c.spend ?? 0)
    const conv = conversaciones(c)
    res.gastoUsd += gasto
    res.leads += conv
    if (conv > 0) res.gastoWhatsAppUsd += gasto
  }
  const anuncios = (await insights('ad', mes, token)).filter((a) => filtro(String(a.campaign_name ?? '')))
  res.topAnuncios = anuncios
    .map((a) => ({ nombre: String(a.ad_name ?? 'Anuncio'), conversaciones: conversaciones(a), gasto: Number(a.spend ?? 0) }))
    .filter((a) => a.conversaciones > 0)
    .sort((a, b) => b.conversaciones - a.conversaciones).slice(0, 3)
    .map((a) => ({ nombre: a.nombre, conversaciones: a.conversaciones, costoUsd: Math.round((a.gasto / a.conversaciones) * 100) / 100 }))
  res.gastoUsd = Math.round(res.gastoUsd * 100) / 100
  res.gastoWhatsAppUsd = Math.round(res.gastoWhatsAppUsd * 100) / 100
  return res
}

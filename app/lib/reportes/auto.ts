// app/lib/reportes/auto.ts
//
// Genera (o refresca) un mes del reporte DIRECTO de TypHouse / Little Joe con
// los datos automáticos (Shopify + Facebook Ads + tipo de cambio SUNAT),
// CONSERVANDO lo que ya cargó el cliente, la meta y lo cargado a mano.
// Lo usan la rutina mensual (cron) y el botón "Actualizar datos".

import 'server-only'
import { leerMesesDb } from './db'
import { updateReport } from './update'
import { DATA_MENSUAL, type MesRaw } from './typhouse'
import { resumenMesShopify, shopifyConfigurado } from '@/lib/integrations/shopify'
import { resumenMesMeta, SOLO_LITTLE_JOE, SOLO_MIL_IDEAS, type FiltroCampana } from '@/lib/integrations/meta-ads'
import { tipoCambioSunatMes } from '@/lib/integrations/tipo-cambio'

export const SLUG_REPORTE_DIRECTO = 'little-joe'

/* Marcas con reporte automático. Little Joe y Mil Ideas comparten la cuenta de
   Facebook Ads; se separan por campaña. Mil Ideas no tiene Shopify. */
export const REPORTES_DIRECTOS: Record<string, { shopify: boolean; campanas: FiltroCampana }> = {
  'little-joe': { shopify: true, campanas: SOLO_LITTLE_JOE },
  'mil-ideas': { shopify: false, campanas: SOLO_MIL_IDEAS },
}
const SIN_SHOPIFY = { pedidos: 0, ingreso: 0, nuevos: 0, recurrentes: 0, productos: [] as { nombre: string; unidades: number; soles: number }[], topProductos: [] as { nombre: string; unidades: number; soles: number }[] }

export async function mesExistente(slug: string, mes: string): Promise<MesRaw | null> {
  const db = await leerMesesDb()
  return db[slug]?.find((m) => m.mes === mes) ?? (slug === 'little-joe' ? DATA_MENSUAL.find((m) => m.mes === mes) ?? null : null)
}

export async function generarMesDirecto(slug: string, mes: string, opts: { publicar?: boolean } = {}): Promise<{ raw: MesRaw; avisos: string[] }> {
  const avisos: string[] = []
  const prev = await mesExistente(slug, mes)
  const x = prev?.extra ?? {}

  const conf = REPORTES_DIRECTOS[slug]
  if (!conf) throw new Error('Marca sin reporte automático configurado')
  if (conf.shopify && !shopifyConfigurado()) throw new Error('Shopify no está configurado')
  const [shop, meta, tc] = await Promise.all([
    conf.shopify ? resumenMesShopify(mes) : Promise.resolve(SIN_SHOPIFY),
    resumenMesMeta(mes, conf.campanas).catch((e) => { avisos.push(String(e?.message ?? e)); return null }),
    tipoCambioSunatMes(mes),
  ])
  if (!meta && x.fuenteMeta !== 'manual') avisos.push('Meta no respondió. Se conserva la última lectura disponible.')
  if (!tc) avisos.push('No se pudo leer el tipo de cambio de SUNAT; se usó el anterior.')

  const raw = await updateReport(slug,mes,latest=>{
  const x = latest?.extra ?? prev?.extra ?? {};
  const cliente = x.cliente ?? null
  const usarMetaPrevio = !meta && (x.fuenteMeta === 'manual' || x.fuenteMeta === 'auto')
  const raw: MesRaw = {
    mes,
    leads: meta?.leads ?? (usarMetaPrevio ? latest?.leads ?? 0 : 0),
    ventasShopify: shop.pedidos,
    ingresoShopify: shop.ingreso,
    ventasTotales: cliente?.pedidos ?? shop.pedidos,
    ingresoDirecto: cliente?.soles ?? shop.ingreso,
    ventasOmnicanal: x.reporteCliente?.total?.soles ?? cliente?.soles ?? shop.ingreso,
    gastoAdsUsd: meta?.gastoUsd ?? (usarMetaPrevio ? latest?.gastoAdsUsd ?? 0 : 0),
    tipoCambio: tc ?? latest?.tipoCambio ?? 3.45,
    igv: 0.18,
    extra: {
      ...x,
      formato: 'directo',
      reporteVersion:1,
      fuenteShopify:'auto',
      fuenteTipoCambio:tc?'auto':'anterior',
      avisosAutomaticos:avisos,
      sinWeb: !conf.shopify,
      gastoWhatsAppUsd: meta?.gastoWhatsAppUsd ?? (usarMetaPrevio ? x.gastoWhatsAppUsd ?? null : null),
      nuevos: shop.nuevos,
      recurrentes: shop.recurrentes,
      topProductos: shop.topProductos,
      productosShopify: shop.productos,
      topAnuncios: meta?.topAnuncios ?? (usarMetaPrevio ? x.topAnuncios ?? [] : []),
      fuenteMeta: meta ? 'auto' : usarMetaPrevio ? x.fuenteMeta : 'pendiente',
      publicado: opts.publicar ? true : !!x.publicado,
      cliente,
      actualizadoAt: new Date().toISOString(),
    },
  }
  return raw;
  });
  return { raw, avisos }
}

/** Aplica las ventas totales que pone el cliente y recalcula. */
export async function aplicarVentasCliente(slug: string, mes: string, pedidos: number | null, soles: number): Promise<MesRaw> {
  return updateReport(slug, mes, prev => {
    if (!prev || prev.extra?.formato !== 'directo') throw new Error('Ese mes todavía no está preparado')
    return {
      ...prev,
      ventasTotales: pedidos ?? prev.ventasShopify,
      ingresoDirecto: soles,
      ventasOmnicanal: prev.extra.reporteCliente?.total?.soles ?? soles,
      extra: {
        ...prev.extra,
        cliente: { pedidos, soles, at: new Date().toISOString() },
        ...(prev.extra.reporteCliente ? { reporteCliente: { ...prev.extra.reporteCliente, direct: { pedidos, soles } } } : {}),
      },
    }
  })
}

/* ══════════ Mes en curso en tiempo real (Pedro 20-nov-2026) ══════════
   "Siempre debe estar en tiempo real": el mes actual se regenera solo
   (cron cada 30 min + al abrir Reportes si tiene más de 10 min). Nunca se
   publica al cliente: eso sigue siendo el día 2 del mes siguiente. */
export function mesEnCursoLima(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' }).slice(0, 7)
}

const enVuelo = new Map<string, Promise<unknown>>()

/** Regenera el mes en curso si sus datos tienen más de `maxEdadMs`. No lanza. */
/** Refresca el mes en curso de todas las marcas con reporte automático. */
export async function refrescarTodosEnCurso(maxEdadMs = 10 * 60_000) {
  const slugs = Object.keys(REPORTES_DIRECTOS)
  const r = await Promise.all(slugs.map((s) => refrescarMesEnCurso(s, maxEdadMs)))
  return Object.fromEntries(slugs.map((s, i) => [s, r[i]]))
}

export async function refrescarMesEnCurso(slug = SLUG_REPORTE_DIRECTO, maxEdadMs = 10 * 60_000): Promise<{ refrescado: boolean; avisos: string[]; error?: string }> {
  const mes = mesEnCursoLima()
  const prev = await mesExistente(slug, mes).catch(() => null)
  const at = prev?.extra?.actualizadoAt ? Date.parse(prev.extra.actualizadoAt) : 0
  if (at && Date.now() - at < maxEdadMs) return { refrescado: false, avisos: [] }
  const clave = `${slug}:${mes}`
  /* Dos pestañas abiertas a la vez no disparan dos consultas a Shopify/Meta. */
  const tarea = enVuelo.get(clave) ?? generarMesDirecto(slug, mes).finally(() => enVuelo.delete(clave))
  enVuelo.set(clave, tarea)
  try {
    const r = (await tarea) as { avisos: string[] }
    return { refrescado: true, avisos: r.avisos }
  } catch (e) {
    return { refrescado: false, avisos: [], error: e instanceof Error ? e.message : String(e) }
  }
}

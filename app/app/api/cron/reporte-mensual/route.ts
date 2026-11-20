// app/app/api/cron/reporte-mensual/route.ts
//
// Rutina mensual del reporte de TypHouse / Little Joe (Pedro 02-oct-2026):
//   Día 1 (7 am Lima): trae Shopify + Facebook Ads + tipo de cambio del mes
//     anterior, deja el mes listo y le avisa al cliente que ponga sus ventas.
//   Día 2 (7 am Lima): refresca los datos y PUBLICA el reporte en su portal
//     (con lo que haya; si el cliente aún no puso sus ventas, se completa
//     solo cuando las ponga).
// Auth: Vercel cron manda Authorization: Bearer <CRON_SECRET>.

import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'
import { enviarPushAClientesDeMarca, enviarPushAMiembros } from '@/lib/push/send'
import { generarMesDirecto, refrescarTodosEnCurso, REPORTES_DIRECTOS, SLUG_REPORTE_DIRECTO } from '@/lib/reportes/auto'
import { labelMes } from '@/lib/reportes/typhouse'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(request: Request) {
  if (request.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  }
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' })
  const [y, m, d] = hoy.split('-').map(Number)
  const url = new URL(request.url)
  /* ?encurso=1 (cada 30 min): refresca el mes actual, sin publicar ni avisar. */
  if (url.searchParams.get('encurso') === '1') {
    const r = await refrescarTodosEnCurso(60_000)
    const error = Object.values(r).some((x) => x.error)
    return NextResponse.json({ ok: !error, encurso: true, marcas: r }, { status: error ? 500 : 200 })
  }
  const dia = Number(url.searchParams.get('dia') ?? d)
  if (dia !== 1 && dia !== 2) return NextResponse.json({ ok: true, omitido: 'solo corre el 1 y el 2 de cada mes' })
  const mes = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const service = createServiceClient() as any
  /* Todas las marcas con reporte automático (Little Joe y Mil Ideas, 20-nov-2026). */
  const resultados: Record<string, unknown> = {}
  let fallo = false
  for (const slug of Object.keys(REPORTES_DIRECTOS)) {
    const { data: marca } = await service.from('marcas').select('id, nombre').eq('slug', slug).maybeSingle()
    const nombreMarca = slug === SLUG_REPORTE_DIRECTO ? 'TypHouse' : (marca?.nombre ?? slug)
    try {
      const { raw, avisos } = await generarMesDirecto(slug, mes, { publicar: dia === 2 })
      const nombreMes = labelMes(mes)
      if (dia === 1) {
        await enviarPushAClientesDeMarca(marca?.id ?? null, {
          title: `📊 Tu reporte de ${nombreMes} está casi listo`,
          body: 'Solo falta que pongas tus ventas totales del mes (pedidos y soles).',
          url: '/cliente?reporte=1',
          tag: `reporte-${mes}`,
        })
      } else {
        await enviarPushAClientesDeMarca(marca?.id ?? null, {
          title: `📊 Tu reporte de ${nombreMes} ya está publicado`,
          body: raw.extra?.cliente ? 'Entra a tu portal para verlo.' : 'Entra a tu portal: pon tus ventas totales y se completa solo.',
          url: '/cliente?reporte=1',
          tag: `reporte-${mes}`,
        })
      }
      if (avisos.length) {
        await enviarPushAMiembros(['pedro'], { title: `⚠️ Reporte ${nombreMarca} ${nombreMes}`, body: avisos.join(' · ').slice(0, 180), url: '/reportes', tag: `reporte-aviso-${slug}-${mes}` })
      }
      resultados[slug] = { ok: true, avisos }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      fallo = true
      resultados[slug] = { ok: false, error: msg }
      await enviarPushAMiembros(['pedro'], { title: `❌ Falló el reporte mensual de ${nombreMarca}`, body: msg.slice(0, 180), url: '/reportes', tag: `reporte-error-${slug}-${mes}` })
    }
  }
  return NextResponse.json({ ok: !fallo, mes, dia, marcas: resultados }, { status: fallo ? 500 : 200 })
}

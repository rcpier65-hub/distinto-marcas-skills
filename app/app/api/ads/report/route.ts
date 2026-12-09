import { z } from "zod";
import { adsActor, manager } from "@/lib/ads/server";
import {
  brandAccess,
  body,
  failure,
  StrategyError,
} from "@/lib/estrategia/access";
import { getReporteBySlug } from "@/lib/reportes/registry";
import {
  generarMesDirecto,
  REPORTES_DIRECTOS,
  mesExistente,
} from "@/lib/reportes/auto";
import {
  clientSalesSchema,
  withClientSales,
} from "@/lib/reportes/client-sales";
import { updateReport } from "@/lib/reportes/update";
import { todayLima } from "@/lib/estrategia/model";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const month = z
  .string()
  .regex(/^20\d\d-(0[1-9]|1[0-2])$/)
  .refine(
    (m) => m <= todayLima().slice(0, 7),
    "Elige un mes actual o anterior",
  );
const query = z.object({ marca: z.string().min(1).max(100), mes: month });
export async function GET(req: Request) {
  try {
    const a = await adsActor(req),
      q = query.parse(Object.fromEntries(new URL(req.url).searchParams));
    const b = await brandAccess(a, q.marca),
      report = await getReporteBySlug(b.slug, b.nombre);
    return Response.json(
      { report, canEdit: a.manager, automatic: !!REPORTES_DIRECTOS[b.slug] },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return failure(e);
  }
}
const input = z.discriminatedUnion("action", [
  query.extend({
    action: z.literal("refresh"),
    force: z.boolean().default(false),
  }),
  query.extend({
    action: z.literal("sales"),
    sales: clientSalesSchema,
    expectedAt: z.string().nullable(),
  }),
]);
const inFlight = new Map<string, Promise<unknown>>();
export async function POST(req: Request) {
  try {
    const a = await adsActor(req),
      d = input.parse(await body(req));
    await brandAccess(a, d.marca);
    if (!REPORTES_DIRECTOS[d.marca])
      throw new StrategyError(
        "Esta marca no tiene un reporte de ventas automático conectado.",
        409,
      );
    if (d.action === "sales") {
      manager(a);
      const raw = await updateReport(d.marca, d.mes, (prev) => {
        if (!prev)
          throw new StrategyError(
            "Espera a que termine de cargar el mes.",
            409,
          );
        if ((prev.extra?.cliente?.at ?? null) !== d.expectedAt)
          throw new StrategyError(
            "Las cifras del cliente cambiaron. Actualiza antes de volver a guardar.",
            409,
          );
        if (
          d.sales.direct.soles < prev.ingresoShopify ||
          (d.sales.direct.pedidos != null &&
            d.sales.direct.pedidos < prev.ventasShopify)
        )
          throw new StrategyError(
            "Las ventas directas deben incluir las ventas web de Shopify.",
            422,
          );
        return withClientSales(prev, d.sales, new Date().toISOString());
      });
      return Response.json({ ok: true, raw });
    }
    const prev = await mesExistente(d.marca, d.mes),
      age = Date.now() - Date.parse(prev?.extra?.actualizadoAt ?? "");
    if (prev?.extra?.reporteVersion === 1 && (!REPORTES_DIRECTOS[d.marca].shopify || prev.extra.productosShopify != null) && age < (d.force ? 30000 : 600000))
      return Response.json({ ok: true, raw: prev, avisos: [] });
    const key = `${d.marca}:${d.mes}`;
    let task = inFlight.get(key);
    if (!task) {
      task = generarMesDirecto(d.marca, d.mes).finally(() =>
        inFlight.delete(key),
      );
      inFlight.set(key, task);
    }
    return Response.json(
      { ok: true, ...((await task) as object) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return failure(e);
  }
}

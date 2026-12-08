import { z } from "zod";
import type { MesRaw } from "./typhouse";
const sales = z
  .object({
    soles: z.number().finite().min(0).max(1e10),
    pedidos: z.number().int().min(0).max(1e8).nullable(),
  })
  .strict();
export const clientSalesSchema = z
  .object({
    direct: sales,
    marketplaces: sales.nullable(),
    total: sales.nullable(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const rows = [v.direct, v.marketplaces, v.total].filter((x) => x !== null);
    for (let i = 1; i < rows.length; i++)
      if (
        rows[i].soles < rows[i - 1].soles ||
        (rows[i].pedidos != null &&
          rows[i - 1].pedidos != null &&
          rows[i].pedidos! < rows[i - 1].pedidos!)
      )
        ctx.addIssue({
          code: "custom",
          message:
            "Los totales acumulados no pueden ser menores que el nivel anterior.",
        });
  });
export type ClientSales = z.infer<typeof clientSalesSchema>;
export function reportedSales(raw: MesRaw): ClientSales | null {
  if (raw.extra?.reporteCliente)
    return {
      ...raw.extra.reporteCliente,
      direct: raw.extra.cliente
        ? { soles: raw.extra.cliente.soles, pedidos: raw.extra.cliente.pedidos }
        : raw.extra.reporteCliente.direct,
    };
  const c = raw.extra?.cliente;
  if (!c) return null;
  return {
    direct: { soles: c.soles, pedidos: c.pedidos },
    marketplaces: null,
    total: null,
  };
}
export function withClientSales(
  raw: MesRaw,
  sales: ClientSales,
  at: string,
): MesRaw {
  const v = clientSalesSchema.parse(sales);
  return {
    ...raw,
    ventasTotales: v.direct.pedidos ?? raw.ventasShopify,
    ingresoDirecto: v.direct.soles,
    ventasOmnicanal: v.total?.soles ?? v.direct.soles,
    extra: {
      ...raw.extra,
      cliente: { ...v.direct, at },
      reporteCliente: v,
      canalesAt: at,
      canales: [
        ...(v.marketplaces
          ? [
              {
                etiqueta: "Con Falabella, Mercado Libre y Rappi",
                ...v.marketplaces,
              },
            ]
          : []),
        ...(v.total
          ? [{ etiqueta: "Total con todos los canales", ...v.total }]
          : []),
      ],
    },
  };
}

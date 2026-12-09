import { computeDirecto, type MesDirecto } from "./directo";
import type { MesRaw } from "./typhouse";

export const REPORT_METRICS = {
  sales: { label: "Ventas directas", unit: "money", help: "Ventas directas informadas por el cliente; incluyen Shopify." },
  orders: { label: "Pedidos directos", unit: "number", help: "Pedidos directos informados por el cliente." },
  roas: { label: "ROAS comercial", unit: "ratio", help: "Ventas directas ÷ inversión Meta en soles con IGV. No es el ROAS atribuido por Meta." },
  cac: { label: "CAC estimado", unit: "money", help: "Marketing total (Ads + gestión con IGV) ÷ pedidos directos. Conserva la fórmula anterior; es un costo por pedido, no por cliente único nuevo." },
  cpa: { label: "Costo por venta", unit: "money", help: "Inversión Meta en soles con IGV ÷ pedidos directos." },
  ticket: { label: "Ticket promedio", unit: "money", help: "Ventas directas ÷ pedidos directos." },
  conversion: { label: "Conversión WhatsApp", unit: "percent", help: "Pedidos WhatsApp ÷ conversaciones de anuncios. Comparación comercial del mes, no atribución individual." },
  messages: { label: "Conversaciones", unit: "number", help: "Conversaciones de anuncios atribuidas por Meta a las campañas de la marca." },
  cpm: { label: "Costo por mensaje", unit: "money", help: "Inversión de campañas con conversaciones, en soles con IGV ÷ conversaciones." },
  spend: { label: "Inversión Meta · S/", unit: "money", help: "Inversión Meta en USD × tipo de cambio del mes × (1 + IGV)." },
  spendUsd: { label: "Inversión Meta · USD", unit: "usd", help: "Gasto informado por Meta, sin convertir ni sumar gestión." },
  marketing: { label: "Marketing total", unit: "money", help: "Inversión Meta en soles con IGV + gestión mensual con IGV." },
  web: { label: "Ventas Shopify", unit: "money", help: "Todos los pedidos pagados de la tienda en el mes. Ya incluidos en la venta directa." },
  webOrders: { label: "Pedidos Shopify", unit: "number", help: "Pedidos web pagados, sin cancelados ni pruebas." },
  whatsapp: { label: "Ventas WhatsApp", unit: "money", help: "Venta directa informada por el cliente menos Shopify." },
  whatsappOrders: { label: "Pedidos WhatsApp", unit: "number", help: "Pedidos directos menos pedidos web." },
} as const;
export type ReportMetric = keyof typeof REPORT_METRICS;
export function metricValue(m: MesDirecto | null, key: ReportMetric, hasWeb = true): number | null {
  if (!m) return null;
  const meta = m.fuenteMeta !== "pendiente", converted = meta && m.tipoCambio > 0;
  const knownOrders = m.pedidosTotales != null;
  const web = hasWeb && m.raw.extra?.fuenteShopify !== "error";
  const values: Record<ReportMetric, number | null> = {
    sales: m.solesTotales, orders: m.pedidosTotales,
    roas: converted ? m.roas : null,
    cac: converted && knownOrders ? m.cac : null,
    cpa: converted && knownOrders ? m.costoVenta : null,
    ticket: knownOrders && m.solesTotales != null ? m.ticket : null,
    conversion: meta ? m.conversionWhatsApp : null,
    messages: meta ? m.leads : null, cpm: converted ? m.costoMensaje : null,
    spend: converted ? m.gastoAdsSoles : null, spendUsd: meta ? m.gastoAdsUsd : null,
    marketing: converted ? m.gastoMkt : null,
    web: web ? m.solesWeb : null, webOrders: web ? m.pedidosWeb : null,
    whatsapp: m.solesWhatsApp, whatsappOrders: m.pedidosWhatsApp,
  };
  const n = values[key];
  return n != null && Number.isFinite(n) ? n : null;
}
export function formatMetric(key: ReportMetric, value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const unit = REPORT_METRICS[key].unit;
  if (unit === "percent") return `${(value * 100).toFixed(1)}%`;
  if (unit === "ratio") return `${value.toFixed(2)}×`;
  if (unit === "money" || unit === "usd") return new Intl.NumberFormat("es-PE", { style: "currency", currency: unit === "usd" ? "USD" : "PEN" }).format(value);
  return new Intl.NumberFormat("es-PE", { maximumFractionDigits: 0 }).format(value);
}
export type HistoryMonth = { month: string; data: MesDirecto | null; partial: boolean };
export function historyMonths(raw: MesRaw[], currentMonth: string, count: number, includeCurrent: boolean): HistoryMonth[] {
  const rows = new Map(raw.filter(r => /^20\d{2}-(0[1-9]|1[0-2])$/.test(r.mes) && r.mes <= currentMonth).map(r => [r.mes, computeDirecto(r)]));
  const keys = [...rows.keys()].sort();
  if (!keys.length) return [];
  const index = (s: string) => Number(s.slice(0, 4)) * 12 + Number(s.slice(5)) - 1;
  const last = index(keys[keys.length - 1]);
  const first = Math.max(index(keys[0]), count ? index(currentMonth) - count + 1 : last - 119);
  const out: HistoryMonth[] = [];
  for (let n = first; n <= last; n++) {
    const month = `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, "0")}`;
    if (month === currentMonth && !includeCurrent) continue;
    out.push({ month, data: rows.get(month) ?? null, partial: month === currentMonth });
  }
  return out;
}
export function monthlyChange(current: HistoryMonth | undefined, previous: HistoryMonth | undefined, key: ReportMetric, hasWeb: boolean): number | null {
  if (!current || !previous || current.partial || previous.partial) return null;
  const a = metricValue(current.data, key, hasWeb), b = metricValue(previous.data, key, hasWeb);
  return a != null && b != null && b > 0 ? (a / b - 1) * 100 : null;
}

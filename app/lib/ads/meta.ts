import "server-only";
import { brandBinding, metaAccessToken } from "@/lib/meta-mcp/server";
import { StrategyError } from "@/lib/estrategia/access";
import { metrics, safeLink, type Range, type Snapshot } from "./model";
type Row = Record<string, unknown>;
async function graph(
  path: string,
  params: Record<string, string>,
  token: string,
): Promise<Row> {
  const r = await fetch(
    `https://graph.facebook.com/v26.0/${path}?${new URLSearchParams(params)}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(25000),
    },
  ).catch(() => null);
  const data = r ? await r.json().catch(() => null) : null;
  if (!r?.ok || !data || data.error)
    throw new StrategyError(
      data?.error?.code === 190
        ? "Renueva la conexión de Meta en Configuración."
        : "Meta no entregó la consulta completa. Conservamos la última lectura.",
      502,
    );
  return data;
}
async function pages(
  path: string,
  params: Record<string, string>,
  token: string,
) {
  const rows: Row[] = [];
  let after = "";
  for (let i = 0; i < 30; i++) {
    const data = await graph(
      path,
      { ...params, limit: "100", ...(after ? { after } : {}) },
      token,
    );
    if (!Array.isArray(data.data))
      throw new StrategyError("Meta devolvió un formato inesperado.", 502);
    rows.push(...(data.data as Row[]));
    const paging = data.paging as
      { next?: string; cursors?: { after?: string } } | undefined;
    if (!paging?.next) return rows;
    if (!paging.cursors?.after || paging.cursors.after === after) break;
    after = paging.cursors.after;
  }
  throw new StrategyError(
    "La cuenta supera el límite de esta consulta. Acorta el periodo; no mostramos resultados parciales.",
    422,
  );
}
const fields =
  "spend,impressions,reach,frequency,inline_link_clicks,inline_link_click_ctr,actions,purchase_roas";
export async function readMeta(
  brandId: string,
  range: Range,
): Promise<Snapshot> {
  const binding = await brandBinding(brandId),
    id = binding?.ad_account_id;
  if (!id || !/^\d+$/.test(id))
    throw new StrategyError(
      "Asigna la cuenta publicitaria de esta marca en Métricas → Elegir cuentas.",
      409,
    );
  const token = await metaAccessToken(),
    time_range = JSON.stringify(range),
    params = {
      fields,
      time_range,
      action_report_time: "conversion",
      use_unified_attribution_setting: "true",
    };
  const [account, total, daily, insights, entities] = await Promise.all([
    graph(
      `act_${id}`,
      { fields: "account_id,name,currency,timezone_name" },
      token,
    ),
    pages(`act_${id}/insights`, { ...params, level: "account" }, token),
    pages(
      `act_${id}/insights`,
      { ...params, level: "account", time_increment: "1" },
      token,
    ),
    pages(
      `act_${id}/insights`,
      {
        ...params,
        fields: `${fields},ad_id,ad_name,campaign_id,campaign_name,adset_name`,
        level: "ad",
      },
      token,
    ),
    pages(
      `act_${id}/ads`,
      {
        fields:
          "id,name,effective_status,campaign{id,name},adset{name},creative{thumbnail_url,image_url}",
      },
      token,
    ),
  ]);
  if (String(account.account_id) !== id)
    throw new StrategyError(
      "La cuenta consultada no coincide con la marca.",
      502,
    );
  const byId = new Map(insights.map((x) => [String(x.ad_id), x])),
    all = new Map(entities.map((x) => [String(x.id), x]));
  for (const x of insights)
    if (!all.has(String(x.ad_id)))
      all.set(String(x.ad_id), {
        id: x.ad_id,
        name: x.ad_name,
        effective_status: "UNKNOWN",
      });
  const ads = [...all.values()]
    .map((x) => {
      const i = byId.get(String(x.id)),
        c = x.campaign as Row | undefined,
        a = x.adset as Row | undefined,
        cr = x.creative as Row | undefined;
      return {
        id: String(x.id),
        name: String(x.name || i?.ad_name || "Anuncio"),
        campaignId: String(c?.id || i?.campaign_id || ""),
        campaign: String(c?.name || i?.campaign_name || ""),
        adset: String(a?.name || i?.adset_name || ""),
        status: String(x.effective_status || "UNKNOWN"),
        image: safeLink(cr?.image_url) || safeLink(cr?.thumbnail_url),
        metrics: metrics(i ?? null),
      };
    })
    .filter(
      (x) =>
        byId.has(x.id) ||
        [
          "ACTIVE",
          "PENDING_REVIEW",
          "DISAPPROVED",
          "WITH_ISSUES",
          "IN_PROCESS",
        ].includes(x.status),
    );
  return {
    accountId: id,
    accountName: String(account.name || id),
    currency: String(account.currency || ""),
    timezone: String(account.timezone_name || ""),
    range,
    totals: metrics(
      total[0] ?? {
        spend: 0,
        impressions: 0,
        reach: 0,
        inline_link_clicks: 0,
        actions: [],
      },
    ),
    daily: daily.map((x) => ({ date: String(x.date_start), ...metrics(x) })),
    ads,
    at: new Date().toISOString(),
  };
}

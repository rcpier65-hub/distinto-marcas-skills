import "server-only";
import { metaAccessToken } from "@/lib/meta-mcp/server";
import { StrategyError } from "@/lib/estrategia/access";
import {
  metrics,
  safeLink,
  type Campaign,
  type Range,
  type Snapshot,
} from "./model";
import { previousMonth } from "./analysis";
import { deliveryFields, type Delivery } from "./delivery-model";
import { adsSource } from "./sources";
import { campaignBelongsToBrand, scopeBrandSnapshot } from "./brand-scope";
type Row = Record<string, unknown>;
export async function graph(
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
export async function pages(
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
  "spend,impressions,reach,frequency,inline_link_clicks,inline_link_click_ctr,actions,action_values,purchase_roas";
export async function readAdDelivery(accountId: string): Promise<Delivery> {
  if (!/^\d+$/.test(accountId))
    throw new StrategyError("Cuenta no válida", 422);
  const token = await metaAccessToken();
  const rows = await pages(
    `act_${accountId}/ads`,
    {
      fields:
        "id,account_id,status,effective_status,adset{learning_stage_info},campaign{id,name,effective_status}",
    },
    token,
  );
  if (rows.some((r) => String(r.account_id) !== accountId))
    throw new StrategyError(
      "La cuenta consultada no coincide con la marca.",
      502,
    );
  return {
    accountId,
    at: new Date().toISOString(),
    ads: rows.map((row) => {
      const campaign = row.campaign as Row | undefined;
      return {
        id: String(row.id),
        ...deliveryFields(row),
        campaignId: String(campaign?.id || ""),
        campaignStatus:
          typeof campaign?.effective_status === "string"
            ? campaign.effective_status
            : null,
      };
    }),
  };
}
const empty = {
  spend: 0,
  impressions: 0,
  reach: 0,
  inline_link_clicks: 0,
  actions: [],
  action_values: [],
};
async function period(
  id: string,
  range: Range,
  token: string,
  campaignIds?: string[],
) {
  if (campaignIds?.length === 0)
    return {
      totals: metrics(empty),
      daily: [],
      totalsByCampaign: [],
      dailyByCampaign: [],
    };
  const params = {
    ...(campaignIds
      ? {
          filtering: JSON.stringify([
            { field: "campaign.id", operator: "IN", value: campaignIds },
          ]),
        }
      : {}),
    fields,
    time_range: JSON.stringify(range),
    action_report_time: "conversion",
    use_unified_attribution_setting: "true",
  };
  const [total, daily, totalsByCampaign, dailyByCampaign] = await Promise.all([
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
        fields: `${fields},campaign_id,campaign_name`,
        level: "campaign",
      },
      token,
    ),
    pages(
      `act_${id}/insights`,
      {
        ...params,
        fields: `${fields},campaign_id,campaign_name`,
        level: "campaign",
        time_increment: "1",
      },
      token,
    ),
  ]);
  return {
    totals: metrics(total[0] ?? empty),
    daily: daily.map((x) => ({ date: String(x.date_start), ...metrics(x) })),
    totalsByCampaign,
    dailyByCampaign,
  };
}
export async function readMeta(
  brandId: string,
  range: Range,
  source = "",
): Promise<Snapshot> {
  const { selected, slug } = await adsSource(brandId, source),
    id = selected?.id;
  if (!id || !/^\d+$/.test(id))
    throw new StrategyError(
      "Asigna la cuenta publicitaria de esta marca en Métricas → Elegir cuentas.",
      409,
    );
  const token = await metaAccessToken();
  const allCampaigns = await pages(
    `act_${id}/campaigns`,
    { fields: "id,name,objective,effective_status" },
    token,
  );
  const campaignEntities = allCampaigns.filter((c) =>
    campaignBelongsToBrand(slug, id, String(c.name || "")),
  );
  const campaignIds = campaignEntities.map((c) => String(c.id));
  const filtered =
    campaignEntities.length !== allCampaigns.length ||
    slug === "mil-ideas" ||
    slug === "little-joe";
  const filter: Record<string, string> = filtered
    ? {
        filtering: JSON.stringify([
          { field: "campaign.id", operator: "IN", value: campaignIds },
        ]),
      }
    : {};
  const time_range = JSON.stringify(range),
    params = {
      ...filter,
      fields,
      time_range,
      action_report_time: "conversion",
      use_unified_attribution_setting: "true",
    };
  const [account, current, insights, entities] = await Promise.all([
    graph(
      `act_${id}`,
      { fields: "account_id,name,currency,timezone_name" },
      token,
    ),
    period(id, range, token, filtered ? campaignIds : undefined),
    campaignIds.length
      ? pages(
          `act_${id}/insights`,
          {
            ...params,
            fields: `${fields},ad_id,ad_name,campaign_id,campaign_name,adset_name`,
            level: "ad",
          },
          token,
        )
      : Promise.resolve([]),
    pages(
      `act_${id}/ads`,
      {
        fields:
          "id,name,status,effective_status,created_time,campaign{id,name},adset{name,optimization_goal,destination_type,learning_stage_info},creative{thumbnail_url,image_url,video_id}",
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
    all = new Map(
      entities
        .filter((x) => campaignIds.includes(String((x.campaign as Row)?.id)))
        .map((x) => [String(x.id), x]),
    );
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
        ...deliveryFields(x),
        image: safeLink(cr?.image_url) || safeLink(cr?.thumbnail_url),
        videoId: cr?.video_id ? String(cr.video_id) : null,
        createdAt: x.created_time ? String(x.created_time) : null,
        destination: a?.destination_type ? String(a.destination_type) : null,
        optimizationGoal: a?.optimization_goal
          ? String(a.optimization_goal)
          : null,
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
          "PAUSED",
          "ADSET_PAUSED",
          "CAMPAIGN_PAUSED",
        ].includes(x.status),
    );
  const makeCampaigns = (p: Awaited<ReturnType<typeof period>>): Campaign[] => {
    const ids = new Set([
      ...p.totalsByCampaign.map((x) => String(x.campaign_id)),
      ...ads.map((a) => a.campaignId),
      ...campaignEntities
        .filter((c) => c.effective_status === "ACTIVE")
        .map((c) => String(c.id)),
    ]);
    return [...ids]
      .filter(Boolean)
      .map((cid) => {
        const entity = campaignEntities.find((c) => String(c.id) === cid),
          row = p.totalsByCampaign.find((c) => String(c.campaign_id) === cid),
          members = ads.filter((a) => a.campaignId === cid);
        return {
          id: cid,
          name: String(
            entity?.name || row?.campaign_name || members[0]?.campaign || cid,
          ),
          objective: String(entity?.objective || ""),
          status: String(entity?.effective_status || "UNKNOWN"),
          goals: [
            ...new Set(
              members.flatMap((a) =>
                a.optimizationGoal ? [a.optimizationGoal] : [],
              ),
            ),
          ],
          destinations: [
            ...new Set(
              members.flatMap((a) => (a.destination ? [a.destination] : [])),
            ),
          ],
          metrics: metrics(row ?? empty),
          daily: p.dailyByCampaign
            .filter((d) => String(d.campaign_id) === cid)
            .map((d) => ({ date: String(d.date_start), ...metrics(d) })),
        };
      })
      .sort(
        (a, b) =>
          Number(b.status === "ACTIVE") - Number(a.status === "ACTIVE") ||
          (b.metrics.spend || 0) - (a.metrics.spend || 0),
      );
  };
  const priorRange = previousMonth(range);
  let comparison: Snapshot["comparison"] = null,
    comparisonError: string | undefined;
  try {
    const prior = await period(
      id,
      priorRange,
      token,
      filtered ? campaignIds : undefined,
    );
    comparison = {
      range: priorRange,
      totals: prior.totals,
      daily: prior.daily,
      campaigns: makeCampaigns(prior),
      at: new Date().toISOString(),
    };
  } catch {
    comparisonError =
      "No se pudo consultar el mes anterior. La lectura actual sí está disponible.";
  }
  return scopeBrandSnapshot(
    {
      schemaVersion: 2,
      deliveryAt: new Date().toISOString(),
      accountId: id,
      accountName: String(account.name || id),
      currency: String(account.currency || ""),
      timezone: String(account.timezone_name || ""),
      range,
      totals: current.totals,
      daily: current.daily,
      campaigns: makeCampaigns(current),
      comparison,
      comparisonError,
      ads,
      at: new Date().toISOString(),
    },
    slug,
  );
}

import "server-only";
import {
  brandBinding,
  metaAccessToken,
  withAdsMcp,
} from "@/lib/meta-mcp/server";
import { StrategyError } from "@/lib/estrategia/access";
import { graph, pages } from "./meta";
import { metrics } from "./model";
import { adsSources } from "./sources";
import { campaignBelongsToBrand } from "./brand-scope";
import {
  closedWindow,
  mcpPayload,
  type AutomationConfig,
} from "./automation-model";
// Graph/MCP schemas are external JSON. Only the explicitly projected fields cross the API boundary.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
export type AdsetOption = {
  id: string;
  name: string;
  campaignId: string;
  campaign: string;
  objective: string;
  goal: string;
  destination: string;
  status: string;
  budget: string;
  currency: string;
};
export type Context = {
  accountId: string;
  pageId: string;
  instagramId: string | null;
  currency: string;
  main: AdsetOption;
  test: AdsetOption;
  template: { id: string; name: string; link: string | null };
  signature: string;
};
const fields =
  "id,name,account_id,campaign_id,effective_status,optimization_goal,destination_type,promoted_object,daily_budget,lifetime_budget,targeting,attribution_spec";
export async function automationOptions(brandId: string) {
  const b = await brandBinding(brandId);
  if (!b?.ad_account_id || !b.facebook_page_id)
    throw new StrategyError(
      "Vincula la cuenta y la página de esta marca en Métricas.",
      409,
    );
  const token = await metaAccessToken(),
    accountId = b.ad_account_id;
  const [sets, campaigns, ads, account] = await Promise.all([
    pages(`act_${accountId}/adsets`, { fields }, token),
    pages(
      `act_${accountId}/campaigns`,
      {
        fields:
          "id,name,objective,effective_status,daily_budget,lifetime_budget",
      },
      token,
    ),
    pages(
      `act_${accountId}/ads`,
      {
        fields:
          "id,name,account_id,campaign_id,adset_id,effective_status,creative{id,object_story_spec,asset_feed_spec,degrees_of_freedom_spec,url_tags}",
      },
      token,
    ),
    graph(`act_${accountId}`, { fields: "account_id,currency" }, token),
  ]);
  const { slug } = await adsSources(brandId);
  const ownedCampaignIds = new Set(
    campaigns
      .filter((c) => campaignBelongsToBrand(slug, accountId, String(c.name)))
      .map((c) => c.id),
  );
  // Account may be shared by brands. Page identity, not a campaign name, limits the options.
  const templates = (ads as Row[]).filter(
    (a) =>
      ownedCampaignIds.has(a.campaign_id) &&
      a.effective_status === "ACTIVE" &&
      a.creative?.object_story_spec?.page_id === b.facebook_page_id &&
      a.creative.object_story_spec.video_data?.video_id,
  );
  const allowed = new Set(templates.map((a) => a.campaign_id));
  const adsets: AdsetOption[] = (sets as Row[]).flatMap((s) => {
    const c = campaigns.find((c) => c.id === s.campaign_id) as Row | undefined;
    if (
      !c ||
      !allowed.has(c.id) ||
      c.effective_status !== "ACTIVE" ||
      s.effective_status !== "ACTIVE"
    )
      return [];
    const budget = s.daily_budget || c.daily_budget;
    const lifetime = s.lifetime_budget || c.lifetime_budget;
    return [
      {
        id: s.id,
        name: s.name,
        campaignId: c.id,
        campaign: c.name,
        objective: c.objective,
        goal: s.optimization_goal,
        destination: s.destination_type,
        status: s.effective_status,
        currency: String(account.currency),
        budget:
          budget && Number(budget) > 0
            ? `${Number(budget) / 100} ${account.currency}/día`
            : lifetime && Number(lifetime) > 0
              ? `${Number(lifetime) / 100} ${account.currency} total`
              : "Presupuesto existente en Meta",
      },
    ];
  });
  return {
    accountId,
    pageId: b.facebook_page_id,
    instagramId: b.instagram_user_id,
    currency: String(account.currency),
    adsets,
    templates: templates.map((a) => ({
      id: String(a.id),
      name: String(a.name),
      adsetId: String(a.adset_id),
    })),
    raw: { sets: sets as Row[], templates },
  };
}
export async function validateAutomation(
  brandId: string,
  config: AutomationConfig,
): Promise<{ context: Context; creative: Row }> {
  const o = await automationOptions(brandId);
  const main = o.adsets.find((s) => s.id === config.mainAdsetId),
    test = o.adsets.find(
      (s) =>
        s.id ===
        (config.strategy === "same_adset"
          ? config.mainAdsetId
          : config.testAdsetId),
    );
  const template = o.raw.templates.find(
    (a) => a.id === config.templateAdId && a.adset_id === config.mainAdsetId,
  );
  if (!main || !test || !template)
    throw new StrategyError(
      "Elige conjuntos activos de esta marca y un video de referencia de la campaña principal.",
      409,
    );
  const rawMain = o.raw.sets.find((s) => s.id === main.id)!,
    rawTest = o.raw.sets.find((s) => s.id === test.id)!;
  const comparable = (s: Row) =>
    JSON.stringify([
      s.optimization_goal,
      s.destination_type,
      s.promoted_object?.pixel_id,
      s.promoted_object?.custom_event_type,
      s.promoted_object?.page_id,
      s.attribution_spec,
    ]);
  if (
    config.strategy === "test_campaign" &&
    (main.campaignId === test.campaignId ||
      main.objective !== test.objective ||
      comparable(rawMain) !== comparable(rawTest))
  )
    throw new StrategyError(
      "Las campañas de prueba y principal deben ser distintas y usar el mismo objetivo, destino, píxel/evento y atribución.",
      422,
    );
  if (
    ![
      "CONVERSATIONS",
      "OFFSITE_CONVERSIONS",
      "LEAD_GENERATION",
      "QUALITY_LEAD",
    ].includes(main.goal)
  )
    throw new StrategyError(
      "Este objetivo requiere revisión manual; el motor admite conversaciones, compras y leads.",
      422,
    );
  if (
    main.goal === "OFFSITE_CONVERSIONS" &&
    rawMain.promoted_object?.custom_event_type !== "PURCHASE"
  )
    throw new StrategyError(
      "Selecciona un conjunto optimizado a compras para evaluar compras.",
      422,
    );
  const cr = template.creative;
  if (
    cr.asset_feed_spec &&
    Object.keys(cr.asset_feed_spec).some(
      (k) =>
        !["bodies", "titles", "descriptions", "optimization_type"].includes(k),
    )
  )
    throw new StrategyError(
      "El anuncio de referencia usa un formato dinámico avanzado. Elige un anuncio de video simple.",
      422,
    );
  const signature = JSON.stringify([
    o.accountId,
    o.pageId,
    o.instagramId,
    main.id,
    test.id,
    main.campaignId,
    test.campaignId,
    comparable(rawMain),
    comparable(rawTest),
    cr.id,
  ]);
  return {
    context: {
      accountId: o.accountId,
      pageId: o.pageId,
      instagramId: o.instagramId,
      currency: o.currency,
      main,
      test,
      template: {
        id: template.id,
        name: template.name,
        link:
          cr.object_story_spec.video_data.call_to_action?.value?.link || null,
      },
      signature,
    },
    creative: cr,
  };
}
export async function metaOperation(
  accountId: string,
  tool: string,
  args: Record<string, unknown>,
) {
  const allowed = [
    "ads_creative_upload_media",
    "ads_create_ad",
    "ads_activate_entity",
    "ads_update_entity",
  ];
  if (!allowed.includes(tool)) throw new Error("Operación no permitida");
  return withAdsMcp(async (client) =>
    mcpPayload(
      await client.callTool(
        {
          name: tool,
          arguments: {
            ...args,
            ad_account_id: accountId,
            advertiser_job: "assess_and_optimize_performance",
            advertiser_request:
              "Automatización autorizada en Distinto: anuncios aprobados, presupuesto existente, sin cambiar campañas ni presupuestos.",
            scheduled_task_run: true,
          },
        },
        undefined,
        { timeout: 60000 },
      ),
    ),
  );
}
export async function readEntity(id: string) {
  if (!/^\d+$/.test(id)) throw new Error("ID inválido");
  return graph(
    id,
    {
      fields:
        "id,name,account_id,adset_id,campaign_id,status,effective_status,creative{id,object_story_spec},created_time",
    },
    await metaAccessToken(),
  ) as Promise<Row>;
}
export async function readVideo(id: string) {
  return graph(
    id,
    { fields: "id,status,picture" },
    await metaAccessToken(),
  ) as Promise<Row>;
}
export function newCreative(
  cr: Row,
  videoId: string,
  picture: string,
  copy: string,
  title: string,
  cta?: string | null,
) {
  const story = structuredClone(cr.object_story_spec),
    old = story.video_data;
  // El botón puede cambiar de tipo (lo elige el agente entre los compatibles); el destino (link o
  // WhatsApp) siempre se conserva del anuncio de referencia.
  const callToAction = old.call_to_action
    ? { ...old.call_to_action, ...(cta ? { type: cta } : {}) }
    : null;
  story.video_data = {
    video_id: videoId,
    image_url: picture,
    message: copy,
    title: title.slice(0, 200),
    ...(callToAction ? { call_to_action: callToAction } : {}),
  };
  return {
    object_story_spec: story,
    ...(cr.degrees_of_freedom_spec
      ? { degrees_of_freedom_spec: cr.degrees_of_freedom_spec }
      : {}),
    url_tags:
      "utm_source=meta&utm_medium=paid_social&utm_campaign={{campaign.id}}&utm_content={{ad.id}}",
    contextual_multi_ads: { enroll_status: "OPT_OUT" },
  };
}
export async function liveSamples(context: Context) {
  const token = await metaAccessToken(),
    range = closedWindow();
  const [stats, ads] = await Promise.all([
    pages(
      `${context.test.id}/insights`,
      {
        fields: "ad_id,spend,actions",
        level: "ad",
        time_range: JSON.stringify(range),
        action_report_time: "conversion",
        use_unified_attribution_setting: "true",
      },
      token,
    ),
    pages(
      `${context.test.id}/ads`,
      {
        fields: "id,created_time,effective_status,creative{object_story_spec}",
      },
      token,
    ),
  ]);
  const key =
    context.test.goal === "CONVERSATIONS"
      ? "conversations"
      : context.test.goal === "OFFSITE_CONVERSIONS"
        ? "purchases"
        : "leads";
  return {
    range,
    samples: (ads as Row[])
      .filter((a) => a.creative?.object_story_spec?.page_id === context.pageId)
      .map((a) => {
        const m = metrics(stats.find((s) => s.ad_id === a.id) || null);
        return {
          id: String(a.id),
          spend: m.spend,
          results: m[key],
          status: String(a.effective_status),
          ageDays: Math.max(
            0,
            (Date.parse(range.until) + 86400000 - Date.parse(a.created_time)) /
              86400000,
          ),
        };
      }),
  };
}
// Lectura para los avisos: todo lo que lleva cada anuncio del conjunto de testing (incluye hoy).
// No decide pausas (eso usa la ventana cerrada de liveSamples); solo alimenta avisosAnuncio.
export async function alertReadings(context: Context, adIds: string[]) {
  if (!adIds.length) return [];
  const token = await metaAccessToken();
  const ids = adIds.filter((x) => /^\d+$/.test(x));
  const [stats, ads] = await Promise.all([
    pages(
      `${context.test.id}/insights`,
      {
        fields: "ad_id,spend,impressions,frequency,inline_link_click_ctr,actions",
        level: "ad",
        date_preset: "maximum",
        filtering: JSON.stringify([{ field: "ad.id", operator: "IN", value: ids }]),
      },
      token,
    ),
    pages(`${context.test.id}/ads`, { fields: "id,created_time,effective_status" }, token),
  ]);
  const key =
    context.test.goal === "CONVERSATIONS"
      ? "conversations"
      : context.test.goal === "OFFSITE_CONVERSIONS"
        ? "purchases"
        : "leads";
  return (ads as Row[])
    .filter((a) => ids.includes(String(a.id)))
    .map((a) => {
      const s = (stats as Row[]).find((x) => x.ad_id === a.id) || null;
      const m = metrics(s);
      const v3 = Array.isArray(s?.actions)
        ? s.actions.find((x: Row) => x?.action_type === "video_view")
        : null;
      return {
        id: String(a.id),
        status: String(a.effective_status),
        ageHours: Math.max(0, (Date.now() - Date.parse(a.created_time)) / 3600000),
        spend: m.spend ?? 0,
        impressions: m.impressions ?? 0,
        results: (m[key] as number | null) ?? 0,
        linkCtr: s?.inline_link_click_ctr != null ? Number(s.inline_link_click_ctr) : null,
        views3s: v3 ? Number(v3.value) : s ? 0 : null,
        frequency: s?.frequency != null ? Number(s.frequency) : null,
      };
    });
}

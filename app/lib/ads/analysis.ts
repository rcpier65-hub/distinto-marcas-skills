import {
  evaluate,
  metrics,
  type Ad,
  type Campaign,
  type Commerce,
  type Decision,
  type Range,
  type Settings,
  type Snapshot,
} from "./model";

export type Outcome = "mensajes" | "compras" | "leads" | "clics";
export const outcomeLabels: Record<Outcome, string> = {
  mensajes: "mensajes",
  compras: "compras",
  leads: "leads",
  clics: "clics",
};
export function campaignOutcome(c?: Campaign | null): Outcome {
  if (
    c?.goals.some((g) => /CONVERSATIONS|MESSAGING|REPLIES/.test(g)) ||
    c?.objective === "MESSAGES"
  )
    return "mensajes";
  if (/SALES|CONVERSIONS|PRODUCT_CATALOG_SALES/.test(c?.objective || ""))
    return "compras";
  if (/LEAD/.test(c?.objective || "") || c?.goals.some((g) => /LEAD/.test(g)))
    return "leads";
  if (/TRAFFIC|LINK_CLICKS/.test(c?.objective || "")) return "clics";
  return "mensajes";
}
export function objectiveLabel(c: Campaign): string {
  const objective: Record<string, string> = {
    OUTCOME_SALES: "Ventas",
    CONVERSIONS: "Conversiones",
    OUTCOME_ENGAGEMENT: "Interacción",
    MESSAGES: "Mensajes",
    OUTCOME_LEADS: "Clientes potenciales",
    OUTCOME_TRAFFIC: "Tráfico",
    OUTCOME_AWARENESS: "Reconocimiento",
    OUTCOME_APP_PROMOTION: "Aplicación",
  };
  const destination = c.destinations.some((d) => d === "WEBSITE")
    ? "Web"
    : c.destinations.some((d) =>
          /WHATSAPP|MESSENGER|INSTAGRAM|MESSAGING/.test(d),
        )
      ? "Mensajería"
      : "";
  return [
    objective[c.objective] || c.objective || "Objetivo por consultar",
    destination,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function previousMonth(range: Range): Range {
  const shift = (v: string) => {
    const [y, m, d] = v.split("-").map(Number),
      last = new Date(Date.UTC(y, m - 1, 0));
    return new Date(
      Date.UTC(
        last.getUTCFullYear(),
        last.getUTCMonth(),
        Math.min(d, last.getUTCDate()),
      ),
    )
      .toISOString()
      .slice(0, 10);
  };
  return { since: shift(range.since), until: shift(range.until) };
}
export function dates(range: Range) {
  const out: string[] = [];
  for (
    let t = Date.parse(range.since);
    t <= Date.parse(range.until);
    t += 86400000
  )
    out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}
export function campaigns(s: Snapshot | null | undefined): Campaign[] {
  if (!s) return [];
  if (s.campaigns) return s.campaigns;
  return [...new Set(s.ads.map((a) => a.campaignId).filter(Boolean))].map(
    (id) => ({
      id,
      name: s.ads.find((a) => a.campaignId === id)!.campaign,
      objective: "",
      status: "UNKNOWN",
      goals: [],
      destinations: [],
      metrics: metrics(null),
      daily: [],
    }),
  );
}
export function scopeSnapshot(
  s: Snapshot | null | undefined,
  campaignId: string,
): Snapshot | null {
  if (!s) return null;
  if (!campaignId) return s;
  const c = campaigns(s).find((c) => c.id === campaignId);
  if (!c) return null;
  const prev = s.comparison?.campaigns.find((c) => c.id === campaignId);
  return {
    ...s,
    totals: c.metrics,
    daily: c.daily,
    ads: s.ads.filter((a) => a.campaignId === campaignId),
    comparison: s.comparison
      ? {
          ...s.comparison,
          totals:
            prev?.metrics ||
            metrics({
              spend: 0,
              actions: [],
              impressions: 0,
              reach: 0,
              inline_link_clicks: 0,
            }),
          daily: prev?.daily || [],
        }
      : null,
  };
}
export function outcomeValue(ad: Ad, outcome: Outcome) {
  return outcome === "compras"
    ? ad.metrics.purchases
    : outcome === "leads"
      ? ad.metrics.leads
      : outcome === "clics"
        ? ad.metrics.clicks
        : ad.metrics.conversations;
}
export function targetCost(settings: Settings, campaign: Campaign | undefined) {
  if (!campaign) return null;
  return (
    settings.campaignTargets?.[campaign.id]?.targetCost ??
    (campaignOutcome(campaign) === settings.objective
      ? settings.targetCost
      : null)
  );
}
export function performance(
  ad: Ad,
  c: Campaign | undefined,
  settings: Settings,
  at: string,
  range: Range,
  now = Date.now(),
) {
  const outcome = campaignOutcome(c),
    n = outcomeValue(ad, outcome),
    spent = ad.metrics.spend,
    target = targetCost(settings, c);
  const cost = n && spent != null ? spent / n : null;
  const base = { cost, outcome, result: n };
  if (!c?.objective)
    return {
      ...base,
      tone: "neutral",
      label: "Por consultar",
      reason: "Actualiza los datos de la campaña.",
    };
  if (now - Date.parse(at) > 3600000)
    return {
      ...base,
      tone: "neutral",
      label: "Actualizar",
      reason: "La lectura tiene más de una hora.",
    };
  if (n == null || spent == null)
    return {
      ...base,
      tone: "neutral",
      label: "Sin datos",
      reason: "Meta no entregó esta métrica.",
    };
  if (!target)
    return {
      ...base,
      tone: "neutral",
      label: "Sin meta de costo",
      reason: "Define el costo por resultado de esta campaña para evaluar.",
    };
  if (n < settings.minResults)
    return {
      ...base,
      tone: "neutral",
      label: "Pocos resultados",
      reason: `${n} de ${settings.minResults} resultados mínimos. No es una prueba concluyente.`,
    };
  const start = Math.max(
    Date.parse(range.since),
    Date.parse(ad.createdAt || range.since),
  );
  if (
    (Date.parse(range.until) + 86400000 - start) / 86400000 <
    settings.minDays
  )
    return {
      ...base,
      tone: "neutral",
      label: "En observación",
      reason: "La prueba todavía necesita tiempo.",
    };
  if (cost != null && cost <= target)
    return {
      ...base,
      tone: "good",
      label: "En objetivo",
      reason:
        "Costo dentro de la meta; valida calidad de clientes y ventas antes de escalar.",
    };
  return {
    ...base,
    tone: "review",
    label: "Revisar costo",
    reason: "El costo supera tu meta. Revisa audiencia, oferta y creatividad.",
  };
}
export function commerceTotals(c: Commerce | undefined, campaignId: string) {
  if (c?.state !== "ready") return null;
  return campaignId
    ? c.campaigns[campaignId] || {
        orders: 0,
        revenue: 0,
        currency: c.totals.currency,
      }
    : c.totals;
}
export function evaluateCampaigns(
  snapshot: Snapshot | null,
  settings: Settings,
  now = Date.now(),
): Decision[] {
  if (!snapshot) return [];
  return snapshot.ads.flatMap((ad) => {
    const campaign = campaigns(snapshot).find((c) => c.id === ad.campaignId),
      objective = campaignOutcome(campaign);
    if (!campaign?.objective || objective === "clics")
      return [
        {
          adId: ad.id,
          name: ad.name,
          action: "esperar" as const,
          cost: null,
          reason:
            "Define una meta de negocio medible para evaluar esta campaña.",
        },
      ];
    const scoped = {
      ...snapshot,
      ads: [ad],
      range: {
        ...snapshot.range,
        since:
          ad.createdAt && ad.createdAt.slice(0, 10) > snapshot.range.since
            ? ad.createdAt.slice(0, 10)
            : snapshot.range.since,
      },
    };
    return evaluate(
      scoped,
      { ...settings, objective, targetCost: targetCost(settings, campaign) },
      now,
    );
  });
}

import { z } from "zod";
export const settingsSchema = z
  .object({
    objective: z.enum(["mensajes", "leads", "compras"]).default("mensajes"),
    mode: z.enum(["off", "simulate"]).default("off"),
    monthlyCap: z.number().positive().max(10000000).nullable().default(null),
    targetCost: z.number().positive().max(1000000).nullable().default(null),
    testShare: z.number().int().min(5).max(50).default(20),
    maxTests: z.number().int().min(1).max(10).default(2),
    minResults: z.number().int().min(10).max(1000).default(20),
    minDays: z.number().int().min(3).max(30).default(7),
    cooldownHours: z.number().int().min(24).max(168).default(48),
    maxIncreasePercent: z.number().int().min(1).max(30).default(10),
    redistribute: z.boolean().default(true),
    increase: z.boolean().default(true),
    campaignTargets: z
      .record(
        z.string().regex(/^\d+$/),
        z.object({
          targetCost: z.number().positive().max(1000000).nullable(),
          role: z.enum(["principal", "pruebas"]).default("principal"),
        }),
      )
      .default({}),
  })
  .strict();
export type Settings = z.infer<typeof settingsSchema>;
export const defaults = settingsSchema.parse({});
export const dateRangeSchema = z
  .object({ since: z.iso.date(), until: z.iso.date() })
  .refine(
    (x) =>
      x.until >= x.since &&
      Date.parse(x.until) - Date.parse(x.since) <= 92 * 86400000,
    "Elige un rango de hasta 93 días",
  );
export type Range = z.infer<typeof dateRangeSchema>;
export type Metrics = {
  spend: number | null;
  conversations: number | null;
  leads: number | null;
  purchases: number | null;
  clicks: number | null;
  impressions: number | null;
  reach: number | null;
  ctr: number | null;
  frequency: number | null;
  roas: number | null;
  revenue?: number | null;
};
export type Ad = {
  id: string;
  name: string;
  campaignId: string;
  campaign: string;
  adset: string;
  status: string;
  configuredStatus?: string | null;
  learningStatus?: string | null;
  image: string | null;
  metrics: Metrics;
  stage?: string;
  videoId?: string | null;
  createdAt?: string | null;
  destination?: string | null;
  optimizationGoal?: string | null;
};
export type Campaign = {
  id: string;
  name: string;
  objective: string;
  status: string;
  goals: string[];
  destinations: string[];
  metrics: Metrics;
  daily: ({ date: string } & Metrics)[];
};
export type CommerceTotals = {
  orders: number;
  revenue: number;
  currency: string | null;
};
export type Commerce = {
  state: "ready" | "error" | "unconfigured";
  at: string;
  error?: string;
  scope: "last_visit_utm";
  totals: CommerceTotals;
  campaigns: Record<string, CommerceTotals>;
  ads: Record<string, CommerceTotals>;
  daily: {
    date: string;
    campaignId: string;
    orders: number;
    revenue: number;
  }[];
};
export type Comparison = {
  range: Range;
  totals: Metrics;
  daily: ({ date: string } & Metrics)[];
  campaigns: Campaign[];
  at: string;
  commerce?: Commerce;
};
export type Snapshot = {
  accountId: string;
  accountName: string;
  currency: string;
  timezone: string;
  range: Range;
  totals: Metrics;
  daily: ({ date: string } & Metrics)[];
  ads: Ad[];
  at: string;
  schemaVersion?: number;
  deliveryAt?: string;
  campaigns?: Campaign[];
  comparison?: Comparison | null;
  comparisonError?: string;
  commerce?: Commerce;
};
export type Content = {
  id: string;
  nombre: string;
  edited: boolean;
  approved: boolean;
  changed: boolean;
  url: string | null;
  thumbnail: string | null;
  fingerprint: string;
  stage: string;
  createdAt: string;
  adId: string | null;
  targetCampaignId?: string | null;
  selectedFingerprint?: string | null;
};
export const number = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
function action(v: unknown, types: string[]) {
  if (!Array.isArray(v)) return null;
  for (const t of types) {
    const a = v.find((x) => x?.action_type === t);
    if (a) return number(a.value);
  }
  return 0;
}
export function metrics(v: Record<string, unknown> | null): Metrics {
  return {
    spend: number(v?.spend),
    conversations: action(v?.actions, [
      "onsite_conversion.messaging_conversation_started_7d",
    ]),
    leads: action(v?.actions, [
      "lead",
      "onsite_conversion.lead_grouped",
      "offsite_conversion.fb_pixel_lead",
    ]),
    purchases: action(v?.actions, [
      "omni_purchase",
      "purchase",
      "offsite_conversion.fb_pixel_purchase",
      "onsite_web_purchase",
    ]),
    clicks: number(v?.inline_link_clicks),
    impressions: number(v?.impressions),
    reach: number(v?.reach),
    ctr: number(v?.inline_link_click_ctr),
    frequency: number(v?.frequency),
    roas: action(v?.purchase_roas, [
      "omni_purchase",
      "purchase",
      "offsite_conversion.fb_pixel_purchase",
    ]),
    revenue: action(v?.action_values, [
      "omni_purchase",
      "purchase",
      "offsite_conversion.fb_pixel_purchase",
    ]),
  };
}
export function result(m: Metrics, s: Settings) {
  return s.objective === "mensajes"
    ? m.conversations
    : s.objective === "compras"
      ? m.purchases
      : m.leads;
}
export type Decision = {
  adId: string;
  name: string;
  action: "esperar" | "revisar" | "candidato";
  reason: string;
  cost: number | null;
};
// Read-only recommendations. NO Meta writes, no promise of statistical significance.
export function evaluate(
  snapshot: Snapshot | null,
  s: Settings,
  now = Date.now(),
): Decision[] {
  if (!snapshot) return [];
  const stale = now - Date.parse(snapshot.at) > 3600000;
  const mature =
    (Date.parse(snapshot.range.until) - Date.parse(snapshot.range.since)) /
      86400000 +
      1 >=
    s.minDays;
  const unfinished =
    snapshot.range.until >=
    new Date(now - 5 * 3600000).toISOString().slice(0, 10);
  return snapshot.ads.map((ad) => {
    const n = result(ad.metrics, s),
      g = ad.metrics.spend;
    const cost = n && g !== null ? g / n : null;
    let action: Decision["action"] = "esperar",
      reason = "Falta definir el costo objetivo y un tope mensual.";
    if (s.targetCost && s.monthlyCap) {
      if (stale) reason = "Actualiza Meta antes de evaluar.";
      else if (unfinished)
        reason = "El periodo incluye hoy; espera el cierre y la atribución.";
      else if (!mature || n === null || n < s.minResults)
        reason = "Faltan días o resultados suficientes; conserva la prueba.";
      else if (ad.status !== "ACTIVE") reason = "El anuncio no está activo.";
      else if (cost !== null && cost <= s.targetCost) {
        action = "candidato";
        reason =
          "Cumple el costo objetivo. Revisar calidad y atribución antes de escalar.";
      } else if (cost !== null) {
        action = "revisar";
        reason =
          "Supera el costo objetivo; revisar calidad, audiencia y creatividad.";
      }
    }
    return { adId: ad.id, name: ad.name, action, reason, cost };
  });
}
export function safeLink(s: unknown): string | null {
  try {
    const u = new URL(String(s));
    return u.protocol === "https:" && !u.username && !u.password
      ? u.href
      : null;
  } catch {
    return null;
  }
}
export function ready(c: Content) {
  return c.edited && c.approved && !c.changed && !!c.url && !c.adId;
}
export function queue(contents: Content[], s: Settings) {
  return contents
    .filter(ready)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((c, i) => ({
      ...c,
      queueState: i < s.maxTests ? "Próxima prueba" : "En espera",
    }));
}

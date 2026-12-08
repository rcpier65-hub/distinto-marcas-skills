import type { Metrics, Snapshot, Campaign } from "./model";

export const SHARED_TYPHOUSE_ACCOUNT = "1206507377876940";
export function isMilIdeas(name: string) {
  return /\bmil[\s_-]*ideas\b/i.test(
    name.normalize("NFD").replace(/[\u0300-\u036f]/g, ""),
  );
}
export function campaignBelongsToBrand(
  slug: string,
  accountId: string,
  name: string,
) {
  if (slug === "little-joe") return !isMilIdeas(name);
  if (slug === "mil-ideas" && accountId === SHARED_TYPHOUSE_ACCOUNT)
    return isMilIdeas(name);
  return true;
}
// Additive metrics can be combined. Reach is unique: never sum it across campaigns.
export function aggregateMetrics(rows: Metrics[]): Metrics {
  const sum = (key: keyof Metrics) =>
    rows.reduce((n, r) => n + (r[key] ?? 0), 0);
  const spend = sum("spend"),
    impressions = sum("impressions"),
    clicks = sum("clicks"),
    revenue = sum("revenue");
  return {
    spend,
    impressions,
    clicks,
    revenue,
    conversations: sum("conversations"),
    purchases: sum("purchases"),
    leads: sum("leads"),
    reach: rows.length === 1 ? rows[0].reach : rows.length ? null : 0,
    frequency: rows.length === 1 ? rows[0].frequency : null,
    ctr: impressions ? (clicks / impressions) * 100 : null,
    roas: spend ? revenue / spend : null,
  };
}
function daily(cs: Campaign[]) {
  return [...new Set(cs.flatMap((c) => c.daily.map((d) => d.date)))]
    .sort()
    .map((date) => ({
      date,
      ...aggregateMetrics(
        cs.flatMap((c) => c.daily.filter((d) => d.date === date)),
      ),
    }));
}
/** Apply again when reading legacy caches: hiding a selector must also remove foreign totals. */
export function scopeBrandSnapshot(s: Snapshot, slug: string): Snapshot {
  const allowed = (c: { name: string }) =>
    campaignBelongsToBrand(slug, s.accountId, c.name);
  const cs = (s.campaigns ?? []).filter(allowed),
    ids = new Set(cs.map((c) => c.id));
  const changed = !s.campaigns || cs.length !== s.campaigns.length;
  const prior = s.comparison,
    pcs = prior?.campaigns.filter(allowed);
  const ads = s.ads.filter(
    (a) =>
      ids.has(a.campaignId) &&
      campaignBelongsToBrand(slug, s.accountId, a.campaign),
  );
  const commerce =
    s.commerce && changed
      ? {
          ...s.commerce,
          campaigns: Object.fromEntries(
            Object.entries(s.commerce.campaigns).filter(([id]) => ids.has(id)),
          ),
          ads: Object.fromEntries(
            Object.entries(s.commerce.ads).filter(([id]) =>
              ads.some((a) => a.id === id),
            ),
          ),
          daily: s.commerce.daily.filter((d) => ids.has(d.campaignId)),
          totals: {
            ...s.commerce.totals,
            ...Object.entries(s.commerce.campaigns)
              .filter(([id]) => ids.has(id))
              .reduce(
                (t, [, v]) => ({
                  orders: t.orders + v.orders,
                  revenue: Math.round((t.revenue + v.revenue) * 100) / 100,
                }),
                { orders: 0, revenue: 0 },
              ),
          },
        }
      : s.commerce;
  return {
    ...s,
    campaigns: cs,
    ads,
    commerce,
    ...(changed
      ? { totals: aggregateMetrics(cs.map((c) => c.metrics)), daily: daily(cs) }
      : {}),
    comparison:
      prior && pcs
        ? {
            ...prior,
            campaigns: pcs,
            ...(pcs.length !== prior.campaigns.length
              ? {
                  totals: aggregateMetrics(pcs.map((c) => c.metrics)),
                  daily: daily(pcs),
                  commerce: undefined,
                }
              : {}),
          }
        : prior,
  };
}

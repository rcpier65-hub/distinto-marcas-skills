import type { Ad, Commerce, CommerceTotals, Range } from "./model";
export type AttributedOrder = {
  createdAt: string;
  cancelledAt: string | null;
  test: boolean;
  displayFinancialStatus: string;
  netPaymentSet: { shopMoney: { amount: string; currencyCode: string } };
  customerJourneySummary: {
    ready: boolean;
    lastVisit: {
      utmParameters: { campaign: string | null; content: string | null } | null;
    } | null;
  } | null;
};
/** Only exact IDs from the LAST visit. Organic/direct visits never fall back to first touch. */
export function attributeOrders(
  orders: AttributedOrder[],
  range: Range,
  campaignIds: string[],
  ads: Pick<Ad, "id" | "campaignId">[],
  currency: string,
): Commerce {
  const zero = (): CommerceTotals => ({ orders: 0, revenue: 0, currency });
  const out: Commerce = {
    state: "ready",
    at: new Date().toISOString(),
    scope: "last_visit_utm",
    totals: zero(),
    campaigns: {},
    ads: {},
    daily: [],
  };
  const ids = new Set(campaignIds),
    byAd = new Map(ads.map((a) => [a.id, a.campaignId]));
  const add = (t: CommerceTotals, n: number) => {
    t.orders++;
    t.revenue = Math.round((t.revenue + n) * 100) / 100;
  };
  for (const order of orders) {
    if (
      order.test ||
      order.cancelledAt ||
      !["PAID", "PARTIALLY_REFUNDED"].includes(order.displayFinancialStatus) ||
      !order.customerJourneySummary?.ready
    )
      continue;
    const u = order.customerJourneySummary.lastVisit?.utmParameters,
      campaign = u?.campaign?.trim(),
      ad = u?.content?.trim();
    if (
      !campaign ||
      !ids.has(campaign) ||
      (ad && byAd.has(ad) && byAd.get(ad) !== campaign)
    )
      continue;
    const date = new Date(Date.parse(order.createdAt) - 5 * 3600000)
      .toISOString()
      .slice(0, 10);
    if (date < range.since || date > range.until) continue;
    const m = order.netPaymentSet?.shopMoney,
      n = Number(m?.amount);
    if (!Number.isFinite(n) || m?.currencyCode !== currency)
      throw Error("La moneda de Shopify cambió; vuelve a consultar.");
    add(out.totals, n);
    add((out.campaigns[campaign] ??= zero()), n);
    if (ad && byAd.get(ad) === campaign) add((out.ads[ad] ??= zero()), n);
    let day = out.daily.find(
      (d) => d.date === date && d.campaignId === campaign,
    );
    if (!day)
      out.daily.push(
        (day = { date, campaignId: campaign, orders: 0, revenue: 0 }),
      );
    day.orders++;
    day.revenue = Math.round((day.revenue + n) * 100) / 100;
  }
  return out;
}

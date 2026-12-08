import assert from "node:assert/strict";
import {
  metrics,
  defaults,
  settingsSchema,
  type Campaign,
  type Snapshot,
} from "../lib/ads/model";
import {
  previousMonth,
  scopeSnapshot,
  campaignOutcome,
  evaluateCampaigns,
  performance,
} from "../lib/ads/analysis";
import { attributeOrders, type AttributedOrder } from "../lib/ads/commerce";
assert.deepEqual(previousMonth({ since: "2026-03-01", until: "2026-03-31" }), {
  since: "2026-02-01",
  until: "2026-02-28",
});
assert.deepEqual(previousMonth({ since: "2026-01-01", until: "2026-01-15" }), {
  since: "2025-12-01",
  until: "2025-12-15",
});
const msg = metrics({
    spend: 100,
    reach: 90,
    actions: [
      {
        action_type: "onsite_conversion.messaging_conversation_started_7d",
        value: 50,
      },
    ],
  }),
  sales = metrics({
    spend: 200,
    reach: 100,
    actions: [
      { action_type: "omni_purchase", value: 20 },
      { action_type: "purchase", value: 20 },
    ],
  });
const c = (id: string, m = msg): Campaign => ({
  id,
  name: id,
  objective: id === "1" ? "OUTCOME_ENGAGEMENT" : "OUTCOME_SALES",
  goals: id === "1" ? ["CONVERSATIONS"] : ["OFFSITE_CONVERSIONS"],
  destinations: id === "1" ? ["WHATSAPP"] : ["WEBSITE"],
  status: "ACTIVE",
  metrics: m,
  daily: [{ date: "2026-12-01", ...m }],
});
const now = Date.parse("2026-12-08T15:00:00Z"),
  snapshot: Snapshot = {
    schemaVersion: 2,
    at: new Date(now).toISOString(),
    accountId: "1",
    accountName: "Shared",
    currency: "USD",
    timezone: "America/Lima",
    range: { since: "2026-12-01", until: "2026-12-07" },
    totals: metrics({ spend: 300, reach: 120, actions: [] }),
    daily: [],
    campaigns: [c("1"), c("2", sales)],
    ads: [
      {
        id: "11",
        name: "Message video",
        campaignId: "1",
        campaign: "1",
        adset: "A",
        status: "ACTIVE",
        image: null,
        metrics: msg,
      },
      {
        id: "22",
        name: "Shopify video",
        campaignId: "2",
        campaign: "2",
        adset: "B",
        status: "ACTIVE",
        image: null,
        metrics: sales,
      },
    ],
  };
assert.equal(scopeSnapshot(snapshot, "1")?.totals.reach, 90);
assert.equal(scopeSnapshot(snapshot, "")?.totals.reach, 120);
assert.equal(scopeSnapshot(snapshot, "2")?.ads.length, 1);
assert.equal(scopeSnapshot(snapshot, "bad"), null);
assert.equal(campaignOutcome(c("1")), "mensajes");
assert.equal(campaignOutcome(c("2")), "compras");
assert.equal(
  performance(
    snapshot.ads[1],
    c("2"),
    defaults,
    snapshot.at,
    snapshot.range,
    now,
  ).label,
  "Sin meta de costo",
);
const rules = {
  ...defaults,
  monthlyCap: 1000,
  campaignTargets: {
    "1": { targetCost: 3, role: "principal" as const },
    "2": { targetCost: 15, role: "pruebas" as const },
  },
};
assert(settingsSchema.safeParse(rules).success);
assert.deepEqual(
  evaluateCampaigns(snapshot, rules, now).map((d) => d.action),
  ["candidato", "candidato"],
);
assert.equal(
  evaluateCampaigns(
    {
      ...snapshot,
      ads: [{ ...snapshot.ads[1], createdAt: "2026-12-06T16:00:00Z" }],
    },
    rules,
    now,
  )[0].action,
  "esperar",
);
const order = (
  campaign: string | null = "2",
  content: string | null = "22",
): AttributedOrder => ({
  createdAt: "2026-12-07T22:00:00Z",
  cancelledAt: null,
  test: false,
  displayFinancialStatus: "PAID",
  netPaymentSet: { shopMoney: { amount: "88.40", currencyCode: "PEN" } },
  customerJourneySummary: {
    ready: true,
    lastVisit: { utmParameters: { campaign, content } },
  },
});
const orders = [
  order(),
  order(null, null),
  order("outside", "99"),
  order("1", "22"),
  { ...order(), test: true },
  { ...order(), cancelledAt: "2026-12-08" },
  { ...order(), customerJourneySummary: { ready: false, lastVisit: null } },
  { ...order(), createdAt: "2026-12-01T03:00:00Z" },
];
const shop = attributeOrders(
  orders,
  snapshot.range,
  ["1", "2"],
  snapshot.ads,
  "PEN",
);
assert.equal(shop.totals.orders, 1);
assert.equal(shop.totals.revenue, 88.4);
assert.equal(shop.ads["22"].orders, 1);
assert(!shop.campaigns["1"]);
assert.equal(shop.totals.currency, "PEN");
assert.throws(() =>
  attributeOrders([order()], snapshot.range, ["2"], snapshot.ads, "USD"),
);
const refunded = {
  ...order(),
  displayFinancialStatus: "PARTIALLY_REFUNDED",
  netPaymentSet: { shopMoney: { amount: "40", currencyCode: "PEN" } },
};
assert.equal(
  attributeOrders([refunded], snapshot.range, ["2"], snapshot.ads, "PEN").totals
    .revenue,
  40,
);
assert.equal(
  metrics({
    action_values: [
      { action_type: "omni_purchase", value: "120" },
      { action_type: "purchase", value: "120" },
    ],
  }).revenue,
  120,
);
console.log(
  "PASS campaign scopes, real aggregate reach, objectives, maturity, month clipping, exact last-touch attribution, refund net, timezone and currency.",
);

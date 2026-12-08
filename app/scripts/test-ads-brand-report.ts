import assert from "node:assert/strict";
import {
  campaignBelongsToBrand,
  scopeBrandSnapshot,
  aggregateMetrics,
  SHARED_TYPHOUSE_ACCOUNT,
} from "../lib/ads/brand-scope";
import { metrics, type Snapshot, type Campaign } from "../lib/ads/model";
import {
  clientSalesSchema,
  withClientSales,
  reportedSales,
} from "../lib/reportes/client-sales";
import { computeDirecto } from "../lib/reportes/directo";
import type { MesRaw } from "../lib/reportes/typhouse";
for (const n of [
  "MIL IDEAS - NAVIDAD",
  "Mil-Ideas compras",
  "MIL_IDEAS",
  "milideas",
]) {
  assert(!campaignBelongsToBrand("little-joe", SHARED_TYPHOUSE_ACCOUNT, n));
  assert(campaignBelongsToBrand("mil-ideas", SHARED_TYPHOUSE_ACCOUNT, n));
}
assert(
  !campaignBelongsToBrand(
    "mil-ideas",
    SHARED_TYPHOUSE_ACCOUNT,
    "TYPHOUSE - ventas",
  ),
);
assert(campaignBelongsToBrand("mil-ideas", "1638735354653646", "Navidad"));
const mk = (id: string, name: string, spend: number): Campaign => ({
  id,
  name,
  status: "ACTIVE",
  objective: "OUTCOME_ENGAGEMENT",
  goals: [],
  destinations: [],
  metrics: metrics({
    spend,
    reach: 10,
    impressions: 20,
    actions: [
      {
        action_type: "onsite_conversion.messaging_conversation_started_7d",
        value: spend,
      },
    ],
  }),
  daily: [
    { date: "2026-11-01", ...metrics({ spend, reach: 10, impressions: 20 }) },
  ],
});
const cs = [
  mk("1", "TYPHOUSE", 100),
  mk("2", "MIL IDEAS", 50),
  mk("3", "TYPHOUSE 2", 25),
];
const s = {
  accountId: SHARED_TYPHOUSE_ACCOUNT,
  accountName: "shared",
  currency: "USD",
  timezone: "America/Lima",
  range: { since: "2026-11-01", until: "2026-11-30" },
  totals: aggregateMetrics(cs.map((c) => c.metrics)),
  daily: [],
  campaigns: cs,
  ads: cs.map((c) => ({
    id: c.id,
    name: c.name,
    campaignId: c.id,
    campaign: c.name,
    status: "PAUSED",
    adset: "a",
    image: null,
    metrics: c.metrics,
  })),
  at: "2026-12-08T17:00:00Z",
  comparison: {
    range: { since: "2026-10-01", until: "2026-10-31" },
    totals: aggregateMetrics(cs.map((c) => c.metrics)),
    daily: [],
    campaigns: cs,
    at: "2026-12-08T17:00:00Z",
  },
} satisfies Snapshot;
const ty = scopeBrandSnapshot(s, "little-joe"),
  mil = scopeBrandSnapshot(s, "mil-ideas");
assert.deepEqual(
  ty.ads.map((a) => a.id),
  ["1", "3"],
);
assert.deepEqual(
  mil.ads.map((a) => a.id),
  ["2"],
);
assert.equal(ty.totals.spend, 125);
assert.equal(mil.totals.spend, 50);
assert.equal(ty.totals.reach, null);
assert.equal(mil.comparison?.totals.spend, 50);
assert.equal(ty.comparison?.campaigns.length, 2);
assert.equal(ty.ads[0].status, "PAUSED");
assert.equal(s.campaigns.length, 3);
assert.equal(scopeBrandSnapshot({ ...s, campaigns: undefined }, "little-joe").totals.spend, 0);
const base: MesRaw = {
  mes: "2026-11",
  leads: 2222,
  ventasShopify: 30,
  ingresoShopify: 2127.72,
  ventasTotales: 179,
  ingresoDirecto: 11600,
  ventasOmnicanal: 11600,
  gastoAdsUsd: 832.84,
  tipoCambio: 3.465,
  igv: 0.18,
  extra: { formato: "directo", publicado: true },
};
const sales = {
  direct: { soles: 18836, pedidos: 271 },
  marketplaces: { soles: 19703, pedidos: 301 },
  total: { soles: 79800, pedidos: 380 },
};
const raw = withClientSales(base, sales, "2026-12-08T18:00:00Z"),
  m = computeDirecto(raw);
assert.equal(m.pedidosWhatsApp, 241);
assert.equal(m.solesWhatsApp, 16708.28);
assert.equal(m.solesTotales, 18836);
assert.equal(raw.ventasOmnicanal, 79800);
assert.equal(m.pedidosWeb, 30);
assert(raw.extra?.publicado);
assert.equal(reportedSales(raw)?.marketplaces?.pedidos, 301);
assert.equal(
  computeDirecto(
    withClientSales(
      {
        ...base,
        ventasShopify: 0,
        ingresoShopify: 0,
        extra: { formato: "directo", sinWeb: true },
      },
      {
        direct: { soles: 19500, pedidos: 110 },
        marketplaces: { soles: 27679, pedidos: 172 },
        total: { soles: 39503, pedidos: 196 },
      },
      "now",
    ),
  ).solesWhatsApp,
  19500,
);
assert(
  !clientSalesSchema.safeParse({ ...sales, total: { soles: 100, pedidos: 1 } })
    .success,
);
assert(
  !clientSalesSchema.safeParse({ ...sales, direct: { soles: -1, pedidos: 1 } })
    .success,
);
assert(
  !clientSalesSchema.safeParse({
    ...sales,
    direct: { soles: 100, pedidos: 1.2 },
  }).success,
);
console.log(
  "PASS: shared-account isolation, cache totals, paused results, existing WhatsApp formula and cumulative client figures",
);

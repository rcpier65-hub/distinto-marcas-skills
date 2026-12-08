import assert from "node:assert/strict";
import {
  applyDelivery,
  deliveryFields,
  deliveryLabel,
  learningLabel,
  pausedAd,
  type Delivery,
} from "../lib/ads/delivery-model";
import { metrics, type Snapshot } from "../lib/ads/model";
const m = metrics({
  spend: 56.45,
  actions: [{ action_type: "purchase", value: "5" }],
});
const s: Snapshot = {
  accountId: "1",
  accountName: "Test",
  currency: "USD",
  timezone: "America/Lima",
  range: { since: "2026-12-01", until: "2026-12-08" },
  at: "2026-12-08T12:00:00Z",
  totals: m,
  daily: [{ date: "2026-12-04", ...m }],
  ads: ["11", "22", "33"].map((id) => ({
    id,
    name: id,
    campaignId: "2",
    campaign: "Sales",
    adset: "A",
    status: "ACTIVE",
    image: null,
    metrics: m,
  })),
  campaigns: [
    {
      id: "2",
      name: "Sales",
      objective: "OUTCOME_SALES",
      status: "ACTIVE",
      goals: [],
      destinations: [],
      metrics: m,
      daily: [],
    },
  ],
};
const d: Delivery = {
  accountId: "1",
  at: "2026-12-08T13:00:00Z",
  ads: [
    {
      id: "11",
      status: "PAUSED",
      configuredStatus: "PAUSED",
      learningStatus: "LEARNING",
      campaignId: "2",
      campaignStatus: "ACTIVE",
    },
    {
      id: "22",
      status: "ACTIVE",
      configuredStatus: "ACTIVE",
      learningStatus: "LEARNING",
      campaignId: "2",
      campaignStatus: "ACTIVE",
    },
  ],
};
const out = applyDelivery(s, d);
assert.equal(out.ads.length, 3);
assert.equal(out.ads[0].metrics.purchases, 5);
assert.equal(out.ads[0].status, "PAUSED");
assert.equal(out.ads[2].status, "UNKNOWN");
assert.equal(out.ads.filter((a) => a.status === "ACTIVE").length, 1);
assert.deepEqual(out.totals, s.totals);
assert.deepEqual(out.daily, s.daily);
assert.equal(out.at, s.at);
assert.equal(out.deliveryAt, d.at);
assert.equal(applyDelivery(s, { ...d, accountId: "other" }), s);
assert.equal(applyDelivery(out, { ...d, at: "2026-12-08T11:00:00Z" }), out);
assert.deepEqual(
  deliveryFields({
    effective_status: "ACTIVE",
    adset: { learning_stage_info: { conversions: 0 } },
  }),
  { status: "ACTIVE", configuredStatus: null, learningStatus: null },
);
assert.equal(learningLabel(null), "Aprendizaje no informado");
assert.equal(learningLabel("LEARNING"), "En aprendizaje");
assert.equal(learningLabel("SUCCESS"), "Aprendizaje completado");
assert.equal(learningLabel("FAIL"), "Aprendizaje limitado");
assert.equal(learningLabel("FUTURE_STATUS"), "Aprendizaje no informado");
assert.equal(deliveryLabel({ status: "CAMPAIGN_PAUSED" }), "Campaña apagada");
assert(pausedAd({ status: "ADSET_PAUSED" }));
assert(!pausedAd({ status: "PENDING_REVIEW" }));
console.log(
  "PASS: status refresh preserves sales, pauses/learning, unknown states, account isolation and late-response protection",
);

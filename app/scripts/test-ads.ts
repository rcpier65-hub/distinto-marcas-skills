import assert from "node:assert/strict";
import {
  metrics,
  settingsSchema,
  dateRangeSchema,
  evaluate,
  queue,
  defaults,
  type Content,
  type Snapshot,
} from "../lib/ads/model";
const m = metrics({
  spend: "100",
  actions: [
    { action_type: "omni_purchase", value: "5" },
    { action_type: "purchase", value: "5" },
    {
      action_type: "onsite_conversion.messaging_conversation_started_7d",
      value: "40",
    },
  ],
});
assert.equal(m.purchases, 5);
assert.equal(m.conversations, 40);
assert.equal(metrics(null).conversations, null);
assert.equal(metrics({ actions: [] }).conversations, 0);
assert(!settingsSchema.safeParse({ ...defaults, mode: "live" }).success);
assert(!settingsSchema.safeParse({ ...defaults, monthlyCap: -1 }).success);
assert(
  !dateRangeSchema.safeParse({ since: "2026-01-01", until: "2026-12-01" })
    .success,
);
assert(
  !dateRangeSchema.safeParse({ since: "2026-02-30", until: "2026-03-01" })
    .success,
);
const c: Content = {
  id: "1",
  nombre: "QA",
  edited: true,
  approved: true,
  changed: false,
  url: "https://example.com/video.mp4",
  thumbnail: null,
  fingerprint: "a",
  stage: "cola",
  createdAt: "2026-11-01",
  adId: null,
};
assert.equal(
  queue(
    [
      c,
      { ...c, id: "2", changed: true },
      { ...c, id: "3", approved: false },
      { ...c, id: "4", adId: "123" },
    ],
    defaults,
  ).length,
  1,
);
assert.deepEqual(
  queue([c, { ...c, id: "2" }, { ...c, id: "3" }], defaults).map(
    (c) => c.queueState,
  ),
  ["Próxima prueba", "Próxima prueba", "En espera"],
);
const now = Date.parse("2026-12-08T15:00:00Z"),
  s: Snapshot = {
    at: new Date(now).toISOString(),
    accountId: "1",
    accountName: "QA",
    currency: "PEN",
    timezone: "America/Lima",
    range: { since: "2026-12-01", until: "2026-12-07" },
    totals: m,
    daily: [],
    ads: [
      {
        id: "1",
        name: "QA",
        campaignId: "1",
        campaign: "QA",
        adset: "QA",
        status: "ACTIVE",
        image: null,
        metrics: m,
      },
    ],
  };
assert.equal(evaluate(s, defaults, now)[0].action, "esperar");
const rules = { ...defaults, targetCost: 3, monthlyCap: 1000 };
assert.equal(evaluate(s, rules, now)[0].action, "candidato");
assert.equal(
  evaluate({ ...s, at: "2026-12-07T10:00:00Z" }, rules, now)[0].action,
  "esperar",
);
assert.equal(
  evaluate({ ...s, range: { ...s.range, until: "2026-12-08" } }, rules, now)[0]
    .action,
  "esperar",
);
assert.equal(
  evaluate(
    { ...s, ads: [{ ...s.ads[0], metrics: metrics(null) }] },
    rules,
    now,
  )[0].action,
  "esperar",
);
assert.equal(
  evaluate({ ...s, ads: [{ ...s.ads[0], status: "PAUSED" }] }, rules, now)[0]
    .action,
  "esperar",
);
console.log(
  "PASS Ads: no resultados inventados ni doble conteo, aprobación/versiones/cola, topes, datos maduros y bloqueo de ejecución.",
);

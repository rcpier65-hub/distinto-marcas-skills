import assert from "node:assert/strict";
import {
  automationSchema,
  closedWindow,
  mcpPayload,
  relativeDecisions,
  type Sample,
} from "../lib/ads/automation-model";
const s = (
  id: string,
  results: number | null,
  spend: number | null,
  ageDays = 10,
): Sample => ({ id, results, spend, ageDays, status: "ACTIVE" });
assert.equal(
  automationSchema.safeParse({
    strategy: "test_campaign",
    mainAdsetId: "1",
    testAdsetId: "1",
    templateAdId: "3",
  }).success,
  false,
);
assert.equal(
  automationSchema.safeParse({
    strategy: "same_adset",
    mainAdsetId: "1",
    templateAdId: "3",
    daily_budget: 999,
  }).success,
  false,
);
assert.equal(
  automationSchema.parse({
    strategy: "same_adset",
    mainAdsetId: "1",
    templateAdId: "3",
  }).minDays,
  7,
);
assert.deepEqual(closedWindow(Date.parse("2026-12-08T06:00:00Z")), {
  since: "2026-11-08",
  until: "2026-12-05",
});
let d = relativeDecisions([
  s("best", 200, 200),
  s("ok", 180, 220),
  s("weak", 0, 200),
  s("new", 0, 200, 2),
  s("low", 0, 1),
  s("missing", null, 100),
]);
assert.equal(d.find((x) => x.id === "best")!.action, "keep");
assert.equal(d.find((x) => x.id === "weak")!.action, "pause");
for (const id of ["new", "low", "missing"])
  assert.equal(d.find((x) => x.id === id)!.action, "wait");
d = relativeDecisions([s("one", 1, 10), s("two", 2, 100)]);
assert(d.every((x) => x.action === "wait"));
assert.deepEqual(mcpPayload({ structuredContent: { ad_id: "123" } }), {
  ad_id: "123",
});
assert.deepEqual(
  mcpPayload({
    content: [{ type: "text", text: '{"result":{"video_id":"123"}}' }],
  }),
  { video_id: "123" },
);
assert.throws(() =>
  mcpPayload({ isError: true, structuredContent: { error: "denied" } }),
);
assert.throws(() =>
  mcpPayload({
    structuredContent: { active_errors: [{ message: "invalid" }] },
  }),
);
console.log(
  "PASS relative performance: no fixed CPA, low delivery protected, attribution delay, typed configuration, MCP error handling",
);

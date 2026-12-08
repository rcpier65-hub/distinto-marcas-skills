import { z } from "zod";
const id = z.string().regex(/^\d+$/);
export const automationSchema = z
  .object({
    strategy: z.enum(["same_adset", "test_campaign"]),
    mainAdsetId: id,
    testAdsetId: id.nullable().default(null),
    templateAdId: id,
    autoQueue: z.boolean().default(true),
    maxTests: z.number().int().min(1).max(5).default(2),
    minDays: z.number().int().min(7).max(30).default(7),
    minResults: z.number().int().min(10).max(100).default(20),
    cooldownHours: z.number().int().min(48).max(168).default(48),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (
      v.strategy === "test_campaign" &&
      (!v.testAdsetId || v.testAdsetId === v.mainAdsetId)
    )
      ctx.addIssue({
        code: "custom",
        message: "Elige un conjunto en otra campaña para las pruebas.",
      });
  });
export type AutomationConfig = z.infer<typeof automationSchema>;
export type Sample = {
  id: string;
  spend: number | null;
  results: number | null;
  ageDays: number;
  status: string;
};
export type Verdict = {
  id: string;
  action: "wait" | "keep" | "pause";
  reason: string;
};
// Conservative operational heuristic, not a randomized A/B test or proof of profitability.
// Compare only the SAME ad set / optimization event / closed attribution window.
// Exact Poisson upper bound for zero results; wide approximation otherwise.
export function relativeDecisions(
  samples: Sample[],
  minDays = 7,
  minResults = 20,
): Verdict[] {
  const valid = samples.filter(
    (x) =>
      x.status === "ACTIVE" &&
      x.ageDays >= minDays &&
      x.spend !== null &&
      x.spend > 0 &&
      x.results !== null &&
      x.results >= minResults,
  );
  const sorted = [...valid].sort(
    (a, b) => a.spend! / a.results! - b.spend! / b.results!,
  );
  const leader = sorted[0];
  return samples.map((a) => {
    const wait = (reason: string): Verdict => ({
      id: a.id,
      action: "wait",
      reason,
    });
    if (a.status !== "ACTIVE") return wait("No está en entrega activa.");
    if (a.ageDays < minDays)
      return wait("La prueba todavía necesita días completos.");
    if (a.spend === null || a.results === null || a.spend <= 0)
      return wait("Sin evidencia suficiente de entrega.");
    if (!leader || valid.length < 2)
      return wait("Faltan resultados comparables en este conjunto.");
    const rate = leader.results! / leader.spend!;
    const lowerLeader =
      Math.max(0, leader.results! - 2.58 * Math.sqrt(leader.results!)) /
      leader.spend!;
    const upper =
      (a.results === 0
        ? 5.3
        : a.results + 2.58 * Math.sqrt(a.results + 1) + 3) / a.spend;
    if (
      a.id !== leader.id &&
      a.spend * rate >= minResults &&
      upper < lowerLeader * 0.75
    )
      return {
        id: a.id,
        action: "pause",
        reason:
          "Rinde claramente por debajo de la referencia del mismo conjunto, con entrega y tiempo suficientes.",
      };
    if (a.results >= minResults && a.results / a.spend >= rate * 0.8)
      return {
        id: a.id,
        action: "keep",
        reason:
          "Rendimiento cercano a los mejores del conjunto; conservar y seguir observando.",
      };
    return wait(
      "Conservar la prueba: la diferencia todavía no es concluyente.",
    );
  });
}
export function closedWindow(now = Date.now()) {
  // Leave two full days for delayed conversions; never optimize on today's partial data.
  const day = new Date(now - 5 * 3600000).toISOString().slice(0, 10);
  const end = Date.parse(day) - 3 * 86400000;
  return {
    since: new Date(end - 27 * 86400000).toISOString().slice(0, 10),
    until: new Date(end).toISOString().slice(0, 10),
  };
}
export function mcpPayload(raw: unknown): Record<string, unknown> {
  const r = raw as Record<string, unknown>;
  let value = r.structuredContent;
  if (!value && Array.isArray(r.content)) {
    for (const c of r.content)
      if (c.type === "text") {
        try {
          value = JSON.parse(c.text);
          break;
        } catch {
          /* non-JSON preamble */
        }
      }
  }
  if (!value || typeof value !== "object")
    throw new Error("Respuesta de Meta sin datos verificables.");
  let out = value as Record<string, unknown>;
  if (out.result && typeof out.result === "object")
    out = out.result as Record<string, unknown>;
  if (
    r.isError ||
    out.error ||
    out.success === false ||
    out.error_category ||
    (Array.isArray(out.active_errors) && out.active_errors.length)
  )
    throw new Error(
      "Meta rechazó la operación; revisa el anuncio y sus permisos en Meta.",
    );
  return out;
}

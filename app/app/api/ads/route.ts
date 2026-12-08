import { z } from "zod";
import {
  adsActor,
  load,
  refresh,
  saveSettings,
  manager,
} from "@/lib/ads/server";
import { dateRangeSchema, settingsSchema, evaluate } from "@/lib/ads/model";
import {
  brandAccess,
  body,
  failure,
  StrategyError,
} from "@/lib/estrategia/access";
import { strategyDB } from "@/lib/estrategia/db";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const querySchema = z.object({
  marca: z.string().min(1).max(100),
  since: z.string(),
  until: z.string(),
});
export async function GET(req: Request) {
  try {
    const a = await adsActor(req),
      q = querySchema.parse(Object.fromEntries(new URL(req.url).searchParams));
    return Response.json(await load(a, q.marca, dateRangeSchema.parse(q)), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
const input = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("refresh"),
    marca: z.string(),
    range: dateRangeSchema,
  }),
  z.object({
    action: z.literal("settings"),
    marca: z.string(),
    settings: settingsSchema,
    revision: z.number().int().nonnegative(),
  }),
  z.object({
    action: z.literal("simulate"),
    marca: z.string(),
    range: dateRangeSchema,
  }),
  z.object({
    action: z.literal("link"),
    marca: z.string(),
    range: dateRangeSchema,
    contentId: z.uuid(),
    fingerprint: z.string(),
    adId: z.string().regex(/^\d+$/),
    stage: z.enum(["prueba", "ganador", "pausado"]),
  }),
]);
export async function POST(req: Request) {
  try {
    const a = await adsActor(req),
      d = input.parse(await body(req));
    if (d.action === "refresh") await refresh(a, d.marca, d.range);
    if (d.action === "settings")
      await saveSettings(a, d.marca, d.settings, d.revision);
    if (d.action === "simulate") {
      manager(a);
      const w = await load(a, d.marca, d.range),
        decisions = evaluate(w.snapshot, w.settings);
      await strategyDB().query(
        "INSERT INTO ads_activity(marca_id,actor_id,action,detail) VALUES($1,$2,$3,$4)",
        [
          w.brand.id,
          a.user.id,
          "Simulación",
          JSON.stringify({
            range: d.range,
            decisions,
            execution: "Sin cambios en Meta",
          }),
        ],
      );
      return Response.json(
        { ok: true, decisions },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    if (d.action === "link") {
      manager(a);
      const w = await load(a, d.marca, d.range),
        c = w.contents.find((x) => x.id === d.contentId);
      if (!c || !w.snapshot?.ads.some((x) => x.id === d.adId))
        throw new StrategyError(
          "Contenido o anuncio fuera de esta marca.",
          404,
        );
      if (
        !c.approved ||
        c.changed ||
        !c.edited ||
        c.fingerprint !== d.fingerprint
      )
        throw new StrategyError(
          "La versión cambió o todavía no está aprobada.",
          409,
        );
      await brandAccess(a, d.marca);
      const { rowCount } = await strategyDB().query(
        `UPDATE ads_content_state SET ad_id=$1,account_id=$2,stage=$3,updated_at=now() WHERE publicacion_id=$4 AND fingerprint=$5 AND approved_fingerprint=$5`,
        [d.adId, w.snapshot.accountId, d.stage, c.id, d.fingerprint],
      );
      if (!rowCount)
        throw new StrategyError(
          "El contenido cambió. Actualiza antes de vincularlo.",
          409,
        );
      await strategyDB().query(
        "INSERT INTO ads_activity(marca_id,actor_id,action,detail) VALUES($1,$2,$3,$4)",
        [
          w.brand.id,
          a.user.id,
          "Anuncio vinculado",
          JSON.stringify({ contentId: c.id, adId: d.adId, stage: d.stage }),
        ],
      );
    }
    return Response.json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}

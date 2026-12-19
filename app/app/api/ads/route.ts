import { z } from "zod";
import {
  adsActor,
  load,
  refresh,
  saveSettings,
  manager,
} from "@/lib/ads/server";
import { dateRangeSchema, settingsSchema, ready } from "@/lib/ads/model";
import {
  campaigns,
  scopeSnapshot,
  evaluateCampaigns,
} from "@/lib/ads/analysis";
import {
  brandAccess,
  body,
  failure,
  StrategyError,
} from "@/lib/estrategia/access";
import { strategyDB, transaction } from "@/lib/estrategia/db";
import { refreshDelivery } from "@/lib/ads/delivery";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const querySchema = z.object({
  marca: z.string().min(1).max(100),
  source: z.string().regex(/^\d*$/).optional(),
  since: z.string(),
  until: z.string(),
});
export async function GET(req: Request) {
  try {
    const a = await adsActor(req),
      q = querySchema.parse(Object.fromEntries(new URL(req.url).searchParams));
    return Response.json(
      await load(a, q.marca, dateRangeSchema.parse(q), q.source),
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (e) {
    return failure(e);
  }
}
const input = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("delivery"),
    marca: z.string(),
    range: dateRangeSchema,
    source: z.string().regex(/^\d*$/).optional(),
  }),
  z.object({
    action: z.literal("refresh"),
    marca: z.string(),
    range: dateRangeSchema,
    source: z.string().regex(/^\d*$/).optional(),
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
    source: z.string().regex(/^\d*$/).optional(),
    campaignId: z.string().regex(/^\d*$/).default(""),
  }),
  z.object({
    action: z.literal("select"),
    marca: z.string(),
    range: dateRangeSchema,
    source: z.string().regex(/^\d*$/).optional(),
    campaignId: z.string().regex(/^\d+$/),
    items: z
      .array(z.object({ id: z.uuid(), fingerprint: z.string().max(100) }))
      .max(10),
  }),
  z.object({
    action: z.literal("link"),
    marca: z.string(),
    range: dateRangeSchema,
    source: z.string().regex(/^\d*$/).optional(),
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
    if (d.action === "delivery")
      return Response.json(
        { delivery: await refreshDelivery(a, d.marca, d.range, d.source) },
        { headers: { "Cache-Control": "no-store" } },
      );
    if (d.action === "refresh") await refresh(a, d.marca, d.range, d.source);
    if (d.action === "settings")
      await saveSettings(a, d.marca, d.settings, d.revision);
    if (d.action === "simulate") {
      manager(a);
      const w = await load(a, d.marca, d.range, d.source),
        scoped = scopeSnapshot(w.snapshot, d.campaignId);
      if (d.campaignId && !scoped)
        throw new StrategyError("Campaña fuera de esta cuenta.", 404);
      const decisions = evaluateCampaigns(scoped, w.settings);
      await strategyDB().query(
        "INSERT INTO ads_activity(marca_id,actor_id,action,detail) VALUES($1,$2,$3,$4)",
        [
          w.brand.id,
          a.user.id,
          "Simulación",
          JSON.stringify({
            range: d.range,
            campaignId: d.campaignId,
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
    if (d.action === "select") {
      manager(a);
      const w = await load(a, d.marca, d.range, d.source);
      if (
        !w.snapshot ||
        !campaigns(w.snapshot).some((c) => c.id === d.campaignId)
      )
        throw new StrategyError(
          "Consulta una campaña de esta cuenta primero.",
          404,
        );
      if (
        d.items.length > w.settings.maxTests ||
        new Set(d.items.map((i) => i.id)).size !== d.items.length
      )
        throw new StrategyError(
          `Selecciona hasta ${w.settings.maxTests} videos por tanda.`,
          422,
        );
      for (const item of d.items) {
        const c = w.contents.find((c) => c.id === item.id);
        if (!c || !ready(c) || c.fingerprint !== item.fingerprint)
          throw new StrategyError(
            "Un video cambió o no está editado y aprobado para Ads. Actualiza la biblioteca.",
            409,
          );
      }
      await transaction(async (db) => {
        await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
          `ads-selection:${w.brand.id}`,
        ]);
        await db.query(
          "UPDATE ads_content_state s SET target_campaign_id=NULL,selected_fingerprint=NULL,selected_at=NULL FROM publicaciones p WHERE p.id=s.publicacion_id AND p.marca_id=$1 AND s.target_campaign_id=$2",
          [w.brand.id, d.campaignId],
        );
        for (const item of d.items) {
          const r = await db.query(
            `UPDATE ads_content_state s SET target_campaign_id=$1,selected_fingerprint=$2,selected_at=now(),updated_at=now() FROM publicaciones p WHERE s.publicacion_id=$3 AND p.marca_id=$4 AND s.fingerprint=$2 AND s.approved_fingerprint=$2 AND s.ad_id IS NULL AND p.id=s.publicacion_id AND p.editado=true AND (p.video_aprobado=true OR p.aprobado_cliente_at IS NOT NULL) AND p.archived_at IS NULL AND p.estado<>'archivado' AND EXISTS(SELECT 1 FROM unnest(p.objetivos) o WHERE lower(trim(o)) IN ('anuncio','ads','video ads'))`,
            [d.campaignId, item.fingerprint, item.id, w.brand.id],
          );
          if (!r.rowCount)
            throw new StrategyError(
              "El contenido cambió mientras seleccionabas. Actualiza e inténtalo otra vez.",
              409,
            );
        }
        await db.query(
          "INSERT INTO ads_activity(marca_id,actor_id,action,detail) VALUES($1,$2,$3,$4)",
          [
            w.brand.id,
            a.user.id,
            "Tanda preparada",
            JSON.stringify({
              campaignId: d.campaignId,
              contentIds: d.items.map((i) => i.id),
              execution: "Selección guardada; sin publicación ni gasto en Meta",
            }),
          ],
        );
      });
    }
    if (d.action === "link") {
      manager(a);
      const w = await load(a, d.marca, d.range, d.source),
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

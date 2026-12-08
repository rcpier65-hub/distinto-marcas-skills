import { z } from "zod";
import { adsActor, manager } from "@/lib/ads/server";
import { brandAccess, body, failure } from "@/lib/estrategia/access";
import { automationSchema } from "@/lib/ads/automation-model";
import { automationOptions } from "@/lib/ads/automation-meta";
import {
  automationState,
  saveAutomation,
  stopAutomation,
  runAutomation,
  executionPermission,
} from "@/lib/ads/automation";
import { strategyDB } from "@/lib/estrategia/db";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
export async function GET(req: Request) {
  try {
    const a = await adsActor(req),
      q = new URL(req.url).searchParams;
    const b = await brandAccess(a, q.get("marca") || "");
    const state = {
      ...(await automationState(b.id)),
      executionPermission: await executionPermission(),
      canAuthorizeMeta: a.access.owner,
    };
    if (q.get("options") === "1" && a.manager) {
      try {
        const o = await automationOptions(b.id);
        return Response.json(
          {
            ...state,
            options: {
              accountId: o.accountId,
              currency: o.currency,
              adsets: o.adsets,
              templates: o.templates,
            },
          },
          { headers: { "Cache-Control": "no-store" } },
        );
      } catch {
        return Response.json(
          {
            ...state,
            optionsError:
              "No se pudieron consultar los destinos en Meta. Puedes detener el motor y volver a actualizar.",
          },
          { headers: { "Cache-Control": "no-store" } },
        );
      }
    }
    return Response.json(state, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return failure(e);
  }
}
const input = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    marca: z.string(),
    config: automationSchema,
    enabled: z.boolean(),
    revision: z.number().int().nonnegative(),
  }),
  z.object({ action: z.literal("stop"), marca: z.string() }),
  z.object({ action: z.literal("run"), marca: z.string() }),
]);
export async function POST(req: Request) {
  try {
    const a = await adsActor(req);
    manager(a);
    const d = input.parse(await body(req)),
      b = await brandAccess(a, d.marca);
    if (d.action === "save")
      await saveAutomation(a, b.id, d.config, d.enabled, d.revision);
    if (d.action === "stop") {
      await stopAutomation(b.id);
      await strategyDB().query(
        "INSERT INTO ads_activity(marca_id,actor_id,action,detail) VALUES($1,$2,$3,$4)",
        [
          b.id,
          a.user.id,
          "Automatización detenida",
          {
            note: "Se detienen decisiones nuevas; los anuncios publicados conservan su estado en Meta.",
          },
        ],
      );
    }
    if (d.action === "run") await runAutomation(b.id);
    return Response.json({ ok: true, ...(await automationState(b.id)) });
  } catch (e) {
    return failure(e);
  }
}

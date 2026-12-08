import { z } from "zod";
import { adsActor, load } from "@/lib/ads/server";
import { body, failure, StrategyError } from "@/lib/estrategia/access";
import { strategyDB, transaction } from "@/lib/estrategia/db";
import { dateRangeSchema, queue } from "@/lib/ads/model";
import {
  scopeSnapshot,
  campaigns,
  evaluateCampaigns,
  commerceTotals,
} from "@/lib/ads/analysis";
export const runtime = "nodejs";
export const maxDuration = 120;
const input = z.object({
  marca: z.string().min(1).max(100),
  prompt: z.string().trim().min(1).max(3000),
  range: dateRangeSchema,
  campaignId: z.string().regex(/^\d*$/).default(""),
});
export async function POST(req: Request) {
  let id: string | undefined;
  try {
    const a = await adsActor(req),
      d = input.parse(await body(req)),
      w = await load(a, d.marca, d.range);
    const snapshot = scopeSnapshot(w.snapshot, d.campaignId);
    if (d.campaignId && !snapshot)
      throw new StrategyError("Campaña fuera de esta cuenta.", 404);
    const url = process.env.ADS_AGENT_URL,
      secret = process.env.ADS_AGENT_SECRET;
    if (!url || !secret)
      throw new StrategyError(
        "La conexión con Claude todavía no está configurada.",
        503,
      );
    id = await transaction(async (db) => {
      await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `ads-chat:${w.brand.id}:${a.user.id}`,
      ]);
      await db.query(
        "UPDATE ads_chat SET state='error',finished_at=now() WHERE marca_id=$1 AND user_id=$2 AND state='pending' AND created_at<now()-interval '3 minutes'",
        [w.brand.id, a.user.id],
      );
      const existing = await db.query(
        "SELECT count(*) FILTER(WHERE state='pending') AS pending,count(*) FILTER(WHERE created_at>now()-interval '1 hour') AS recent FROM ads_chat WHERE marca_id=$1 AND user_id=$2",
        [w.brand.id, a.user.id],
      );
      if (Number(existing.rows[0].pending))
        throw new StrategyError(
          "Claude ya está respondiendo. Espera un momento.",
          429,
        );
      if (Number(existing.rows[0].recent) >= 15)
        throw new StrategyError(
          "Alcanzaste 15 consultas por hora para esta marca. Intenta más tarde.",
          429,
        );
      const saved = await db.query(
        "INSERT INTO ads_chat(marca_id,user_id,prompt) VALUES($1,$2,$3) RETURNING id",
        [w.brand.id, a.user.id, d.prompt],
      );
      return saved.rows[0].id;
    });
    const context = {
      brand: { id: w.brand.id, name: w.brand.nombre },
      range: d.range,
      campaign:
        campaigns(w.snapshot).find((c) => c.id === d.campaignId) ??
        "Todas las campañas de la cuenta; puede incluir varias marcas",
      shopify: {
        totals: commerceTotals(snapshot?.commerce, d.campaignId),
        method:
          "Última visita con IDs UTM exactos, cobrado neto, moneda de Shopify. No equivale a todas las ventas ni dividir monedas distintas.",
      },
      settings: w.settings,
      budget: w.budget,
      execution: "SIMULACION; no hay herramientas de escritura",
      snapshot: snapshot
        ? {
            at: snapshot.at,
            accountCurrency: snapshot.currency,
            totals: snapshot.totals,
            daily: snapshot.daily
              .slice(-31)
              .map((x) => ({
                date: x.date,
                spend: x.spend,
                conversations: x.conversations,
                leads: x.leads,
                purchases: x.purchases,
              })),
            ads: snapshot.ads.slice(0, 40).map((x) => ({
              id: x.id,
              name: x.name.slice(0, 200),
              metrics: x.metrics,
              status: x.status,
            })),
          }
        : null,
      contents: queue(w.contents, w.settings)
        .slice(0, 10)
        .map((x) => ({
          id: x.id,
          title: x.nombre.slice(0, 200),
          state: x.queueState,
        })),
      decisions: evaluateCampaigns(snapshot, w.settings).slice(0, 20),
      integrations: w.integrations,
      history: w.chat
        .filter((x) => x.state === "ready")
        .slice(-3)
        .map((x) => ({ prompt: x.prompt, answer: x.answer?.slice(0, 3000) })),
    };
    const r = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prompt: d.prompt, context }),
      signal: AbortSignal.timeout(110000),
      redirect: "error",
      cache: "no-store",
    }).catch(() => null);
    const result = r ? await r.json().catch(() => null) : null;
    if (!r?.ok || typeof result?.answer !== "string")
      throw new StrategyError(
        r?.status === 429
          ? "El agente está atendiendo otra consulta. Reintenta en un momento."
          : "Claude no completó la respuesta. Puede estar sin cupo o temporalmente desconectado.",
        503,
      );
    const { rows } = await strategyDB().query(
      "UPDATE ads_chat SET state='ready',answer=$1,finished_at=now() WHERE id=$2 RETURNING id,prompt,answer,state,created_at",
      [result.answer.slice(0, 24000), id],
    );
    return Response.json(
      { message: rows[0] },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    if (id)
      await strategyDB()
        .query(
          "UPDATE ads_chat SET state='error',finished_at=now() WHERE id=$1",
          [id],
        )
        .catch(() => {});
    return failure(e);
  }
}

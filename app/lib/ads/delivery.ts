import "server-only";
import {
  brandAccess,
  StrategyError,
  type Actor,
} from "@/lib/estrategia/access";
import { strategyDB } from "@/lib/estrategia/db";
import { adsSource } from "./sources";
import { scopeBrandSnapshot } from "./brand-scope";
import { readAdDelivery } from "./meta";
import { applyDelivery, type Delivery } from "./delivery-model";
import type { Range, Snapshot } from "./model";

// Read-only in Meta. Cache delivery separately from dated sales/attribution metrics.
export async function refreshDelivery(
  actor: Actor,
  slug: string,
  range: Range,
  source = "",
) {
  const brand = await brandAccess(actor, slug),
    binding = (await adsSource(brand.id, source)).selected;
  if (!binding?.id)
    throw new StrategyError("Conecta Meta para consultar los estados.", 409);
  const db = await strategyDB().connect();
  const key = [brand.id, binding.id, range.since, range.until];
  try {
    const lock = await db.query(
      "SELECT pg_try_advisory_lock(hashtext($1)) AS ok",
      [`ads:${brand.id}`],
    );
    if (!lock.rows[0].ok)
      throw new StrategyError(
        "Ya se está consultando Meta. El estado se actualizará en breve.",
        429,
      );
    const { rows } = await db.query(
      "SELECT data FROM ads_snapshots WHERE marca_id=$1 AND account_id=$2 AND since_date=$3 AND until_date=$4",
      key,
    );
    const stored = rows[0]?.data as Snapshot | undefined;
    const snapshot = stored ? scopeBrandSnapshot(stored, slug) : undefined;
    if (!snapshot)
      throw new StrategyError(
        "Consulta las métricas de Meta para este periodo primero.",
        409,
      );
    if (
      snapshot.deliveryAt &&
      Date.now() - Date.parse(snapshot.deliveryAt) < 30000
    ) {
      return {
        accountId: snapshot.accountId,
        at: snapshot.deliveryAt,
        ads: snapshot.ads.map((a) => ({
          id: a.id,
          status: a.status,
          configuredStatus: a.configuredStatus ?? null,
          learningStatus: a.learningStatus ?? null,
          campaignId: a.campaignId,
          campaignStatus:
            snapshot.campaigns?.find((c) => c.id === a.campaignId)?.status ??
            null,
        })),
      } satisfies Delivery;
    }
    const all = await readAdDelivery(binding.id);
    const delivery = {
      ...all,
      ads: all.ads.filter((a) => snapshot.ads.some((s) => s.id === a.id)),
    };
    if ((await adsSource(brand.id, source)).selected?.id !== binding.id)
      throw new StrategyError("Cambió la cuenta; vuelve a consultar.", 409);
    // Same advisory lock as the full refresh; no sales, attribution or updated_at changes.
    await db.query(
      "UPDATE ads_snapshots SET data=$5 WHERE marca_id=$1 AND account_id=$2 AND since_date=$3 AND until_date=$4",
      [...key, JSON.stringify(applyDelivery(snapshot, delivery))],
    );
    return delivery;
  } finally {
    await db
      .query("SELECT pg_advisory_unlock(hashtext($1))", [`ads:${brand.id}`])
      .catch(() => {});
    db.release();
  }
}

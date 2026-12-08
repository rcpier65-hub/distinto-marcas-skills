import "server-only";
import { transaction } from "@/lib/estrategia/db";
import { DATA_MENSUAL, type MesRaw } from "./typhouse";
/** Refresh and manual edits share the lock, so a slow provider never overwrites new client figures. */
export async function updateReport(
  slug: string,
  mes: string,
  change: (raw: MesRaw | null) => MesRaw,
) {
  return transaction(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      `report:${slug}:${mes}`,
    ]);
    const { rows } = await db.query(
      "SELECT datos FROM reportes_mensuales WHERE marca_slug=$1 AND mes=$2 FOR UPDATE",
      [slug, mes],
    );
    const prev =
      rows[0]?.datos ??
      (slug === "little-joe"
        ? DATA_MENSUAL.find((m) => m.mes === mes)
        : null) ??
      null;
    const raw = change(prev);
    await db.query(
      "INSERT INTO reportes_mensuales(marca_slug,mes,datos) VALUES($1,$2,$3) ON CONFLICT(marca_slug,mes) DO UPDATE SET datos=EXCLUDED.datos,updated_at=now()",
      [slug, mes, JSON.stringify(raw)],
    );
    return raw;
  });
}

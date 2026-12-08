import { timingSafeEqual } from "node:crypto";
import { strategyDB } from "@/lib/estrategia/db";
import { runAutomation } from "@/lib/ads/automation";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
export async function POST(req: Request) {
  const expected = `Bearer ${process.env.CRON_SECRET || ""}`,
    actual = req.headers.get("authorization") || "";
  if (
    !process.env.CRON_SECRET ||
    actual.length !== expected.length ||
    !timingSafeEqual(Buffer.from(actual), Buffer.from(expected))
  )
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.ADS_AUTOMATION_WORKER_ENABLED !== "1")
    return Response.json({ enabled: false });
  const plans = (
    await strategyDB().query(
      "SELECT marca_id FROM ads_automation_plans WHERE enabled=true ORDER BY last_run_at NULLS FIRST LIMIT 5",
    )
  ).rows;
  const results = [];
  for (const p of plans) {
    try {
      await runAutomation(p.marca_id);
      results.push({ marca: p.marca_id, ok: true });
    } catch {
      await strategyDB().query(
        "UPDATE ads_automation_plans SET last_run_at=now(),last_result=$2 WHERE marca_id=$1",
        [
          p.marca_id,
          {
            error:
              "No se completó la lectura o cambió la configuración. Revisa el flujo; no se realizarán acciones sin datos válidos.",
          },
        ],
      );
      results.push({ marca: p.marca_id, ok: false });
    }
  }
  return Response.json({ results });
}

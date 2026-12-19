import "server-only";
import { strategyDB } from "@/lib/estrategia/db";
import { wahaSendText } from "@/lib/integrations/waha";

// Avisos del agente de Ads por WhatsApp. Cada (plan, clave) se manda una sola vez.
// Un fallo de WhatsApp nunca detiene el motor: queda registrado en ads_alerts.
export async function avisar(
  plan: { id: string; marca_id: string; account_id: string; config: { avisoWhatsapp?: string | null } },
  clave: string,
  texto: string,
  adId?: string | null,
) {
  try {
    const db = strategyDB();
    const destino = plan.config.avisoWhatsapp || null;
    const marca = (await db.query("SELECT nombre FROM marcas WHERE id=$1", [plan.marca_id])).rows[0]?.nombre || "Marca";
    const link = adId && /^\d+$/.test(adId)
      ? `\nhttps://adsmanager.facebook.com/adsmanager/manage/ads?act=${plan.account_id}&selected_ad_ids=${adId}`
      : "";
    const cuerpo = `🤖 Agente de Ads · ${marca}\n${texto}${link}`.slice(0, 3500);
    const ins = await db.query(
      "INSERT INTO ads_alerts(plan_id,clave,texto,destino,estado) VALUES($1,$2,$3,$4,$5) ON CONFLICT(plan_id,clave) DO NOTHING RETURNING id",
      [plan.id, clave.slice(0, 200), cuerpo, destino, destino ? "pendiente" : "sin_destino"],
    );
    if (!ins.rowCount || !destino) return;
    const r = destino.endsWith("@g.us")
      ? await wahaSendText({ chatId: destino, text: cuerpo })
      : await wahaSendText({ phone: destino.replace(/\D/g, ""), text: cuerpo });
    await db.query("UPDATE ads_alerts SET estado=$2,error=$3 WHERE id=$1", [
      ins.rows[0].id,
      r.ok ? "enviado" : "error",
      r.ok ? null : String(r.error).slice(0, 300),
    ]);
  } catch (e) {
    console.error("ads avisos", e instanceof Error ? e.message : e);
  }
}

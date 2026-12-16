import { strategyDB } from "@/lib/estrategia/db";
import { conversacionDe, falla, uuid } from "@/lib/agente/datos";
import { detener } from "@/lib/agente/motor";
export const runtime = "nodejs";
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const id = uuid.parse((await ctx.params).id);
    const { rows } = await strategyDB().query("SELECT conversacion_id FROM agente_mensaje WHERE id=$1 AND rol='assistant'", [id]);
    if (!rows[0]) return Response.json({ error: "No encontrado" }, { status: 404 });
    await conversacionDe(req, rows[0].conversacion_id);
    if (!detener(id))
      await strategyDB().query("UPDATE agente_mensaje SET estado='detenido',terminado=now() WHERE id=$1 AND estado='pendiente'", [id]);
    return Response.json({ ok: true });
  } catch (e) { return falla(e); }
}

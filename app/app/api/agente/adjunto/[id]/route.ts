import { strategyDB } from "@/lib/estrategia/db";
import { conversacionDe, falla, uuid } from "@/lib/agente/datos";
export const runtime = "nodejs";
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const id = uuid.parse((await ctx.params).id);
    const { rows } = await strategyDB().query(
      "SELECT x.nombre,x.tipo,x.datos,m.conversacion_id FROM agente_adjunto x JOIN agente_mensaje m ON m.id=x.mensaje_id WHERE x.id=$1", [id]);
    if (!rows[0]) return Response.json({ error: "No encontrado" }, { status: 404 });
    await conversacionDe(req, rows[0].conversacion_id);
    return new Response(rows[0].datos, {
      headers: {
        "Content-Type": rows[0].tipo,
        "Content-Disposition": `inline; filename="${encodeURIComponent(rows[0].nombre)}"`,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      },
    });
  } catch (e) { return falla(e); }
}

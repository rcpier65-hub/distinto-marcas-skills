import { z } from "zod";
import { strategyDB } from "@/lib/estrategia/db";
import { body } from "@/lib/estrategia/access";
import { conversacionDe, mensajes, falla } from "@/lib/agente/datos";
export const runtime = "nodejs";
type P = { params: Promise<{ id: string }> };

export async function GET(req: Request, ctx: P) {
  try {
    const { c } = await conversacionDe(req, (await ctx.params).id);
    return Response.json({ conversacion: { id: c.id, titulo: c.titulo, archivada: c.archivada }, mensajes: await mensajes(c.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) { return falla(e); }
}
// Cambiar nombre o archivar/desarchivar.
export async function PATCH(req: Request, ctx: P) {
  try {
    const { c } = await conversacionDe(req, (await ctx.params).id);
    const d = z.object({ titulo: z.string().trim().min(1).max(120).optional(), archivada: z.boolean().optional() }).strict().parse(await body(req));
    const { rows } = await strategyDB().query(
      `UPDATE agente_conversacion SET titulo=coalesce($2,titulo), archivada=coalesce($3,archivada) WHERE id=$1 RETURNING id,titulo,archivada,actualizada`,
      [c.id, d.titulo ?? null, d.archivada ?? null],
    );
    return Response.json({ conversacion: rows[0] });
  } catch (e) { return falla(e); }
}
// Borrar: solo su dueño. Se borran sus mensajes y adjuntos.
export async function DELETE(req: Request, ctx: P) {
  try {
    const { c } = await conversacionDe(req, (await ctx.params).id);
    await strategyDB().query("DELETE FROM agente_conversacion WHERE id=$1", [c.id]);
    return Response.json({ ok: true });
  } catch (e) { return falla(e); }
}

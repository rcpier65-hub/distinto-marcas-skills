import { strategyDB } from "@/lib/estrategia/db";
import { conversacionDe, falla, uuid } from "@/lib/agente/datos";
import { mirar, type Evento } from "@/lib/agente/motor";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// La respuesta en vivo (texto que va saliendo y pasos). Si ya terminó o la corrió otra
// copia de la app, manda lo guardado en la base.
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const id = uuid.parse((await ctx.params).id);
    const { rows } = await strategyDB().query("SELECT conversacion_id,texto,pasos,estado FROM agente_mensaje WHERE id=$1 AND rol='assistant'", [id]);
    if (!rows[0]) return Response.json({ error: "No encontrado" }, { status: 404 });
    await conversacionDe(req, rows[0].conversacion_id);
    const enc = new TextEncoder();
    let quitar = () => {};
    let latido: ReturnType<typeof setInterval> | undefined;
    const stream = new ReadableStream({
      start(ctrl) {
        let cerrado = false;
        const mandar = (e: unknown) => { if (!cerrado) try { ctrl.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`)); } catch {} };
        const cerrar = () => { if (cerrado) return; cerrado = true; clearInterval(latido); quitar(); try { ctrl.close(); } catch {} };
        const v = mirar(id, (e: Evento) => { mandar(e); if (e.t === "fin") cerrar(); });
        if (!v) {
          const x = rows[0];
          if (x.estado === "pendiente") {
            // La corre otra instancia o se reinició la app: se consulta la base cada 2 s.
            mandar({ t: "estado", texto: x.texto, pasos: x.pasos });
            let vueltas = 0;
            latido = setInterval(async () => {
              const r = await strategyDB().query("SELECT texto,pasos,estado,creado FROM agente_mensaje WHERE id=$1", [id]).catch(() => null);
              const y = r?.rows[0];
              if (!y) return cerrar();
              if (y.estado !== "pendiente") { mandar({ t: "fin", estado: y.estado, texto: y.texto, pasos: y.pasos }); return cerrar(); }
              if (++vueltas > 300 || Date.now() - new Date(y.creado).getTime() > 9 * 60000) {
                await strategyDB().query("UPDATE agente_mensaje SET estado='error',terminado=now() WHERE id=$1 AND estado='pendiente'", [id]).catch(() => {});
                mandar({ t: "fin", estado: "error", texto: y.texto || "Se cortó esta respuesta.", pasos: y.pasos }); return cerrar();
              }
              mandar({ t: "estado", texto: y.texto, pasos: y.pasos });
            }, 2000);
          } else {
            mandar({ t: "fin", estado: x.estado, texto: x.texto, pasos: x.pasos });
            cerrar();
          }
          return;
        }
        quitar = v.quitar;
        mandar({ t: "estado", texto: v.texto, pasos: v.pasos });
        latido = setInterval(() => { if (!cerrado) try { ctrl.enqueue(enc.encode(": ok\n\n")); } catch {} }, 15000);
        req.signal.addEventListener("abort", cerrar);
      },
      cancel() { clearInterval(latido); quitar(); },
    });
    return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no", Connection: "keep-alive" } });
  } catch (e) { return falla(e); }
}

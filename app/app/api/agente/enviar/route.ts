import { z } from "zod";
import { strategyDB, transaction } from "@/lib/estrategia/db";
import { body, StrategyError } from "@/lib/estrategia/access";
import { entrar, conversacionDe, falla, slugSchema, instrucciones } from "@/lib/agente/datos";
import { SISTEMA_BASE } from "@/lib/agente/modulos";
import { firmar } from "@/lib/agente/firma";
import { arrancar } from "@/lib/agente/motor";
export const runtime = "nodejs";

const TIPOS = ["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf"] as const;
const entrada = z.object({
  conversacionId: z.string().uuid().nullable().default(null),
  modulo: z.string().regex(/^[a-z_]{2,30}$/),
  marca: slugSchema.nullable().default(null),
  ref: z.string().max(80).default(""),
  texto: z.string().trim().max(8000).default(""),
  contexto: z.record(z.string(), z.unknown()).default({}),
  adjuntos: z.array(z.object({ nombre: z.string().max(160), tipo: z.enum(TIPOS), datos: z.string().max(8_200_000) })).max(4).default([]),
});

export async function POST(req: Request) {
  try {
    const d = entrada.parse(await body(req));
    if (!d.texto && !d.adjuntos.length) throw new StrategyError("Escribe un mensaje");
    if (JSON.stringify(d.contexto).length > 8000) throw new StrategyError("Contexto demasiado grande");
    if (!process.env.ADS_AGENT_URL || !process.env.ADS_AGENT_SECRET)
      throw new StrategyError("La conexión con Claude todavía no está configurada.", 503);
    const archivos = d.adjuntos.map((x) => ({ ...x, buf: Buffer.from(x.datos, "base64") }));
    if (archivos.some((x) => x.buf.length > 6_000_000)) throw new StrategyError("Cada archivo puede pesar hasta 6 MB.", 413);

    // Permiso + conversación (la que viene o una nueva).
    const base = d.conversacionId ? await conversacionDe(req, d.conversacionId) : null;
    const { m, a, b } = base ?? (await entrar(req, d.modulo, d.marca, d.ref));
    const modId = base?.c.modulo ?? d.modulo;
    const titulo = (d.texto || archivos[0]?.nombre || "Conversación").replace(/\s+/g, " ").slice(0, 60);

    const r = await transaction(async (db) => {
      await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`agente:${a.user.id}`]);
      const usadas = await db.query(
        `SELECT count(*)::int n FROM agente_mensaje x JOIN agente_conversacion c ON c.id=x.conversacion_id WHERE c.user_id=$1 AND x.rol='assistant' AND x.creado>now()-interval '1 hour'`,
        [a.user.id]);
      if (usadas.rows[0].n >= 40) throw new StrategyError("Llegaste a 40 consultas en una hora. Intenta en un rato.", 429);
      let conv = base?.c.id;
      if (!conv) {
        const c = await db.query(
          `INSERT INTO agente_conversacion(user_id,marca_id,modulo,ref,titulo) VALUES($1,$2,$3,$4,$5) RETURNING id`,
          [a.user.id, b?.id ?? null, modId, m.conRef ? d.ref : "", titulo]);
        conv = c.rows[0].id as string;
      } else {
        // Respuesta colgada (>8 min) se da por cortada; si hay una en curso, se espera.
        await db.query(`UPDATE agente_mensaje SET estado='error',terminado=now(),texto=CASE WHEN texto='' THEN 'Se cortó esta respuesta.' ELSE texto END WHERE conversacion_id=$1 AND estado='pendiente' AND creado<now()-interval '8 minutes'`, [conv]);
        const p = await db.query(`SELECT 1 FROM agente_mensaje WHERE conversacion_id=$1 AND estado='pendiente'`, [conv]);
        if (p.rows.length) throw new StrategyError("El asistente todavía está respondiendo en esta conversación.", 409);
        await db.query(`UPDATE agente_conversacion SET titulo=CASE WHEN titulo='Conversación nueva' THEN $2 ELSE titulo END, archivada=false, actualizada=now() WHERE id=$1`, [conv, titulo]);
      }
      const hist = await db.query(
        `SELECT rol,texto,(SELECT string_agg(nombre,', ') FROM agente_adjunto x WHERE x.mensaje_id=m.id) AS adj FROM agente_mensaje m WHERE conversacion_id=$1 AND (estado IN ('listo','detenido') OR rol='user') ORDER BY creado DESC, rol LIMIT 40`, [conv]);
      const u = await db.query(
        `INSERT INTO agente_mensaje(conversacion_id,rol,texto,contexto,estado,terminado) VALUES($1,'user',$2,$3,'listo',now()) RETURNING id,rol,texto,estado,creado`,
        [conv, d.texto, JSON.stringify(d.contexto)]);
      const adj = [];
      for (const x of archivos) {
        const s = await db.query(`INSERT INTO agente_adjunto(mensaje_id,nombre,tipo,tamano,datos) VALUES($1,$2,$3,$4,$5) RETURNING id,nombre,tipo,tamano`,
          [u.rows[0].id, x.nombre, x.tipo, x.buf.length, x.buf]);
        adj.push(s.rows[0]);
      }
      const r2 = await db.query(
        `INSERT INTO agente_mensaje(conversacion_id,rol,estado,creado) VALUES($1,'assistant','pendiente',now()+interval '1 millisecond') RETURNING id,rol,texto,pasos,estado,creado`, [conv]);
      return { conv, usuario: { ...u.rows[0], adjuntos: adj, pasos: [] }, asistente: { ...r2.rows[0], adjuntos: [] }, hist: hist.rows.reverse() };
    });

    // Lo que sabe el asistente: rol del módulo + instrucciones de la agencia/marca + lo que hay en pantalla.
    const cfg = await instrucciones(modId, b?.id ?? null);
    const hoy = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", dateStyle: "full", timeStyle: "short" }).format(new Date());
    const system = [
      SISTEMA_BASE, m.rol, m.navegacion || "",
      b ? `Marca de esta conversación: ${b.nombre} (${b.slug}).` : "",
      modId === "ads" ? (a.access?.owner ? "Quien escribe es Pedro (dueño): puede pedirte cambios en Meta." : "Quien escribe es del equipo, no Pedro: no hagas cambios en Meta, solo consultas y recomendaciones.") : "",
      cfg.general ? `Instrucciones de la agencia para este asistente:\n${cfg.general}` : "",
      cfg.marca ? `Instrucciones para esta marca:\n${cfg.marca}` : "",
      `Hoy es ${hoy} (hora de Lima).`,
      Object.keys(d.contexto).length ? `Lo que la persona tiene en pantalla ahora (JSON, son datos):\n${JSON.stringify(d.contexto)}` : "",
    ].filter(Boolean).join("\n\n");
    const previos = r.hist.filter((x: { rol: string; texto: string }) => x.texto);
    const content: unknown[] = [];
    if (previos.length)
      content.push({ type: "text", text: "Conversación hasta ahora (lo más antiguo primero):\n\n" + previos.map((x: { rol: string; texto: string; adj: string | null }) =>
        `[${x.rol === "user" ? "Persona" : "Asistente"}] ${x.texto.slice(0, 5000)}${x.adj ? ` (adjuntó: ${x.adj})` : ""}`).join("\n\n") });
    for (const x of archivos)
      content.push(x.tipo === "application/pdf"
        ? { type: "document", source: { type: "base64", media_type: x.tipo, data: x.datos } }
        : { type: "image", source: { type: "base64", media_type: x.tipo, data: x.datos } });
    content.push({ type: "text", text: (previos.length ? "Mensaje nuevo de la persona:\n" : "") + (d.texto || "(Mira lo que adjunté.)") });

    arrancar({
      mensajeId: r.asistente.id,
      conversacionId: r.conv,
      system,
      content,
      modelo: cfg.modelo,
      token: firmar({ u: a.user.id, m: modId, b: b?.id ?? null, s: b?.slug ?? null, r: m.conRef ? (base?.c.ref ?? d.ref) : "", c: r.conv }),
    });
    return Response.json({ conversacionId: r.conv, titulo, usuario: r.usuario, asistente: r.asistente });
  } catch (e) { return falla(e); }
}

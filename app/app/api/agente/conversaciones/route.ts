import { z } from "zod";
import { strategyDB } from "@/lib/estrategia/db";
import { body } from "@/lib/estrategia/access";
import { entrar, falla, slugSchema } from "@/lib/agente/datos";
import { instrucciones } from "@/lib/agente/datos";
import { ocupados } from "@/lib/agente/motor";
export const runtime = "nodejs";
const q = z.object({ modulo: z.string().regex(/^[a-z_]{2,30}$/), marca: slugSchema.nullable().default(null), ref: z.string().max(80).default("") });

// Lista de conversaciones de quien entra, en este módulo/marca/registro.
export async function GET(req: Request) {
  try {
    const u = new URL(req.url);
    const d = q.parse({ modulo: u.searchParams.get("modulo"), marca: u.searchParams.get("marca") || null, ref: u.searchParams.get("ref") || "" });
    const { m, a, b } = await entrar(req, d.modulo, d.marca, d.ref);
    const { rows } = await strategyDB().query(
      `SELECT c.id,c.titulo,c.archivada,c.creada,c.actualizada,
         (SELECT count(*) FROM agente_mensaje x WHERE x.conversacion_id=c.id)::int AS mensajes,
         EXISTS(SELECT 1 FROM agente_mensaje x WHERE x.conversacion_id=c.id AND x.estado='pendiente') AS trabajando
       FROM agente_conversacion c WHERE c.user_id=$1 AND c.modulo=$2 AND c.marca_id IS NOT DISTINCT FROM $3 AND c.ref=$4
       ORDER BY c.archivada, c.actualizada DESC LIMIT 100`,
      [a.user.id, d.modulo, b?.id ?? null, m.conRef ? d.ref : ""],
    );
    const cfg = await instrucciones(d.modulo, b?.id ?? null);
    return Response.json(
      { conversaciones: rows, modulo: m.nombre, marca: b ? { slug: b.slug, nombre: b.nombre } : null, listo: !!process.env.ADS_AGENT_URL && !!process.env.ADS_AGENT_SECRET, puedeConfigurar: a.manager, config: cfg, ocupados: ocupados() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) { return falla(e); }
}

// Conversación nueva (vacía).
export async function POST(req: Request) {
  try {
    const d = q.extend({ titulo: z.string().trim().max(120).optional() }).parse(await body(req));
    const { m, a, b } = await entrar(req, d.modulo, d.marca, d.ref);
    const { rows } = await strategyDB().query(
      `INSERT INTO agente_conversacion(user_id,marca_id,modulo,ref,titulo) VALUES($1,$2,$3,$4,$5) RETURNING id,titulo,archivada,creada,actualizada`,
      [a.user.id, b?.id ?? null, d.modulo, m.conRef ? d.ref : "", d.titulo || "Conversación nueva"],
    );
    return Response.json({ conversacion: { ...rows[0], mensajes: 0, trabajando: false } });
  } catch (e) { return falla(e); }
}

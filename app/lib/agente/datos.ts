import "server-only";
import { z } from "zod";
import { StrategyError, type Actor } from "@/lib/estrategia/access";
import { strategyDB } from "@/lib/estrategia/db";
import { modulo, marcaDe } from "./modulos";

export const uuid = z.string().uuid();
export const slugSchema = z.string().min(1).max(100).regex(/^[a-z0-9-]+$/);
export type Conversacion = {
  id: string; user_id: string; marca_id: string | null; modulo: string; ref: string;
  titulo: string; archivada: boolean; creada: string; actualizada: string;
};

// Entrar a un módulo con su permiso + su marca/registro.
export async function entrar(req: Request, mod: string, slug: string | null, ref: string) {
  const m = modulo(mod);
  const a = await m.entrar(req);
  const b = await marcaDe(a, m, slug);
  if (m.conRef) {
    if (!ref) throw new StrategyError("Falta el registro", 400);
    await m.revisarRef?.(a, ref);
  }
  return { m, a, b };
}

// Una conversación solo la ve quien la creó, y solo si sigue teniendo acceso a su módulo.
export async function conversacionDe(req: Request, id: string) {
  uuid.parse(id);
  const { rows } = await strategyDB().query(
    `SELECT c.*, m.slug AS marca_slug, m.nombre AS marca_nombre FROM agente_conversacion c LEFT JOIN marcas m ON m.id=c.marca_id WHERE c.id=$1`,
    [id],
  );
  const c = rows[0] as (Conversacion & { marca_slug: string | null; marca_nombre: string | null }) | undefined;
  if (!c) throw new StrategyError("Conversación no encontrada", 404);
  const { m, a, b } = await entrar(req, c.modulo, c.marca_slug, c.ref);
  if (c.user_id !== a.user.id) throw new StrategyError("Esta conversación es de otra persona", 403);
  return { c, m, a, b };
}

export async function mensajes(conversacionId: string) {
  const { rows } = await strategyDB().query(
    `SELECT m.id,m.rol,m.texto,m.pasos,m.estado,m.creado,m.terminado,
       coalesce((SELECT json_agg(json_build_object('id',x.id,'nombre',x.nombre,'tipo',x.tipo,'tamano',x.tamano) ORDER BY x.creado) FROM agente_adjunto x WHERE x.mensaje_id=m.id),'[]') AS adjuntos
     FROM agente_mensaje m WHERE m.conversacion_id=$1 ORDER BY m.creado, m.rol DESC`,
    [conversacionId],
  );
  return rows;
}

export async function instrucciones(mod: string, marcaId: string | null) {
  const { rows } = await strategyDB().query(
    `SELECT marca_id,instrucciones,modelo FROM agente_config WHERE modulo=$1 AND (marca_id IS NULL OR marca_id=$2)`,
    [mod, marcaId],
  );
  const general = rows.find((r) => !r.marca_id), propia = rows.find((r) => r.marca_id);
  return {
    general: (general?.instrucciones as string) || "",
    marca: (propia?.instrucciones as string) || "",
    modelo: (propia?.modelo || general?.modelo || "sonnet") as string,
  };
}

export function falla(e: unknown) {
  if (e instanceof StrategyError) return Response.json({ error: e.message }, { status: e.status });
  if (e instanceof z.ZodError) return Response.json({ error: "Datos inválidos" }, { status: 400 });
  console.error("agente", e);
  return Response.json({ error: "No se pudo completar" }, { status: 500 });
}
export type { Actor };

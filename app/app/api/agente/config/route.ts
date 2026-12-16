import { z } from "zod";
import { strategyDB } from "@/lib/estrategia/db";
import { body, StrategyError } from "@/lib/estrategia/access";
import { entrar, falla, slugSchema } from "@/lib/agente/datos";
export const runtime = "nodejs";
// Instrucciones del asistente: generales del módulo (marca vacía) o de una marca. Solo gerencia.
export async function PUT(req: Request) {
  try {
    const d = z.object({
      modulo: z.string().regex(/^[a-z_]{2,30}$/), marca: slugSchema.nullable().default(null), ref: z.string().max(80).default(""),
      alcance: z.enum(["marca", "general"]), instrucciones: z.string().max(6000), modelo: z.enum(["sonnet", "opus", "haiku"]).default("sonnet"),
    }).parse(await body(req));
    const { a, b } = await entrar(req, d.modulo, d.marca, d.ref);
    if (!a.manager) throw new StrategyError("Solo gerencia puede cambiar las instrucciones del asistente.", 403);
    const marcaId = d.alcance === "marca" ? b?.id ?? null : null;
    if (d.alcance === "marca" && !marcaId) throw new StrategyError("Este asistente no va por marca.");
    await strategyDB().query(
      `INSERT INTO agente_config(modulo,marca_id,instrucciones,modelo,actualizado_por) VALUES($1,$2,$3,$4,$5)
       ON CONFLICT (modulo, coalesce(marca_id,'00000000-0000-0000-0000-000000000000'::uuid)) DO UPDATE SET instrucciones=EXCLUDED.instrucciones,modelo=EXCLUDED.modelo,actualizado_por=EXCLUDED.actualizado_por,actualizado=now()`,
      [d.modulo, marcaId, d.instrucciones.trim(), d.modelo, a.user.id],
    );
    return Response.json({ ok: true });
  } catch (e) { return falla(e); }
}

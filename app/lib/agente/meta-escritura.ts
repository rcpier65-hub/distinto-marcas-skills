import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { brandAccess, StrategyError } from "@/lib/estrategia/access";
import { strategyDB } from "@/lib/estrategia/db";
import { withAdsMcp, inventory } from "@/lib/meta-mcp/server";
import { executionPermission } from "@/lib/ads/automation";
import { clasificar, codigoAprobacion, apruebaCodigo, idsReferidos, idsCreados, PedidoIlegible } from "./meta-politica";
import { graph } from "@/lib/ads/meta";
import { metaAccessToken } from "@/lib/meta-mcp/server";
import type { Ctx } from "./herramientas";

// Puente del asistente de Ads con el MCP oficial de Meta, SIEMPRE dentro de la cuenta publicitaria
// de la marca de la conversación. Leer: equipo con acceso a la marca. Cambiar: solo Pedro.
// Lo que puede gastar o borrar queda pendiente hasta que Pedro toque «Aprobar CODIGO».

let catalogo: { tools: Map<string, Tool>; hasta: number } | null = null;
async function herramientasMeta() {
  if (catalogo && catalogo.hasta > Date.now()) return catalogo.tools;
  const tools = new Map((await inventory()).map((t) => [t.name, t]));
  catalogo = { tools, hasta: Date.now() + 3600000 };
  return tools;
}

async function cuentaDeMarca(ctx: Ctx) {
  if (!ctx.f.s || !ctx.f.b) throw new StrategyError("Esta conversación no tiene marca.");
  const b = await brandAccess(ctx.a, ctx.f.s);
  const { rows } = await strategyDB().query<{ ad_account_id: string | null; facebook_page_id: string | null; instagram_user_id: string | null }>(
    "SELECT ad_account_id,facebook_page_id,instagram_user_id FROM meta_brand_accounts WHERE marca_id=$1",
    [b.id],
  );
  const cuenta = String(rows[0]?.ad_account_id || "").replace(/^act_/, "");
  if (!/^\d+$/.test(cuenta))
    throw new StrategyError("Esta marca no tiene cuenta publicitaria de Meta asignada. Se asigna en Métricas de la marca.", 409);
  const identidades = [rows[0]?.facebook_page_id, rows[0]?.instagram_user_id].filter(Boolean).map(String);
  return { marca: b, cuenta, identidades };
}

// Todo ID que se toque debe ser de la cuenta de la marca: lo creó el asistente para esta marca
// o Meta confirma su account_id. Páginas e Instagram: solo los asignados a la marca.
async function comprobarIds(marcaId: string, cuenta: string, identidadesMarca: string[], args: unknown) {
  let ref: ReturnType<typeof idsReferidos>;
  try { ref = idsReferidos(args); } catch (e) {
    if (e instanceof PedidoIlegible) throw new StrategyError(e.message + " No lo envío a Meta.", 400);
    throw e;
  }
  const { objetos, identidades } = ref;
  for (const id of identidades)
    if (!identidadesMarca.includes(id))
      throw new StrategyError("Esa página o Instagram no es el asignado a esta marca. Revísalo en Métricas de la marca.", 403);
  const pendientes = objetos.filter((id) => id !== cuenta);
  if (!pendientes.length) return;
  const propios = await strategyDB().query<{ objeto_id: string }>(
    "SELECT objeto_id FROM agente_meta_objeto WHERE marca_id=$1 AND objeto_id=ANY($2)",
    [marcaId, pendientes],
  );
  const conocidos = new Set(propios.rows.map((r) => r.objeto_id));
  const token = await metaAccessToken();
  for (const id of pendientes) {
    if (conocidos.has(id)) continue;
    const r = await graph(id, { fields: "account_id" }, token).catch(() => null);
    if (String(r?.account_id || "").replace(/^act_/, "") !== cuenta)
      throw new StrategyError(`No pude confirmar que ${id} sea de la cuenta publicitaria de esta marca, así que no lo toco.`, 403);
  }
}

// IDs nuevos que Meta devuelve al crear, para reconocerlos aunque sigan en borrador.
// Si Meta ya los muestra, se confirma que sean de la cuenta antes de guardarlos.
async function guardarCreados(marcaId: string, cuenta: string, datos: unknown, pedido: unknown) {
  const ids = idsCreados(datos, pedido).filter((x) => x !== cuenta);
  if (!ids.length) return;
  const token = await metaAccessToken().catch(() => null);
  const ok: string[] = [];
  for (const id of ids) {
    const r = token ? await graph(id, { fields: "account_id" }, token).catch(() => null) : null;
    const cta = String(r?.account_id || "").replace(/^act_/, "");
    if (!cta || cta === cuenta) ok.push(id); // sin lectura = borrador recién creado en esta cuenta
  }
  if (ok.length)
    await strategyDB().query(
      "INSERT INTO agente_meta_objeto(marca_id,objeto_id) SELECT $1,unnest($2::text[]) ON CONFLICT DO NOTHING",
      [marcaId, ok],
    ).catch(() => {});
}

function soloPedro(ctx: Ctx) {
  if (!ctx.a.access?.owner)
    throw new StrategyError("Solo Pedro puede hacer cambios en Meta desde el asistente. Puedo dejarlo como recomendación.", 403);
}

// Mismo id de conversación para Meta en toda la charla (20 caracteres, sin datos de nadie).
function idConversacion(c: string) {
  return createHash("sha256").update("distinto-agente:" + c).digest("base64url").replace(/[-_]/g, "x").slice(0, 20);
}

function argumentos(tool: Tool, args: Record<string, unknown>, cuenta: string, conv: string) {
  const props = (tool.inputSchema?.properties || {}) as Record<string, unknown>;
  const a: Record<string, unknown> = { ...args };
  // Nunca otra cuenta: se fuerza la de la marca aunque el modelo pida otra.
  if ("ad_account_id" in props) a.ad_account_id = cuenta;
  else delete a.ad_account_id;
  if ("client_conversation_id" in props) a.client_conversation_id = idConversacion(conv);
  if ("scheduled_task_run" in props) a.scheduled_task_run = false;
  for (const k of Object.keys(a)) if (!(k in props)) delete a[k];
  return a;
}

async function llamar(tool: string, args: Record<string, unknown>) {
  return withAdsMcp(async (client) => {
    const r = (await client.callTool({ name: tool, arguments: args }, undefined, { timeout: 90000 })) as Record<string, unknown>;
    const texto = Array.isArray(r.content)
      ? (r.content as { type: string; text?: string }[]).filter((c) => c.type === "text").map((c) => c.text).join("\n")
      : "";
    let datos: unknown = r.structuredContent ?? null;
    if (!datos && texto) { try { datos = JSON.parse(texto); } catch { datos = texto; } }
    return { error: !!r.isError, datos };
  });
}

async function registrar(ctx: Ctx, marcaId: string, accion: string, detalle: Record<string, unknown>) {
  await strategyDB().query(
    "INSERT INTO ads_activity(marca_id,actor_id,action,detail) VALUES($1,$2,$3,$4)",
    [marcaId, ctx.a.user.id, accion, { ...detalle, via: "asistente", conversacion: ctx.f.c }],
  ).catch(() => {});
}

async function preparar(ctx: Ctx, herramienta: string, args: Record<string, unknown>) {
  const { marca, cuenta, identidades } = await cuentaDeMarca(ctx);
  const tools = await herramientasMeta();
  const t = tools.get(herramienta);
  if (!t) throw new StrategyError(`Meta no tiene la herramienta ${herramienta}. Revisa el nombre con meta_herramientas.`, 404);
  const clase = clasificar(herramienta, args);
  if (clase === "bloqueada") throw new StrategyError("Esa operación de Meta no está habilitada desde el chat.", 403);
  const props = (t.inputSchema?.properties || {}) as Record<string, unknown>;
  // Un cambio sin cuenta publicitaria podría caer en otra marca: no se permite.
  if (clase !== "leer" && !("ad_account_id" in props))
    throw new StrategyError("Esa operación no se puede limitar a la cuenta de esta marca, así que no se hace desde el chat.", 403);
  if (clase === "leer" && !("ad_account_id" in props) && !ctx.a.access?.owner)
    throw new StrategyError("Esa consulta muestra cuentas de otras marcas; solo Pedro puede hacerla.", 403);
  const a = argumentos(t, args, cuenta, ctx.f.c);
  await comprobarIds(marca.id, cuenta, identidades, a);
  return { marca, cuenta, clase, a };
}

export async function metaHerramientas(ctx: Ctx, buscar?: string) {
  await cuentaDeMarca(ctx);
  const q = (buscar || "").toLowerCase();
  const lista = [...(await herramientasMeta()).values()]
    .map((t) => ({ nombre: t.name, clase: clasificar(t.name, {}), descripcion: String(t.description || "").slice(0, 400) }))
    .filter((t) => t.clase !== "bloqueada" && (!q || t.nombre.includes(q) || t.descripcion.toLowerCase().includes(q)));
  return {
    nota: "clase leer = consulta; crear = solo Pedro, queda en borrador/pausado; aprobar = queda pendiente hasta que Pedro apruebe. Usa meta_esquema para ver los campos de una.",
    herramientas: lista,
  };
}

export async function metaEsquema(ctx: Ctx, nombre: string) {
  await cuentaDeMarca(ctx);
  const t = (await herramientasMeta()).get(nombre);
  if (!t || clasificar(nombre, {}) === "bloqueada") throw new StrategyError("Herramienta no disponible.", 404);
  return { nombre: t.name, descripcion: t.description, campos: t.inputSchema };
}

export async function metaUsar(ctx: Ctx, herramienta: string, args: Record<string, unknown>, resumen: string) {
  const p = await preparar(ctx, herramienta, args);
  if (p.clase === "leer") {
    const r = await llamar(herramienta, p.a);
    return { ok: !r.error, meta: r.datos };
  }
  soloPedro(ctx);
  if (!(await executionPermission()))
    return {
      ok: false,
      falta_permiso: true,
      mensaje: "La conexión con Meta todavía es solo de lectura. Pedro debe tocar «Autorizar ejecución en Meta» en Ads → Automatización y aceptar el permiso de administrar anuncios. Después se puede repetir.",
    };
  if (p.clase === "crear") {
    const r = await llamar(herramienta, p.a);
    if (!r.error) await guardarCreados(p.marca.id, p.cuenta, r.datos, p.a);
    await registrar(ctx, p.marca.id, r.error ? "Meta rechazó un cambio" : "Cambio en Meta (borrador/pausado)", { herramienta, resumen, args: p.a, ok: !r.error });
    return { ok: !r.error, meta: r.datos };
  }
  // Puede gastar o borrar: queda pendiente con un código.
  const codigo = codigoAprobacion(randomBytes(5));
  await strategyDB().query(
    `INSERT INTO agente_meta_pendiente(codigo,conversacion_id,marca_id,user_id,herramienta,args,resumen) VALUES($1,$2,$3,$4,$5,$6,$7)`,
    [codigo, ctx.f.c, p.marca.id, ctx.a.user.id, herramienta, p.a, resumen.slice(0, 2000)],
  );
  await registrar(ctx, p.marca.id, "Cambio en Meta esperando aprobación", { herramienta, resumen, codigo });
  return {
    ok: true,
    pendiente: true,
    codigo,
    que_se_aprueba: { herramienta, campos: p.a },
    instruccion: `NO está hecho. Explica en 1-3 líneas qué va a pasar (gasto, presupuesto, qué se activa o borra) y muestra una pieza opciones con exactamente ["Aprobar ${codigo}","Cancelar"]. Solo cuando Pedro responda «Aprobar ${codigo}» llama a meta_aprobar con ese código. Vence en 30 minutos.`,
  };
}

export async function metaAprobar(ctx: Ctx, codigo: string) {
  soloPedro(ctx);
  const c = String(codigo || "").trim().toUpperCase();
  const db = strategyDB();
  const { rows } = await db.query(
    `SELECT * FROM agente_meta_pendiente WHERE codigo=$1 AND conversacion_id=$2 AND user_id=$3 AND estado='pendiente' AND creado>now()-interval '30 minutes'`,
    [c, ctx.f.c, ctx.a.user.id],
  );
  const p = rows[0];
  if (!p) throw new StrategyError("No hay un cambio pendiente con ese código (o ya venció). Prepáralo de nuevo.", 404);
  // La aprobación la da la PERSONA, no el asistente: el último mensaje suyo debe decir «Aprobar CODIGO».
  const u = await db.query<{ texto: string; creado: string }>(
    `SELECT texto,creado FROM agente_mensaje WHERE conversacion_id=$1 AND rol='user' ORDER BY creado DESC LIMIT 1`,
    [ctx.f.c],
  );
  const ultimo = u.rows[0];
  if (!ultimo || new Date(ultimo.creado) <= new Date(p.creado) || !apruebaCodigo(ultimo.texto, c))
    throw new StrategyError(`Pedro todavía no aprobó. Necesito que toque «Aprobar ${c}».`, 403);
  const { cuenta, identidades } = await cuentaDeMarca(ctx);
  if (String(p.args?.ad_account_id || "") !== cuenta || p.marca_id !== ctx.f.b)
    throw new StrategyError("La cuenta de la marca cambió desde que se preparó. Prepáralo de nuevo.", 409);
  await comprobarIds(p.marca_id, cuenta, identidades, p.args);
  // Un solo uso, aunque llegue dos veces.
  const tomado = await db.query(`UPDATE agente_meta_pendiente SET estado='ejecutando' WHERE id=$1 AND estado='pendiente' RETURNING id`, [p.id]);
  if (!tomado.rowCount) throw new StrategyError("Ese cambio ya se ejecutó.", 409);
  let r: { error: boolean; datos: unknown };
  try {
    r = await llamar(p.herramienta, p.args);
  } catch (e) {
    await db.query(`UPDATE agente_meta_pendiente SET estado='error',resultado=$2,ejecutado=now() WHERE id=$1`, [p.id, { error: (e as Error).message }]);
    throw e;
  }
  await db.query(`UPDATE agente_meta_pendiente SET estado=$2,resultado=$3,ejecutado=now() WHERE id=$1`, [p.id, r.error ? "error" : "hecho", { datos: r.datos }]);
  if (!r.error) await guardarCreados(p.marca_id, cuenta, r.datos, p.args);
  await registrar(ctx, p.marca_id, r.error ? "Meta rechazó un cambio aprobado" : "Cambio aprobado en Meta", { herramienta: p.herramienta, resumen: p.resumen, codigo: c, ok: !r.error });
  return { ok: !r.error, meta: r.datos };
}

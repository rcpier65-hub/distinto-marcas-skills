import "server-only";
import { z } from "zod";
import { actorForUser, brandAccess, StrategyError, type Actor } from "@/lib/estrategia/access";
import { strategyDB } from "@/lib/estrategia/db";
import { load, refresh, content as adsContent } from "@/lib/ads/server";
import { queue, type Range, type Snapshot } from "@/lib/ads/model";
import { campaigns, scopeSnapshot, commerceTotals, evaluateCampaigns } from "@/lib/ads/analysis";
import { puedeVerNota } from "@/lib/notas-reuniones/acceso";
import type { Firma } from "./firma";
import { metaHerramientas, metaEsquema, metaUsar, metaAprobar } from "./meta-escritura";

// Herramientas que el agente del chat puede usar. Todas vuelven a revisar
// los permisos de quien escribe (no los del agente). Para sumar una: nombre, para qué sirve
// (lo lee el modelo), su etiqueta en pantalla, sus campos y qué hace.
export type Ctx = { f: Firma; a: Actor };
type Herramienta = {
  nombre: string;
  descripcion: string;
  etiqueta: string; // lo que ve la persona mientras trabaja
  modulos: string[] | "todos";
  campos: z.ZodObject<z.ZodRawShape>;
  hacer: (ctx: Ctx, args: Record<string, unknown>) => Promise<unknown>;
};

const fecha = z.iso.date().optional().describe("AAAA-MM-DD");
function rango(desde?: unknown, hasta?: unknown): Range {
  const hoy = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
  const until = typeof hasta === "string" ? hasta : hoy;
  const since = typeof desde === "string" ? desde : until.slice(0, 8) + "01";
  if (until < since) throw new StrategyError("La fecha final es antes que la inicial.");
  if (Date.parse(until) - Date.parse(since) > 92 * 86400000)
    throw new StrategyError("Elige un rango de hasta 93 días.");
  return { since, until };
}
function marca(ctx: Ctx) {
  if (!ctx.f.s) throw new StrategyError("Esta conversación no tiene marca.");
  return ctx.f.s;
}
const redondo = (n: number | null | undefined) =>
  n == null ? null : Math.round(n * 100) / 100;
function corto(m: Record<string, unknown> | null | undefined) {
  if (!m) return null;
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(m)) if (v != null) o[k] = typeof v === "number" ? redondo(v) : v;
  return o;
}

// Snapshot del rango: si no está guardado, lo consulta a Meta (lectura) y vuelve a cargar.
async function snapshotAds(ctx: Ctx, args: Record<string, unknown>) {
  const slug = marca(ctx), r = rango(args.desde, args.hasta);
  let w = await load(ctx.a, slug, r);
  let aviso: string | null = null;
  if (!w.snapshot) {
    try {
      await refresh(ctx.a, slug, r);
      w = await load(ctx.a, slug, r);
    } catch (e) {
      aviso = `No se pudo consultar Meta para ese rango: ${(e as Error).message}`;
    }
  }
  const campana = typeof args.campana === "string" ? args.campana : "";
  const s = scopeSnapshot(w.snapshot, campana) as Snapshot | null;
  if (campana && w.snapshot && !s) throw new StrategyError("Esa campaña no es de esta marca.", 404);
  return { w, s, r, campana, aviso };
}

export const HERRAMIENTAS: Herramienta[] = [
  {
    nombre: "ads_resumen",
    descripcion:
      "Resumen de anuncios de Meta de la marca en un rango (máx. 93 días): totales (gasto, conversaciones, leads, compras, clics, alcance), resultado por día, campañas con sus métricas, comparación con el período anterior, ventas de Shopify atribuidas por UTM (si hay), presupuesto del mes y ajustes de Ads. Sin fechas = mes en curso. campana = id de una campaña para ver solo esa.",
    etiqueta: "Consultando el resumen de anuncios",
    modulos: ["ads"],
    campos: z.object({ desde: fecha, hasta: fecha, campana: z.string().regex(/^\d*$/).optional() }),
    async hacer(ctx, args) {
      const { w, s, r, campana, aviso } = await snapshotAds(ctx, args);
      if (!s) return { rango: r, aviso: aviso || "Sin datos de Meta para este rango.", conectada: !!w.binding };
      return {
        rango: r,
        aviso,
        cuenta: w.binding?.accountName ?? null,
        moneda: s.currency,
        actualizado: s.at,
        totales: corto(s.totals),
        periodo_anterior: s.comparison ? { rango: s.comparison.range, totales: corto(s.comparison.totals) } : null,
        por_dia: s.daily.map((d) => ({ fecha: d.date, gasto: redondo(d.spend), conversaciones: d.conversations, leads: d.leads, compras: d.purchases, clics: d.clicks })),
        campanas: campaigns(w.snapshot).filter((c) => !campana || c.id === campana).map((c) => ({ id: c.id, nombre: c.name, objetivo: c.objective, estado: c.status, metricas: corto(c.metrics) })),
        shopify: commerceTotals(w.snapshot?.commerce, campana),
        presupuesto_mes: w.budget, moneda_presupuesto: w.budgetCurrency,
        ajustes: w.settings,
        integraciones: w.integrations,
      };
    },
  },
  {
    nombre: "ads_anuncios",
    descripcion:
      "Lista de anuncios de la marca en un rango con sus métricas (gasto, conversaciones, leads, compras, clics, CTR, frecuencia, ROAS), estado, campaña y conjunto. orden: gasto | resultado | ctr. Hasta 60.",
    etiqueta: "Revisando los anuncios",
    modulos: ["ads"],
    campos: z.object({
      desde: fecha, hasta: fecha, campana: z.string().regex(/^\d*$/).optional(),
      orden: z.enum(["gasto", "resultado", "ctr"]).optional(),
      limite: z.number().int().min(1).max(60).optional(),
    }),
    async hacer(ctx, args) {
      const { s, r, aviso } = await snapshotAds(ctx, args);
      if (!s) return { rango: r, aviso: aviso || "Sin datos de Meta para este rango.", anuncios: [] };
      const val = (a: Snapshot["ads"][number]) =>
        args.orden === "ctr" ? a.metrics.ctr ?? 0
        : args.orden === "resultado" ? (a.metrics.conversations ?? 0) + (a.metrics.leads ?? 0) + (a.metrics.purchases ?? 0)
        : a.metrics.spend ?? 0;
      const lista = [...s.ads].sort((x, y) => val(y) - val(x)).slice(0, Number(args.limite) || 40);
      return {
        rango: r, aviso, moneda: s.currency, total_anuncios: s.ads.length,
        anuncios: lista.map((a) => ({ id: a.id, nombre: a.name.slice(0, 160), campana: a.campaign, conjunto: a.adset, estado: a.status, aprendizaje: a.learningStatus ?? null, creado: a.createdAt ?? null, metricas: corto(a.metrics) })),
      };
    },
  },
  {
    nombre: "ads_decisiones",
    descripcion:
      "Lo que el sistema recomienda por anuncio según el costo objetivo y los ajustes de la marca (escalar, mantener, pausar, esperar) con su motivo, en un rango.",
    etiqueta: "Revisando las recomendaciones",
    modulos: ["ads"],
    campos: z.object({ desde: fecha, hasta: fecha, campana: z.string().regex(/^\d*$/).optional() }),
    async hacer(ctx, args) {
      const { w, s, r, aviso } = await snapshotAds(ctx, args);
      return { rango: r, aviso, decisiones: evaluateCampaigns(s, w.settings).slice(0, 40) };
    },
  },
  {
    nombre: "ads_contenidos",
    descripcion:
      "Videos de la marca marcados para anuncio: cuáles están listos (editados y aprobados), su lugar en la cola de pruebas y su etapa.",
    etiqueta: "Revisando los contenidos para anuncios",
    modulos: ["ads"],
    campos: z.object({}),
    async hacer(ctx) {
      const slug = marca(ctx), b = await brandAccess(ctx.a, slug);
      const w = await load(ctx.a, slug, rango());
      const todos = await adsContent(b.id);
      return {
        cola: queue(todos, w.settings).map((c) => ({ id: c.id, nombre: c.nombre, estado: c.queueState, etapa: c.stage, creado: c.createdAt })),
        sin_listo: todos.filter((c) => !(c.edited && c.approved)).slice(0, 30).map((c) => ({ id: c.id, nombre: c.nombre, editado: c.edited, aprobado: c.approved, etapa: c.stage })),
      };
    },
  },
  {
    nombre: "ads_actividad",
    descripcion: "Historial de decisiones y cambios de Ads de la marca (quién, qué y cuándo), los 40 últimos.",
    etiqueta: "Leyendo el historial de Ads",
    modulos: ["ads"],
    campos: z.object({}),
    async hacer(ctx) {
      const w = await load(ctx.a, marca(ctx), rango());
      return { actividad: w.activity.map((x: Record<string, unknown>) => ({ accion: x.action, detalle: x.detail, quien: x.actor_name, cuando: x.created_at })) };
    },
  },
  {
    nombre: "meta_herramientas",
    descripcion:
      "Lista las herramientas del MCP oficial de Meta Ads que puedes usar en la cuenta publicitaria de ESTA marca, con su clase: leer (consulta), crear (solo Pedro; Meta lo deja en borrador o pausado, no gasta) o aprobar (puede gastar o borrar: queda pendiente hasta que Pedro apruebe). buscar = filtra por texto (p. ej. 'ad_set', 'creative').",
    etiqueta: "Revisando qué se puede hacer en Meta",
    modulos: ["ads"],
    campos: z.object({ buscar: z.string().max(60).optional() }),
    hacer: (ctx, args) => metaHerramientas(ctx, args.buscar as string | undefined),
  },
  {
    nombre: "meta_esquema",
    descripcion: "Campos exactos (JSON Schema) e instrucciones de UNA herramienta del MCP de Meta. Léelo antes de usarla por primera vez.",
    etiqueta: "Leyendo cómo se usa en Meta",
    modulos: ["ads"],
    campos: z.object({ nombre: z.string().regex(/^ads_[a-z0-9_]+$/) }),
    hacer: (ctx, args) => metaEsquema(ctx, String(args.nombre)),
  },
  {
    nombre: "meta_usar",
    descripcion:
      "Usa una herramienta del MCP oficial de Meta Ads en la cuenta de ESTA marca (la cuenta la pone la app; no la cambies). argumentos = los campos de meta_esquema. resumen = en una frase, qué haces y por qué, en palabras de Pedro. Consultas: cualquiera. Crear/editar en borrador o pausado: solo Pedro. Activar, publicar, presupuestos, borrar: devuelve pendiente=true con un código; NO está hecho hasta meta_aprobar.",
    etiqueta: "Trabajando en Meta Ads",
    modulos: ["ads"],
    campos: z.object({
      herramienta: z.string().regex(/^ads_[a-z0-9_]+$/),
      argumentos: z.record(z.string(), z.unknown()).optional(),
      resumen: z.string().min(3).max(600),
    }),
    hacer: (ctx, args) =>
      metaUsar(ctx, String(args.herramienta), (args.argumentos as Record<string, unknown>) || {}, String(args.resumen)),
  },
  {
    nombre: "meta_aprobar",
    descripcion:
      "Ejecuta un cambio de Meta que quedó pendiente, SOLO después de que Pedro respondió exactamente «Aprobar CODIGO» en su último mensaje. Si no lo hizo, no lo llames.",
    etiqueta: "Aplicando el cambio aprobado en Meta",
    modulos: ["ads"],
    campos: z.object({ codigo: z.string().regex(/^[A-Za-z0-9]{5}$/) }),
    hacer: (ctx, args) => metaAprobar(ctx, String(args.codigo)),
  },
  {
    nombre: "marca_publicaciones",
    descripcion:
      "Publicaciones (contenidos) de la marca: nombre, estado, fecha de publicación, plataformas, tipo, objetivos y si está editado/aprobado/publicado. Filtra por rango de fecha de publicación y por texto.",
    etiqueta: "Revisando las publicaciones de la marca",
    modulos: "todos",
    campos: z.object({ desde: fecha, hasta: fecha, buscar: z.string().max(80).optional(), limite: z.number().int().min(1).max(80).optional() }),
    async hacer(ctx, args) {
      const b = await brandAccess(ctx.a, marca(ctx));
      const { rows } = await strategyDB().query(
        `SELECT id,nombre,estado,fecha_publicacion,plataformas,tipo_contenido,objetivos,editado,video_aprobado,(aprobado_cliente_at IS NOT NULL) AS aprobado_cliente,publicado_at
         FROM publicaciones WHERE (marca_id=$1 OR $1=ANY(coalesce(marcas_extra,'{}'::uuid[]))) AND archived_at IS NULL
         AND ($2::date IS NULL OR fecha_publicacion>=$2) AND ($3::date IS NULL OR fecha_publicacion<=$3)
         AND ($4::text IS NULL OR nombre ILIKE '%'||$4||'%')
         ORDER BY fecha_publicacion DESC NULLS LAST, created_at DESC LIMIT $5`,
        [b.id, args.desde ?? null, args.hasta ?? null, args.buscar ?? null, Number(args.limite) || 40],
      );
      return { marca: b.nombre, publicaciones: rows };
    },
  },
  {
    nombre: "nota_ver",
    descripcion: "Contenido de la nota de reunión abierta: título, notas escritas, transcripción, resumen y acciones.",
    etiqueta: "Leyendo la nota",
    modulos: ["notas"],
    campos: z.object({}),
    async hacer(ctx) {
      const { data: me } = await ctx.a.service.from("team_members").select("id").eq("auth_user_id", ctx.a.user.id).maybeSingle();
      const { data: n } = await ctx.a.service.from("notas_reuniones")
        .select("id,team_member_id,privada,titulo,cuerpo,transcript,resumen,acciones,reunion_inicio,created_at")
        .eq("id", ctx.f.r).maybeSingle();
      if (!n || !puedeVerNota(n, me?.id ?? null)) throw new StrategyError("No puedes ver esta nota.", 403);
      return {
        titulo: n.titulo, fecha: n.reunion_inicio ?? n.created_at,
        notas: String(n.cuerpo ?? "").slice(0, 30000),
        transcripcion: String(n.transcript ?? "").slice(0, 60000),
        resumen: n.resumen, acciones: n.acciones,
      };
    },
  },
];

export function herramientasDe(modulo: string, conMarca: boolean) {
  return HERRAMIENTAS.filter(
    (h) => (h.modulos === "todos" ? conMarca : h.modulos.includes(modulo)),
  );
}
export function etiqueta(nombre: string) {
  return HERRAMIENTAS.find((h) => h.nombre === nombre)?.etiqueta || "Consultando";
}
export async function usar(f: Firma, nombre: string, args: unknown) {
  const h = herramientasDe(f.m, !!f.s).find((x) => x.nombre === nombre);
  if (!h) throw new StrategyError("Herramienta no disponible aquí.", 404);
  const a = await actorForUser({ id: f.u });
  const datos = h.campos.parse(args ?? {});
  return h.hacer({ f, a }, datos);
}
export function esquema(h: Herramienta) {
  const j = z.toJSONSchema(h.campos) as Record<string, unknown>;
  delete j.$schema;
  return j;
}

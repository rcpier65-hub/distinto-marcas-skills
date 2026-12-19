import { z } from "zod";
const id = z.string().regex(/^\d+$/);
export const automationSchema = z
  .object({
    strategy: z.enum(["same_adset", "test_campaign"]),
    mainAdsetId: id,
    testAdsetId: id.nullable().default(null),
    templateAdId: id,
    autoQueue: z.boolean().default(true),
    maxTests: z.number().int().min(1).max(5).default(2),
    minDays: z.number().int().min(7).max(30).default(7),
    minResults: z.number().int().min(10).max(100).default(20),
    cooldownHours: z.number().int().min(48).max(168).default(48),
    // Estado del video que lo manda a Ads. Depende de la marca: lo decide Pedro en Automatización.
    trigger: z.enum(["editado", "aprobado", "publicado"]).default("aprobado"),
    // El agente de Ads revisa/escribe copy, título y botón antes de publicar.
    revisarCopy: z.boolean().default(true),
    // A quién avisar por WhatsApp: número (con código de país) o grupo …@g.us.
    avisoWhatsapp: z
      .string()
      .trim()
      .regex(/^(\+?\d{8,15}|[\d-]{8,40}@g\.us)$/)
      .nullable()
      .default(null),
    // Costo por resultado objetivo (moneda de la cuenta). Si falta, se usa el promedio del conjunto.
    costoObjetivo: z.number().positive().max(100000).nullable().default(null),
    // Solo videos que llegan al estado elegido desde que se activa la automatización (los anteriores no entran).
    soloNuevos: z.boolean().default(true),
    // Momento desde el que cuentan los videos; lo fija el servidor al activar, no el navegador.
    desde: z.iso.datetime({ offset: true }).nullable().default(null),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (
      v.strategy === "test_campaign" &&
      (!v.testAdsetId || v.testAdsetId === v.mainAdsetId)
    )
      ctx.addIssue({
        code: "custom",
        message: "Elige un conjunto en otra campaña para las pruebas.",
      });
  });
export type AutomationConfig = z.infer<typeof automationSchema>;
export type Sample = {
  id: string;
  spend: number | null;
  results: number | null;
  ageDays: number;
  status: string;
};
export type Verdict = {
  id: string;
  action: "wait" | "keep" | "pause";
  reason: string;
};
// Conservative operational heuristic, not a randomized A/B test or proof of profitability.
// Compare only the SAME ad set / optimization event / closed attribution window.
// Exact Poisson upper bound for zero results; wide approximation otherwise.
export function relativeDecisions(
  samples: Sample[],
  minDays = 7,
  minResults = 20,
): Verdict[] {
  const valid = samples.filter(
    (x) =>
      x.status === "ACTIVE" &&
      x.ageDays >= minDays &&
      x.spend !== null &&
      x.spend > 0 &&
      x.results !== null &&
      x.results >= minResults,
  );
  const sorted = [...valid].sort(
    (a, b) => a.spend! / a.results! - b.spend! / b.results!,
  );
  const leader = sorted[0];
  return samples.map((a) => {
    const wait = (reason: string): Verdict => ({
      id: a.id,
      action: "wait",
      reason,
    });
    if (a.status !== "ACTIVE") return wait("No está en entrega activa.");
    if (a.ageDays < minDays)
      return wait("La prueba todavía necesita días completos.");
    if (a.spend === null || a.results === null || a.spend <= 0)
      return wait("Sin evidencia suficiente de entrega.");
    if (!leader || valid.length < 2)
      return wait("Faltan resultados comparables en este conjunto.");
    const rate = leader.results! / leader.spend!;
    const lowerLeader =
      Math.max(0, leader.results! - 2.58 * Math.sqrt(leader.results!)) /
      leader.spend!;
    const upper =
      (a.results === 0
        ? 5.3
        : a.results + 2.58 * Math.sqrt(a.results + 1) + 3) / a.spend;
    if (
      a.id !== leader.id &&
      a.spend * rate >= minResults &&
      upper < lowerLeader * 0.75
    )
      return {
        id: a.id,
        action: "pause",
        reason:
          "Rinde claramente por debajo de la referencia del mismo conjunto, con entrega y tiempo suficientes.",
      };
    if (a.results >= minResults && a.results / a.spend >= rate * 0.8)
      return {
        id: a.id,
        action: "keep",
        reason:
          "Rendimiento cercano a los mejores del conjunto; conservar y seguir observando.",
      };
    return wait(
      "Conservar la prueba: la diferencia todavía no es concluyente.",
    );
  });
}
export function closedWindow(now = Date.now()) {
  // Leave two full days for delayed conversions; never optimize on today's partial data.
  const day = new Date(now - 5 * 3600000).toISOString().slice(0, 10);
  const end = Date.parse(day) - 3 * 86400000;
  return {
    since: new Date(end - 27 * 86400000).toISOString().slice(0, 10),
    until: new Date(end).toISOString().slice(0, 10),
  };
}
export function mcpPayload(raw: unknown): Record<string, unknown> {
  const r = raw as Record<string, unknown>;
  let value = r.structuredContent;
  if (!value && Array.isArray(r.content)) {
    for (const c of r.content)
      if (c.type === "text") {
        try {
          value = JSON.parse(c.text);
          break;
        } catch {
          /* non-JSON preamble */
        }
      }
  }
  if (!value || typeof value !== "object")
    throw new Error("Respuesta de Meta sin datos verificables.");
  let out = value as Record<string, unknown>;
  if (out.result && typeof out.result === "object")
    out = out.result as Record<string, unknown>;
  if (
    r.isError ||
    out.error ||
    out.success === false ||
    out.error_category ||
    (Array.isArray(out.active_errors) && out.active_errors.length)
  )
    throw new Error(
      "Meta rechazó la operación; revisa el anuncio y sus permisos en Meta.",
    );
  return out;
}

// Objetivo del video que lo manda a Ads. «Video Ads» es el nombre visible; «Anuncio»/«Ads» se aceptan
// por los videos que ya existían.
export const OBJETIVO_VIDEO_ADS = "Video Ads";
export const OBJETIVOS_ADS = ["video ads", "ads", "anuncio"];
export const TRIGGER_LABEL: Record<AutomationConfig["trigger"], string> = {
  editado: "Editado",
  aprobado: "Aprobado",
  publicado: "Publicado",
};

// Botones que el agente puede elegir. Los de mensajería quedan fijos: cambiarlos rompería el destino.
const CTA_MENSAJES = ["WHATSAPP_MESSAGE", "MESSAGE_PAGE", "INSTAGRAM_MESSAGE", "SEND_MESSAGE"];
export const CTA_WEB = [
  "SHOP_NOW",
  "BUY_NOW",
  "ORDER_NOW",
  "GET_OFFER",
  "LEARN_MORE",
  "SIGN_UP",
  "BOOK_NOW",
  "CONTACT_US",
] as const;
export function ctaOpciones(actual: string | null | undefined): string[] {
  if (!actual) return [];
  if (CTA_MENSAJES.includes(actual)) return [actual];
  return (CTA_WEB as readonly string[]).includes(actual) ? [...CTA_WEB] : [actual];
}

export const revisionSchema = z
  .object({
    message: z.string().trim().min(20).max(2200),
    title: z.string().trim().min(3).max(60),
    cta: z.string().regex(/^[A-Z_]{3,40}$/),
    notas: z.string().trim().max(600).default(""),
  })
  .strict();
export type Revision = z.infer<typeof revisionSchema>;

// Reglas de aviso del agente de Ads. Basadas en prácticas de Meta para pruebas de creativos:
// regla de corte por 2× costo objetivo sin resultados, gancho (vistas de 3 s / impresiones) bajo 20 %,
// CTR de enlace bajo 0,5 % con datos suficientes, frecuencia alta en prueba y sin entrega a las 24 h.
// Solo avisan; pausar o promover sigue en relativeDecisions.
export type AdReading = {
  id: string;
  status: string; // effective_status
  ageHours: number;
  spend: number;
  impressions: number;
  results: number;
  linkCtr: number | null; // en %
  views3s: number | null;
  frequency: number | null;
};
export type Aviso = {
  regla:
    | "rechazado"
    | "sin_entrega"
    | "gasto_sin_resultado"
    | "costo_alto"
    | "gancho_debil"
    | "ctr_bajo"
    | "frecuencia_alta"
    | "buen_resultado";
  grave: boolean;
  texto: string;
};
export function avisosAnuncio(a: AdReading, ref: number | null, moneda = ""): Aviso[] {
  const out: Aviso[] = [];
  const m = (n: number) => `${n.toFixed(2)}${moneda ? " " + moneda : ""}`;
  if (["DISAPPROVED", "WITH_ISSUES"].includes(a.status))
    return [{ regla: "rechazado", grave: true, texto: "Meta rechazó el anuncio o tiene problemas. Revísalo en Ads Manager." }];
  if (a.status !== "ACTIVE") return out;
  if (a.ageHours >= 24 && a.impressions < 100)
    out.push({ regla: "sin_entrega", grave: true, texto: `Lleva ${Math.floor(a.ageHours)} h activo y casi no entrega (${a.impressions} impresiones).` });
  if (ref && ref > 0) {
    if (a.results === 0 && a.spend >= 2 * ref)
      out.push({ regla: "gasto_sin_resultado", grave: true, texto: `Gastó ${m(a.spend)} sin resultados (más de 2× el costo de referencia de ${m(ref)}).` });
    else if (a.results >= 3 && a.spend >= 3 * ref && a.spend / a.results > 1.5 * ref)
      out.push({ regla: "costo_alto", grave: true, texto: `Costo por resultado ${m(a.spend / a.results)}, más de 1,5× la referencia (${m(ref)}).` });
    else if (a.results >= 5 && a.spend / a.results <= 0.7 * ref)
      out.push({ regla: "buen_resultado", grave: false, texto: `Va bien: ${a.results} resultados a ${m(a.spend / a.results)} c/u (referencia ${m(ref)}).` });
  }
  if (a.impressions >= 2000) {
    if (a.views3s !== null && a.views3s / a.impressions < 0.2)
      out.push({ regla: "gancho_debil", grave: false, texto: `Gancho débil: solo ${Math.round((100 * a.views3s) / a.impressions)} % mira 3 segundos (ideal 25 % o más).` });
    if (a.linkCtr !== null && a.linkCtr < 0.5)
      out.push({ regla: "ctr_bajo", grave: false, texto: `Pocos clics: CTR de ${a.linkCtr.toFixed(2)} % (ideal 1 % o más).` });
  }
  if (a.frequency !== null && a.frequency > 3)
    out.push({ regla: "frecuencia_alta", grave: false, texto: `Frecuencia ${a.frequency.toFixed(1)}: la misma gente lo ve muchas veces.` });
  return out;
}

// Cuándo un video entra al flujo de Ads. Alias requeridos: p=publicaciones, s=ads_content_state,
// a=ads_automation_plans. El estado disparador lo elige Pedro por marca.
export const OBJETIVO_ADS_SQL = `EXISTS(SELECT 1 FROM unnest(p.objetivos) o WHERE lower(trim(o)) IN ('video ads','ads','anuncio'))`;
export const ELEGIBLE_SQL = `p.archived_at IS NULL AND p.estado<>'archivado' AND p.editado=true AND ${OBJETIVO_ADS_SQL}
 AND CASE coalesce(a.config->>'trigger','aprobado')
  WHEN 'editado' THEN true
  WHEN 'publicado' THEN p.estado='publicado'
  ELSE (p.video_aprobado=true OR p.aprobado_cliente_at IS NOT NULL) AND s.approved_fingerprint=s.fingerprint END
 AND (coalesce(p.copy,'')<>'' OR coalesce((a.config->>'revisarCopy')::boolean,true))
 AND (NOT coalesce((a.config->>'soloNuevos')::boolean,true)
  OR (a.config->>'desde' IS NOT NULL AND s.updated_at >= (a.config->>'desde')::timestamptz))`;

// Fecha desde la que cuentan los videos: se conserva mientras el flujo siga activo con la misma regla;
// al activar de nuevo (o pasar a «solo nuevos») empieza a contar desde ahora.
export function fijarDesde(
  nuevo: Pick<AutomationConfig, "soloNuevos">,
  enabled: boolean,
  anterior: { enabled: boolean; config: Partial<AutomationConfig> } | null,
  ahora = new Date(),
): string | null {
  if (!nuevo.soloNuevos) return null;
  const previo = anterior?.config.soloNuevos !== false ? anterior?.config.desde : null;
  if (anterior?.enabled && previo) return previo;
  if (!enabled) return previo ?? null;
  return ahora.toISOString();
}

// Lee la respuesta del agente: busca el JSON, valida formato y que el botón sea compatible.
export function parseRevision(
  texto: string,
  permitidos: string[],
): { ok: true; data: Revision } | { ok: false; error: string } {
  const ini = texto.indexOf("{"),
    fin = texto.lastIndexOf("}");
  let d: unknown;
  try {
    if (ini < 0 || fin <= ini) throw Error();
    d = JSON.parse(texto.slice(ini, fin + 1));
  } catch {
    return { ok: false, error: "El agente de Ads no entregó una revisión válida." };
  }
  const r = revisionSchema.safeParse(d);
  if (!r.success)
    return { ok: false, error: "La revisión del agente no cumple el formato (copy, título o botón)." };
  if (!permitidos.includes(r.data.cta))
    return { ok: false, error: `El agente eligió un botón no compatible con la campaña (${r.data.cta}).` };
  return { ok: true, data: r.data };
}

// Costo por resultado de referencia del conjunto de testing (ventana cerrada). Solo con 10+ resultados.
export function costoReferencia(samples: Sample[]): number | null {
  let spend = 0,
    results = 0;
  for (const x of samples)
    if (x.spend && x.results) {
      spend += x.spend;
      results += x.results;
    }
  return results >= 10 ? spend / results : null;
}

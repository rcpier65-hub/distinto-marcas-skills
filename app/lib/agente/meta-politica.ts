// Qué puede hacer el asistente de Ads con el MCP oficial de Meta. Sin dependencias de servidor
// para poder probarlo solo (scripts/test-agente-meta-politica.ts).
//
// leer      → consultas. Cualquiera con acceso a Ads de la marca.
// crear     → crea o prepara cosas que NO gastan (Meta las deja en borrador o pausadas). Solo Pedro.
// aprobar   → puede gastar plata o borrar: queda pendiente hasta que Pedro toque «Aprobar».
// bloqueada → no se usa desde el chat (permisos, píxel, eventos, cosas fuera de la marca).
export type Clase = "leer" | "crear" | "aprobar" | "bloqueada";

const LEER_EXACTAS = new Set([
  "ads_library_search",
  "ads_account_get_activity_logs",
  "ads_experiment_list_tests",
  "ads_experiment_abtest_get_test",
  "ads_experiment_lift_get_test",
  "ads_experiment_check_eligibility",
]);
const CREAR = new Set([
  "ads_create_campaign",
  "ads_create_ad_set",
  "ads_create_ad",
  "ads_create_creative",
  "ads_creative_upload_media",
  "ads_create_upload_url",
  "ads_finalize_upload",
  "ads_duplicate_entity",
  "ads_creative_create_image_variations",
  "ads_creative_update",
  "ads_creative_update_image_elements",
]);
const APROBAR = new Set([
  // Los públicos pueden llevar listas de clientes: siempre con aprobación.
  "ads_create_custom_audience",
  "ads_update_custom_audience",
  "ads_activate_entity",
  "ads_boost_ig_post",
  "ads_creative_delete",
  "ads_delete_custom_audience",
  "ads_experiment_abtest_create_test",
  "ads_experiment_abtest_update_test",
  "ads_experiment_lift_create_test",
]);

// En una edición, estos campos solo renombran o pausan: no gastan ni borran.
const EDICION_SEGURA = new Set(["name"]);

function campos(args: Record<string, unknown>): Record<string, unknown> | null {
  const f = args.fields;
  if (f == null) return null;
  if (typeof f === "object" && !Array.isArray(f)) return f as Record<string, unknown>;
  if (typeof f !== "string") return null;
  try {
    const o = JSON.parse(f);
    return o && typeof o === "object" && !Array.isArray(o) ? o : null;
  } catch {
    return null;
  }
}

export function clasificar(tool: string, args: Record<string, unknown> = {}): Clase {
  if (!/^ads_[a-z0-9_]+$/.test(tool)) return "bloqueada";
  if (tool.startsWith("ads_get_") || tool.startsWith("ads_insights_") || LEER_EXACTAS.has(tool)) return "leer";
  if (/^ads_catalog_(list|get)_/.test(tool) || /^ads_catalog_event_source_get/.test(tool)) return "leer";
  if (tool === "ads_update_entity") {
    // Ver qué se perdería al descartar un borrador no borra nada (solo Pedro); confirmarlo sí.
    if (args.discard_draft_changes === true) return args.confirmation_token || args.fields != null ? "aprobar" : "crear";
    const f = campos(args);
    if (!f) return "aprobar";
    const claves = Object.keys(f);
    if (!claves.length) return "aprobar";
    const seguro = claves.every((k) => EDICION_SEGURA.has(k) || (k === "status" && f.status === "PAUSED"));
    return seguro ? "crear" : "aprobar";
  }
  if (CREAR.has(tool)) return "crear";
  if (APROBAR.has(tool)) return "aprobar";
  // Cambios de catálogo tocan la tienda: siempre con aprobación.
  if (/^ads_catalog_/.test(tool)) return "aprobar";
  return "bloqueada";
}

// Código corto que Pedro toca para aprobar. Sin letras que se confunden (0/O, 1/I/L).
const ALFABETO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function codigoAprobacion(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < 5; i++) s += ALFABETO[bytes[i] % ALFABETO.length];
  return s;
}
// La respuesta de Pedro tiene que decir «Aprobar CODIGO» (lo que manda el botón de opciones).
export function apruebaCodigo(texto: string, codigo: string) {
  const t = texto.trim().toUpperCase().replace(/\s+/g, " ");
  return t === `APROBAR ${codigo}` || t.startsWith(`APROBAR ${codigo} `) || t.startsWith(`APROBAR ${codigo}.`);
}

// IDs que un pedido toca, para comprobar que sean de la cuenta (y página/Instagram) de la marca.
// Revisa también los JSON escritos como texto (creativos, segmentación). Falla cerrado: todo
// número largo es un objeto a comprobar, salvo campos que claramente no son IDs de anuncios.
const IDENTIDAD = /^(page_id|instagram_user_id|instagram_actor_id|instagram_account_id|ig_user_id)$/;
// Cifras (presupuestos, pujas, fechas, edades, teléfonos) y recursos que no son de la cuenta.
const NO_ES_OBJETO = /(^name$|_name$|title|message|body|text|description|caption|link|url|budget|bid|cap$|amount|spend|limit|count|age|radius|offset|value|time|date|price|roas|floor|^max|^min|phone|whatsapp|number|zip|^key$|hash|pixel_id|application_id|catalog_id|product_set_id|video_id|thumbnail|client_conversation_id|ad_account_id)/;
// Dentro de la segmentación los IDs son intereses o lugares, salvo los públicos propios.
const SEGMENTACION = /^(targeting|geo_locations|excluded_geo_locations|flexible_spec|exclusions|interests|behaviors|demographics|life_events|industries|work_positions|work_employers|education_schools|family_statuses|income|locales|regions|cities|countries|zips|places|custom_locations|user_os|user_device)$/;
const PUBLICOS = /^(custom_audiences|excluded_custom_audiences)$/;
export class PedidoIlegible extends Error {}
export function idsReferidos(args: unknown) {
  const objetos = new Set<string>(), identidades = new Set<string>();
  const ver = (v: unknown, clave: string, prof: number, enSeg: boolean) => {
    if (prof > 16) throw new PedidoIlegible("Pedido demasiado anidado.");
    if (v == null) return;
    if (typeof v === "string") {
      const t = v.trim();
      if (t.startsWith("{") || t.startsWith("[")) {
        if (t.length > 300000) throw new PedidoIlegible("Pedido demasiado grande.");
        let o: unknown;
        try { o = JSON.parse(t); } catch { o = undefined; }
        if (o !== undefined) return ver(o, clave, prof + 1, enSeg);
      }
      if (/^\d{5,25}$/.test(t)) {
        if (IDENTIDAD.test(clave)) identidades.add(t);
        else if (!enSeg && !NO_ES_OBJETO.test(clave)) objetos.add(t);
      }
      return;
    }
    if (typeof v === "number" && Number.isInteger(v)) return ver(String(v), clave, prof, enSeg);
    if (Array.isArray(v)) return v.forEach((x) => ver(x, clave, prof + 1, enSeg));
    if (typeof v === "object")
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        // En públicos propios el campo es «id»: se comprueba aunque esté dentro de la segmentación.
        const seg = PUBLICOS.test(k) ? false : enSeg || SEGMENTACION.test(k);
        ver(x, PUBLICOS.test(clave) && k === "id" ? "custom_audience_id" : k, prof + 1, seg);
      }
  };
  ver(args, "", 0, false);
  return { objetos: [...objetos], identidades: [...identidades] };
}

// IDs nuevos que devuelve Meta al crear (no los que ya venían en el pedido).
const CREADO = /^(id|campaign_id|ad_set_id|adset_id|ad_id|creative_id|ad_object_id|copied_id|new_id)$/;
export function idsCreados(respuesta: unknown, pedido: unknown) {
  const ya = new Set(idsReferidos(pedido).objetos);
  const ids = new Set<string>();
  const ver = (v: unknown, clave: string, prof: number) => {
    if (prof > 10 || v == null) return;
    if ((typeof v === "string" || typeof v === "number") && CREADO.test(clave) && /^\d{5,25}$/.test(String(v))) ids.add(String(v));
    else if (Array.isArray(v)) v.forEach((x) => ver(x, clave, prof + 1));
    else if (typeof v === "object")
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (!/^(source|destination|parent)/.test(k)) ver(x, k, prof + 1);
  };
  ver(respuesta, "", 0);
  return [...ids].filter((x) => !ya.has(x));
}

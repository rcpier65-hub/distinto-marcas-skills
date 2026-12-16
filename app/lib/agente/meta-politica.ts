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
// Revisa también los JSON escritos como texto (creativos, segmentación).
const OBJETO = /^(entity_id|object_ids|campaign_id|adset_id|ad_set_id|ad_id|creative_id|source_campaign_id|destination_parent_id|custom_audience_id|audience_id)$/;
const IDENTIDAD = /^(page_id|instagram_user_id|instagram_actor_id|instagram_account_id)$/;
export function idsReferidos(args: unknown) {
  const objetos = new Set<string>(), identidades = new Set<string>();
  const ver = (v: unknown, clave: string, prof: number) => {
    if (prof > 12 || v == null) return;
    if (typeof v === "string") {
      const t = v.trim();
      if ((t.startsWith("{") || t.startsWith("[")) && t.length < 200000) {
        try { return ver(JSON.parse(t), clave, prof + 1); } catch { /* texto normal */ }
      }
      if (/^\d{5,25}$/.test(t)) {
        if (OBJETO.test(clave)) objetos.add(t);
        if (IDENTIDAD.test(clave)) identidades.add(t);
      }
      return;
    }
    if (typeof v === "number" && Number.isInteger(v)) return ver(String(v), clave, prof);
    if (Array.isArray(v)) return v.forEach((x) => ver(x, clave, prof + 1));
    if (typeof v === "object") for (const [k, x] of Object.entries(v as Record<string, unknown>)) ver(x, k, prof + 1);
  };
  ver(args, "", 0);
  return { objetos: [...objetos], identidades: [...identidades] };
}

import assert from "node:assert/strict";
import { clasificar, codigoAprobacion, apruebaCodigo, idsReferidos } from "../lib/agente/meta-politica";

// Consultas
for (const t of ["ads_get_ad_entities", "ads_insights_performance_trend", "ads_library_search", "ads_catalog_list_products"]) assert.equal(clasificar(t), "leer", t);
// Crear en borrador/pausado
for (const t of ["ads_create_campaign", "ads_create_ad_set", "ads_create_ad", "ads_create_creative", "ads_duplicate_entity", "ads_creative_upload_media"]) assert.equal(clasificar(t), "crear", t);
// Gasta o borra → aprobación
for (const t of ["ads_activate_entity", "ads_boost_ig_post", "ads_creative_delete", "ads_catalog_update_product", "ads_create_custom_audience"]) assert.equal(clasificar(t), "aprobar", t);
// Bloqueadas
for (const t of ["ads_permission_preview_set_asset_permissions", "ads_pixel_event_delete", "ads_dataset_send_events", "shell", "ads_get_x; rm"]) assert.equal(clasificar(t), "bloqueada", t);
// Ediciones
const u = (fields: unknown, extra = {}) => clasificar("ads_update_entity", { fields, ...extra });
assert.equal(u('{"status":"PAUSED"}'), "crear");
assert.equal(u({ name: "Nuevo" }), "crear");
assert.equal(u('{"name":"x","status":"PAUSED"}'), "crear");
assert.equal(u('{"daily_budget":5000}'), "aprobar");
assert.equal(u('{"status":"ACTIVE"}'), "aprobar");
assert.equal(u('{"status":"DELETED"}'), "aprobar");
assert.equal(u('{"name":"x","daily_budget":1}'), "aprobar");
assert.equal(u("no es json"), "aprobar");
assert.equal(u("{}"), "aprobar");
assert.equal(u(undefined), "aprobar");
assert.equal(clasificar("ads_update_entity", { discard_draft_changes: true }), "crear");
assert.equal(clasificar("ads_update_entity", { discard_draft_changes: true, fields: '{"daily_budget":1}' }), "aprobar");
assert.equal(clasificar("ads_update_entity", { discard_draft_changes: true, confirmation_token: "t" }), "aprobar");
// Código y aprobación
const c = codigoAprobacion(new Uint8Array([0, 1, 2, 3, 4]));
assert.match(c, /^[A-Z2-9]{5}$/);
assert.ok(apruebaCodigo("Aprobar " + c, c));
assert.ok(apruebaCodigo("  aprobar   " + c.toLowerCase() + "  ", c));
assert.ok(!apruebaCodigo("No aprobar " + c, c));
assert.ok(!apruebaCodigo("Aprobar " + c + "X", c));
assert.ok(!apruebaCodigo("Cancelar", c));
// IDs referidos, incluso dentro de JSON en texto
const r = idsReferidos({
  entity_id: "120001",
  copy_requests: [{ entity_id: 120002, destination_parent_id: "120003" }],
  creative: JSON.stringify({ object_story_spec: { page_id: "246561581878576", instagram_user_id: "17841465287280190" } }),
  name: "12345678",
});
assert.deepEqual(r.objetos.sort(), ["120001", "120002", "120003"]);
assert.deepEqual(r.identidades.sort(), ["17841465287280190", "246561581878576"]);
console.log("test-agente-meta-politica: OK");

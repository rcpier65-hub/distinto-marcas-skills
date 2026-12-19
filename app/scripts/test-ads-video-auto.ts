import assert from "node:assert/strict";
import {
  automationSchema,
  avisosAnuncio,
  ctaOpciones,
  revisionSchema,
  parseRevision,
  fijarDesde,
  type AdReading,
} from "../lib/ads/automation-model";

const base = { strategy: "same_adset", mainAdsetId: "1", templateAdId: "2" };
// Configuraciones guardadas antes de esta mejora siguen siendo válidas, con valores por defecto.
const old = automationSchema.parse(base);
assert.equal(old.trigger, "aprobado");
assert.equal(old.revisarCopy, true);
assert.equal(old.avisoWhatsapp, null);
assert.equal(old.costoObjetivo, null);
assert.equal(automationSchema.parse({ ...base, trigger: "publicado" }).trigger, "publicado");
assert.throws(() => automationSchema.parse({ ...base, trigger: "listo" }));
assert.equal(automationSchema.parse({ ...base, avisoWhatsapp: "+51999888777" }).avisoWhatsapp, "+51999888777");
assert.equal(automationSchema.parse({ ...base, avisoWhatsapp: "120363000000000000@g.us" }).avisoWhatsapp, "120363000000000000@g.us");
assert.throws(() => automationSchema.parse({ ...base, avisoWhatsapp: "hola" }));

// Botones: mensajería fija; web elige entre la lista; desconocido se respeta.
assert.deepEqual(ctaOpciones("WHATSAPP_MESSAGE"), ["WHATSAPP_MESSAGE"]);
assert.ok(ctaOpciones("SHOP_NOW").includes("LEARN_MORE"));
assert.deepEqual(ctaOpciones("CALL_NOW"), ["CALL_NOW"]);
assert.deepEqual(ctaOpciones(null), []);

assert.ok(revisionSchema.safeParse({ message: "Texto de anuncio suficientemente largo", title: "Hola", cta: "SHOP_NOW" }).success);
assert.ok(!revisionSchema.safeParse({ message: "corto", title: "Hola", cta: "SHOP_NOW" }).success);
assert.ok(!revisionSchema.safeParse({ message: "Texto de anuncio suficientemente largo", title: "Hola", cta: "shop now" }).success);

const r = (x: Partial<AdReading>): AdReading => ({
  id: "1", status: "ACTIVE", ageHours: 48, spend: 0, impressions: 5000, results: 0,
  linkCtr: 1.2, views3s: 1500, frequency: 1.4, ...x,
});
const reglas = (x: Partial<AdReading>, ref: number | null = 2) => avisosAnuncio(r(x), ref).map((a) => a.regla);
assert.deepEqual(reglas({ status: "DISAPPROVED" }), ["rechazado"]);
assert.deepEqual(reglas({ status: "PAUSED", spend: 99 }), []);
assert.deepEqual(reglas({ impressions: 40 }), ["sin_entrega"]);
assert.deepEqual(reglas({ ageHours: 10, impressions: 40 }), []);
assert.deepEqual(reglas({ spend: 4.1 }), ["gasto_sin_resultado"]);
assert.deepEqual(reglas({ spend: 3.9 }), []);
assert.deepEqual(reglas({ spend: 4.1 }, null), []); // sin referencia no hay regla de costo
assert.deepEqual(reglas({ spend: 15, results: 4 }), ["costo_alto"]);
assert.deepEqual(reglas({ spend: 6, results: 5 }), ["buen_resultado"]);
assert.deepEqual(reglas({ views3s: 500 }), ["gancho_debil"]);
assert.deepEqual(reglas({ views3s: 500, impressions: 1500 }), []);
assert.deepEqual(reglas({ linkCtr: 0.3 }), ["ctr_bajo"]);
assert.deepEqual(reglas({ frequency: 3.4 }), ["frecuencia_alta"]);
const ok = parseRevision('Aquí va:\n{"message":"Escríbenos y te ayudamos a elegir 💬","title":"Regalos únicos","cta":"WHATSAPP_MESSAGE","notas":"x"}', ["WHATSAPP_MESSAGE"]);
assert.ok(ok.ok && ok.data.title === "Regalos únicos");
assert.ok(!parseRevision('{"message":"Escríbenos y te ayudamos a elegir 💬","title":"Hola","cta":"SHOP_NOW"}', ["WHATSAPP_MESSAGE"]).ok);
assert.ok(!parseRevision("sin json", ["SHOP_NOW"]).ok);
assert.ok(!parseRevision('{"message":"Escríbenos y te ayudamos a elegir","title":"Hola","cta":"SHOP_NOW","extra":1}', ["SHOP_NOW"]).ok);
// Solo videos nuevos: la fecha se fija al activar y se conserva mientras siga activo.
const T = new Date("2026-12-18T15:00:00.000Z"), antes = "2026-12-01T00:00:00.000Z";
assert.equal(old.soloNuevos, true);
assert.equal(fijarDesde({ soloNuevos: true }, true, null, T), T.toISOString()); // primera activación
assert.equal(fijarDesde({ soloNuevos: true }, true, { enabled: true, config: { soloNuevos: true, desde: antes } }, T), antes); // sigue activo
assert.equal(fijarDesde({ soloNuevos: true }, true, { enabled: false, config: { soloNuevos: true, desde: antes } }, T), T.toISOString()); // reactivado
assert.equal(fijarDesde({ soloNuevos: true }, false, null, T), null); // guardado detenido: aún no cuenta
assert.equal(fijarDesde({ soloNuevos: false }, true, null, T), null); // incluye anteriores
assert.equal(fijarDesde({ soloNuevos: true }, true, { enabled: true, config: { soloNuevos: false, desde: null } }, T), T.toISOString()); // pasa a solo nuevos
assert.equal(fijarDesde({ soloNuevos: true }, true, { enabled: true, config: {} }, T), T.toISOString()); // plan antiguo sin fecha
console.log("test-ads-video-auto: ok");

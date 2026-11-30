import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { createHash } from 'node:crypto'
import ts from 'typescript'
registerHooks({ resolve(specifier, context, next) {
  try { return next(specifier, context) } catch (e) {
    if (e.code === 'ERR_MODULE_NOT_FOUND' && specifier.startsWith('.') && !specifier.endsWith('.ts')) return next(`${specifier}.ts`, context)
    throw e
  }
} })
const contacto = await import('../lib/reuniones/cliente-nuevo.ts')
const fechas = await import('../lib/reuniones/fecha-explicita.ts')
async function moduleAt(path, dependencies, globals = {}) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const exports = {}
  runInNewContext(code, { exports, console, Date, Intl, URL, AbortSignal, process: { env: {} }, ...globals, require(name) {
    if (name === 'server-only') return {}
    if (name in dependencies) return dependencies[name]
    throw new Error(`Dependency not mocked: ${name}`)
  } })
  return exports
}
const deps = { '@/lib/fechas/hoy': { ymdLima: () => '2026-11-30' }, './fecha-explicita': fechas, './cliente-nuevo': contacto }
const fallback = await moduleAt('../lib/reuniones/parse-agenda.ts', deps)
const brands = [{ slug: 'manrique', nombre: 'Centro Psicológico Manrique ABA' }]
const phrase = 'agenda reunión con cliente nuevo para el 8 de diciembre a las 3:30 pm'
const p = await fallback.parseAgenda(phrase, brands)
assert.equal(p.clienteNuevo, true); assert.equal(p.marcaSlug, null); assert.equal(p.fecha, '2026-12-08'); assert.equal(p.hora, '15:30')
const hallucination = await moduleAt('../lib/reuniones/parse-agenda.ts', deps, { process: { env: { OPENAI_API_KEY: 'mock-only' } }, fetch: async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ marcaSlug: 'manrique', fecha: '2026-12-08', hora: '15:00', titulo: 'Reunión con Manrique' }) } }] }) }) })
const safe = await hallucination.parseAgenda(phrase, brands)
assert.equal(safe.marcaSlug, null); assert.equal(safe.titulo, ''); assert.equal(safe.clienteNuevo, true)
assert.equal((await fallback.parseAgenda('grabación con Manrique mañana 10am', brands)).tipo, 'grabacion')
assert.equal((await fallback.parseAgenda('reunión con Manrique mañana 10am', brands)).marcaSlug, 'manrique')
assert.equal((await fallback.parseAgenda('reunión con cliente nuevo', [])).marcaSlug, null)
assert.deepEqual(contacto.contactoDesdeTexto('agenda cliente nuevo, nombre: Manuel, correo MANUEL@example.com'), { nombre: 'Manuel', correo: 'manuel@example.com' })
const input = { solicitudId: '6d529f74-553d-42b2-a23a-381d87226355', cliente: { nombre: 'Manuel de prueba', correo: 'manuel@example.com', empresa: 'QA', telefono: '' }, fecha: '2026-12-08', hora: '15:00', durationMin: 45, titulo: 'Reunión inicial QA', notas: 'Prueba local', invitados: ['equipo@example.com'] }
assert.equal(contacto.validarClienteNuevo(input), null)
assert.match(contacto.validarClienteNuevo({ ...input, cliente: { ...input.cliente, correo: 'invalido' } }), /correo/)
assert.match(contacto.validarClienteNuevo({ ...input, fecha: '2026-02-30' }), /Fecha/)
assert.match(contacto.validarClienteNuevo({ ...input, hora: '25:00' }), /Hora/)

// Servicio real, almacenamiento y Google simulados: jamás contacta APIs reales.
let row = null, googleCalls = [], failDB = false, failGoogle = false, failCancel = false, loseResponse = false, pendingLock = Promise.resolve()
class Client {
  async connect() {}
  async query(sql, values) {
    if (sql.includes('pg_advisory_lock')) {
      const previous = pendingLock
      pendingLock = new Promise(resolve => { this.release = resolve })
      await previous
    } else if (sql.startsWith('select *')) return { rows: row ? [structuredClone(row)] : [] }
    else if (sql.startsWith('insert')) {
      if (failDB) throw new Error('offline')
      row = { id: values[0], titulo: values[1], cliente_nuevo: JSON.parse(values[6]), google_event_id: values[5], estado: 'agendada' }
    } else if (sql.includes("set estado='cancelada'")) { row.estado = 'cancelada'
    } else if (sql.startsWith('update')) {
      row.cliente_nuevo.sincronizacion = 'confirmada'; row.lugar_enlace = values[1]
    }
    return { rows: [] }
  }
  async end() { this.release?.() }
}
const svc = await moduleAt('../lib/calendario/agendar-cliente-nuevo.ts', {
  'pg': { Client }, 'node:crypto': { createHash }, 'next/cache': { revalidatePath() {} }, '@/lib/reuniones/cliente-nuevo': contacto,
  '@/lib/integrations/google-calendar': {
    getGoogleCalendarStatus: async () => ({ connected: true }),
    deleteCalendarEvent: async () => failCancel ? { ok: false, error: 'offline' } : { ok: true },
    createReunionEvent: async args => {
      assert.ok(row, 'History must be persisted BEFORE Google invite')
      assert.equal(row.cliente_nuevo.sincronizacion, 'pendiente')
      googleCalls.push(args)
      if (loseResponse) { loseResponse = false; throw new Error('response lost') }
      return failGoogle ? { ok: false, error: 'offline' } : { ok: true, eventId: args.eventId, meetLink: 'https://meet.google.com/test-only' }
    },
  },
})
assert.equal((await svc.ejecutarAgendarClienteNuevo({ ...input, hora: '25:00' }, 'actor')).ok, false)
assert.equal(googleCalls.length, 0)
failDB = true
assert.equal((await svc.ejecutarAgendarClienteNuevo(input, 'actor')).ok, false)
assert.equal(googleCalls.length, 0)
failDB = false; failGoogle = true
assert.equal((await svc.ejecutarAgendarClienteNuevo(input, 'actor')).ok, false)
assert.equal(row.cliente_nuevo.sincronizacion, 'pendiente')
failGoogle = false
const concurrent = await Promise.all([svc.ejecutarAgendarClienteNuevo(input, 'actor'), svc.ejecutarAgendarClienteNuevo(input, 'actor')])
assert.ok(concurrent.every(r => r.ok)); assert.equal(googleCalls.length, 2)
assert.equal(googleCalls[0].eventId, googleCalls[1].eventId)
assert.deepEqual([...googleCalls[0].attendees].sort(), ['equipo@example.com', 'manuel@example.com'])
assert.equal((await svc.ejecutarAgendarClienteNuevo(input, 'otra-persona')).ok, false)
assert.equal((await svc.ejecutarAgendarClienteNuevo({ ...input, titulo: 'Cambiado' }, 'actor')).ok, false)
assert.equal(googleCalls.length, 2)
row = null; loseResponse = true
assert.equal((await svc.ejecutarAgendarClienteNuevo(input, 'actor')).ok, false)
assert.equal((await svc.ejecutarAgendarClienteNuevo(input, 'actor')).ok, true)
assert.equal(googleCalls[2].eventId, googleCalls[3].eventId)

failCancel = true
assert.equal((await svc.cancelarClienteNuevo(input.solicitudId)).ok, false)
assert.equal(row.estado, 'agendada')
failCancel = false
assert.equal((await svc.cancelarClienteNuevo(input.solicitudId)).ok, true)
assert.equal(row.estado, 'cancelada')
assert.equal(row.cliente_nuevo.nombre, input.cliente.nombre)
assert.equal((await svc.ejecutarAgendarClienteNuevo(input, 'actor')).ok, false)

// La integración Google real recupera un 409 mediante GET, conservando el ID.
const network = []
const google = await moduleAt('../lib/integrations/google-calendar.ts', {
  '@/lib/supabase/service': { createServiceClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { refresh_token: 'mock', access_token: 'mock', expiry: '2099-01-01' } }) }) }) }) }) },
  '@/lib/calendario/google-event-pages': {},
}, { crypto: { randomUUID: () => 'mock-request' }, fetch: async (url, options = {}) => {
  network.push({ url, options })
  if (url.includes('calendarList')) return Response.json({ items: [] })
  if (options.method === 'POST') return Response.json({ error: 'exists' }, { status: 409 })
  return Response.json({ id: 'cn12345', hangoutLink: 'https://meet.google.com/test-only' })
} })
const restored = await google.createReunionEvent({ eventId: 'cn12345', summary: 'QA', fecha: input.fecha, hora: input.hora, durationMin: 45, attendees: [input.cliente.correo], enviarInvitacion: true })
assert.equal(restored.ok, true); assert.equal(restored.eventId, 'cn12345')
assert.equal(network.filter(r => r.options.method === 'POST').length, 1)
assert.equal(JSON.parse(network.find(r => r.options.method === 'POST').options.body).id, 'cn12345')
assert.match(network.at(-1).url, /events\/cn12345$/)
console.log('PASS cliente nuevo sin marca, fecha/hora, IA incorrecta, validación, persistencia previa, aislamiento de solicitud, reintentos y doble clic sin duplicación; Google 409 recuperado. Sin APIs reales.')

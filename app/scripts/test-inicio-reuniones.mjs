import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

registerHooks({ resolve(specifier, context, next) {
  try { return next(specifier, context) } catch (error) {
    if (error.code === 'ERR_MODULE_NOT_FOUND' && specifier.startsWith('.') && !specifier.endsWith('.ts')) return next(`${specifier}.ts`, context)
    throw error
  }
} })
const { contactoVisible } = await import('../lib/reuniones/cliente-nuevo.ts')
const { reunionesInicio } = await import('../lib/inicio/reuniones.ts')
const { leerFiltrosCalendario, filtrosParaEnlace, mostrarReuniones } = await import('../app/grabaciones/calendario/_components/filtros.ts')
const { calendarAccess } = await import('../lib/calendario/access.ts')

const hoy = '2026-11-30'
const jdh = { id: '0abe335b-0749-49b9-a114-cce5f5ca2720', tipo: 'reunion', fecha: hoy, hora: '16:00', titulo: 'Reunión con JDH Outdoor', marcaSlug: 'jdh-outdoor', marcaNombre: 'JDH Outdoor', estado: 'agendada', color: '#3b82f6' }
const reuniones = reunionesInicio([
  jdh, jdh, { ...jdh, id: 'cancelada', estado: 'cancelada' },
  { ...jdh, id: 'ayer', fecha: '2026-11-29' },
  { ...jdh, id: 'grabacion', tipo: 'grabacion' },
  { ...jdh, id: 'externa', origenGoogle: true, fecha: '2026-12-01', hora: '12:00' },
], [{ id: 'anterior', nombre: 'Revisión de contenido', fecha_publicacion: hoy, reunion_hora: '15:00', marca: null }], hoy)
assert.deepEqual(reuniones.map(r => r.id), ['publicacion:anterior', `agenda:${jdh.id}`, 'agenda:externa'])
assert.equal(reuniones[0].href, '/publicaciones/anterior')
assert.equal(reuniones[1].esHoy, true)
assert.match(reuniones[1].hora, /4.*PM/i)
assert.equal(reuniones[2].esHoy, false)
const link = new URL(reuniones[1].href, 'https://example.com')
assert.equal(link.searchParams.get('desde'), hoy)
assert.equal(link.searchParams.get('hasta'), hoy)
assert.equal(link.searchParams.get('tipo'), 'reunion')

// Una cookie con reuniones apagadas y otra marca no oculta el enlace de Inicio.
const ocultas = leerFiltrosCalendario(encodeURIComponent(JSON.stringify({ tipos: { reunion: false, publicacion: true }, marca: 'vid-natur' })))
const porEnlace = filtrosParaEnlace(ocultas, Object.fromEntries(link.searchParams), ['vid-natur', 'jdh-outdoor'])
assert.equal(porEnlace.tipos.reunion, true)
assert.equal(porEnlace.marca, 'todas')
assert.equal(porEnlace.tipos.publicacion, true)
assert.equal(ocultas.tipos.reunion, false) // No mutar preferencias al abrir un enlace.
assert.deepEqual(filtrosParaEnlace(ocultas, {}, ['vid-natur']), ocultas)
assert.equal(filtrosParaEnlace(ocultas, {}, ['jdh-outdoor']).marca, 'todas')
assert.equal(filtrosParaEnlace(ocultas, { marca: 'jdh-outdoor' }, ['jdh-outdoor']).marca, 'jdh-outdoor')
assert.deepEqual(mostrarReuniones(ocultas), porEnlace)

// Acceso real de Ailyn: no necesita editar publicaciones ni cambiar de rol.
const ailyn = { activo: true, rolBase: 'disenador', permisos: { calendario: { acceso: true, puede_editar: true }, publicaciones: { acceso: true, puede_editar: false } } }
assert.equal(calendarAccess(ailyn).view, true)
assert.equal(calendarAccess({ ...ailyn, activo: false }).view, false)
assert.equal(calendarAccess(null).view, false)
assert.equal(calendarAccess({ ...ailyn, permisos: { calendario: { acceso: false }, publicaciones: { acceso: true } } }).view, false)

// Ejecutar el cargador real con proveedores simulados, sin sesiones ni escrituras.
const source = await readFile(new URL('../lib/calendario/cargar-agenda.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
let failMeetings = false
const brand = { id: '25f7d1e5-edfd-4e8b-98de-c248b0466b7e', slug: 'jdh-outdoor', nombre: 'JDH Outdoor', color_calendario: '#3b82f6' }
const tables = {
  marcas: [brand, { id: 'otra', slug: 'otra', nombre: 'Otra marca' }],
  marca_reuniones: [{ id: jdh.id, marca_id: brand.id, titulo: jdh.titulo, fecha_hora: '2026-11-30T21:00:00+00:00', estado: 'agendada', google_event_id: 'google-jdh' }],
}
const service = { from(table) {
  const result = () => ({ data: tables[table] ?? [], error: table === 'marca_reuniones' && failMeetings ? { message: 'network unavailable' } : null })
  const chain = new Proxy({}, { get: (_, key) => key === 'then' ? (resolve) => Promise.resolve(result()).then(resolve) : () => chain })
  return chain
} }
const exported = {}
runInNewContext(compiled, { exports: exported, Intl, Date, URL, console, require(name) {
  if (name === 'server-only') return {}
  if (name.includes('cliente-nuevo')) return { contactoVisible }
  if (name.includes('supabase/service')) return { createServiceClient: () => service }
  if (name.includes('grabaciones/consultar')) return { consultarGrabaciones: async () => ({ ok: true, rows: [] }) }
  if (name.includes('google-calendar')) return {
    getGoogleCalendarStatus: async () => ({ connected: true, email: null }),
    listCalendarEvents: async () => [{ id: 'google-jdh', summary: jdh.titulo, fecha: hoy, hora: '16:00', tipoAgenda: 'reunion' }],
  }
  throw new Error(`Unexpected dependency ${name}`)
} })
const agenda = await exported.cargarAgendaCalendario({ desde: hoy, hasta: '2026-12-30', marcasAcceso: null })
assert.equal(agenda.eventos.filter(e => e.tipo === 'reunion').length, 1)
assert.equal(reunionesInicio(agenda.eventos, [], hoy)[0].titulo, jdh.titulo)
assert.equal(reunionesInicio(agenda.eventos, [], hoy)[0].hora, reuniones[1].hora)
assert.equal(agenda.reunionesError, null)
const restricted = await exported.cargarAgendaCalendario({ desde: hoy, hasta: hoy, marcasAcceso: ['otra'] })
assert.equal(restricted.eventos.some(e => e.marcaSlug === 'jdh-outdoor'), false)
assert.equal(restricted.marcasTodas.some(m => m.id === brand.id), false)
tables.marca_reuniones.push({ id: 'nuevo', marca_id: null, titulo: 'Cliente nuevo', fecha_hora: '2026-11-30T22:00:00Z', cliente_nuevo: { nombre: 'Prueba', correo: 'prueba@example.com', actorId: 'secreto', huella: 'interna' } })
const conNuevo = await exported.cargarAgendaCalendario({ desde: hoy, hasta: hoy, marcasAcceso: ['otra'] })
assert.equal(conNuevo.eventos.some(e => e.id === 'nuevo'), true)
assert.equal(conNuevo.eventos.find(e => e.id === 'nuevo').clienteNuevo.actorId, undefined)
assert.equal(conNuevo.eventos.some(e => e.id === jdh.id), false)
failMeetings = true
const failed = await exported.cargarAgendaCalendario({ desde: hoy, hasta: hoy, marcasAcceso: null })
assert.match(failed.reunionesError, /No se pudieron actualizar/)
console.log('PASS JDH desde el cargador real, deduplicación Google, aislamiento, error de carga, fechas, filtros y permisos (proveedores simulados)')

const {enlaceMeet,enlaceUbicacion}=await import('../lib/calendario/enlaces.ts')
assert.equal(enlaceMeet('javascript:alert(1)'),null)
assert.equal(enlaceMeet('https://meet.google.com.evil.test/abc'),null)
assert.equal(enlaceMeet('https://x@meet.google.com/abc'),null)
assert.equal(enlaceMeet('https://meet.google.com/abc-defg-hij'),'https://meet.google.com/abc-defg-hij')
assert.match(enlaceUbicacion('Av. Carlos Izaguirre 123'), /google.com\/maps\/search/)
assert.match(enlaceUbicacion('javascript:alert(1)'), /query=javascript/)
const cards=reunionesInicio([
 {...jdh,id:'terminada',hora:'10:00',duracionMin:45},
 {...jdh,id:'curso',hora:'15:45',duracionMin:60,meetLink:'https://meet.google.com/abc-defg-hij'},
 {...jdh,id:'presencial',hora:'17:00',modalidad:'presencial',ubicacion:'Av. Carlos Izaguirre 123',meetLink:'https://maps.app.goo.gl/example'},
 {...jdh,id:'realizada',estado:'realizada'},
 {...jdh,id:'externo-meet',tipo:'gcal',hora:'18:00',meetLink:'https://meet.google.com/abc-defg-hij'},
],[],hoy,new Date('2026-11-30T21:00:00Z'))
assert.deepEqual(cards.map(r=>r.id),['agenda:curso','agenda:presencial','agenda:externo-meet'])
assert.equal(cards[0].enCurso,true);assert.match(cards[0].meetLink,/meet.google.com/)
assert.equal(cards[1].meetLink,null);assert.ok(cards[1].ubicacionHref)
const overnight=reunionesInicio([{...jdh,fecha:'2026-12-01',hora:'00:05',duracionMin:45}],[],hoy,new Date('2026-12-01T04:59:00Z'))
assert.equal(overnight.length,1);assert.equal(overnight[0].esHoy,false)
tables.marca_reuniones=[{id:'presencial',marca_id:brand.id,titulo:'Presencial',fecha_hora:'2026-11-30T22:00:00Z',modalidad:'presencial',lugar_enlace:'https://maps.app.goo.gl/example'}]
failMeetings=false
const presencialAgenda=await exported.cargarAgendaCalendario({desde:hoy,hasta:hoy,marcasAcceso:null})
const physical=presencialAgenda.eventos.find(e=>e.id==='presencial')
assert.equal(physical.meetLink,null);assert.equal(physical.ubicacion,'https://maps.app.goo.gl/example')
console.log('PASS tarjetas: Meet seguro, ubicación, en curso, finalizadas/canceladas, zona Lima, Maps nunca tratado como Meet.')

const { agendaInicio } = await import('../lib/inicio/agenda.ts')
const { usaInicioAgenda } = await import('../lib/inicio/preferencias.ts')
const agendaPersonal = agendaInicio([
 {...jdh,id:'manana',fecha:'2026-12-01',hora:'09:00'},
 {...jdh,id:'grabacion-hoy',tipo:'grabacion',hora:'10:00',duracionMin:120},
 {...jdh,id:'curso',hora:'15:45',duracionMin:60},
 {...jdh,id:'presencial',hora:'17:00',modalidad:'presencial',ubicacion:'Calle QA 123',meetLink:'https://meet.google.com/abc-defg-hij'},
 {...jdh,id:'nueva',hora:'18:00',marcaNombre:'',clienteNuevo:{empresa:'',nombre:'Manuel'}},
 {...jdh,id:'completada',hora:'08:00',estado:'realizada'},
 {...jdh,id:'cancelada',estado:'cancelada'},
 {...jdh,id:'publicacion',tipo:'publicacion'},
 {...jdh,id:'diseno',tipo:'diseno'},
 {...jdh,id:'ayer',fecha:'2026-11-29'},
], [], hoy, new Date('2026-11-30T21:00:00Z'))
assert.deepEqual(agendaPersonal.map(e=>e.id),['agenda:completada','agenda:grabacion-hoy','agenda:curso','agenda:presencial','agenda:nueva','agenda:manana'])
assert.equal(agendaPersonal[0].estado,'realizado')
assert.equal(agendaPersonal[1].estado,'pasado') // Hora pasada no se considera realizada.
assert.equal(agendaPersonal[2].estado,'en_curso')
assert.match(agendaPersonal[1].href,/tipo=grabacion/)
assert.equal(agendaPersonal[3].meetLink,null)
assert.match(agendaPersonal[3].ubicacionHref,/maps/)
assert.equal(agendaPersonal[4].marca,'Manuel')
assert.equal(agendaInicio([],[],hoy,new Date()).length,0)
assert.equal(usaInicioAgenda(' PEDRO Reyes '),true)
assert.equal(usaInicioAgenda('Pedro Ríos'),true)
assert.equal(usaInicioAgenda('Lorena'),false)
assert.equal(usaInicioAgenda(null),false)
console.log('PASS agenda personal: hoy completo, orden, grabaciones, estado real, Meet/Maps, cliente nuevo y preferencia aislada.')

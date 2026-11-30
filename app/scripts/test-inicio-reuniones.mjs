import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({ resolve(specifier, context, next) {
  try { return next(specifier, context) } catch (error) {
    if (error.code === 'ERR_MODULE_NOT_FOUND' && specifier.startsWith('.') && !specifier.endsWith('.ts')) return next(`${specifier}.ts`, context)
    throw error
  }
} })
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
console.log('PASS JDH, agenda externa, legado, cancelación, fechas, duplicados, filtros y permisos independientes de edición')

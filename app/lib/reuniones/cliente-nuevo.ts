import { fechaValida } from './fecha-explicita'

export type ClienteNuevo = { nombre: string; correo: string; empresa: string; telefono: string }
export type AgendarClienteNuevoInput = {
  solicitudId: string
  cliente: ClienteNuevo
  fecha: string
  hora: string
  durationMin: number
  titulo: string
  notas: string
  invitados: string[]
}
export const EMAIL_CLIENTE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function esReunionClienteNuevo(texto: string): boolean {
  const t = texto.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  return /\b(?:cliente\s+nuev[oa]|nuev[oa]\s+cliente|prospecto)\b/.test(t)
}

export function contactoDesdeTexto(texto: string): Pick<ClienteNuevo, 'nombre' | 'correo'> {
  return {
    nombre: (texto.match(/(?:nombre\s*:|se llama|llamado)\s*([^,;\n]+?)(?=\s+(?:para|el\s+\d|a las|correo|email)\b|[,;\n]|$)/i)?.[1] ?? '').trim().slice(0, 120),
    correo: texto.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0]?.toLowerCase() ?? '',
  }
}

export function validarClienteNuevo(input: AgendarClienteNuevoInput): string | null {
  if (!input || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(input.solicitudId)) return 'Vuelve a preparar la reunión.'
  if (!input.cliente || typeof input.cliente.nombre !== 'string' || !input.cliente.nombre.trim() || input.cliente.nombre.length > 120) return 'Escribe el nombre del cliente.'
  if (typeof input.cliente.correo !== 'string' || input.cliente.correo.length > 254 || !EMAIL_CLIENTE.test(input.cliente.correo.trim())) return 'Escribe un correo válido del cliente.'
  if (typeof input.cliente.empresa !== 'string' || input.cliente.empresa.length > 160 || typeof input.cliente.telefono !== 'string' || input.cliente.telefono.length > 50) return 'Revisa la empresa y el teléfono.'
  if (!fechaValida(input.fecha)) return 'Fecha inválida.'
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.hora)) return 'Hora inválida.'
  if (!Number.isInteger(input.durationMin) || input.durationMin < 5 || input.durationMin > 720) return 'La duración debe ser de 5 a 720 minutos.'
  if (typeof input.titulo !== 'string' || input.titulo.length > 200 || typeof input.notas !== 'string' || input.notas.length > 4000) return 'Revisa el asunto y las notas.'
  if (!Array.isArray(input.invitados) || input.invitados.length > 30 || input.invitados.some(c => typeof c !== 'string' || c.length > 254 || !EMAIL_CLIENTE.test(c.trim()))) return 'Revisa los correos de los invitados.'
  return null
}

export type ClienteNuevoVisible = ClienteNuevo & { sincronizacion: 'pendiente' | 'confirmada' }
/** Solo datos de contacto: nunca exponer actor, huella o estado interno adicional. */
export function contactoVisible(valor: unknown): ClienteNuevoVisible | undefined {
  if (!valor || typeof valor !== 'object') return undefined
  const c = valor as Record<string, unknown>
  if (typeof c.nombre !== 'string' || typeof c.correo !== 'string') return undefined
  return { nombre: c.nombre, correo: c.correo, empresa: typeof c.empresa === 'string' ? c.empresa : '', telefono: typeof c.telefono === 'string' ? c.telefono : '', sincronizacion: c.sincronizacion === 'confirmada' ? 'confirmada' : 'pendiente' }
}

// app/lib/integrations/wa-qr.ts
/**
 * WhatsApp por QR en el servidor propio (19/12/2026, pedido de Pedro).
 *
 * El servicio de afuera (distinto-whatsapp.fly.dev / WAHA) dejó de existir y la app
 * no podía mandar nada. Ahora el número se vincula con un QR DENTRO de la app
 * (Settings › WhatsApp) y todo lo que antes salía por WAHA o por el service interno
 * sale por este servidor.
 *
 * Env:
 *   WA_QR_URL    dirección del número (…/s/<id>)
 *   WA_QR_TOKEN  su llave (Bearer)
 *
 * Rutas del servidor: GET /status · GET / (página con el QR) · GET /grupos ·
 * POST /send {to, message, mentions} · POST /send-document {to, data, mimetype, caption, mentions}
 */

const URL_BASE = (process.env.WA_QR_URL ?? '').replace(/\/+$/, '')
const TOKEN = process.env.WA_QR_TOKEN ?? ''

export type WaQrResult<T = unknown> = { ok: true; data: T } | { ok: false; error: string }

export function waQrActivo(): boolean {
  return !!(URL_BASE && TOKEN)
}

async function pedir<T = unknown>(ruta: string, init: RequestInit = {}, segundos = 30): Promise<WaQrResult<T>> {
  if (!waQrActivo()) return { ok: false, error: 'WhatsApp por QR sin configurar (WA_QR_URL / WA_QR_TOKEN)' }
  try {
    const res = await fetch(`${URL_BASE}${ruta}`, {
      ...init,
      headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
      cache: 'no-store',
      signal: AbortSignal.timeout(segundos * 1000),
    })
    const texto = await res.text()
    let d: { ok?: boolean; error?: string } & Record<string, unknown> = {}
    try {
      d = texto ? JSON.parse(texto) : {}
    } catch {
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` }
      return { ok: true, data: texto as unknown as T }
    }
    if (!res.ok || d.ok === false) {
      if (res.status === 503) return { ok: false, error: 'WhatsApp no está conectado: escanea el QR en Settings › WhatsApp' }
      return { ok: false, error: d.error ?? `HTTP ${res.status}` }
    }
    return { ok: true, data: d as T }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'no contesta' }
  }
}

/** Destino al formato del servidor: grupo …@g.us tal cual; persona → <dígitos>@s.whatsapp.net. */
export function aJid(destino: string): string {
  const d = String(destino || '').trim()
  if (d.endsWith('@g.us') || d.endsWith('@s.whatsapp.net') || d.endsWith('@lid')) return d
  if (d.endsWith('@c.us')) return d.replace(/@c\.us$/, '@s.whatsapp.net')
  return `${d.replace(/\D/g, '')}@s.whatsapp.net`
}

/** Las menciones: las que vienen, o las «@51999…» escritas en el texto (WAHA las sacaba solo). */
function menciones(m: string[] | undefined, texto: string): string[] | undefined {
  const lista = m && m.length > 0 ? m : Array.from(String(texto || '').matchAll(/@(\d{8,15})\b/g), (x) => x[1])
  if (lista.length === 0) return undefined
  return Array.from(new Set(lista.map((x) => aJid(x))))
}

export type WaQrEstado = { conectado: boolean; telefono: string | null; reconectando: boolean }

export async function waQrEstado(): Promise<WaQrResult<WaQrEstado>> {
  const r = await pedir<{ connected?: boolean; phone?: string | null; reconnecting?: boolean }>('/status', {}, 10)
  if (!r.ok) return r
  const tel = String(r.data.phone ?? '').replace(/\D/g, '')
  return { ok: true, data: { conectado: !!r.data.connected, telefono: tel ? `+${tel}` : null, reconectando: !!r.data.reconnecting } }
}

/** La imagen del QR (data:image/png;base64,…) o null si todavía no hay. */
export async function waQrImagen(): Promise<WaQrResult<string | null>> {
  const r = await pedir<string>('/', { headers: { Accept: 'text/html' } }, 10)
  if (!r.ok) return r
  const m = /src="(data:image\/png;base64,[A-Za-z0-9+/=]+)"/.exec(String(r.data))
  return { ok: true, data: m ? m[1] : null }
}

export type WaQrGrupo = { nombre: string; chatId: string; alias: string | null; miembros: number | null }

export async function waQrGrupos(): Promise<{ ok: true; groups: WaQrGrupo[] } | { ok: false; error: string }> {
  const r = await pedir<{ grupos?: { id: string; nombre?: string; participantes?: number }[] }>('/grupos')
  if (!r.ok) return r
  return {
    ok: true,
    groups: (r.data.grupos ?? []).map((g) => ({
      nombre: g.nombre ?? '',
      chatId: g.id,
      alias: null,
      miembros: typeof g.participantes === 'number' ? g.participantes : null,
    })),
  }
}

/** Busca un grupo por nombre exacto (o que lo contenga), sin mayúsculas. */
export async function waQrGrupoPorNombre(nombre: string): Promise<WaQrResult<string>> {
  const aguja = nombre.trim().toLowerCase()
  if (!aguja) return { ok: false, error: 'destino requerido' }
  const l = await waQrGrupos()
  if (!l.ok) return l
  const g = l.groups.find((x) => x.nombre.toLowerCase() === aguja) ?? l.groups.find((x) => x.nombre.toLowerCase().includes(aguja))
  return g ? { ok: true, data: g.chatId } : { ok: false, error: `grupo '${nombre}' no encontrado` }
}

function idDe(d: unknown): string | null {
  const x = d as { message_id?: string; id?: string } | null
  return x?.message_id || x?.id || null
}

export async function waQrTexto(args: { to: string; text: string; mentions?: string[] }): Promise<WaQrResult<{ messageId: string | null; programado: boolean }>> {
  const r = await pedir('/send', {
    method: 'POST',
    body: JSON.stringify({ to: aJid(args.to), message: args.text, mentions: menciones(args.mentions, args.text) }),
  })
  if (!r.ok) return r
  return { ok: true, data: { messageId: idDe(r.data), programado: !!(r.data as { programado?: boolean }).programado } }
}

export async function waQrImagenUrl(args: { to: string; imageUrl: string; caption?: string; mentions?: string[] }): Promise<WaQrResult<{ messageId: string | null; programado: boolean }>> {
  let datos: Buffer
  let tipo = 'image/jpeg'
  try {
    const res = await fetch(args.imageUrl, { cache: 'no-store', signal: AbortSignal.timeout(30000) })
    if (!res.ok) return { ok: false, error: `no pude bajar la imagen (HTTP ${res.status})` }
    tipo = (res.headers.get('content-type') || tipo).split(';')[0].trim()
    if (!tipo.startsWith('image/')) tipo = 'image/jpeg'
    datos = Buffer.from(await res.arrayBuffer())
  } catch (e) {
    return { ok: false, error: `no pude bajar la imagen: ${e instanceof Error ? e.message : 'error'}` }
  }
  const r = await pedir('/send-document', {
    method: 'POST',
    body: JSON.stringify({
      to: aJid(args.to),
      data: datos.toString('base64'),
      mimetype: tipo,
      caption: args.caption ?? '',
      mentions: menciones(args.mentions, args.caption ?? ''),
    }),
  }, 60)
  if (!r.ok) return r
  return { ok: true, data: { messageId: idDe(r.data), programado: !!(r.data as { programado?: boolean }).programado } }
}

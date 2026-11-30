// app/lib/integrations/google-calendar.ts
//
// Cliente de Google Calendar via OAuth 2.0. Maneja:
//   - Generar el URL de autorización (consent screen)
//   - Intercambiar code → tokens (access + refresh)
//   - Refrescar el access_token cuando expira (usa refresh_token)
//   - CRUD de eventos (crear / actualizar / borrar)
//
// Los tokens viven en la tabla google_oauth_tokens (single row, id=1).
// El refresh_token es la "llave maestra" — con él generamos access_tokens
// nuevos indefinidamente sin pedirle permiso a Pedro otra vez.
//
// Env vars requeridas (Vercel):
//   GOOGLE_OAUTH_CLIENT_ID
//   GOOGLE_OAUTH_CLIENT_SECRET
//   GOOGLE_OAUTH_REDIRECT_URI (default: https://distinto-app.vercel.app/api/auth/google/callback)

import { createServiceClient } from '@/lib/supabase/service'
import { fetchCalendarPages } from '@/lib/calendario/google-event-pages'
import type { EdicionAgenda, TipoAgendaEditable } from '@/lib/calendario/editar-validacion'

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const CAL_API = 'https://www.googleapis.com/calendar/v3'

// Scope: gestionar eventos del calendario del usuario.
const SCOPE = 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/userinfo.email'

/* Color ID 11 ("tomato" en GCal) — rojizo, fácil de distinguir entre el
   resto de eventos azules. Se aplica a grabaciones para que destaquen
   visualmente sin necesitar calendario separado. */
const GRABACION_COLOR_ID = '11'

/* Buscamos un calendario del user cuyo summary contenga "grabacion" o
   "recording". Si existe, los eventos van ahí. Si no, fallback a 'primary'.
   Cacheo a nivel de módulo: 1 lookup por proceso Node, no por request.
   Si Pedro crea/renombra el calendario, espera al próximo deploy. */
let _grabacionesCalendarIdCache: string | null = null
async function getGrabacionesCalendarId(token: string): Promise<string> {
  if (_grabacionesCalendarIdCache) return _grabacionesCalendarIdCache
  try {
    const res = await fetch(`${CAL_API}/users/me/calendarList?fields=items(id,summary)`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) {
      _grabacionesCalendarIdCache = 'primary'
      return 'primary'
    }
    const data = await res.json()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const items: { id: string; summary: string }[] = (data.items ?? []) as any[]
    const match = items.find((c) =>
      /^(grabaciones?|recording|grabacion)/i.test((c.summary ?? '').trim()),
    )
    _grabacionesCalendarIdCache = match?.id ?? 'primary'
    return _grabacionesCalendarIdCache
  } catch {
    _grabacionesCalendarIdCache = 'primary'
    return 'primary'
  }
}

function getRedirectUri(): string {
  return process.env.GOOGLE_OAUTH_REDIRECT_URI
    ?? 'https://distinto-app.vercel.app/api/auth/google/callback'
}

function getClientCreds(): { id: string; secret: string } | null {
  const id = process.env.GOOGLE_OAUTH_CLIENT_ID
  const secret = process.env.GOOGLE_OAUTH_CLIENT_SECRET
  if (!id || !secret) return null
  return { id, secret }
}

/**
 * URL de autorización para mandar al usuario a la pantalla de consentimiento.
 * access_type=offline + prompt=consent garantiza que Google devuelva un
 * refresh_token (sin esto, en logins repetidos no lo manda).
 */
export function buildAuthUrl(state: string, drive = false): string | null {
  const creds = getClientCreds()
  if (!creds) return null
  const params = new URLSearchParams({
    client_id: creds.id,
    redirect_uri: getRedirectUri(),
    response_type: 'code',
    scope: drive ? `${SCOPE} https://www.googleapis.com/auth/drive` : SCOPE,
    include_granted_scopes: 'true',
    access_type: 'offline',
    prompt: 'consent',
    state,
  })
  return `${AUTH_URL}?${params.toString()}`
}

/**
 * Intercambia el authorization code por access + refresh tokens.
 * Llamado desde el callback. Guarda todo en google_oauth_tokens.
 */
export async function exchangeCodeForTokens(code: string): Promise<
  { ok: true; email: string } | { ok: false; error: string }
> {
  const creds = getClientCreds()
  if (!creds) return { ok: false, error: 'GOOGLE_OAUTH_CLIENT_ID/SECRET no configurados' }

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: creds.id,
      client_secret: creds.secret,
      redirect_uri: getRedirectUri(),
      grant_type: 'authorization_code',
    }),
  })
  const data = await res.json()
  if (!res.ok) {
    return { ok: false, error: `Token exchange falló: ${data.error_description ?? data.error ?? res.status}` }
  }

  // data: { access_token, refresh_token, expires_in, scope, token_type }
  const expiry = new Date(Date.now() + (data.expires_in ?? 3600) * 1000).toISOString()

  // Obtener email del usuario (para mostrar "Conectado como X")
  let email = ''
  try {
    const ui = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${data.access_token}` },
    })
    if (ui.ok) email = (await ui.json()).email ?? ''
  } catch { /* email es nice-to-have */ }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const service = createServiceClient() as any
  const { error } = await service.from('google_oauth_tokens').upsert({
    id: 1,
    access_token: data.access_token,
    refresh_token: data.refresh_token,  // solo viene en el primer consent
    expiry,
    scope: data.scope,
    email,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'id' })

  if (error) return { ok: false, error: `Guardar tokens falló: ${error.message}` }
  return { ok: true, email }
}

/**
 * Devuelve un access_token válido. Si el guardado expiró, lo refresca con
 * el refresh_token y persiste el nuevo. Si no hay tokens, devuelve null
 * (significa "Google Calendar no conectado todavía").
 */
export async function getValidAccessToken(): Promise<string | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const service = createServiceClient() as any
  const { data: row } = await service
    .from('google_oauth_tokens')
    .select('access_token, refresh_token, expiry')
    .eq('id', 1)
    .maybeSingle()

  if (!row?.refresh_token) return null

  // ¿Todavía válido? (margen de 60s)
  if (row.access_token && row.expiry && new Date(row.expiry).getTime() - 60_000 > Date.now()) {
    return row.access_token
  }

  // Refrescar
  const creds = getClientCreds()
  if (!creds) return null
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: creds.id,
      client_secret: creds.secret,
      refresh_token: row.refresh_token,
      grant_type: 'refresh_token',
    }),
  })
  const data = await res.json()
  if (!res.ok) {
    console.error('[gcal] refresh failed:', data)
    return null
  }
  const expiry = new Date(Date.now() + (data.expires_in ?? 3600) * 1000).toISOString()
  await service.from('google_oauth_tokens').update({
    access_token: data.access_token,
    expiry,
    updated_at: new Date().toISOString(),
  }).eq('id', 1)
  return data.access_token
}

/**
 * ¿Está conectado Google Calendar? Devuelve el email conectado o null.
 */
export async function getGoogleCalendarStatus(): Promise<{ connected: boolean; email: string | null }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const service = createServiceClient() as any
  const { data } = await service
    .from('google_oauth_tokens')
    .select('refresh_token, email')
    .eq('id', 1)
    .maybeSingle()
  return { connected: Boolean(data?.refresh_token), email: data?.email ?? null }
}

type EventInput = {
  summary: string       // título del evento
  description?: string
  date: string          // YYYY-MM-DD (evento all-day)
  colorId?: string      // 1-11 colores de Google Calendar
  /* Emails que Google agrega como attendees. Si vienen, Google manda
     invitación de calendario aunque el evento sea all-day. */
  attendees?: string[]
}

export type TimedEventInput = {
  summary: string       // título
  description?: string
  fecha: string         // YYYY-MM-DD
  hora: string          // HH:MM (24h)
  durationMin?: number  // duración, default 60
  colorId?: string
  /* Emails que Google agrega como attendees. Si vienen, Google manda
     invitación de calendario a cada uno. NO genera Meet — para Meet
     usa createReunionEvent. Pedro: "todo evento de typhouse pone como
     invitados a estos dos correos". */
  attendees?: string[]
}

/**
 * Crea un evento all-day. Devuelve el event_id de Google (para guardarlo
 * en grabaciones.google_event_id) o null si no está conectado / falla.
 */
export async function createCalendarEvent(input: EventInput): Promise<{ ok: true; eventId: string } | { ok: false; error: string }> {
  const token = await getValidAccessToken()
  if (!token) return { ok: false, error: 'not_connected' }

  // All-day event: end.date debe ser el día siguiente (Google es exclusive).
  const start = input.date
  const endDate = new Date(input.date + 'T00:00:00')
  endDate.setDate(endDate.getDate() + 1)
  const end = endDate.toISOString().slice(0, 10)

  const calId = await getGrabacionesCalendarId(token)
  const attendees = (input.attendees ?? []).filter((e) => e && /@/.test(e))
  const qs = attendees.length > 0 ? '?sendUpdates=all' : ''
  const res = await fetch(`${CAL_API}/calendars/${encodeURIComponent(calId)}/events${qs}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      summary: input.summary,
      description: input.description,
      start: { date: start },
      end: { date: end },
      colorId: input.colorId ?? GRABACION_COLOR_ID,
      ...(attendees.length > 0 ? { attendees: attendees.map((email) => ({ email })) } : {}),
    }),
  })
  const data = await res.json()
  if (!res.ok) return { ok: false, error: data.error?.message ?? `HTTP ${res.status}` }
  return { ok: true, eventId: data.id }
}

export type ReunionEventInput = {
  /** ID determinista para reintentos de una solicitud ya guardada. */
  eventId?: string
  conMeet?: boolean
  ubicacion?: string
  summary: string
  description?: string
  fecha: string          // YYYY-MM-DD (fecha de la reunión)
  hora: string           // HH:MM (24h)
  durationMin?: number   // duración, default 45
  attendees?: string[]   // emails de invitados (clientes)
  /* Si true, Google MANDA la invitación por correo a los invitados
     (sendUpdates=all). Default false (solo aparecen en el evento, sin correo).
     Lo usa el asistente "Agendar reunión". Pedro 25-ago-2026. */
  enviarInvitacion?: boolean
}

/**
 * Crea un evento de REUNIÓN con hora + Google Meet + invitados. Devuelve el
 * eventId y el link de Meet generado. Timezone fijo America/Lima.
 * No envía emails automáticos (sendUpdates=none) — el link de Meet queda listo
 * para compartir; los invitados aparecen en el evento.
 */
export async function createReunionEvent(
  input: ReunionEventInput,
): Promise<{ ok: true; eventId: string; meetLink: string | null } | { ok: false; error: string }> {
  if (input.eventId && !/^[a-v0-9]{5,1024}$/.test(input.eventId)) return { ok: false, error: 'ID de evento inválido.' }
  const token = await getValidAccessToken()
  if (!token) return { ok: false, error: 'not_connected' }

  const horaHM = input.hora.slice(0, 5)            // "HH:MM"
  const [hh, mm] = horaHM.split(':').map(Number)
  const dur = input.durationMin ?? 45

  // Calcular fin (con rollover de día si cruza medianoche).
  let endDate = input.fecha
  let totalEnd = hh * 60 + mm + dur
  if (totalEnd >= 1440) {
    const d = new Date(input.fecha + 'T00:00:00')
    d.setDate(d.getDate() + 1)
    endDate = d.toISOString().slice(0, 10)
    totalEnd -= 1440
  }
  const endHH = String(Math.floor(totalEnd / 60)).padStart(2, '0')
  const endMM = String(totalEnd % 60).padStart(2, '0')

  const requestId = globalThis.crypto?.randomUUID?.() ?? `meet-${input.fecha}-${horaHM}`

  const calId = await getGrabacionesCalendarId(token)
  const sendUpdates = input.enviarInvitacion ? 'all' : 'none'
  const res = await fetch(`${CAL_API}/calendars/${encodeURIComponent(calId)}/events?conferenceDataVersion=1&sendUpdates=${sendUpdates}`, {
    signal: AbortSignal.timeout(15000),
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...(input.eventId ? { id: input.eventId } : {}),
      ...(input.ubicacion ? { location: input.ubicacion } : {}),
      summary: input.summary,
      description: input.description,
      start: { dateTime: `${input.fecha}T${horaHM}:00`, timeZone: 'America/Lima' },
      end: { dateTime: `${endDate}T${endHH}:${endMM}:00`, timeZone: 'America/Lima' },
      attendees: (input.attendees ?? []).filter(Boolean).map((email) => ({ email })),
      colorId: GRABACION_COLOR_ID,
      ...(input.conMeet === false ? {} : { conferenceData: {
        createRequest: { requestId, conferenceSolutionKey: { type: 'hangoutsMeet' } },
      } }),
    }),
  })
  let data = await res.json()
  // Un reintento después de perder la respuesta no vuelve a invitar al cliente.
  if (res.status === 409 && input.eventId) {
    const existing = await fetch(`${CAL_API}/calendars/${encodeURIComponent(calId)}/events/${input.eventId}`, {
      headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(12000),
    })
    if (!existing.ok) return { ok: false, error: 'El evento ya existe, pero no se pudo recuperar. Revisa el calendario antes de reintentar.' }
    data = await existing.json()
    if (data.status === 'cancelled') return { ok: false, error: 'Esta reunión ya fue cancelada. Prepara una nueva reunión.' }
  } else
  if (!res.ok) return { ok: false, error: data.error?.message ?? `HTTP ${res.status}` }

  const meetLink: string | null =
    data.hangoutLink ??
    data.conferenceData?.entryPoints?.find((e: { entryPointType?: string; uri?: string }) => e.entryPointType === 'video')?.uri ??
    null
  return { ok: true, eventId: data.id, meetLink: input.conMeet === false ? null : meetLink }
}

/**
 * Crea un evento con HORA en GCal — NO all-day. SIN Google Meet ni invitados
 * (para eso usa createReunionEvent). Devuelve eventId para guardar en
 * grabaciones.google_event_id y poder hacer update/delete después.
 *
 * Timezone fijo America/Lima. Rollover de día si la duración cruza medianoche.
 */
export async function createTimedEvent(
  input: TimedEventInput,
): Promise<{ ok: true; eventId: string } | { ok: false; error: string }> {
  const token = await getValidAccessToken()
  if (!token) return { ok: false, error: 'not_connected' }

  const horaHM = input.hora.slice(0, 5)
  const [hh, mm] = horaHM.split(':').map(Number)
  const dur = input.durationMin ?? 60

  let endDate = input.fecha
  let totalEnd = hh * 60 + mm + dur
  if (totalEnd >= 1440) {
    const d = new Date(input.fecha + 'T00:00:00')
    d.setDate(d.getDate() + 1)
    endDate = d.toISOString().slice(0, 10)
    totalEnd -= 1440
  }
  const endHH = String(Math.floor(totalEnd / 60)).padStart(2, '0')
  const endMM = String(totalEnd % 60).padStart(2, '0')

  const calId = await getGrabacionesCalendarId(token)
  /* attendees opcionales: si vienen, agregamos sendUpdates=all para que
     Google mande invitación de calendario. Sin attendees no hace falta
     el query param. */
  const attendees = (input.attendees ?? []).filter((e) => e && /@/.test(e))
  const qs = attendees.length > 0 ? '?sendUpdates=all' : ''
  const res = await fetch(`${CAL_API}/calendars/${encodeURIComponent(calId)}/events${qs}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      summary: input.summary,
      description: input.description,
      start: { dateTime: `${input.fecha}T${horaHM}:00`, timeZone: 'America/Lima' },
      end: { dateTime: `${endDate}T${endHH}:${endMM}:00`, timeZone: 'America/Lima' },
      colorId: input.colorId ?? GRABACION_COLOR_ID,
      ...(attendees.length > 0 ? { attendees: attendees.map((email) => ({ email })) } : {}),
    }),
  })
  const data = await res.json()
  if (!res.ok) return { ok: false, error: data.error?.message ?? `HTTP ${res.status}` }
  return { ok: true, eventId: data.id }
}

/**
 * Actualiza un evento existente PRESERVANDO el formato dateTime con hora.
 * Úsalo cuando la grabación tiene hora_planeada — si usaras
 * updateCalendarEvent (legacy all-day), el PATCH convierte el evento a
 * all-day en GCal y se pierde la hora original.
 */
export async function updateTimedCalendarEvent(
  eventId: string,
  input: TimedEventInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const token = await getValidAccessToken()
  if (!token) return { ok: false, error: 'not_connected' }

  const horaHM = input.hora.slice(0, 5)
  const [hh, mm] = horaHM.split(':').map(Number)
  const dur = input.durationMin ?? 60

  let endDate = input.fecha
  let totalEnd = hh * 60 + mm + dur
  if (totalEnd >= 1440) {
    const d = new Date(input.fecha + 'T00:00:00')
    d.setDate(d.getDate() + 1)
    endDate = d.toISOString().slice(0, 10)
    totalEnd -= 1440
  }
  const endHH = String(Math.floor(totalEnd / 60)).padStart(2, '0')
  const endMM = String(totalEnd % 60).padStart(2, '0')

  const startISO = `${input.fecha}T${horaHM}:00`
  const endISO = `${endDate}T${endHH}:${endMM}:00`

  /* NO forzamos colorId en updates: un evento vinculado desde el calendario
     personal de Pedro conserva su color. Los eventos de grabación ya nacen
     con color 11, así que ese flujo no cambia. */
  const body = {
    summary: input.summary,
    description: input.description,
    start: { dateTime: startISO, timeZone: 'America/Lima' },
    end: { dateTime: endISO, timeZone: 'America/Lima' },
    ...(input.colorId ? { colorId: input.colorId } : {}),
  }
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

  /* El evento puede vivir en el calendario "Grabaciones" O en primary (los
     dos únicos que la app usa) — si el primero da 404, reintenta en el otro. */
  const grabCal = await getGrabacionesCalendarId(token)
  const calIds = [...new Set([grabCal, 'primary'])]
  let res: Response | null = null
  for (const calId of calIds) {
    const url = `${CAL_API}/calendars/${encodeURIComponent(calId)}/events/${eventId}`
    res = await fetch(url, { method: 'PATCH', headers, body: JSON.stringify(body) })

    /* 400 "ambiguous time" = el evento era all-day. Reintento PATCH anulando
       explícitamente el campo date (date: null) — convierte all-day → timed
       PRESERVANDO invitados, descripción, Meet y recordatorios (el viejo
       fallback PUT los borraba). */
    if (!res.ok && (res.status === 400 || res.status === 422)) {
      console.warn('[gcal] PATCH falló', res.status, '→ reintento con date:null')
      res = await fetch(url, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          ...body,
          start: { dateTime: startISO, timeZone: 'America/Lima', date: null },
          end: { dateTime: endISO, timeZone: 'America/Lima', date: null },
        }),
      })
    }
    if (res.status !== 404) break  // 404 → probar el siguiente calendario
  }

  if (!res || !res.ok) {
    const data = res ? await res.json().catch(() => ({})) : {}
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const msg = (data as any).error?.message ?? `HTTP ${res?.status ?? '???'}`
    console.error('[gcal] updateTimedCalendarEvent falló:', msg, 'eventId:', eventId)
    return { ok: false, error: msg }
  }
  return { ok: true }
}

/**
 * Lee un evento (busca en el calendario de grabaciones Y primary). Devuelve
 * duración real y metadata para no pisarla al editar. null si no existe.
 */
export async function getCalendarEvent(eventId: string): Promise<
  { summary: string; colorId: string | null; durationMin: number | null; allDay: boolean } | null
> {
  const token = await getValidAccessToken()
  if (!token) return null
  const grabCal = await getGrabacionesCalendarId(token)
  for (const calId of [...new Set([grabCal, 'primary'])]) {
    try {
      const res = await fetch(
        `${CAL_API}/calendars/${encodeURIComponent(calId)}/events/${eventId}?fields=summary,colorId,start,end`,
        { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) },
      )
      if (res.status === 404) continue
      if (!res.ok) return null
      const ev = await res.json()
      const allDay = !!ev.start?.date
      let durationMin: number | null = null
      if (ev.start?.dateTime && ev.end?.dateTime) {
        const ms = new Date(ev.end.dateTime).getTime() - new Date(ev.start.dateTime).getTime()
        if (Number.isFinite(ms) && ms > 0) durationMin = Math.round(ms / 60000)
      }
      return { summary: ev.summary ?? '', colorId: ev.colorId ?? null, durationMin, allDay }
    } catch { return null }
  }
  return null
}

/**
 * Actualiza un evento existente (cambio de fecha o título). All-day.
 */
export async function updateCalendarEvent(eventId: string, input: EventInput): Promise<{ ok: true } | { ok: false; error: string }> {
  const token = await getValidAccessToken()
  if (!token) return { ok: false, error: 'not_connected' }

  const start = input.date
  const endDate = new Date(input.date + 'T00:00:00')
  endDate.setDate(endDate.getDate() + 1)
  const end = endDate.toISOString().slice(0, 10)

  /* Igual que el update con hora: el evento puede vivir en "Grabaciones" o en
     primary — si el primero da 404, reintenta en el otro. */
  const grabCal = await getGrabacionesCalendarId(token)
  let res: Response | null = null
  for (const calId of [...new Set([grabCal, 'primary'])]) {
    res = await fetch(`${CAL_API}/calendars/${encodeURIComponent(calId)}/events/${eventId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        summary: input.summary,
        description: input.description,
        start: { date: start },
        end: { date: end },
        ...(input.colorId ? { colorId: input.colorId } : {}),
      }),
    })
    if (res.status !== 404) break
  }
  if (!res) return { ok: false, error: 'HTTP ???' }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    return { ok: false, error: data.error?.message ?? `HTTP ${res.status}` }
  }
  return { ok: true }
}

/**
 * Borra un evento. Idempotente: si ya no existe (404), lo tratamos como OK.
 */
export async function deleteCalendarEvent(eventId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const token = await getValidAccessToken()
  if (!token) return { ok: false, error: 'not_connected' }

  /* El evento puede estar en el calendario "Grabaciones" o en primary —
     recorremos ambos ANTES de tratar el 404 como "ya no existe". */
  const grabCal = await getGrabacionesCalendarId(token)
  let ultimo = 404
  for (const calId of [...new Set([grabCal, 'primary'])]) {
    const res = await fetch(`${CAL_API}/calendars/${encodeURIComponent(calId)}/events/${eventId}`, {
      method: 'DELETE',
      signal: AbortSignal.timeout(12000),
      headers: { Authorization: `Bearer ${token}` },
    })
    ultimo = res.status
    if (res.ok || res.status === 410) return { ok: true }
    if (res.status !== 404) return { ok: false, error: `HTTP ${res.status}` }
  }
  // 404 en todos = ya no existía (idempotente).
  return ultimo === 404 ? { ok: true } : { ok: false, error: `HTTP ${ultimo}` }
}

/* ==================== LECTURA (scope calendar.readonly) ==================== */

/** Edita el mismo evento. PATCH conserva invitados, descripción y conferencia.
 * La clasificación explícita no depende del título ni de que exista un Meet. */
export async function editarDetalleGoogle(eventId: string, input: EdicionAgenda): Promise<
  { ok: true; meetLink: string | null; meetPendiente: boolean } | { ok: false; error: string }
> {
  const token = await getValidAccessToken()
  if (!token) return { ok: false, error: 'Google Calendar no está conectado.' }
  const grabCal = await getGrabacionesCalendarId(token)
  for (const calId of [...new Set([grabCal, 'primary'])]) {
    const url = `${CAL_API}/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(eventId)}`
    const auth = { Authorization: `Bearer ${token}` }
    const actual = await fetch(url, { headers: auth, cache: 'no-store', signal: AbortSignal.timeout(10000) })
    if (actual.status === 404) continue
    if (!actual.ok) return { ok: false, error: 'No se pudo leer el evento de Google Calendar.' }
    const ev = await actual.json()
    const meetDe = (e: typeof ev): string | null => e.hangoutLink
      ?? e.conferenceData?.entryPoints?.find((p: { entryPointType: string }) => p.entryPointType === 'video')?.uri ?? null
    const pending = ev.conferenceData?.createRequest?.status?.statusCode === 'pending'
    const start = new Date(`${input.fecha}T${input.hora ?? '00:00'}:00-05:00`)
    const end = new Date(start.getTime() + (input.hora ? input.duracionMin : 1440) * 60000)
    const body = {
      summary: input.titulo.trim(),
      start: input.hora ? { date: null, dateTime: start.toISOString(), timeZone: 'America/Lima' } : { date: input.fecha, dateTime: null, timeZone: null },
      end: input.hora ? { date: null, dateTime: end.toISOString(), timeZone: 'America/Lima' } : { date: end.toISOString().slice(0, 10), dateTime: null, timeZone: null },
      extendedProperties: { private: { ...ev.extendedProperties?.private, distintoTipo: input.tipo } },
      ...(input.crearMeet && !meetDe(ev) && !pending ? {
        conferenceData: { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: 'hangoutsMeet' } } },
      } : {}),
    }
    const r = await fetch(`${url}?conferenceDataVersion=1&sendUpdates=none`, {
      method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json', ...(ev.etag ? { 'If-Match': ev.etag } : {}) },
      body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
    })
    const data = await r.json()
    if (!r.ok) return { ok: false, error: r.status === 412 ? 'El evento cambió en Google. Actualiza y vuelve a intentarlo.' : (data.error?.message ?? 'Google no pudo guardar el evento.') }
    let meetLink = meetDe(data)
    if (input.crearMeet && !meetLink) {
      const fresh = await fetch(url, { headers: auth, cache: 'no-store', signal: AbortSignal.timeout(8000) })
      if (fresh.ok) meetLink = meetDe(await fresh.json())
    }
    return { ok: true, meetLink, meetPendiente: !!input.crearMeet && !meetLink }
  }
  return { ok: false, error: 'Ese evento ya no existe en Google Calendar.' }
}

export type GCalEventLite = {
  id: string
  summary: string
  fecha: string        // YYYY-MM-DD en Lima
  hora: string | null  // HH:MM en Lima; null = evento de día completo
  meetLink: string | null
  allDay: boolean
  durationMin: number | null  // duración real del evento (min); null si all-day
  ubicacion?: string | null
  tipoAgenda?: TipoAgendaEditable
}

/* Fecha/hora de Lima a partir de un ISO con offset (GCal manda dateTime). */
function isoALima(iso: string): { ymd: string; hm: string } {
  const d = new Date(iso)
  const ymd = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d)
  const hm = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(d)
  return { ymd, hm }
}

/**
 * Lista los eventos del Google Calendar de Pedro en un rango de fechas (Lima).
 * Lee el calendario de grabaciones Y el primary (si son distintos) para que
 * el calendario de la app muestre también lo que Pedro agenda directo en
 * Google. Best-effort: cualquier fallo devuelve [] — la vista sigue viva.
 */
export async function listCalendarEvents(desde: string, hasta: string, onError?: () => void): Promise<GCalEventLite[]> {
  /* Best-effort DE VERDAD: esta función corre en el render de la página del
     calendario — un refresh de token que falle o se cuelgue no puede tumbar
     ni frenar la vista. Tope duro de 6s para conseguir token. */
  let token: string | null = null
  try {
    token = await Promise.race([
      getValidAccessToken(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 6000)),
    ])
  } catch (e) { console.error('[gcal] listCalendarEvents: token falló', e); onError?.(); return [] }
  if (!token) { console.error('[gcal] listCalendarEvents: sin token (refresh falló o tardó >6s)'); onError?.(); return [] }

  const grabCal = await getGrabacionesCalendarId(token)
  const calIds = [...new Set([grabCal, 'primary'])]

  const params = new URLSearchParams({
    timeMin: `${desde}T00:00:00-05:00`,
    timeMax: `${hasta}T23:59:59-05:00`,
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '250',
    fields: 'nextPageToken,items(id,summary,location,status,start,end,hangoutLink,extendedProperties,conferenceData)',
  })

  const durMin = (ev: { start?: { dateTime?: string }; end?: { dateTime?: string } }): number | null => {
    if (!ev.start?.dateTime || !ev.end?.dateTime) return null
    const ms = new Date(ev.end.dateTime).getTime() - new Date(ev.start.dateTime).getTime()
    return Number.isFinite(ms) && ms > 0 ? Math.round(ms / 60000) : null
  }

  /* Los calendarios se consultan EN PARALELO y con timeout corto — esta
     lectura corre en el render de la página y no debe frenarla. */
  const respuestas = await Promise.all(calIds.map(async (calId) => {
    const signal = AbortSignal.timeout(8000)
    const result = await fetchCalendarPages(
      new URL(`${CAL_API}/calendars/${encodeURIComponent(calId)}/events?${params.toString()}`),
      url => fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal, cache: 'no-store' }),
    )
    if (!result.complete) onError?.()
    return result.items
  }))

  const vistos = new Set<string>()
  const out: GCalEventLite[] = []
  for (const ev of respuestas.flat()) {
    if (!ev?.id || vistos.has(ev.id) || ev.status === 'cancelled') continue
    vistos.add(ev.id)
    const tipo = ev.extendedProperties?.private?.distintoTipo
    const tipoAgenda = tipo === 'reunion' || tipo === 'grabacion' || tipo === 'gcal' ? tipo : undefined
    const meetLink = ev.hangoutLink ?? ev.conferenceData?.entryPoints?.find(p => p.entryPointType === 'video')?.uri ?? null
    if (ev.start?.dateTime) {
      const { ymd, hm } = isoALima(ev.start.dateTime)
      out.push({ id: ev.id, summary: ev.summary ?? '(sin título)', fecha: ymd, hora: hm, meetLink, allDay: false, durationMin: durMin(ev), ubicacion: ev.location ?? null, tipoAgenda })
    } else if (ev.start?.date) {
      out.push({ id: ev.id, summary: ev.summary ?? '(sin título)', fecha: ev.start.date, hora: null, meetLink, allDay: true, durationMin: null, ubicacion: ev.location ?? null, tipoAgenda })
    }
  }
  return out
}

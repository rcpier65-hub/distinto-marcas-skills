import { NextRequest, NextResponse } from 'next/server'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { daySlots, google, settings, BookingError, rateLimit } from '@/lib/reservas/server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60
const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers })
type Event = { id?: string; status?: string; summary?: string; description?: string; start?: { dateTime?: string }; end?: { dateTime?: string }; attendees?: { email?: string; displayName?: string }[]; extendedProperties?: { private?: { crecefacilBooking?: string } }; hangoutLink?: string; htmlLink?: string; conferenceData?: unknown }

// This endpoint never returns OAuth tokens or accepts an arbitrary Google API path.
// Its independent signing key can only manage events tagged as CreceFácil bookings.
export async function POST(req: NextRequest) {
  try {
    const key = process.env.CF_BOOKING_BRIDGE_SECRET
    const stamp = req.headers.get('x-cf-time') || ''
    const signature = req.headers.get('x-cf-signature') || ''
    if (!key || !/^\d{10}$/.test(stamp) || Math.abs(Date.now() / 1000 - Number(stamp)) > 120 || !/^[a-f0-9]{64}$/.test(signature)) return reply({ error: 'Unauthorized' }, 401)
    if (Number(req.headers.get('content-length') || '0') > 8192) return reply({ error: 'Invalid body' }, 400)
    const raw = await req.text()
    if (Buffer.byteLength(raw) > 8192) return reply({ error: 'Invalid body' }, 400)
    const expected = createHmac('sha256', key).update(stamp + '.' + raw).digest()
    if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) return reply({ error: 'Unauthorized' }, 401)
    await rateLimit('crecefacil-calendar-bridge', 180, 600)
    const data = JSON.parse(raw) as { action: string; event_id: string; event?: Event }
    if (!['read', 'create', 'cancel'].includes(data.action) || !/^cf[a-f0-9]{32}$/.test(data.event_id)) return reply({ error: 'Invalid operation' }, 400)
    const config = await settings()
    const base = '/calendars/' + encodeURIComponent(config.calendar_id) + '/events'
    const path = base + '/' + data.event_id
    const uuid = data.event_id.slice(2).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
    let res = await google(path)
    let event: Event | null = res.ok ? await res.json() : null
    if (event && event.extendedProperties?.private?.crecefacilBooking !== uuid && event.status !== 'cancelled') return reply({ error: 'Not found' }, 404)
    if (data.action === 'read') return reply(event || {}, res.status)
    if (data.action === 'cancel') {
      if ([404, 410].includes(res.status) || event?.status === 'cancelled') return reply({ ok: true })
      if (!res.ok || !event) throw new BookingError('No se pudo comprobar la reserva.')
      res = await google(path + '?sendUpdates=all', { method: 'DELETE' })
      return reply({ ok: res.ok }, res.ok ? 200 : 503)
    }
    if (event) return reply(event) // deterministic ID: an already-created event is never inserted twice
    if (res.status !== 404) throw new BookingError('No se pudo verificar la reserva.')
    const input = data.event
    const start = input?.start?.dateTime || ''
    const end = input?.end?.dateTime || ''
    const validTime = Number.isFinite(Date.parse(start)) && Date.parse(end) - Date.parse(start) === config.duration_min * 60000
    const guests = input?.attendees
    if (!input || !validTime || input.id !== data.event_id || input.extendedProperties?.private?.crecefacilBooking !== uuid
      || typeof input.summary !== 'string' || !input.summary.startsWith('Presentación CreceFácil · ') || input.summary.length > 200
      || typeof input.description !== 'string' || input.description.length > 1800
      || !Array.isArray(guests) || guests.length > 1
      || guests.some(g => typeof g.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(g.email) || g.email.length > 254 || (g.displayName || '').length > 100)) return reply({ error: 'Invalid booking' }, 400)
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date(start))
    if (!(await daySlots(day, config)).includes(new Date(start).toISOString())) return reply({ error: 'El horario dejó de estar disponible.' }, 409)
    const payload = {
      id: data.event_id, summary: input.summary, description: input.description,
      start: { dateTime: start, timeZone: 'America/Lima' }, end: { dateTime: end, timeZone: 'America/Lima' }, attendees: guests,
      extendedProperties: { private: { crecefacilBooking: uuid } }, colorId: '7', guestsCanModify: false,
      conferenceData: { createRequest: { requestId: uuid, conferenceSolutionKey: { type: 'hangoutsMeet' } } },
    }
    res = await google(base + '?conferenceDataVersion=1&sendUpdates=' + (guests.length ? 'all' : 'none'), { method: 'POST', body: JSON.stringify(payload) })
    if (res.status === 409) res = await google(path)
    if (!res.ok) return reply({ error: 'Resultado pendiente de verificar.' }, 202)
    event = await res.json()
    return reply(event)
  } catch (e) {
    return reply({ error: e instanceof BookingError ? e.message : 'No se pudo verificar la agenda.' }, e instanceof BookingError ? e.status : 503)
  }
}

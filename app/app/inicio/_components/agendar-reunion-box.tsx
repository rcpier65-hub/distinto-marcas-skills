'use client'

/* Asistente "Agendar reunión" — cuadro en el inicio (usuarios con permiso de agenda). El usuario
   escribe/dicta "agenda para Manrique mañana 10am", la IA lo interpreta, se
   muestra una tarjeta de confirmación y al confirmar se crea el evento en Google
   Calendar + Google manda la invitación por correo. Pedro 25-ago-2026. */

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { ClienteNuevo } from '@/lib/reuniones/cliente-nuevo'
import { toast } from 'sonner'
import { CalendarClock, Mic, MicOff, Send, Check, X, Video, Users, Loader2, Clapperboard, Handshake, MapPin } from 'lucide-react'
import { useDictado } from '@/lib/hooks/use-dictado'
import { interpretarAgenda, agendarReunion, agendarGrabacion, agendarClienteNuevo, type AgendaPreview } from '../_agenda-actions'

type PreviewOk = Extract<AgendaPreview, { ok: true }>

import { STAFF_DISTINTO } from '@/lib/calendario/staff'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function fechaBonita(ymd: string): string {
  try {
    return new Date(`${ymd}T12:00:00-05:00`).toLocaleDateString('es-PE', {
      timeZone: 'America/Lima', weekday: 'long', day: 'numeric', month: 'long',
    })
  } catch { return ymd }
}
function horaBonita(hm: string): string {
  try {
    return new Date(`2000-01-01T${hm}:00`).toLocaleTimeString('es-PE', { hour: 'numeric', minute: '2-digit', hour12: true })
  } catch { return hm }
}

export function AgendarReunionBox() {
  const router = useRouter()
  const [clienteNuevo, setClienteNuevo] = useState(false)
  const [modalidad, setModalidad] = useState<'virtual' | 'presencial' | ''>('')
  const [ubicacion, setUbicacion] = useState('')
  const [cliente, setCliente] = useState<ClienteNuevo>({ nombre: '', correo: '', empresa: '', telefono: '' })
  const [notas, setNotas] = useState('')
  const [solicitudId, setSolicitudId] = useState('')
  const [texto, setTexto] = useState('')
  const [interpretando, setInterpretando] = useState(false)
  const [preview, setPreview] = useState<PreviewOk | null>(null)
  const [agendando, setAgendando] = useState(false)
  // Para marcas SIN correo configurado: se escribe acá.
  const [correoManual, setCorreoManual] = useState('')
  const [guardarCorreo, setGuardarCorreo] = useState(true)
  // Invitados adicionales: staff de Distinto (chips) + correos libres.
  const [staffSel, setStaffSel] = useState<Record<string, boolean>>({})
  const [extras, setExtras] = useState<string[]>([])
  const [extraVal, setExtraVal] = useState('')
  /* Asunto EDITABLE: es lo que el cliente ve en la invitación de Google.
     Pedro 31-ago-2026: "el asunto no puedo cambiarlo, debería poder". */
  const [tituloEdit, setTituloEdit] = useState('')
  /* Lo que se entendió de la frase, corregible en la tarjeta (Pedro
     24-sep-2026: grabaciones + elegir marca si no la dijo). */
  const [tipo, setTipo] = useState<'reunion' | 'grabacion'>('reunion')
  const [marcaId, setMarcaId] = useState('')
  const [fecha, setFecha] = useState('')
  const [hora, setHora] = useState('')
  const [duracion, setDuracion] = useState(45)

  const marca = clienteNuevo ? null : preview?.marcas.find((m) => m.id === marcaId) ?? null
  const tituloDefault = clienteNuevo ? `Reunión inicial con ${cliente.empresa.trim() || cliente.nombre.trim() || 'cliente nuevo'}` : tipo === 'grabacion'
    ? `Grabación – ${marca?.nombre ?? 'marca'}`
    : `Reunión con ${marca?.nombre ?? 'la marca'}`

  const { soportado: vozOk, grabando, parcial, alternar } = useDictado({
    onFinal: (frag) => setTexto((cur) => (cur ? cur + ' ' : '') + frag),
    onError: (m) => toast.error(m),
  })

  async function interpretar(frase?: string) {
    const t = (frase ?? texto).trim()
    if (!t || interpretando) return
    setInterpretando(true)
    try {
      const r = await interpretarAgenda(t)
      if (r.ok) {
        setPreview(r); setCorreoManual(''); setStaffSel({}); setExtras([]); setExtraVal(''); setTituloEdit(r.titulo)
        setClienteNuevo(r.clienteNuevo); setModalidad(r.modalidad ?? ''); setUbicacion(''); setCliente({ ...r.contacto, empresa: '', telefono: '' }); setNotas(''); setSolicitudId(crypto.randomUUID())
        setTipo(r.tipo); setMarcaId(r.clienteNuevo ? '' : r.marcaId ?? ''); setFecha(r.fecha ?? ''); setHora(r.hora ?? ''); setDuracion(r.durationMin)
      } else toast.error(r.error)
    } catch { toast.error('No se pudo preparar la reunión. Intenta nuevamente.') }
    finally { setInterpretando(false) }
  }

  /* Agrega lo tipeado en "otro correo" a la lista de extras (chips). */
  function agregarExtra() {
    const nuevos = extraVal.split(/[,;\s]+/).map((c) => c.trim().toLowerCase()).filter((c) => EMAIL_RE.test(c))
    if (nuevos.length === 0) { if (extraVal.trim()) toast.error('Ese correo no se ve válido'); return }
    setExtras((cur) => [...new Set([...cur, ...nuevos])])
    setExtraVal('')
  }

  async function confirmar() {
    if (!preview || (!clienteNuevo && !marca) || agendando) return
    if (!fecha || !hora) { toast.error('Falta la fecha o la hora.'); return }
    const titulo = tituloEdit.trim() || tituloDefault
    const pendientes = extraVal.split(/[,;\s]+/).map(c => c.trim().toLowerCase()).filter(Boolean)
    if (pendientes.some(c => !EMAIL_RE.test(c))) { toast.error('Revisa el correo adicional.'); return }
    const adicionales = [...new Set([...extras, ...pendientes])]
    const staff = STAFF_DISTINTO.filter((s) => staffSel[s.email]).map((s) => s.email)
    setAgendando(true)
    try {
      if (clienteNuevo) {
        const r = await agendarClienteNuevo({ solicitudId, cliente, fecha, hora, durationMin: duracion, titulo, notas, modalidad: modalidad || undefined, ubicacion: modalidad === 'presencial' ? ubicacion : '', invitados: [...staff, ...adicionales] })
        if (r.ok) {
          toast.success('Reunión guardada e invitación enviada. Puedes verla en el historial de clientes nuevos.')
          setPreview(null); setTexto(''); router.refresh()
        } else toast.error(r.error, { duration: 10000 })
        return
      }
      if (!marca) return
      if (tipo === 'grabacion') {
        /* La grabación ya invita sola a los correos de la marca; acá sumamos
           staff y correos extra. */
        const r = await agendarGrabacion({ marcaSlug: marca.slug, fecha, hora, durationMin: duracion, titulo, invitados: [...staff, ...adicionales] })
        setAgendando(false)
        if (r.ok) { toast.success('✅ Grabación agendada (también en Google Calendar).'); setPreview(null); setTexto(''); router.refresh() }
        else toast.error(r.error)
        return
      }

      // Correos del CLIENTE: los de la marca, o el que se escribió a mano.
      const correosCliente = marca.correos.length > 0
        ? marca.correos
        : correoManual.split(/[,;\s]+/).map((c) => c.trim()).filter((c) => /@.+\./.test(c))
      // + staff seleccionado + correos libres. Todo recibe la invitación,
      // pero en la marca solo se guardan los del cliente (correosGuardar).
      const correos = [...new Set([...correosCliente, ...staff, ...adicionales].map((c) => c.toLowerCase()))]
      const r = await agendarReunion({
        marcaId: marca.id,
        marcaNombre: marca.nombre,
        fecha,
        hora,
        durationMin: duracion,
        titulo,
        correos,
        correosGuardar: correosCliente,
        guardarCorreos: marca.correos.length === 0 && guardarCorreo && correosCliente.length > 0,
      })
      setAgendando(false)
      if (r.ok) {
        toast.success(r.invitados > 0
          ? `✅ Reunión agendada — invitación enviada a ${r.invitados} correo(s).`
          : '✅ Reunión agendada en el calendario (sin invitados por correo).')
        setPreview(null); setTexto(''); router.refresh()
      } else {
        toast.error(r.error)
      }
    } catch { toast.error('No se pudo confirmar el envío. Reintenta con esta misma tarjeta o revisa el historial.') }
    finally { setAgendando(false) }
  }

  const sinCorreo = tipo === 'reunion' && !!marca && marca.correos.length === 0
  const listo = (clienteNuevo ? !!cliente.nombre.trim() && EMAIL_RE.test(cliente.correo.trim()) && !!modalidad && (modalidad !== 'presencial' || !!ubicacion.trim()) : !!marca) && !!fecha && !!hora

  return (
    <section className="rounded-2xl border bg-card p-4 sm:p-5" style={{ borderColor: 'rgba(113,112,255,0.25)' }}>
      <div className="flex items-center gap-2.5 mb-1">
        <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl shrink-0" style={{ background: 'linear-gradient(135deg,#7170ff,#ba41f7)' }}>
          <CalendarClock className="w-5 h-5 text-white" />
        </span>
        <div>
          <h3 className="text-[15px] font-bold leading-tight">Agendar reunión o grabación</h3>
          <p className="text-[12px] text-muted-foreground">Dilo en una frase y yo lo agendo en el calendario y en Google.</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs">
        {!preview && <button type="button" onClick={() => interpretar('reunión con cliente nuevo')} disabled={interpretando} className="font-semibold text-violet-700">+ Reunión con cliente nuevo</button>}
        <Link href="/grabaciones/calendario/clientes-nuevos" className="font-medium text-violet-700">Historial de clientes nuevos →</Link>
      </div>
      {!preview ? (
        <>
          <div className="mt-3 flex items-center gap-2 rounded-xl border bg-background px-2 py-1.5">
            <input
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); interpretar() } }}
              placeholder='Ej: "reunión con cliente nuevo el 8 de diciembre a las 3pm"'
              disabled={interpretando}
              className="flex-1 min-w-0 bg-transparent outline-none text-[14px] px-1.5"
            />
            {vozOk && (
              <button type="button" onClick={alternar} title={grabando ? 'Detener' : 'Dictar'}
                className="w-9 h-9 rounded-lg inline-flex items-center justify-center shrink-0"
                style={grabando ? { background: '#ef4444', color: '#fff' } : { background: '#f3f4f6', color: '#6b7280' }}>
                {grabando ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}
            <button type="button" onClick={() => interpretar()} disabled={!texto.trim() || interpretando} title="Interpretar"
              className="w-9 h-9 rounded-lg inline-flex items-center justify-center shrink-0 text-white disabled:opacity-50"
              style={{ background: 'linear-gradient(135deg,#7170ff,#ba41f7)' }}>
              {interpretando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </div>
          {/* Estado del dictado: "Grabando…" / "Transcribiendo…" (modo Whisper)
              o el texto que va escuchando en vivo (Web Speech). */}
          {(grabando || parcial) && (
            <p className="mt-1.5 text-[12px] text-muted-foreground italic">{parcial || '🎙 Escuchando…'}</p>
          )}
        </>
      ) : (
        /* ===== Tarjeta de confirmación ===== */
        <fieldset disabled={agendando} className="mt-3 min-w-0 rounded-xl border p-3.5" style={{ borderColor: '#c7d2fe', background: '#f5f3ff' }}>
          {/* Asunto editable: tal cual quede acá le llega al cliente en la
              invitación de Google. */}
          {/* Tipo: Reunión / Grabación */}
          <div className="flex items-center gap-1.5 mb-2.5">
            {([['reunion', 'Reunión', Handshake], ['grabacion', 'Grabación', Clapperboard]] as const).map(([id, label, Icon]) => (
              <button key={id} type="button"
                onClick={() => { setTipo(id); if (id === 'grabacion') { setClienteNuevo(false); setMarcaId(''); setTituloEdit('') } setDuracion((d) => (id === 'grabacion' && d === 45 ? 120 : id === 'reunion' && d === 120 ? 45 : d)) }}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-[12.5px] font-semibold transition-colors"
                style={tipo === id
                  ? { background: '#7c3aed', color: '#fff', border: '1px solid #7c3aed' }
                  : { background: '#fff', color: '#6b7280', border: '1px solid #e5e7eb' }}>
                <Icon className="w-4 h-4" /> {label}
              </button>
            ))}
          </div>

          {/* Una reunión puede ser de una marca o de un cliente nuevo. */}
          <div className="flex items-center gap-2 mb-2.5">
            <select aria-label="Cliente de la reunión" value={clienteNuevo ? '__nuevo__' : marcaId} onChange={(e) => {
              const nuevo = e.target.value === '__nuevo__'
              setClienteNuevo(nuevo); setModalidad(''); setUbicacion(''); setMarcaId(nuevo ? '' : e.target.value); setTituloEdit(''); setCorreoManual(''); setStaffSel({}); setExtras([]); setExtraVal('')
            }}
              className="flex-1 min-w-0 h-9 rounded-lg border bg-white px-2.5 text-[13.5px] font-medium outline-none focus:ring-2 focus:ring-[#7170ff]/40"
              style={{ borderColor: marca || clienteNuevo ? '#ddd6fe' : '#f59e0b' }}>
              <option value="">Elige una marca o cliente nuevo…</option>
              {tipo === 'reunion' && <option value="__nuevo__">Reunión con cliente nuevo</option>}
              {preview.marcas.map((m) => <option key={m.id} value={m.id}>{m.emoji ? `${m.emoji} ` : ''}{m.nombre}</option>)}
            </select>
          </div>

          {clienteNuevo && (
            <div className="mb-3 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-white/70 p-3">
              <fieldset className="sm:col-span-2 space-y-2">
                <legend className="text-sm font-semibold text-slate-800">¿Cómo será la reunión?</legend>
                <div className="grid grid-cols-2 gap-2">
                  {([['virtual', 'Virtual · Meet', Video], ['presencial', 'Presencial', MapPin]] as const).map(([value, label, Icon]) => (
                    <label key={value} className={`flex items-center gap-2 rounded-xl border px-3 py-3 text-sm cursor-pointer ${modalidad === value ? 'border-violet-500 bg-violet-100 text-violet-900' : 'border-slate-200 bg-white text-slate-700'}`}>
                      <input type="radio" name="modalidad-reunion" value={value} checked={modalidad === value} onChange={() => setModalidad(value)} />
                      <Icon className="h-4 w-4 shrink-0" /> {label}
                    </label>
                  ))}
                </div>
              </fieldset>
              {modalidad === 'presencial' && <label className="sm:col-span-2 text-xs font-medium text-slate-700 flex flex-col gap-1">
                Dirección o enlace de ubicación
                <input required value={ubicacion} onChange={e => setUbicacion(e.target.value)} maxLength={500} placeholder="Ej. Av. Carlos Izaguirre 123, Los Olivos, Lima o enlace de Maps"
                  className="w-full rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm" />
                <span className="font-normal text-slate-500">Incluye distrito o ciudad. La ubicación llegará en la invitación.</span>
              </label>}
              {([['nombre', 'Nombre del cliente', 'text', 120], ['correo', 'Correo para la invitación', 'email', 254], ['empresa', 'Empresa (opcional)', 'text', 160], ['telefono', 'Teléfono (opcional)', 'tel', 50]] as const).map(([key, label, type, maxLength]) => (
                <label key={key} className="text-xs font-medium text-slate-700 flex flex-col gap-1">
                  {label}
                  <input type={type} required={key === 'nombre' || key === 'correo'} maxLength={maxLength} value={cliente[key]} onChange={e => setCliente(c => ({ ...c, [key]: e.target.value }))}
                    className="w-full min-w-0 rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-violet-300" />
                </label>
              ))}
              <label className="sm:col-span-2 text-xs font-medium text-slate-700 flex flex-col gap-1">Motivo / notas (opcional, visible en la invitación)
                <textarea value={notas} onChange={e => setNotas(e.target.value)} maxLength={4000} rows={2} className="w-full rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm" />
              </label>
              <p className="sm:col-span-2 text-xs text-violet-700">Quedará en el historial de clientes nuevos, sin crear una marca. Revisa el correo antes de enviar.</p>
            </div>
          )}
          <div className="flex items-center gap-2">
            <input
              value={tituloEdit}
              onChange={(e) => setTituloEdit(e.target.value)}
              maxLength={120}
              className="flex-1 min-w-0 text-[15px] font-extrabold bg-white rounded-lg border px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-[#7170ff]/40"
              style={{ borderColor: '#ddd6fe' }}
              placeholder={tituloDefault}
              title="Este asunto es el que verá el cliente en la invitación — puedes editarlo"
            />
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">Puedes editar el asunto — así llegará en la invitación.</p>
          <div className="mt-2 space-y-1.5 text-[13.5px]">
            <div className="flex items-center gap-2 flex-wrap">
              <CalendarClock className="w-4 h-4 shrink-0 text-[#6d28d9]" />
              <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)}
                className="h-9 rounded-lg border bg-white px-2 text-[13px] outline-none focus:ring-2 focus:ring-[#7170ff]/40" style={{ borderColor: fecha ? '#ddd6fe' : '#f59e0b' }} />
              <input type="time" value={hora} onChange={(e) => setHora(e.target.value)}
                className="h-9 rounded-lg border bg-white px-2 text-[13px] outline-none focus:ring-2 focus:ring-[#7170ff]/40" style={{ borderColor: hora ? '#ddd6fe' : '#f59e0b' }} />
              <select value={duracion} onChange={(e) => setDuracion(Number(e.target.value))}
                className="h-9 rounded-lg border bg-white px-2 text-[13px] outline-none focus:ring-2 focus:ring-[#7170ff]/40" style={{ borderColor: '#ddd6fe' }}>
                {[...new Set([15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 420, 480, duracion])].sort((a, b) => a - b).map((m) => (
                  <option key={m} value={m}>{m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`}</option>
                ))}
              </select>
            </div>
            {fecha && hora && (
              <div className="text-[12.5px] text-muted-foreground pl-6 capitalize">{fechaBonita(fecha)} · {horaBonita(hora)}</div>
            )}
            {tipo === 'reunion'
              ? (clienteNuevo && modalidad === 'presencial' ? <div className="flex items-center gap-2"><MapPin className="w-4 h-4 shrink-0 text-[#6d28d9]" /> Presencial · con ubicación en la invitación</div> : (!clienteNuevo || modalidad === 'virtual') ? <div className="flex items-center gap-2"><Video className="w-4 h-4 shrink-0 text-[#6d28d9]" /> Con link de Google Meet</div> : null)
              : <div className="flex items-center gap-2"><Clapperboard className="w-4 h-4 shrink-0 text-[#6d28d9]" /> Se agrega a Grabaciones{marca ? ` de ${marca.nombre}` : ''} y a Google Calendar{marca && marca.correos.length > 0 ? ` (invita a ${marca.correos.join(', ')})` : ''}</div>}
            {sinCorreo ? (
              <div className="pt-1">
                <div className="flex items-center gap-2 text-[13px] text-amber-700 font-semibold"><Users className="w-4 h-4 shrink-0" /> {marca?.nombre} no tiene correo — escríbelo:</div>
                <input value={correoManual} onChange={(e) => setCorreoManual(e.target.value)} placeholder="correo@cliente.com"
                  className="mt-1.5 w-full rounded-lg border bg-white px-3 py-2 text-[13.5px] outline-none focus:ring-2 focus:ring-[#7170ff]/40" />
                <label className="mt-1.5 flex items-center gap-1.5 text-[12px] text-muted-foreground cursor-pointer">
                  <input type="checkbox" checked={guardarCorreo} onChange={(e) => setGuardarCorreo(e.target.checked)} /> Guardar este correo para la próxima
                </label>
              </div>
            ) : tipo === 'reunion' && marca ? (
              <div className="flex items-start gap-2"><Users className="w-4 h-4 shrink-0 text-[#6d28d9] mt-0.5" /> <span>Invitar a: <b>{marca.correos.join(', ')}</b> <span className="text-muted-foreground">(Google les manda el correo)</span></span></div>
            ) : null}

            {/* ===== Invitar también: staff de Distinto + correos libres ===== */}
            <div className="pt-2 border-t" style={{ borderColor: '#ddd6fe' }}>
              <div className="text-[12px] font-semibold" style={{ color: '#6d28d9' }}>➕ Invitar también (equipo Distinto):</div>
              <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                {STAFF_DISTINTO.map((s) => {
                  const on = !!staffSel[s.email]
                  return (
                    <button
                      key={s.email}
                      type="button"
                      onClick={() => setStaffSel((cur) => ({ ...cur, [s.email]: !cur[s.email] }))}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full text-[12px] font-medium"
                      style={on
                        ? { background: '#7c3aed', color: '#fff', border: '1px solid #7c3aed' }
                        : { background: '#fff', color: '#6b7280', border: '1px solid #e5e7eb' }}
                      title={`${s.email} · ${s.rol}`}
                    >
                      {on ? '✓ ' : ''}{s.nombre} <span style={{ opacity: 0.7 }}>· {s.rol}</span>
                    </button>
                  )
                })}
              </div>

              {/* Correo libre (no necesita estar registrado) */}
              <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                {extras.map((c) => (
                  <span key={c} className="inline-flex items-center gap-1 h-7 px-2 rounded-full text-[12px]" style={{ background: '#ede9fe', color: '#5b21b6' }}>
                    {c}
                    <button type="button" onClick={() => setExtras((cur) => cur.filter((x) => x !== c))} title="Quitar" style={{ fontWeight: 700 }}>×</button>
                  </span>
                ))}
                <input
                  value={extraVal}
                  onChange={(e) => setExtraVal(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); agregarExtra() } }}
                  placeholder="otro correo… (Enter para agregar)"
                  className="flex-1 min-w-[180px] rounded-lg border bg-white px-2.5 py-1.5 text-[12.5px] outline-none focus:ring-2 focus:ring-[#7170ff]/40"
                />
              </div>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <button type="button" onClick={confirmar} disabled={agendando || !listo || (sinCorreo && !correoManual.trim() && !Object.values(staffSel).some(Boolean) && extras.length === 0)}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl font-semibold text-white text-[14px] disabled:opacity-50"
              style={{ background: 'linear-gradient(135deg,#10b981,#059669)' }}>
              {agendando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {tipo === 'grabacion' ? 'Agendar grabación' : 'Confirmar y enviar'}
            </button>
            <button type="button" onClick={() => setPreview(null)} disabled={agendando}
              className="inline-flex items-center gap-1.5 h-10 px-3 rounded-xl font-semibold border text-[14px] hover:bg-muted">
              <X className="w-4 h-4" /> Cancelar
            </button>
          </div>
        </fieldset>
      )}
    </section>
  )
}

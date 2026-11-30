// app/app/inicio/page.tsx
//
// Dashboard de bienvenida personalizado para CADA miembro del equipo.
// Pedro pidió que cada usuario que entre vea un saludo + acceso rápido
// a sus módulos + hábitos del día. Es el landing default para los
// miembros (no para admin, que sigue yendo a /cockpit con métricas).
//
// El contenido se adapta al rol:
//   - Editor (Pieer): videos por editar + tareas asignadas
//   - Diseñador (Ailyn): tareas de diseño pendientes
//   - Community Manager (Lorena): comentarios pendientes
//   - Social Media Manager / Director: vista resumen
//   - Admin / owner sin team_member: redirige a /cockpit
//
// Hábitos del día (los del user) siempre visibles en una columna lateral.

import { financeMember } from '@/lib/finanzas/server'
import { requireUser } from '@/lib/auth/get-user'
import { createServiceClient } from '@/lib/supabase/service'
import { getCurrentMemberPermisos } from '@/lib/team/permisos-helper'
import { tieneAcceso, type ModuloPermiso } from '@/lib/team/types'
import { InicioView, type InicioData } from './_components/inicio-view'
import { getFraseDelDia } from '@/lib/inicio/get-frase-del-dia'
import { loadCockpitData } from '@/lib/cockpit/load-cockpit-data'
import { getMarcasNav } from '@/lib/marcas/get-marcas-nav'
import { loadReporteDelDia } from '@/lib/inicio/load-reporte-del-dia'
import { getTrabajoEquipo } from '@/lib/inicio/get-trabajo-equipo'
import { getCalendarAccess } from '@/lib/calendario/access-server'
import { cargarAgendaCalendario } from '@/lib/calendario/cargar-agenda'
import { reunionesInicio, type ReunionPublicacion } from '@/lib/inicio/reuniones'
import { formatHora12 } from '@/lib/utils/format-hora'
import { cargarPendientesInicio, cargarTrabajoDeHoy } from '@/lib/hoy/trabajo-de-hoy'

export const dynamic = 'force-dynamic'

/* Fecha YMD en zona Lima (UTC-5). El server de Vercel corre en UTC, así
   que sin esto el día cambia 5 horas antes de tiempo (Pedro 7pm = UTC
   00:00 día siguiente). Forzamos zona Lima usando Intl. */
const TZ_LIMA = 'America/Lima'

function todayStr(): string {
  /* Intl format en-CA da YYYY-MM-DD directo */
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ_LIMA, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date())
}

/* Hora 0-23 en zona Lima para decidir Buenos días / Tardes / Noches */
function horaLima(): number {
  const s = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ_LIMA, hour: '2-digit', hour12: false,
  }).format(new Date())
  return parseInt(s, 10)
}

function saludoSegunHora(): string {
  const h = horaLima()
  if (h < 12) return 'Buenos días'
  if (h < 19) return 'Buenas tardes'
  return 'Buenas noches'
}

type SP = { welcome?: string }

export default async function InicioPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const showWelcome = sp.welcome === '1'

  const user = await requireUser()

  /* Si es un CLIENTE (portal de marca), no ve el inicio del equipo → a /cliente. */
  const { getClienteActual } = await import('@/lib/cliente/get-cliente')
  const { redirect } = await import('next/navigation')
  if (await getClienteActual()) redirect('/cliente')

  const p = await getCurrentMemberPermisos()

  /* Pedro pidió: admin (sin team_member) también debe tener su /inicio
     bonito. Antes redirigíamos a /cockpit; ahora renderizamos /inicio
     con datos del owner. /cockpit sigue accesible desde el sidebar.
     Además: pedro@agenciadistinto.com es team_member con rol_base
     'director' pero debe verse EXACTAMENTE como la cuenta admin
     (porque es el CEO). Tratamos rol director como vista "admin-like"
     para que vea TODAS las publicaciones, no solo las asignadas. */
  const esAdmin = !p
  const esCEO = esAdmin || (p?.member.rol_base === 'director')
  /* El DUEÑO (Pedro): sin team_member, o el team_member llamado "Pedro". SOLO el
     dueño ve el trabajo/tareas de TODO el equipo en su reporte y su inicio. Los
     demás (incluido Erick, que es director-administrador) ven SOLO lo suyo.
     Pedro 14-jul-2026: "las tareas son personales; Erick no debe ver las de Aylin". */
  const esOwner = esAdmin || (p?.member.nombre ?? '').trim().toLowerCase() === 'pedro'

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const service = createServiceClient() as any
  const hoy = todayStr()
  const calendarAccess = await getCalendarAccess()
  const hastaAgenda = new Date(`${hoy}T12:00:00Z`)
  hastaAgenda.setUTCDate(hastaAgenda.getUTCDate() + 30)
  // En paralelo al resto de Inicio: no encadenar la espera de Google al final.
  const agendaPromise = calendarAccess.view ? cargarAgendaCalendario({
    desde: hoy, hasta: hastaAgenda.toISOString().slice(0, 10), marcasAcceso: p?.marcasAcceso ?? null,
  }).then(agenda => ({ agenda, error: agenda.reunionesError || agenda.gcalError || null }))
    .catch(() => ({ agenda: null, error: 'No se pudieron actualizar las reuniones. Abre el calendario para volver a intentarlo.' }))
    : Promise.resolve({ agenda: null, error: null })

  /* Datos del miembro: si es admin sintetizamos un perfil mínimo
     usando el email/nombre del usuario de auth. */
  const memberData = esAdmin ? {
    id: null as string | null,
    nombre: (user.user_metadata?.nombre as string | undefined) ?? user.email?.split('@')[0] ?? 'Pedro',
    avatar_url: null as string | null,
    cargo_personalizado: 'CEO · Distinto Agencia' as string | null,
    rol_base: 'director' as string,  /* frases de director, ícono estrella */
    fecha_cumpleanos: null as string | null,
    rolNombre: 'Owner / Admin',
  } : {
    id: p!.member.id,
    nombre: p!.member.nombre,
    avatar_url: p!.member.avatar_url,
    cargo_personalizado: p!.member.cargo_personalizado,
    rol_base: p!.member.rol_base,
    fecha_cumpleanos: p!.member.fecha_cumpleanos,
    /* Si es director, mostramos 'Owner / Admin' como rolNombre para
       que la UI lo trate igual que al admin sin team_member. */
    rolNombre: p!.member.rol_base === 'director' ? 'Owner / Admin' : p!.rol.nombre,
  }

  const primerNombre = memberData.nombre.split(/[\s\-]/)[0]
  const nombreCapitalizado = primerNombre.charAt(0).toUpperCase() + primerNombre.slice(1).toLowerCase()

  /* modulosAccesibles ya no se usa para renderizar (las cards las decide
     el componente cliente por rol). Lo dejamos para no romper InicioData. */
  const modulosAccesibles: Array<{ key: string; label: string; href: string; color: string; icon: string }> = []

  /* Hábitos del día (los del user actual) + historial de los últimos 7
     días para los círculos clickeables del tracker en la home.
     Cargar historial es CRUCIAL: sin él los días anteriores
     aparecerían vacíos aunque el user los hubiera marcado. */
  const desde7 = new Date()
  desde7.setDate(desde7.getDate() - 6)
  const desde7Str = desde7.toISOString().slice(0, 10)

  /* Habitos del miembro o del admin (team_member_id NULL).
     Para admin filtramos con .is() porque .eq(null) no funciona en pg. */
  let habitosQuery = service
    .from('habitos')
    .select('id, nombre, icono, color, orden')
    .eq('activo', true)
    .order('orden')
  if (memberData.id) {
    habitosQuery = habitosQuery.eq('team_member_id', memberData.id)
  } else {
    habitosQuery = habitosQuery.is('team_member_id', null)
  }
  const { data: habitos, error: habitosReadError } = await habitosQuery

  const habitoIds = ((habitos ?? []) as Array<{ id: string }>).map((h) => h.id)

  const { data: completados, error: completadosReadError } = habitoIds.length > 0 ? await service
    .from('habitos_completados')
    .select('habito_id, fecha')
    .in('habito_id', habitoIds)
    .gte('fecha', desde7Str)
    : { data: [], error: null }

  /* Map habito_id → Set de fechas YYYY-MM-DD cumplidas en últimos 7 días */
  const historialPorHabito = new Map<string, string[]>()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const c of (completados ?? []) as any[]) {
    const arr = historialPorHabito.get(c.habito_id as string) ?? []
    arr.push(c.fecha as string)
    historialPorHabito.set(c.habito_id as string, arr)
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const habitosHoy = ((habitos ?? []) as any[]).map((h) => {
    const hist = historialPorHabito.get(h.id as string) ?? []
    return {
      id: h.id as string,
      nombre: h.nombre as string,
      icono: (h.icono ?? '✅') as string,
      color: (h.color ?? '#6366F1') as string,
      completado: hist.includes(hoy),
      historial: hist,
    }
  })

  /* Datos contextuales según el rol — misma consulta que GET /api/v1/tareas (trabajo_hoy). */
  const tareasMias = await cargarTrabajoDeHoy(service, {
    esOwner,
    nombre: memberData.nombre,
    permisos: p?.permisos ?? null,
    hoy,
  })


  // Conservar reuniones históricas de publicaciones y sumar la agenda real.
  let reunionesPublicaciones: ReunionPublicacion[] = []
  let reunionesError: string | null = null
  if (esCEO || tieneAcceso(p!.permisos, 'publicaciones') || tieneAcceso(p!.permisos, 'editor') || tieneAcceso(p!.permisos, 'diseno')) {
    let reuQuery = service.from('publicaciones')
      .select('id, nombre, fecha_publicacion, reunion_hora, marca:marcas(slug, nombre, color_primario_hex)')
      .not('reunion_hora', 'is', null).gte('fecha_publicacion', hoy)
      .order('fecha_publicacion', { ascending: true }).order('reunion_hora', { ascending: true }).limit(6)
    if (p?.marcasAcceso) reuQuery = reuQuery.in('marca_id', p.marcasAcceso)
    const { data: reuRaw, error } = await reuQuery
    if (error) reunionesError = 'No se pudieron actualizar todas las reuniones.'
    reunionesPublicaciones = (reuRaw ?? []).map((r: ReunionPublicacion) => ({
      ...r, marca: Array.isArray(r.marca) ? r.marca[0] : r.marca,
    }))
  }
  const agendaInicio = await agendaPromise
  reunionesError ||= agendaInicio.error
  const agendaEventos = agendaInicio.agenda?.eventos ?? []
  // Si el acceso es restringido, un evento externo sin marca no se muestra.
  const slugsPermitidos = p?.marcasAcceso ? new Set(agendaInicio.agenda?.marcasTodas
    .filter(m => p.marcasAcceso!.includes(m.id)).map(m => m.slug)) : null
  const reuniones = reunionesInicio(agendaEventos.filter(e => !!e.clienteNuevo || !slugsPermitidos || !!e.marcaSlug && slugsPermitidos.has(e.marcaSlug)), reunionesPublicaciones, hoy)

  /* Grabaciones próximas — aviso "tienes grabación el día X" para quien VA a
     grabar. Pedro: 'editor y Lorena deben verlo. Ailyn no porque no graba'. La
     lista de roles y el gating están abajo (rolesQueGraban). */
  type GrabacionProxima = {
    id: string
    fechaCorta: string  // 'Mié 17 jun'
    horaTexto: string   // '10:00 AM' o '—'
    marca: string
    marcaColor: string
    marcaEmoji: string | null
    esHoy: boolean
    esManana: boolean
  }
  let grabacionesProximas: GrabacionProxima[] = []
  /* SOLO los roles que REALMENTE graban (editor, CM, SMM). Los DIRECTORES
     (Pedro, Erick) y admin NO graban → no les aparece "Próximas grabaciones" en
     su inicio. Pedro 20-ago-2026: "a Erick le salen pero él no las graba, no
     tiene por qué salir en su reporte". (Antes incluía 'director' + esCEO.) */
  const rolesQueGraban = ['editor', 'community_manager', 'social_media_manager']
  const grabaAlgo = rolesQueGraban.includes(memberData.rol_base)
  if (grabaAlgo) {
    const { data: grRaw } = await service
      .from('grabaciones')
      .select(`id, fecha_planeada, hora_planeada, estado, marca:marcas(slug, nombre, color_primario_hex, emoji_marca)`)
      .gte('fecha_planeada', hoy)
      .neq('estado', 'completada')
      .order('fecha_planeada', { ascending: true })
      .order('hora_planeada', { ascending: true, nullsFirst: false })
      .limit(4)
    const diasSemanaCorto = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
    const mesesCorto = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
    const hoyDate = new Date(hoy + 'T12:00:00')
    const manana = new Date(hoyDate)
    manana.setDate(manana.getDate() + 1)
    const mananaStr = manana.toISOString().slice(0, 10)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    grabacionesProximas = ((grRaw ?? []) as any[]).map((g) => {
      const m = Array.isArray(g.marca) ? g.marca[0] : g.marca
      const rawFecha = g.fecha_planeada as string
      const ymd = typeof rawFecha === 'string' ? rawFecha.slice(0, 10) : ''
      const f = new Date(ymd + 'T12:00:00')
      return {
        id: g.id as string,
        fechaCorta: `${diasSemanaCorto[f.getDay()]} ${f.getDate()} ${mesesCorto[f.getMonth()]}`,
        horaTexto: g.hora_planeada ? formatHora12(String(g.hora_planeada)) : '—',
        marca: (m?.nombre ?? m?.slug ?? 'Marca') as string,
        marcaColor: (m?.color_primario_hex ?? '#737373') as string,
        marcaEmoji: (m?.emoji_marca ?? null) as string | null,
        esHoy: ymd === hoy,
        esManana: ymd === mananaStr,
      }
    })
  }

  /* Cumple hoy? */
  let cumpleHoy = false
  if (memberData.fecha_cumpleanos) {
    const cumple = new Date(memberData.fecha_cumpleanos + 'T00:00:00')
    const ahora = new Date()
    cumpleHoy = cumple.getMonth() === ahora.getMonth() && cumple.getDate() === ahora.getDate()
  }

  /* Frase del día según el rol. Primeros 60 días = secuencial,
     después aleatoria determinista por (miembro, día).
     Para admin usamos el user.id como seed para que tenga su rotación. */
  const seedId = memberData.id ?? user.id
  const fraseDia = getFraseDelDia(memberData.rol_base, seedId)

  /* Pendientes rápidos NO completados — misma consulta que GET /api/v1/tareas. */
  const pendientes = await cargarPendientesInicio(service, memberData.id)


  /* Cockpit ejecutivo embebido — Pedro unificó Cockpit con Inicio.
     Solo lo cargamos si el user tiene permiso 'metricas' (admin/director/CM
     con permiso explícito). Si NO tiene, el bloque cockpit no aparece y
     la home queda en versión simple. */
  const verCockpit = esCEO || (p && tieneAcceso(p.permisos, 'metricas' as ModuloPermiso))
  /* Finanzas: estrictamente por PERMISO para cualquier miembro del equipo,
     incluso director/CEO. Así Erick (director, mano derecha) tiene acceso a todo
     MENOS finanzas si su permiso de finanzas está en false. El dueño (sin
     team_member, p=null) sí ve todo. Pedro 14-jul-2026. */
  const puedeVerFinanzas = (await financeMember().catch(() => null))?.manager === true

  /* Cargamos cockpitData, lista de marcas y el reporte del día en
     paralelo. marcasNav viene de la tabla `marcas` (Supabase) → cualquier
     marca creada en /dashboard aparece automáticamente en cards y
     dropdowns del cockpit, sin tocar el mock estático. */
  /* TODO en paralelo: cockpit, marcas, reporte del día Y el trabajo del equipo.
     Antes getTrabajoEquipo (~12 consultas) corría EN SERIE después de este
     bloque → para el director sumaba una ronda extra de espera al abrir. Ahora
     va dentro del mismo Promise.all. Pedro 06-ago-2026 ("tarda demasiado"). */
  const [cockpitDataRaw, marcasNav, reporteDelDia, trabajoEquipo] = await Promise.all([
    verCockpit
      ? loadCockpitData(service, {
          nombreUsuario: nombreCapitalizado,
          puedeVerFinanzas,
          teamMemberIdHabitos: memberData.id,
          permisos: p,
        })
      : Promise.resolve(null),
    getMarcasNav(),
    loadReporteDelDia(service, {
      teamMemberId: memberData.id,
      usuarioNombre: primerNombre,
      usuarioNombreCompleto: nombreCapitalizado,
      usuarioAvatarUrl: memberData.avatar_url,
      usuarioRol: memberData.rolNombre,
      /* Reporte "personal": solo el dueño ve el trabajo de todo el equipo. Erick
         (director) ve SOLO lo suyo — sin esto, su reporte mostraba la cola de
         diseño de Aylin. Pedro 14-jul-2026. */
      esCEO: esOwner,
      rolBase: memberData.rol_base,
    }).catch((e) => {
      console.error('[inicio] loadReporteDelDia falló — sigo con null:', e)
      return null
    }),
    /* Trabajo del equipo — solo para el CEO. */
    esCEO
      ? getTrabajoEquipo(service).catch((e) => {
          console.error('[inicio] getTrabajoEquipo falló — sigo con null:', e)
          return null
        })
      : Promise.resolve(null),
  ])
  const cockpitData = cockpitDataRaw
    ? { ...cockpitDataRaw, marcasNav, ocultarGrabacionesProximas: esCEO }
    : null

  /* Recordatorio de FECHAS IMPORTANTES del mes (Lorena/directores): lo que
     queda por coordinar este mes (grabaciones, eventos…). Solo lo que viene
     (fecha >= hoy) dentro del mes actual. Función de Erick/Lorena. */
  let avisoFechas: InicioData['avisoFechas'] = null
  if (esCEO || memberData.nombre === 'LORENA') {
    const { categoriaInfo } = await import('@/lib/fechas/categorias')
    const mesPref = hoy.slice(0, 7)
    const { data: fechasMes } = await service
      .from('fechas_importantes')
      .select('id, titulo, fecha, categoria, marca:marcas(nombre)')
      .gte('fecha', hoy)
      .lte('fecha', `${mesPref}-31`)
      .order('fecha', { ascending: true })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const filas = (fechasMes ?? []) as any[]
    if (filas.length > 0) {
      const MESES_N = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
      const nombres = new Set<string>()
      const items = filas.map((f) => {
        const m = Array.isArray(f.marca) ? f.marca[0] : f.marca
        if (m?.nombre) nombres.add(m.nombre as string)
        const ymd = typeof f.fecha === 'string' ? f.fecha.slice(0, 10) : ''
        const cat = categoriaInfo(f.categoria)
        return {
          id: f.id as string,
          dia: Number(ymd.slice(8, 10)),
          titulo: (f.titulo ?? '—') as string,
          marcaNombre: (m?.nombre ?? 'Marca') as string,
          categoriaLabel: cat.label,
          categoriaColor: cat.color,
        }
      })
      const esInicioMes = Number(hoy.slice(8, 10)) <= 5
      avisoFechas = {
        mes: MESES_N[Number(hoy.slice(5, 7)) - 1],
        total: filas.length,
        marcas: [...nombres],
        esInicioMes,
        items: items.slice(0, 6),
      }
    }
  }

  const data: InicioData = {
    nombre: nombreCapitalizado,
    avisoFechas,
    /* Saludo calculado en server con timezone Lima — antes el cliente
       calculaba con new Date().getHours() pero durante SSR el server
       de Vercel está en UTC y daba 'Buenos días' a las 9pm Lima. */
    saludo: saludoSegunHora(),
    rol: memberData.rolNombre,
    rolBase: memberData.rol_base,
    puedeVerFinanzas,
    avatarUrl: memberData.avatar_url,
    cargo: memberData.cargo_personalizado,
    cumpleHoy,
    modulosAccesibles,
    habitosHoy,
    habitosFecha: hoy,
    habitosError: Boolean(habitosReadError || completadosReadError),
    tareasMias,
    reuniones,
    reunionesError,
    grabacionesProximas,
    pendientes,
    fraseDia: {
      texto: fraseDia.frase.texto,
      autor: fraseDia.frase.autor,
      contexto: fraseDia.frase.contexto ?? null,
    },
    cockpitData,
    reporteDelDia,
    trabajoEquipo,
    showWelcome,
  }

  return <InicioView data={data} />
}

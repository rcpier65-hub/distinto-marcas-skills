'use client'

/* AppShell — wrapper global de la app.
 *
 * Desktop (>= 768px):
 *   - Sidebar fijo a la izquierda 240px + Main area
 *
 * Mobile (< 768px) — feel de app nativa:
 *   - TopBar fijo con hamburguesa + título + isotipo
 *   - Sidebar como drawer overlay (transform translateX)
 *   - Backdrop blureado al abrir
 *   - body scroll lock cuando el drawer está abierto
 *   - Cierre automático al cambiar de ruta (Pedro pidió "como app")
 *   - Safe area top + bottom para iOS notch / home indicator
 */

import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Menu, Search } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { CommandPalette } from './CommandPalette'
import { RealtimeBridge } from '@/lib/realtime/realtime-bridge'
import { IsotipoDistinto } from '@/components/brand/isotipo-distinto'
import { NotificationBell } from './NotificationBell'
import { usaInicioAgenda } from '@/lib/inicio/preferencias'
import { PendientesFlotantes } from './PendientesFlotantes'
import { OwnerWebChatsLauncher } from '@/components/web-assistant/admin'
import { ImageChatLauncher } from '@/components/web-images/chat'
import { ChatFlotante } from './ChatFlotante'
import { SonidosBridge } from './SonidosBridge'
import { AvisoReunion } from './AvisoReunion'
import { OficinaProvider } from '@/app/oficina/_contexto'
import type { MarcaNav } from '@/lib/mock-marcas'
import type { Permisos } from '@/lib/team/types'
import type { Notificacion } from '@/lib/notificaciones/get-notificaciones'

const NO_SHELL_ROUTES = ['/login', '/mockup', '/portal', '/funciones', '/integraciones', '/privacidad', '/terminos', '/eliminar-datos', '/tiktok']

export type PermisosSimple = {
  modulos: Permisos
  marcasAcceso: string[] | null
  nombre: string
  rol: string
  rolBase?: string
  email: string
  avatarUrl: string | null
} | null

type Props = {
  children: React.ReactNode
  marcas?: MarcaNav[]
  permisos?: PermisosSimple
  emailActivo?: string | null
  notificaciones?: Notificacion[]
  webAssistantOwner?: boolean
  webImages?: boolean
}

/* Mapeo path → título humano para el topbar móvil. Si no matchea,
   capitaliza el primer segmento. */
function getPageTitle(pathname: string | null): string {
  if (!pathname) return 'Distinto'
  const seg = pathname.split('/').filter(Boolean)[0] ?? ''
  const titles: Record<string, string> = {
    ads: 'Ads',
    'asistente-imagenes': 'IA · Imágenes web',
    cockpit: 'Cockpit',
    inicio: 'Inicio',
    'mis-recibos': 'Mis RH y pagos',
    planes: 'Planes',
    publicaciones: 'Publicaciones',
    editor: 'Editor',
    diseno: 'Diseño',
    historias: 'Historias',
    'notas-reuniones': 'Notas y reuniones',
    grabaciones: 'Calendario',
    comentarios: 'Comentarios',
    habitos: 'Hábitos',
    historial: 'Historial',
    equipo: 'Mi equipo',
    settings: 'Configuración',
    marca: 'Marca',
    grilla: 'Grilla',
    perfil: 'Perfil',
    dashboard: 'Dashboard',
  }
  return titles[seg] ?? (seg ? seg.charAt(0).toUpperCase() + seg.slice(1) : 'Distinto')
}

export function AppShell({ children, marcas, permisos, emailActivo, notificaciones = [], webAssistantOwner = false, webImages = false }: Props) {
  const pathname = usePathname()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)

  /* Cmd+K global */
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /* Cerrar drawer al cambiar de ruta (UX nativa: tocar nav cierra menú) */
  useEffect(() => {
    setDrawerOpen(false)
  }, [pathname])

  /* Body scroll lock mientras el drawer está abierto. Evita el bounce
     scroll detrás del overlay en iOS. */
  useEffect(() => {
    if (drawerOpen) {
      const prev = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      const onEscape = (event: KeyboardEvent) => {
        if (event.key === 'Escape') setDrawerOpen(false)
      }
      window.addEventListener('keydown', onEscape)
      return () => {
        document.body.style.overflow = prev
        window.removeEventListener('keydown', onEscape)
      }
    }
  }, [drawerOpen])

  /* Rutas sin shell — login, mockup, portales públicos */
  const skipShell = NO_SHELL_ROUTES.some((p) => pathname?.startsWith(p))
  if (skipShell) {
    return <>{children}</>
  }

  const pageTitle = getPageTitle(pathname)
  const brandWorkspace = !!pathname?.includes('/estrategia')
  const brandCanvas = !!pathname?.includes('/estrategia/hoja/')
  const creativeReview = !!pathname?.startsWith('/revision/')
  const financeWorkspace = pathname === '/finanzas' || pathname === '/mis-recibos'
  const adsWorkspace = pathname === '/ads'

  return (
    /* La oficina vive en toda la app: cambiar de módulo no te saca. */
    <OficinaProvider>
      <RealtimeBridge />

      {/* ============== TOPBAR MOBILE ==============
          Sticky, ocupa altura --mk-mobile-topbar-height. Solo se muestra
          en <md. Tiene safe-area-top para iOS notch. */}
      <header className={`mk-mobile-topbar ${adsWorkspace ? 'mk-ads-topbar' : ''}`}>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Abrir menú"
          aria-expanded={drawerOpen}
          aria-controls="workspace-navigation"
          className="mk-topbar-btn"
        >
          <Menu size={22} />
        </button>

        <div className="mk-topbar-title">
          <IsotipoDistinto size={20} />
          <span>{pageTitle}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <NotificationBell notificaciones={notificaciones} />
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Buscar"
            className="mk-topbar-btn"
          >
            <Search size={20} />
          </button>
        </div>
      </header>

      {/* ============== BACKDROP DRAWER (mobile) ============== */}
      {drawerOpen && (
        <div
          className={`mk-drawer-backdrop ${adsWorkspace ? 'mk-ads-backdrop' : ''}`}
          onClick={() => setDrawerOpen(false)}
          aria-hidden
        />
      )}

      {brandWorkspace && <button className="st-rail-button" aria-label="Mostrar navegación" onClick={() => setDrawerOpen(!drawerOpen)}><Menu size={20}/></button>}
      <div className={`mk-shell ${brandWorkspace ? 'st-brand-shell' : ''} ${adsWorkspace ? 'mk-ads-shell' : ''}`}>
        {/* Sidebar — en desktop: posición sticky en flujo.
            En mobile: position fixed con transform translateX. */}
        <div id="workspace-navigation" inert={adsWorkspace && !drawerOpen ? true : undefined} className={`mk-sidebar-wrap ${drawerOpen ? 'mk-sidebar-open' : ''}`}>
          <Sidebar
            onOpenPalette={() => { setPaletteOpen(true); setDrawerOpen(false) }}
            webAssistantOwner={webAssistantOwner}
            webImages={webImages}
            marcas={marcas}
            permisos={permisos}
            emailActivo={emailActivo}
            notificaciones={notificaciones}
          />
        </div>

        <main className="mk-main">
          {children}
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} marcas={marcas} permisos={permisos} emailActivo={emailActivo} />

      {/* Chat interno del equipo (burbuja flotante abajo a la derecha). */}
      {!adsWorkspace && !brandCanvas && !creativeReview && !financeWorkspace && <div className={brandWorkspace ? "st-brand-chat" : undefined}><ChatFlotante /></div>}
      {!adsWorkspace && !brandCanvas && !creativeReview && !financeWorkspace && !usaInicioAgenda(permisos?.nombre) && permisos?.email && <PendientesFlotantes key={permisos.email} usuario={permisos.email} compact={brandWorkspace} />}
      {webAssistantOwner && !adsWorkspace && !brandCanvas && !creativeReview && <OwnerWebChatsLauncher finance={financeWorkspace} />}
      {webImages && pathname !== '/asistente-imagenes' && !adsWorkspace && !brandCanvas && !creativeReview && !financeWorkspace && <ImageChatLauncher />}
      <SonidosBridge />
      {/* "¿Transcribimos?" cuando empieza una reunión (estilo Granola). */}
      {!brandCanvas && <AvisoReunion />}
    </OficinaProvider>
  )
}

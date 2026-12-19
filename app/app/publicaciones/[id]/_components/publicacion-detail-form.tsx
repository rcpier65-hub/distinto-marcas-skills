// app/app/publicaciones/[id]/_components/publicacion-detail-form.tsx
// Layout estilo Metricool refinado:
//  - HEADER: marca + badges + título + tabs de plataformas debajo del título
//  - SPLIT: copy + preview
//  - TOOLBAR: cada icono abre popover hacia arriba (tipo, objetivos, música, tomas, etc.)
//  - ZONA INFERIOR: checklist a la izquierda bonito + resto a la derecha
'use client'

import { useState, useTransition, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import {
  Globe, MessageCircle, Pin,
  Target, ImageIcon, Music2, FolderOpen, Smile, Film,
  CalendarDays, Scissors, User as UserIcon, Palette, FileText, CheckCircle2, Clock, Send,
  Copy as CopyIcon, Trash2, Lightbulb, StickyNote, Sparkles,
  Download, Video as VideoIcon, Check, Pencil, ChevronDown,
  Volume2, VolumeX, Maximize2, X, Table2, Type as TypeIcon,
  Link as LinkIcon, Mic, SlidersHorizontal, ChevronLeft, ChevronRight, ExternalLink,
  Clapperboard as IcoReel, CircleFadingPlus as IcoHistoria, ImageIcon as IcoPost, GalleryHorizontalEnd as IcoCarrusel,
} from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { MarcaLogo } from '@/components/marca-logo'
import { DescargarPortada } from '@/components/descargar-portada'
import { updatePublicacion, deletePublicacion, togglePublicacionField, marcarParaDiseno, generarCopysConIA, guardarPromptMarca, avisarClientePublicado } from '../_actions'
import { duplicarPublicacion } from '../../_actions'
import { esRedireccion } from '@/lib/utils/is-redirect-error'
import { marcarParaEditarHoy } from '@/app/editor/_actions'
import {
  ESTADO_PUBLICACION_LABEL,
  ESTADO_TAREA_LABEL,
  type EstadoPublicacion,
  type EstadoTarea,
  type PublicacionRow,
  type EditorRow,
} from '@/lib/types/database'

const ESTADOS: EstadoPublicacion[] = [
  'tareas', 'idear', 'editando', 'editar', 'disenar', 'disenando', 'disenado',
  'enviado', 'aprobar', 'programar', 'programar_anuncios', 'archivado',
]

const ESTADOS_TAREA: EstadoTarea[] = ['sin_empezar', 'en_progreso', 'listo']

/**
 * Iconos de redes sociales — SVG inline porque lucide-react los deprecó
 * por temas de marca/copyright. Usamos `fill="currentColor"` para que
 * hereden el color del parent (paleta Distinto) y matchee con los demás
 * iconos lucide.
 */
function InstagramIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5"/>
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/>
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/>
    </svg>
  )
}
function FacebookIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>
    </svg>
  )
}
function YoutubeIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z"/>
      <polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02"/>
    </svg>
  )
}
function TikTokIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5.8 20.1a6.34 6.34 0 0 0 10.86-4.43V8.66a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1.84-.09z"/>
    </svg>
  )
}

// Plataformas con iconos custom/lucide + color de marca social
// (solo aparece en hover/active para mantener look limpio en idle).
// Pinterest / WhatsApp / Exterior se quitaron del menú fijo; ahora se
// pueden agregar como "otra plataforma" en el input custom (ver botón
// "＋ Otra" en la sección de tabs).
const PLATAFORMAS = [
  { key: 'Instagram', Icon: InstagramIcon, label: 'Instagram', brand: '#E1306C' },
  { key: 'Facebook',  Icon: FacebookIcon,  label: 'Facebook',  brand: '#1877F2' },
  { key: 'Tiktok',    Icon: TikTokIcon,    label: 'TikTok',    brand: '#000000' },
  { key: 'Youtube',   Icon: YoutubeIcon,   label: 'YouTube',   brand: '#FF0000' },
] as const

const TIPO_OPTS = ['REEL', 'HISTORIA', 'POST', 'CARRUSEL', 'REEL FRASE', 'VIDEO REEL TIKTOK', 'VIDEO']
/* Selector rápido y visible bajo las plataformas (Pedro 30-sep-2026: "una
   opción de tipo de contenido historia… para poder diferenciar"). */
const TIPO_RAPIDO: { valor: string; label: string; match: RegExp; Icon: typeof IcoReel; color: string }[] = [
  { valor: 'REEL', label: 'Reel', match: /reel/i, Icon: IcoReel, color: '#7170ff' },
  { valor: 'HISTORIA', label: 'Historia', match: /historia|stor/i, Icon: IcoHistoria, color: '#db2777' },
  { valor: 'POST', label: 'Post', match: /^post$/i, Icon: IcoPost, color: '#0284c7' },
  { valor: 'CARRUSEL', label: 'Carrusel', match: /carrus/i, Icon: IcoCarrusel, color: '#0d9488' },
]
// «Video Ads» manda el video a la automatización de Ads de la marca. «Anuncio» se conserva por los videos anteriores.
const OBJETIVO_OPTS = ['Normal', 'Video Ads', 'Anuncio', 'Conversión', 'Alcance', 'Engagement']

/**
 * Extrae el file ID de un link de Drive. Soporta los 3 formatos comunes:
 *   - https://drive.google.com/file/d/{ID}/view
 *   - https://drive.google.com/open?id={ID}
 *   - https://drive.google.com/uc?id={ID}
 * Si no hay match, devuelve null y el player muestra fallback.
 */
function extractDriveFileId(url: string | null | undefined): string | null {
  if (!url) return null
  // /file/d/{ID}/
  const m1 = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/)
  if (m1) return m1[1]
  // ?id={ID} o &id={ID}
  const m2 = url.match(/[?&]id=([a-zA-Z0-9_-]+)/)
  if (m2) return m2[1]
  return null
}

/* Imagen del preview. Los enlaces de Drive (open?id=, /file/d/) son páginas,
   no imágenes: se muestran con la miniatura de Drive y, si no carga (p. ej.
   un video), con el visor embebido. Fix 02-oct-2026: salía negro. */
function PreviewImagen({ url }: { url: string | null | undefined }) {
  const id = extractDriveFileId(url)
  const [fallo, setFallo] = useState(false)
  if (!url) return null
  if (id && fallo) {
    return <iframe key={id} src={`https://drive.google.com/file/d/${id}/preview`} className="w-full h-full" allow="autoplay" allowFullScreen title="Diseño" />
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={url}
      src={id ? `https://drive.google.com/thumbnail?id=${id}&sz=w1200` : url}
      alt="Preview"
      className="w-full h-full object-contain"
      onError={(e) => { if (id) setFallo(true); else (e.target as HTMLImageElement).style.display = 'none' }}
    />
  )
}

const EMOJI_PICKER = [
  '😀', '😊', '😍', '🥰', '😎', '🤩', '😂', '🤣', '😉', '😘',
  '👍', '👏', '🙌', '✨', '⭐', '🌟', '💯', '🔥', '💪', '🎉',
  '❤️', '💙', '💜', '🧡', '💛', '💚', '🤍', '💖', '✅', '❌',
  '🎵', '🎬', '📸', '🛍️', '💼', '📈', '💡', '🚀', '🎁', '🎯',
  '🌿', '🌱', '☀️', '🌙', '🪑', '🛋️', '💡', '🏠', '🏗️', '🪴',
]

// Tipos de popover (solo uno abierto a la vez)
type PopoverKey = 'tipo' | 'objetivos' | 'portada' | 'musica' | 'tomas' | 'diseno' | 'emoji' | 'videos' | null

function extractDriveFolderId(url: string): string | null {
  if (!url) return null
  const m1 = url.match(/\/folders\/([a-zA-Z0-9_-]+)/)
  if (m1) return m1[1]
  const m2 = url.match(/[?&]id=([a-zA-Z0-9_-]+)/)
  if (m2) return m2[1]
  return null
}

type Marca = {
  id: string
  slug: string
  nombre: string
  emoji_marca: string | null
  color_primario_hex: string | null
} | null

type Props = {
  publicacion: PublicacionRow
  marca: Marca
  editores: EditorRow[]
  /* Prompt de copy de la marca (guardado o seed). Pedro lo edita acá. */
  promptMarca?: string
  /* Si es un entregable de una tarea de diseño: la tarea y si ya está lista. */
  tareaDiseno?: { id: string; listo: boolean } | null
}

export function PublicacionDetailForm({ publicacion: initial, marca, editores, promptMarca = '', tareaDiseno = null }: Props) {
  const router = useRouter()
  const searchParams = useSearchParams()
  /* A dónde vuelve "Volver":
     1) ?volver=… explícito (flujo de creación, "publicar hoy") → va ahí.
     2) Sino, REGRESA A DONDE ESTABAS con el historial del navegador
        (router.back): editor, diseño, calendario, cockpit… Erick pidió
        "cuando abro una tarea desde edición y pongo regresar, que me
        regrese a la página de edición, no a la grilla de la marca".
     3) Si no hay historial (link abierto directo / pestaña nueva),
        cae a la grilla de la marca como último recurso. */
  const volverParam = searchParams.get('volver')
  const volverFallback = marca?.slug ? `/publicaciones?marca=${marca.slug}` : '/publicaciones'
  async function handleVolver() {
    /* Primero termina de guardar lo pendiente, así el calendario ya lo muestra. */
    await guardarAhora()
    if (guardandoRef.current) await guardandoRef.current
    router.refresh()
    if (volverParam) { router.push(volverParam); return }
    if (typeof window !== 'undefined' && window.history.length > 1) { router.back(); return }
    router.push(volverFallback)
  }
  const [isPending, startTransition] = useTransition()
  const [isDeleting, startDelete] = useTransition()
  const [isDuplicating, startDuplicate] = useTransition()
  const [isMarcandoHoy, startMarcarHoy] = useTransition()
  const [isAprobando, startAprobar] = useTransition()
  // Copys generados por IA (Claude). null = panel cerrado. Pedro elige uno y
  // se carga en el textarea; no se guarda hasta que toca "Guardar cambios".
  const [iaOpciones, setIaOpciones] = useState<string[] | null>(null)
  const [isGenerando, startGenerar] = useTransition()
  // Menú de "Generar con IA" (contexto / guion / audio) + editor del prompt de marca.
  const [genMenuOpen, setGenMenuOpen] = useState(false)
  const [promptOpen, setPromptOpen] = useState(false)
  const [promptValue, setPromptValue] = useState(promptMarca)
  const [isSavingPrompt, startSavePrompt] = useTransition()
  // Grabación de audio en vivo (modo "generar en base a audio")
  const [audioModalOpen, setAudioModalOpen] = useState(false)
  const [grabando, setGrabando] = useState(false)
  const [segGrab, setSegGrab] = useState(0)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const audioChunksRef = useRef<Blob[]>([])
  const audioStreamRef = useRef<MediaStream | null>(null)
  const segTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const canceladoGrabRef = useRef(false)
  const [openPopover, setOpenPopover] = useState<PopoverKey>(null)
  // Plataforma custom inline: cuando el equipo necesita marcar la pub
  // para un canal que no es Instagram/Facebook/TikTok/YouTube (banner,
  // exterior, pieza impresa, etc.).
  const [addingCustomPlat, setAddingCustomPlat] = useState(false)
  const [customPlatInput, setCustomPlatInput] = useState('')
  // Toggle audio del preview de video: 'con' = video con música (final),
  // 'sin' = video sin música (track limpio). Default: 'con' si hay con
  // música; si no, 'sin'.
  const [videoAudioMode, setVideoAudioMode] = useState<'con' | 'sin'>('con')
  // Carrusel: imágenes de la carpeta de Drive para posts tipo CARRUSEL.
  // Pedro 25-jul-2026: preview navegable con flechitas de las imágenes del carrusel.
  const [carruselImgs, setCarruselImgs] = useState<{ id: string; name: string }[] | null>(null)
  const [carruselIdx, setCarruselIdx] = useState(0)
  const [carruselEstado, setCarruselEstado] = useState<'idle' | 'cargando' | 'listo' | 'sin_token' | 'vacio' | 'error'>('idle')
  // Modal del guion completo. Pedro pidió que "Ver guion completo"
  // abra un popup centrado en lugar de expandir el textarea inline
  // (que empujaba la página hacia abajo).
  const [guionModalOpen, setGuionModalOpen] = useState(false)
  const [previewPlatform, setPreviewPlatform] = useState<string>(
    initial.plataformas?.[0] ?? 'Instagram',
  )

  const copyTextareaRef = useRef<HTMLTextAreaElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)

  // Cierra popover al click fuera
  useEffect(() => {
    if (!openPopover) return
    function onClick(e: MouseEvent) {
      if (!toolbarRef.current?.contains(e.target as Node)) {
        setOpenPopover(null)
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [openPopover])

  // Auto-resize del textarea: crece con el contenido (no rows fijo)
  function autoResizeTextarea() {
    const ta = copyTextareaRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = Math.min(Math.max(ta.scrollHeight, 180), 600) + 'px'
  }

  // Resize inicial al montar (para pubs con copy largo precargado)
  useLayoutEffect(() => {
    autoResizeTextarea()
  }, [])

  const [form, setForm] = useState({
    nombre: initial.nombre,
    estado: initial.estado,
    estado_tarea: initial.estado_tarea ?? 'sin_empezar',
    fecha_publicacion: initial.fecha_publicacion ?? '',
    fecha_edicion: initial.fecha_edicion ?? '',
    fecha_diseno: initial.fecha_diseno ?? '',
    plataformas: initial.plataformas ?? [],
    tipo_contenido: initial.tipo_contenido ?? [],
    objetivos: initial.objetivos ?? [],
    copy: initial.copy ?? '',
    guion: initial.guion ?? '',
    frase: initial.frase ?? '',   // frase en pantalla del video (TikTok) — paso 6 de Publicar hoy
    enlace_tomas: initial.enlace_tomas ?? '',
    enlace_musica: initial.enlace_musica ?? '',
    portada_cruda_url: initial.portada_cruda_url ?? '',
    portada_editada_url: initial.portada_editada_url ?? '',
    drive_resultado_url: initial.drive_resultado_url ?? '',  // enlace diseño terminado (Ailyn)
    video_sin_musica_url: initial.video_sin_musica_url ?? '',  // Migration 025
    video_con_musica_url: initial.video_con_musica_url ?? '',  // Migration 025
    editor_id: initial.editor_id ?? '',
    opcion_2: initial.opcion_2 ?? '',
    notas: initial.notas ?? '',
    hora_publicacion: initial.hora_publicacion?.slice(0, 5) ?? '',
    indicaciones_edicion: initial.indicaciones_edicion ?? '',
  })

  const [checklist, setChecklist] = useState({
    copy_listo: initial.copy_listo,
    musica_lista: initial.musica_lista,
    portada_lista: initial.portada_lista,
    disenado: initial.disenado,
    editado: initial.editado,
    video_aprobado: initial.video_aprobado,
  })

  /* Flag "Para diseño": cuando está activo, esta publicación le aparece a
     Ailyn como tarea en /diseno (Pedro 19-jun-2026). Toggle inmediato. */
  const [paraDiseno, setParaDiseno] = useState<boolean>(initial.es_tarea_diseno ?? false)
  function toggleParaDiseno() {
    const next = !paraDiseno
    setParaDiseno(next)
    /* Al enviar a diseño, es trabajo NUEVO → reflejamos el sub-estado en
       'sin_empezar' localmente para que coincida con lo que guarda el server
       (así cae en la columna "Sin empezar" del tablero de Ailyn). */
    if (next) setForm((s) => ({ ...s, estado_tarea: 'sin_empezar' }))
    startTransition(async () => {
      const result = await marcarParaDiseno(initial.id, next)
      if (result.ok) {
        toast.success(next ? '🎨 Enviado a diseño — le aparece a Ailyn en "Sin empezar"' : 'Quitado de diseño')
        router.refresh()
      } else {
        toast.error(`Error: ${result.error}`)
        setParaDiseno(!next)
      }
    })
  }

  /* Links del post publicado (TikTok/IG) + "video ya subido → avisar al
     cliente". Estado propio (no van al form principal). Pedro 09-jul. */
  const [linkTiktok, setLinkTiktok] = useState<string>((initial as unknown as { link_tiktok?: string | null }).link_tiktok ?? '')
  const [linkInstagram, setLinkInstagram] = useState<string>((initial as unknown as { link_instagram?: string | null }).link_instagram ?? '')
  /* "Ya publicado" se detecta por publicado_at (lo pone "Video ya subido" y NO
     se revierte), no por estado (que el autosave a veces revierte a 'tareas').
     Antes: al salir y volver, el botón reaparecía como si no se hubiera subido. */
  const [yaPublicado, setYaPublicado] = useState<boolean>(
    (initial as unknown as { publicado_at?: string | null }).publicado_at != null,
  )
  /* El cliente aprobó este video (aprobado_cliente_at). Alimenta el banner
     flotante que le recuerda al encargado subir el video. Pedro 14-jul. */
  const aprobadoCliente = (initial as unknown as { aprobado_cliente_at?: string | null }).aprobado_cliente_at != null
  const [avisando, startAvisar] = useTransition()
  function avisarCliente() {
    /* Además de la notificación push, abrimos WhatsApp con el caption listo para
       que Pedro elija a quién enviarlo (persona o grupo). Se abre de una vez,
       dentro del gesto del clic, para que el navegador no lo bloquee como pop-up;
       el push se manda en paralelo. Solo si ya hay algún link (si no, el texto
       saldría con los marcadores "(pega el link…)"). Pedro 27-jul-2026. */
    if (linkTiktok.trim() || linkInstagram.trim()) {
      window.open(`https://wa.me/?text=${encodeURIComponent(captionWhatsApp)}`, '_blank', 'noopener,noreferrer')
    }
    startAvisar(async () => {
      const r = await avisarClientePublicado(initial.id, { linkTiktok, linkInstagram })
      if (r.ok) { setYaPublicado(true); toast.success('📲 Cliente avisado — se le notificó que su video ya está publicado'); router.refresh() }
      else toast.error(`Error: ${r.error}`)
    })
  }

  /* Caption de WhatsApp para avisar al equipo que el video ya salió. Los links
     de IG/TikTok se rellenan solos desde los inputs de arriba. Pedro 13-jul. */
  const captionWhatsApp =
    `☺️✨ ¡Hola, equipo!\n\n` +
    `El nuevo video ya se encuentra publicado en nuestras redes sociales. Les comparto los enlaces:\n\n` +
    `📸 Instagram:\n${linkInstagram.trim() || '(pega el link de Instagram arriba)'}\n\n` +
    `🎵 TikTok:\n${linkTiktok.trim() || '(pega el link de TikTok arriba)'}`

  /* SUB-ESTADO auto-guardado (como la checklist y "Mandar a diseño"). Ailyn
     ponía "Listo" pero NO persistía: el sub-estado solo se guardaba al tocar
     "Guardar cambios" → al reabrir volvía a "Sin empezar". Ahora se guarda al
     toque, con rollback si falla. */
  function setSubEstado(e: EstadoTarea) {
    const prev = form.estado_tarea
    if (prev === e) return
    setForm((s) => ({ ...s, estado_tarea: e }))
    startTransition(async () => {
      const result = await updatePublicacion(initial.id, { estado_tarea: e })
      if (result.ok) {
        toast.success(`Sub-estado → ${ESTADO_TAREA_LABEL[e]}`)
        router.refresh()
      } else {
        toast.error(`Error: ${result.error}`)
        setForm((s) => ({ ...s, estado_tarea: prev }))
      }
    })
  }

  /* Recién creada desde el calendario (?nuevo=1): el nombre queda
     seleccionado para escribirlo directo. Pedro 30-sep-2026. */
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('nuevo')) return
    const el = document.getElementById('pub-nombre') as HTMLInputElement | null
    el?.focus()
    el?.select()
  }, [])

  function toggleArrayItem(key: 'plataformas' | 'tipo_contenido' | 'objetivos', value: string) {
    setForm((s) => {
      const arr = s[key]
      const next = arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value]
      return { ...s, [key]: next }
    })
  }

  function toggleCheck(field: keyof typeof checklist) {
    const newValue = !checklist[field]
    setChecklist((s) => ({ ...s, [field]: newValue }))
    startTransition(async () => {
      const result = await togglePublicacionField(initial.id, field, newValue)
      if (!result.ok) {
        toast.error(`Error: ${result.error}`)
        setChecklist((s) => ({ ...s, [field]: !newValue }))
      }
    })
  }

  function insertAtCursor(text: string) {
    const ta = copyTextareaRef.current
    if (!ta) {
      setForm((s) => ({ ...s, copy: s.copy + text }))
      return
    }
    const start = ta.selectionStart ?? form.copy.length
    const end = ta.selectionEnd ?? form.copy.length
    const newCopy = form.copy.slice(0, start) + text + form.copy.slice(end)
    setForm((s) => ({ ...s, copy: newCopy }))
    setTimeout(() => {
      ta.focus()
      ta.selectionStart = ta.selectionEnd = start + text.length
    }, 0)
  }

  /* Lo que se manda al guardar (mismo payload para el botón y el autoguardado). */
  function armarPayload(f: typeof form) {
    return {
      ...f,
      fecha_publicacion: f.fecha_publicacion || null,
      fecha_edicion: f.fecha_edicion || null,
      fecha_diseno: f.fecha_diseno || null,
      copy: f.copy || null,
      guion: f.guion || null,
      frase: f.frase || null,
      enlace_tomas: f.enlace_tomas || null,
      enlace_musica: f.enlace_musica || null,
      portada_cruda_url: f.portada_cruda_url || null,
      portada_editada_url: f.portada_editada_url || null,
      drive_resultado_url: f.drive_resultado_url || null,
      video_sin_musica_url: f.video_sin_musica_url || null,
      video_con_musica_url: f.video_con_musica_url || null,
      editor_id: f.editor_id || null,
      opcion_2: f.opcion_2 || null,
      notas: f.notas || null,
      hora_publicacion: f.hora_publicacion || null,
      indicaciones_edicion: f.indicaciones_edicion || null,
    }
  }

  /* AUTOGUARDADO (Pedro 30-sep-2026: "puse historia, Instagram, Facebook y
     al volver seguía igual — tiene que guardarse"). Guarda solo 1 s después
     del último cambio, y también al salir (Volver, cerrar o cambiar de
     pestaña) si quedó algo pendiente. El botón "Guardar" sigue funcionando. */
  const [autoEstado, setAutoEstado] = useState<'idle' | 'pendiente' | 'guardando' | 'guardado' | 'error'>('idle')
  const formRef = useRef(form)
  /* Último estado guardado: el autoguardado manda SOLO lo que cambió, así no
     pisa lo que otra persona guardó mientras tanto (p. ej. el link de diseño
     que pega Ailyn mientras Lorena tiene la ficha abierta). */
  const guardadoRef = useRef(armarPayload(form))
  const pendienteRef = useRef(false)
  const primeraRef = useRef(true)
  const guardandoRef = useRef<Promise<unknown> | null>(null)
  const guardarAhora = useCallback(async () => {
    if (!pendienteRef.current) return
    pendienteRef.current = false
    setAutoEstado('guardando')
    const actual = armarPayload(formRef.current)
    const previo = guardadoRef.current as Record<string, unknown>
    const cambios: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(actual)) {
      if (JSON.stringify(v) !== JSON.stringify(previo[k])) cambios[k] = v
    }
    if (Object.keys(cambios).length === 0) { setAutoEstado('guardado'); return }
    const p = updatePublicacion(initial.id, cambios as Parameters<typeof updatePublicacion>[1])
    guardadoRef.current = actual
    guardandoRef.current = p
    const r = await p
    guardandoRef.current = null
    if (r.ok) setAutoEstado(pendienteRef.current ? 'pendiente' : 'guardado')
    else { setAutoEstado('error'); toast.error(`No se guardó: ${r.error}`) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial.id])
  useEffect(() => {
    formRef.current = form
    if (primeraRef.current) { primeraRef.current = false; return }
    pendienteRef.current = true
    const t = setTimeout(() => { void guardarAhora() }, 1000)
    return () => clearTimeout(t)
  }, [form, guardarAhora])
  useEffect(() => {
    const alOcultar = () => { if (document.visibilityState === 'hidden') void guardarAhora() }
    const alSalir = () => { void guardarAhora() }
    document.addEventListener('visibilitychange', alOcultar)
    window.addEventListener('pagehide', alSalir)
    return () => {
      document.removeEventListener('visibilitychange', alOcultar)
      window.removeEventListener('pagehide', alSalir)
      void guardarAhora()   // al navegar a otra pantalla dentro de la app
    }
  }, [guardarAhora])

  function handleSave() {
    pendienteRef.current = false
    guardadoRef.current = armarPayload(form)
    startTransition(async () => {
      const result = await updatePublicacion(initial.id, {
        ...form,
        fecha_publicacion: form.fecha_publicacion || null,
        fecha_edicion: form.fecha_edicion || null,
        fecha_diseno: form.fecha_diseno || null,
        copy: form.copy || null,
        guion: form.guion || null,
        frase: form.frase || null,
        enlace_tomas: form.enlace_tomas || null,
        enlace_musica: form.enlace_musica || null,
        portada_cruda_url: form.portada_cruda_url || null,
        portada_editada_url: form.portada_editada_url || null,
        drive_resultado_url: form.drive_resultado_url || null,
        video_sin_musica_url: form.video_sin_musica_url || null,  // Migration 025
        video_con_musica_url: form.video_con_musica_url || null,  // Migration 025
        editor_id: form.editor_id || null,
        opcion_2: form.opcion_2 || null,
        notas: form.notas || null,
        hora_publicacion: form.hora_publicacion || null,
        indicaciones_edicion: form.indicaciones_edicion || null,
      })
      if (result.ok) {
        toast.success('Cambios guardados ✓')
        router.refresh()
      } else {
        toast.error(`Error: ${result.error}`)
      }
    })
  }

  /* "Mandar a aprobar" — cambia el estado a 'aprobar' y guarda de una, SIN que
     el editor tenga que volver al módulo Editor a cambiar el estado fila por
     fila (pedido del editor, "igual que en Notion"). Guarda el form completo
     con estado override (mismo payload que handleSave). */
  function handleMandarAprobar() {
    startAprobar(async () => {
      const result = await updatePublicacion(initial.id, {
        ...form,
        estado: 'aprobar',
        fecha_publicacion: form.fecha_publicacion || null,
        fecha_edicion: form.fecha_edicion || null,
        fecha_diseno: form.fecha_diseno || null,
        copy: form.copy || null,
        guion: form.guion || null,
        frase: form.frase || null,
        enlace_tomas: form.enlace_tomas || null,
        enlace_musica: form.enlace_musica || null,
        portada_cruda_url: form.portada_cruda_url || null,
        portada_editada_url: form.portada_editada_url || null,
        drive_resultado_url: form.drive_resultado_url || null,
        video_sin_musica_url: form.video_sin_musica_url || null,
        video_con_musica_url: form.video_con_musica_url || null,
        editor_id: form.editor_id || null,
        opcion_2: form.opcion_2 || null,
        notas: form.notas || null,
        hora_publicacion: form.hora_publicacion || null,
        indicaciones_edicion: form.indicaciones_edicion || null,
      })
      if (result.ok) {
        setForm((s) => ({ ...s, estado: 'aprobar' }))
        toast.success('✅ Enviado a aprobar')
        router.refresh()
      } else {
        toast.error(`Error: ${result.error}`)
      }
    })
  }

  /* #4 — "Enviar a editar hoy": marca esta pub con fecha_marcada_para_editar
     = hoy. Así aparece al toque en el editor bajo el filtro "Mi trabajo para
     hoy", sin que Pedro tenga que ir al módulo editor a buscarla. Reusa la
     MISMA acción que el botón del editor (una sola fuente de verdad). */
  function handleEditarHoy() {
    startMarcarHoy(async () => {
      const result = await marcarParaEditarHoy(initial.id)
      if (result.ok) {
        toast.success('📹 Enviado al editor · aparece en "Mi trabajo para hoy"')
        router.refresh()
      } else {
        toast.error(`Error: ${result.error}`)
      }
    })
  }

  function handleDelete() {
    if (!confirm(`¿Eliminar "${initial.nombre}"? Esta acción no se puede deshacer.`)) return
    startDelete(async () => {
      try { await deletePublicacion(initial.id) }
      catch (e) { if (esRedireccion(e)) throw e; toast.error(`Error: ${(e as Error).message}`) }
    })
  }

  function handleDuplicate() {
    startDuplicate(async () => {
      try { await duplicarPublicacion(initial.id) }
      catch (e) { if (esRedireccion(e)) throw e; toast.error(`Error: ${(e as Error).message}`) }
    })
  }

  // Genera 3 copys con Claude a partir del guion + voz de marca. Usa los
  // valores ACTUALES del form (aunque no estén guardados) para que Pedro pueda
  // pegar un guion y generar al toque.
  function handleGenerarCopy(transcript?: string) {
    setGenMenuOpen(false)
    startGenerar(async () => {
      const r = await generarCopysConIA({
        publicacionId: initial.id,
        guion: form.guion,
        nombre: form.nombre,
        tipoContenido: form.tipo_contenido,
        plataformas: form.plataformas,
        copyActual: form.copy,
        transcript: transcript || undefined,
      })
      if (r.ok) {
        setIaOpciones(r.opciones)
        toast.success(`OpenAI generó ${r.opciones.length} opciones ✨`)
      } else {
        toast.error(r.error, { duration: 9000 })
      }
    })
  }

  /* Modo "generar en base a audio" = GRABAR con el micrófono (no subir archivo).
     Pedro: "debe salir un microfonito y hablarle". Flujo: getUserMedia →
     MediaRecorder → al detener, manda el audio a /api/copys/transcribir
     (Whisper) y con la transcripción genera el copy con el contexto de marca. */
  async function iniciarGrabacion() {
    setGenMenuOpen(false)
    canceladoGrabRef.current = false
    setSegGrab(0)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      audioStreamRef.current = stream
      audioChunksRef.current = []
      const mr = new MediaRecorder(stream)
      mr.ondataavailable = (e) => { if (e.data.size > 0) audioChunksRef.current.push(e.data) }
      mr.onstop = () => {
        const tipo = mr.mimeType || 'audio/webm'
        const blob = new Blob(audioChunksRef.current, { type: tipo })
        limpiarGrabacion()
        if (canceladoGrabRef.current) return
        if (blob.size === 0) { toast.error('No se grabó audio. Intenta de nuevo.'); return }
        transcribirBlobYGenerar(blob, tipo.includes('mp4') || tipo.includes('mp4a') ? 'grabacion.mp4' : 'grabacion.webm')
      }
      mediaRecorderRef.current = mr
      mr.start()
      setGrabando(true)
      setAudioModalOpen(true)
      segTimerRef.current = setInterval(() => setSegGrab((s) => s + 1), 1000)
    } catch {
      limpiarGrabacion()
      setAudioModalOpen(false)
      toast.error('No pude acceder al micrófono. Revisa los permisos del navegador.', { duration: 9000 })
    }
  }

  function limpiarGrabacion() {
    if (segTimerRef.current) { clearInterval(segTimerRef.current); segTimerRef.current = null }
    audioStreamRef.current?.getTracks().forEach((t) => t.stop())
    audioStreamRef.current = null
    setGrabando(false)
  }

  function detenerYGenerar() {
    setAudioModalOpen(false)
    const mr = mediaRecorderRef.current
    if (mr && mr.state !== 'inactive') mr.stop()  // dispara onstop → transcribe
  }

  function cancelarGrabacion() {
    canceladoGrabRef.current = true
    const mr = mediaRecorderRef.current
    if (mr && mr.state !== 'inactive') mr.stop()
    limpiarGrabacion()
    audioChunksRef.current = []
    setAudioModalOpen(false)
  }

  function transcribirBlobYGenerar(blob: Blob, filename: string) {
    startGenerar(async () => {
      const toastId = toast.loading('Transcribiendo tu audio…')
      try {
        const fd = new FormData()
        fd.append('audio', blob, filename)
        const res = await fetch('/api/copys/transcribir', { method: 'POST', body: fd })
        const data = await res.json().catch(() => null)
        if (!res.ok || !data?.ok) {
          toast.error(`No pude transcribir: ${data?.error ?? `HTTP ${res.status}`}`, { id: toastId, duration: 9000 })
          return
        }
        toast.loading('Generando copy desde lo que dijiste…', { id: toastId })
        const r = await generarCopysConIA({
          publicacionId: initial.id,
          guion: form.guion,
          nombre: form.nombre,
          tipoContenido: form.tipo_contenido,
          plataformas: form.plataformas,
          copyActual: form.copy,
          transcript: data.text,
        })
        if (r.ok) {
          setIaOpciones(r.opciones)
          toast.success(`OpenAI generó ${r.opciones.length} opciones desde tu audio ✨`, { id: toastId })
        } else {
          toast.error(r.error, { id: toastId, duration: 9000 })
        }
      } catch (e) {
        toast.error(`Error: ${(e as Error).message}`, { id: toastId, duration: 9000 })
      }
    })
  }

  /* Guardar el prompt de la marca (lo usa la generación de copy). */
  function handleSavePrompt() {
    if (!marca?.id) return
    startSavePrompt(async () => {
      const r = await guardarPromptMarca(marca.id, promptValue)
      if (r.ok) {
        toast.success('Prompt de la marca guardado ✓')
        setPromptOpen(false)
        router.refresh()
      } else {
        toast.error(`Error: ${r.error}`, { duration: 9000 })
      }
    })
  }

  // Pedro elige una opción → se carga en el textarea (sin guardar).
  function usarOpcionCopy(texto: string) {
    setForm((s) => ({ ...s, copy: texto }))
    setIaOpciones(null)
    toast.success('Copy cargado — revísalo y guarda ✓')
    setTimeout(() => autoResizeTextarea(), 0)
  }

  const brandHandle = marca ? `${marca.slug.replace(/-/g, '')}sac` : 'marca'
  const COPY_MAX = 2200
  const hashtagCount = (form.copy.match(/#\w+/g) ?? []).length

  // Preview adaptativo
  const driveFolderId = extractDriveFolderId(form.enlace_tomas)
  const previewMode: 'diseno' | 'editada' | 'cruda' | 'drive' | 'empty' =
    form.drive_resultado_url && extractDriveFileId(form.drive_resultado_url) ? 'diseno'
    : form.portada_editada_url ? 'editada'
    : form.portada_cruda_url ? 'cruda'
    : driveFolderId ? 'drive'
    : 'empty'

  /* CARRUSEL: si el tipo es "carrusel" y hay una carpeta de Drive (en Diseño o
     Tomas), el preview muestra las imágenes con flechitas. Pedro 25-jul-2026. */
  const esCarrusel = (form.tipo_contenido ?? []).some((t) => String(t).toLowerCase().includes('carrusel'))
  const carruselFolderId = esCarrusel
    ? (extractDriveFolderId(form.drive_resultado_url || '') || extractDriveFolderId(form.enlace_tomas || ''))
    : null

  /* CARRUSEL CON SLIDES EN ORDEN (Pedro 02-oct-2026): Ailyn pega un link por
     slide en la tarea de diseño → aquí se ve el preview y los números para
     publicar en el orden correcto. Tiene prioridad sobre la carpeta. */
  const slidesPub = useMemo(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const raw = (initial as any).carrusel_slides
    if (!esCarrusel || !Array.isArray(raw)) return [] as { n: number; link: string; src: string; id: string | null }[]
    return (raw as unknown[]).map((x, i) => {
      const link = String(x ?? '').trim()
      const id = extractDriveFileId(link)
      return { n: i + 1, link, id, src: id ? `https://drive.google.com/thumbnail?id=${id}&sz=w1200` : link }
    })
  }, [initial, esCarrusel])
  const haySlides = slidesPub.some((x) => x.link)
  const [slideSel, setSlideSel] = useState(0)

  useEffect(() => {
    if (!carruselFolderId || haySlides) { setCarruselImgs(null); setCarruselEstado('idle'); return }
    let cancel = false
    setCarruselEstado('cargando'); setCarruselIdx(0)
    fetch(`/api/publicaciones/drive-images?folder=${encodeURIComponent(carruselFolderId)}`)
      .then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }))
      .then(({ status, body }) => {
        if (cancel) return
        if (status === 409 || body?.codigo === 'sin_token') { setCarruselImgs(null); setCarruselEstado('sin_token'); return }
        if (!body?.ok) { setCarruselImgs(null); setCarruselEstado('error'); return }
        const imgs = (body.images ?? []) as { id: string; name: string }[]
        setCarruselImgs(imgs); setCarruselEstado(imgs.length ? 'listo' : 'vacio')
      })
      .catch(() => { if (!cancel) { setCarruselImgs(null); setCarruselEstado('error') } })
    return () => { cancel = true }
  }, [carruselFolderId, haySlides])

  return (
    /* Root wrapper. Antes el HEADER (chips marca/estado + título + tabs
       plataformas + Duplicar/Eliminar) estaba FUERA del grid en su
       propia fila, y eso empujaba el preview lateral hacia abajo. Pedro
       pidió que el preview arranque a la altura del chip "kintu" (parte
       superior del HEADER), así que ahora el HEADER vive como primer
       hijo de la columna izquierda del grid; META footer y STICKY save
       bar quedan FUERA del grid (hermanos), por eso necesitamos un
       wrapper pb-20 que envuelva todo. */
    <div className="pb-20">
      {/* Aviso flotante fijo ARRIBA A LA DERECHA — bien visible y prominente.
          Si el cliente aprobó pero falta subir el video → banner GRANDE que
          vibra y hace zoom en loop (persistente) para que el editor lo anote.
          Al publicar → banner de confirmación (el video ya está, no estorba).
          Pedro 15-jul-2026. */}
      {(yaPublicado || aprobadoCliente) && (
        <div className="pointer-events-none fixed z-40 left-0 right-0 bottom-[76px] flex justify-center px-3 lg:left-auto lg:right-4 lg:bottom-auto lg:top-[70px] lg:px-0 lg:justify-end">
          {yaPublicado ? (
            <div className="pointer-events-auto inline-flex items-center gap-2 px-5 h-12 rounded-full text-white font-extrabold text-[15px]"
              style={{ background: 'linear-gradient(135deg,#0d9488,#14b8a6)', boxShadow: '0 12px 32px -8px rgba(20,184,166,0.85)' }}>
              <span className="text-[20px] leading-none">✅</span> Video publicado
            </div>
          ) : (
            <div className="animar-avisar-subir pointer-events-auto max-w-full inline-flex items-center gap-2.5 px-5 py-3.5 rounded-2xl text-white font-extrabold text-[15px] sm:text-[16px] leading-tight"
              style={{ background: 'linear-gradient(135deg,#15803d,#22c55e)' }}>
              <span className="text-[26px] leading-none shrink-0">🎬</span>
              <span>¡El cliente aprobó! <span className="underline decoration-2 underline-offset-2">Sube el video</span> ⬆️</span>
            </div>
          )}
        </div>
      )}
      <div className="grid lg:grid-cols-[1fr_340px] gap-4 items-start">
      {/* COLUMNA IZQUIERDA — HEADER + Card del copy + resto */}
      <div className="space-y-4 min-w-0">
      {/* HEADER */}
      <div className="flex items-start gap-4">
        <div className="w-1 self-stretch rounded-full" style={{ backgroundColor: marca?.color_primario_hex ?? '#283B6F' }} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
            {marca && (
              <MarcaLogo slug={marca.slug} nombre={marca.nombre} emoji={marca.emoji_marca} size={32} />
            )}
            <Badge variant="outline" className="font-mono text-xs">{marca?.slug}</Badge>
            <Badge variant={form.estado === 'programar' || form.estado === 'enviado' ? 'default' : 'secondary'}>
              {ESTADO_PUBLICACION_LABEL[form.estado]}
            </Badge>
            <Badge variant="outline" className="text-xs">{ESTADO_TAREA_LABEL[form.estado_tarea]}</Badge>
          </div>
          <input
            id="pub-nombre"
            type="text"
            value={form.nombre}
            onChange={(e) => setForm((s) => ({ ...s, nombre: e.target.value }))}
            placeholder="Nombre de la publicación…"
            className="w-full text-2xl font-bold bg-transparent border-0 border-b border-transparent hover:border-muted focus:border-primary focus:outline-none transition-colors py-1 mb-3"
          />

          {/* Tabs grandes de plataformas — estilo Notion/marca Distinto.
              Pills más sólidos con icono lucide + label. Color de marca social
              solo en hover/active para mantener look limpio en estado idle. */}
          <div className="flex items-center gap-2 flex-wrap">
            {PLATAFORMAS.map((p) => {
              const isSelected = form.plataformas.includes(p.key)
              const isPreview = previewPlatform === p.key
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => {
                    toggleArrayItem('plataformas', p.key)
                    if (!isSelected) setPreviewPlatform(p.key)
                  }}
                  onDoubleClick={() => setPreviewPlatform(p.key)}
                  title={`${p.label} — click: activar/desactivar · doble-click: previsualizar`}
                  className={`group flex items-center gap-2 h-10 px-4 rounded-full text-sm font-semibold transition-all border-2 ${
                    isSelected
                      ? 'shadow-sm'
                      : 'bg-background border-border/60 text-muted-foreground hover:bg-muted hover:text-foreground font-medium'
                  } ${isPreview && isSelected ? 'ring-2 ring-[#ba41f7]/40' : ''}`}
                  style={
                    isSelected
                      ? {
                          // Color de marca social en TODO el chip cuando está activo:
                          // borde + fondo tintado + texto. Mucho más visible que el
                          // 'bg-foreground/5' anterior que era casi invisible.
                          borderColor: p.brand,
                          backgroundColor: `${p.brand}14`, // ~8% opacity tint
                          color: p.brand,
                        }
                      : undefined
                  }
                >
                  {/* Wrapper span para colorear el SVG via currentColor.
                      Los iconos custom (InstagramIcon, FacebookIcon, etc.)
                      no aceptan style prop según su typing, así que el
                      color va en el wrapper y el SVG lo hereda. */}
                  <span
                    className="inline-flex w-4 h-4 transition-colors"
                    style={{ color: isSelected ? p.brand : undefined }}
                  >
                    <p.Icon className="w-4 h-4" />
                  </span>
                  <span>{p.label}</span>
                </button>
              )
            })}

            {/* Chips custom — plataformas que el equipo agregó manual
                (banner, exterior, etc.) que ya están en form.plataformas
                pero NO en el array fijo de arriba. Click para quitarlas. */}
            {form.plataformas
              .filter((p) => !PLATAFORMAS.some((fixed) => fixed.key === p))
              .map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => toggleArrayItem('plataformas', p)}
                  title="Click para quitar esta plataforma"
                  className="group flex items-center gap-2 h-10 px-4 rounded-full text-sm font-semibold transition-all border-2 shadow-sm"
                  style={{
                    // Accent violeta de Distinto para chips custom
                    borderColor: '#ba41f7',
                    backgroundColor: '#ba41f714', // ~8% opacity tint
                    color: '#ba41f7',
                  }}
                >
                  <span>{p}</span>
                  <span className="opacity-50 group-hover:opacity-100 text-xs">×</span>
                </button>
              ))}

            {/* Botón "＋ Otra" → input inline → agrega plataforma custom */}
            {addingCustomPlat ? (
              <input
                type="text"
                autoFocus
                value={customPlatInput}
                onChange={(e) => setCustomPlatInput(e.target.value)}
                onBlur={() => {
                  const v = customPlatInput.trim()
                  if (v && !form.plataformas.includes(v)) {
                    setForm((s) => ({ ...s, plataformas: [...s.plataformas, v] }))
                  }
                  setCustomPlatInput('')
                  setAddingCustomPlat(false)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    ;(e.target as HTMLInputElement).blur()
                  } else if (e.key === 'Escape') {
                    setCustomPlatInput('')
                    setAddingCustomPlat(false)
                  }
                }}
                placeholder="Banner, Exterior…"
                className="h-10 px-4 rounded-full text-sm border border-dashed border-foreground/30 bg-background focus:outline-none focus:ring-2 focus:ring-[#ba41f7]/40 placeholder:text-muted-foreground/60 min-w-[160px]"
              />
            ) : (
              <button
                type="button"
                onClick={() => setAddingCustomPlat(true)}
                title="Agregar otra plataforma (Banner, Exterior, etc.)"
                className="flex items-center gap-1.5 h-10 px-4 rounded-full text-sm font-medium border border-dashed border-foreground/25 text-muted-foreground hover:bg-muted hover:text-foreground transition-all"
              >
                <span className="text-base leading-none">＋</span>
                <span>Otra</span>
              </button>
            )}
          </div>

          {/* Tipo de contenido (uno solo): Reel · Historia · Post · Carrusel */}
          <div className="mt-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground mb-2">Tipo de contenido</div>
            <div role="radiogroup" aria-label="Tipo de contenido"
              className="inline-flex items-center gap-1 p-1 rounded-full border border-border/70 bg-muted/40">
              {TIPO_RAPIDO.map((t) => {
                const activo = t.match.test(form.tipo_contenido[0] ?? '')
                return (
                  <button key={t.valor} type="button" role="radio" aria-checked={activo}
                    onClick={() => setForm((s) => ({ ...s, tipo_contenido: activo ? [] : [t.valor] }))}
                    title={activo ? `Quitar tipo ${t.label}` : `Marcar como ${t.label}`}
                    className={`flex items-center gap-2 h-9 px-4 rounded-full text-sm font-semibold transition-all ${
                      activo ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground'
                    }`}
                    style={activo ? { color: t.color, boxShadow: `0 0 0 1.5px ${t.color}55, 0 1px 3px rgba(15,23,42,0.08)` } : undefined}>
                    <t.Icon className="w-4 h-4" strokeWidth={2.2} />
                    {t.label}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button onClick={handleDuplicate} disabled={isDuplicating} variant="outline" size="sm" className="gap-1.5">
            <CopyIcon className="w-3.5 h-3.5" /> Duplicar
          </Button>
          <Button onClick={handleDelete} disabled={isDeleting} variant="outline" size="sm" className="text-destructive hover:text-destructive">
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* COPY + WORKFLOW LATERAL: el Card del copy ahora tiene un
          sidebar izquierdo (180px) con el progreso del workflow.
          Permite a Pedro ver el avance mientras edita el copy.
          Nota: el grid wrapper y el wrapper col-izq antes vivían aquí,
          se subieron al return root para que el preview lateral arranque
          a la altura del HEADER, no debajo de él.
          overflow-visible: shadcn Card trae overflow-hidden por default
          y eso recortaba los popovers del toolbar que se abren arriba
          (Pedro hacía clic en "Tipo" y no veía la info). */}
        <Card className="overflow-visible">
          {/* Mobile: apila (workflow/propiedades arriba, copy abajo) para que el
              editor de copy use TODO el ancho. Desktop: lado a lado. Fix Pedro. */}
          <div className="flex flex-col lg:flex-row">
            {/* Sidebar lateral — workflow + propiedades.
                Pedro pidió tener WORKFLOW y PROPIEDADES en el mismo
                bloque vertical al costado del copy, para no scrollear
                buscando estado/editor/fechas mientras edita el texto.
                En mobile va full-width arriba, en UNA sola columna para que cada
                dropdown/fecha/botón use todo el ancho y se lea bien (antes iban
                en 2 columnas y se veía apretado/distorsionado — fix Pedro 15-jul). */}
            <aside className="w-full lg:w-[240px] shrink-0 border-b lg:border-b-0 lg:border-r border-border bg-muted/30 p-4 lg:p-3 flex flex-col gap-5 lg:gap-0 lg:block lg:space-y-4">
              {/* Workflow checklist */}
              <div className="space-y-2">
                <h3 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <CheckCircle2 className="w-3 h-3" /> Workflow
                </h3>
                <div className="space-y-1">
                  <ChecklistRowCompact label="Copy listo"    icon={<FileText className="w-3.5 h-3.5" />}    value={checklist.copy_listo}     onToggle={() => toggleCheck('copy_listo')} />
                  <ChecklistRowCompact label="Música"        icon={<Music2 className="w-3.5 h-3.5" />}      value={checklist.musica_lista}   onToggle={() => toggleCheck('musica_lista')} />
                  <ChecklistRowCompact label="Portada lista" icon={<ImageIcon className="w-3.5 h-3.5" />}   value={checklist.portada_lista}  onToggle={() => toggleCheck('portada_lista')} />
                  <ChecklistRowCompact label="Diseñado"      icon={<Palette className="w-3.5 h-3.5" />}     value={checklist.disenado}       onToggle={() => toggleCheck('disenado')} />
                  <ChecklistRowCompact label="Editado"       icon={<Scissors className="w-3.5 h-3.5" />}    value={checklist.editado}        onToggle={() => toggleCheck('editado')} />
                  <ChecklistRowCompact label="Aprobado"      icon={<CheckCircle2 className="w-3.5 h-3.5" />} value={checklist.video_aprobado} onToggle={() => toggleCheck('video_aprobado')} />
                </div>
              </div>

              {/* Propiedades (Estado, Editor, Publicación, Edición, Sub-estado).
                  Estética moderna 2024-25:
                  - Inputs con bg tintado sutil (no blanco puro)
                  - Border casi invisible idle, focus ring accent violeta
                  - Chevron custom para selects (no el feo del browser)
                  - Icono inline en cada label
                  - Sub-estado tarea = segmented control estilo iOS */}
              <div className="space-y-2.5 border-t border-border/60 pt-3">
                <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  Propiedades
                </h3>

                {/* Estado */}
                <div className="space-y-1">
                  <label className="text-[10px] font-medium text-muted-foreground/80 uppercase tracking-wider flex items-center gap-1.5">
                    <Target className="w-3 h-3" /> Estado
                  </label>
                  <div className="relative">
                    <select
                      value={form.estado}
                      onChange={(e) => setForm((s) => ({ ...s, estado: e.target.value as EstadoPublicacion }))}
                      className="w-full h-9 pl-3 pr-8 rounded-lg bg-background/70 border border-border/40 text-[12px] font-medium appearance-none cursor-pointer transition-all hover:bg-background hover:border-border focus:outline-none focus:ring-2 focus:ring-[#ba41f7]/30 focus:border-[#ba41f7]/50 focus:bg-background"
                    >
                      {ESTADOS.map((e) => <option key={e} value={e}>{ESTADO_PUBLICACION_LABEL[e]}</option>)}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                  </div>
                  {/* Atajo "Mandar a aprobar" — el editor lo pidió: cuando la
                      tarea está en edición, un click la pasa a 'aprobar' SIN
                      volver al módulo Editor (como en Notion). Solo aparece si
                      el estado actual es editar/editando. */}
                  {(form.estado === 'editar' || form.estado === 'editando') && (
                    <button
                      type="button"
                      onClick={handleMandarAprobar}
                      disabled={isAprobando}
                      className="mt-1.5 w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-lg text-[12px] font-semibold text-white bg-[#4cb782] hover:bg-[#43a474] disabled:opacity-60 transition-colors"
                      title="Marca este video como listo para revisión: pasa el estado a 'Aprobar' y guarda."
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {isAprobando ? 'Enviando…' : 'Mandar a aprobar'}
                    </button>
                  )}

                  {/* "Para diseño" — opt-in explícito (Pedro 19-jun-2026). Cuando
                      está activo, esta publicación le aparece a Ailyn como tarea
                      en /diseno. Sin esto, NO le aparece (evita la inundación). */}
                  {tareaDiseno ? (
                    /* Entregable de una tarea de Ailyn: muestra en qué va y lleva a la tarea. */
                    <a href={`/diseno/${tareaDiseno.id}`}
                      className="mt-1.5 w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-lg text-[12px] font-semibold text-white transition-opacity hover:opacity-90"
                      style={{ background: tareaDiseno.listo ? '#10b981' : '#ba41f7' }}
                      title="Ver la tarea de diseño de Ailyn">
                      <Palette className="w-4 h-4" />
                      {tareaDiseno.listo ? '✓ Diseñado · ver tarea' : 'Diseñando · Ailyn'}
                    </a>
                  ) : (
                  <button
                    type="button"
                    onClick={toggleParaDiseno}
                    className={`mt-1.5 w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-lg text-[12px] font-semibold transition-colors ${
                      paraDiseno
                        ? 'text-white bg-[#ba41f7] hover:bg-[#a52fe0]'
                        : 'text-foreground bg-background/70 border border-border/60 hover:bg-muted'
                    }`}
                    title={paraDiseno
                      ? 'Activo: esta publicación le aparece a Ailyn en el módulo Diseño. Click para quitarla.'
                      : 'Click para enviarla al módulo Diseño (le aparece a Ailyn como tarea).'}
                  >
                    <Palette className="w-4 h-4" />
                    {paraDiseno ? '✓ En diseño (Ailyn)' : 'Mandar a diseño'}
                  </button>
                  )}
                </div>

                {/* Editor */}
                <div className="space-y-1">
                  <label className="text-[10px] font-medium text-muted-foreground/80 uppercase tracking-wider flex items-center gap-1.5">
                    <UserIcon className="w-3 h-3" /> Editor
                  </label>
                  <div className="relative">
                    <select
                      value={form.editor_id}
                      onChange={(e) => setForm((s) => ({ ...s, editor_id: e.target.value }))}
                      className="w-full h-9 pl-3 pr-8 rounded-lg bg-background/70 border border-border/40 text-[12px] font-medium appearance-none cursor-pointer transition-all hover:bg-background hover:border-border focus:outline-none focus:ring-2 focus:ring-[#ba41f7]/30 focus:border-[#ba41f7]/50 focus:bg-background"
                    >
                      <option value="">— Sin asignar —</option>
                      {editores.map((ed) => <option key={ed.id} value={ed.id}>{ed.nombre}</option>)}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                  </div>
                </div>

                {/* Publicación */}
                <div className="space-y-1">
                  <label className="text-[10px] font-medium text-muted-foreground/80 uppercase tracking-wider flex items-center gap-1.5">
                    <CalendarDays className="w-3 h-3" /> Publicación
                  </label>
                  <input
                    type="date"
                    value={form.fecha_publicacion}
                    onChange={(e) => setForm((s) => ({ ...s, fecha_publicacion: e.target.value }))}
                    className="w-full h-9 px-3 rounded-lg bg-background/70 border border-border/40 text-[12px] font-medium transition-all hover:bg-background hover:border-border focus:outline-none focus:ring-2 focus:ring-[#ba41f7]/30 focus:border-[#ba41f7]/50 focus:bg-background"
                  />
                </div>

                <label className="block text-[10px] text-muted-foreground">Hora de publicación (Lima)
                  <input type="time" value={form.hora_publicacion} onChange={e => setForm(s => ({ ...s, hora_publicacion: e.target.value }))} className="w-full h-9 rounded-lg border px-3 text-xs" />
                </label>
                {/* Edición */}
                <div className="space-y-1">
                  <label className="text-[10px] font-medium text-muted-foreground/80 uppercase tracking-wider flex items-center gap-1.5">
                    <Scissors className="w-3 h-3" /> Edición
                  </label>
                  <input
                    type="date"
                    value={form.fecha_edicion}
                    onChange={(e) => setForm((s) => ({ ...s, fecha_edicion: e.target.value }))}
                    className="w-full h-9 px-3 rounded-lg bg-background/70 border border-border/40 text-[12px] font-medium transition-all hover:bg-background hover:border-border focus:outline-none focus:ring-2 focus:ring-[#ba41f7]/30 focus:border-[#ba41f7]/50 focus:bg-background"
                  />
                  {/* Asignar a EDITAR HOY sin salir a Edición. Lorena: "cuando
                      armo la grilla hay videos que necesito que se editen hoy y
                      no puedo asignarlos hasta ir a edición; recién ahí le
                      aparece a Pieer". Reusa la misma acción que el editor. */}
                  <button
                    type="button"
                    onClick={handleEditarHoy}
                    disabled={isMarcandoHoy}
                    title='Marca este video para editar HOY — le aparece a Pieer en el editor bajo "Mi trabajo para hoy"'
                    className="w-full h-9 px-3 mt-1.5 rounded-lg text-[12px] font-semibold text-white flex items-center justify-center gap-1.5 transition-all disabled:opacity-60 hover:brightness-110"
                    style={{ background: 'linear-gradient(135deg, #7170ff, #ba41f7)', boxShadow: '0 4px 12px -4px rgba(113,112,255,0.6)' }}
                  >
                    <Scissors className="w-3.5 h-3.5 shrink-0" />
                    {isMarcandoHoy ? 'Asignando…' : 'Asignar a editar hoy'}
                  </button>
                </div>

                {/* Sub-estado tarea — segmented control estilo iOS.
                    Track sutil, pill activo blanco con sombra muy ligera. */}
                <div className="space-y-1">
                  <label className="text-[10px] font-medium text-muted-foreground/80 uppercase tracking-wider block">
                    Sub-estado
                  </label>
                  <div className="flex gap-0.5 p-0.5 bg-muted/50 rounded-lg">
                    {ESTADOS_TAREA.map((e) => {
                      const active = form.estado_tarea === e
                      return (
                        <button
                          key={e}
                          type="button"
                          onClick={() => setSubEstado(e)}
                          className={`flex-1 h-7 px-1 rounded-md text-[10px] font-medium transition-all leading-none ${
                            active
                              ? 'bg-background text-foreground shadow-sm ring-1 ring-black/[0.04]'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >{ESTADO_TAREA_LABEL[e]}</button>
                      )
                    })}
                  </div>
                </div>

                {/* ===== Video ya subido → avisar al cliente (con los links) =====
                    Pedro 09-jul: cuando el video ya está publicado, el trabajador
                    pega el link de TikTok/IG y toca el botón → se marca publicado,
                    le llega una notificación al cliente y verá estos links en su
                    portal. */}
                <div className="space-y-2 pt-3 border-t">
                  <label className="text-[10px] font-medium text-muted-foreground/80 uppercase tracking-wider flex items-center gap-1.5">
                    📲 Aprobación y publicación
                  </label>

                  {/* Links del post — solo cuando el cliente ya aprobó (o ya se
                      publicó), que es cuando toca subirlo y avisar. */}
                  {(aprobadoCliente || yaPublicado) && (
                    <>
                      <input value={linkTiktok} onChange={(e) => setLinkTiktok(e.target.value)} placeholder="🎵 Link de TikTok"
                        className="w-full h-9 px-3 rounded-lg bg-background/70 border border-border/40 text-[12px] focus:outline-none focus:ring-2 focus:ring-[#ba41f7]/30" />
                      <input value={linkInstagram} onChange={(e) => setLinkInstagram(e.target.value)} placeholder="📸 Link de Instagram"
                        className="w-full h-9 px-3 rounded-lg bg-background/70 border border-border/40 text-[12px] focus:outline-none focus:ring-2 focus:ring-[#ba41f7]/30" />
                    </>
                  )}

                  {/* Botón por ETAPAS del flujo (Pedro 27-jul-2026):
                      1) "Mandar a aprobar" → notifica al cliente para que apruebe.
                      2) Esperando aprobación (deshabilitado).
                      3) Cliente aprobó → "Subir publicación y notificar al cliente".
                      4) Publicado → reenviar aviso. */}
                  {yaPublicado ? (
                    <button type="button" onClick={avisarCliente} disabled={avisando}
                      className="w-full h-10 rounded-lg text-white font-semibold text-[12px] inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                      style={{ background: '#14b8a6' }}
                      title="Reenviar al cliente el aviso de que el video ya está publicado">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      {avisando ? 'Avisando…' : '✓ Publicado · avisar de nuevo'}
                    </button>
                  ) : aprobadoCliente ? (
                    <button type="button" onClick={avisarCliente} disabled={avisando}
                      className="w-full h-10 rounded-lg text-white font-semibold text-[12px] inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                      style={{ background: 'linear-gradient(135deg, #16a34a, #22c55e)', boxShadow: '0 4px 12px -4px rgba(22,163,74,0.6)' }}
                      title="Marca la publicación como publicada y avisa al cliente (se abre WhatsApp con el mensaje)">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      {avisando ? 'Avisando…' : 'Subir publicación y notificar al cliente'}
                    </button>
                  ) : form.estado === 'aprobar' ? (
                    <button type="button" disabled
                      className="w-full h-10 rounded-lg font-semibold text-[12px] inline-flex items-center justify-center gap-1.5 cursor-default"
                      style={{ background: 'rgba(245,158,11,0.14)', color: '#92400e' }}
                      title="El cliente recibió la notificación para aprobar; esperando su aprobación">
                      <Clock className="w-4 h-4 shrink-0" />
                      Esperando aprobación del cliente…
                    </button>
                  ) : (
                    <button type="button" onClick={handleMandarAprobar} disabled={isAprobando}
                      className="w-full h-10 rounded-lg text-white font-semibold text-[12px] inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                      style={{ background: 'linear-gradient(135deg, #7170ff, #a855f7)', boxShadow: '0 4px 12px -4px rgba(113,112,255,0.6)' }}
                      title="Envía a aprobar y le llega una notificación al cliente para ver y aprobar el video">
                      <Send className="w-4 h-4 shrink-0" />
                      {isAprobando ? 'Enviando…' : 'Mandar a aprobar'}
                    </button>
                  )}

                  <p className="text-[10.5px] text-muted-foreground leading-tight">
                    {yaPublicado
                      ? 'El video ya está publicado. Puedes reenviarle el aviso al cliente si hace falta.'
                      : aprobadoCliente
                      ? 'El cliente aprobó ✓. Sube el video a las redes, pega los links y toca el botón: se marca publicado, le llega la notificación de que ya está en redes y se abre WhatsApp con el mensaje.'
                      : form.estado === 'aprobar'
                      ? 'Ya le llegó al cliente la notificación para ver y aprobar el video. Cuando apruebe, aquí aparecerá el botón para subir la publicación.'
                      : 'Al tocar “Mandar a aprobar”, al cliente le llega una notificación para ver el video y aprobarlo.'}
                  </p>

                  {/* Caption de WhatsApp para el grupo del equipo — los links se
                      colocan solos desde los inputs de arriba. Aparece apenas hay
                      un link o cuando el video ya se marcó publicado. */}
                  {(linkTiktok.trim() || linkInstagram.trim() || yaPublicado) && (
                    <div className="mt-2 rounded-lg border border-border/50 bg-muted/40 overflow-hidden">
                      <div className="flex items-center justify-between px-3 py-1.5 border-b border-border/40 bg-background/40">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                          💬 Caption WhatsApp
                        </span>
                        <div className="flex items-center gap-1.5">
                          <a
                            href={`https://wa.me/?text=${encodeURIComponent(captionWhatsApp)}`}
                            target="_blank" rel="noopener noreferrer"
                            title="Abrir WhatsApp y elegir a quién enviarlo (persona o grupo)"
                            className="flex items-center gap-1 h-6 px-2 rounded-md text-[10px] font-semibold text-white transition-opacity hover:opacity-90"
                            style={{ background: '#16a34a' }}
                          >
                            <MessageCircle className="w-3 h-3" />
                            WhatsApp
                          </a>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(captionWhatsApp)
                                toast.success('Caption copiado al portapapeles 📋')
                              } catch {
                                toast.error('No se pudo copiar — copiá manualmente')
                              }
                            }}
                            title="Copiar el caption para pegarlo en el grupo de WhatsApp"
                            className="flex items-center gap-1 h-6 px-2 rounded-md text-[10px] font-medium border border-input bg-background hover:bg-muted transition-colors"
                          >
                            <CopyIcon className="w-3 h-3" />
                            Copiar
                          </button>
                        </div>
                      </div>
                      <pre className="px-3 py-2 text-[11px] leading-relaxed whitespace-pre-wrap break-words font-mono text-foreground/90 m-0">{captionWhatsApp}</pre>
                    </div>
                  )}
                </div>
              </div>
            </aside>
            {/* Contenido del Card del Copy — todo lo que estaba antes */}
            <div className="p-0 flex flex-col flex-1 min-w-0">
            {/* Header de sección "1. COPY" + botón copiar al portapapeles.
                Pedro publica manualmente y quiere copiar con 1 click el
                texto del copy para pegarlo en Instagram/Facebook. */}
            <div className="px-4 pt-3 pb-2 border-b flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#ba41f7]" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  1. Copy
                </span>
              </div>
              <div className="flex items-center gap-2">
                {/* Prompt de la marca (contexto + reglas + ejemplos). Pedro lo
                    edita acá; se usa para generar el copy. */}
                <button
                  type="button"
                  onClick={() => { setPromptValue(promptMarca); setPromptOpen(true) }}
                  title="Editar el prompt de la marca (contexto, reglas y ejemplos para generar copys)"
                  className="flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[10px] font-medium border border-input bg-background hover:bg-muted transition-colors"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  Prompt
                </button>
                {/* Generar copy con IA (OpenAI) usando el prompt de la marca.
                    Menú con modos: en base al guion / en base a un audio. */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setGenMenuOpen((v) => !v)}
                    disabled={isGenerando}
                    title="Genera 3 copys con OpenAI usando el prompt de la marca"
                    className="flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[10px] font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
                    style={{ background: 'linear-gradient(135deg, #ba41f7, #7c3aed)' }}
                  >
                    <Sparkles className={`w-3 h-3 ${isGenerando ? 'animate-pulse' : ''}`} />
                    {isGenerando ? 'Generando…' : 'Generar con IA'}
                    <ChevronDown className="w-3 h-3" />
                  </button>
                  {genMenuOpen && (
                    <>
                      <button type="button" aria-hidden className="fixed inset-0 z-20 cursor-default" onClick={() => setGenMenuOpen(false)} />
                      <div className="absolute right-0 mt-1 z-30 w-60 rounded-lg border bg-background shadow-lg p-1">
                        <button
                          type="button"
                          onClick={() => handleGenerarCopy()}
                          className="w-full text-left px-2.5 py-2 rounded-md hover:bg-muted text-[12px] flex items-center gap-2"
                        >
                          <Film className="w-3.5 h-3.5 text-[#ba41f7] shrink-0" />
                          <span>En base al <b>guion</b> de esta pieza</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => iniciarGrabacion()}
                          className="w-full text-left px-2.5 py-2 rounded-md hover:bg-muted text-[12px] flex items-center gap-2"
                        >
                          <Mic className="w-3.5 h-3.5 text-[#ba41f7] shrink-0" />
                          <span>Grabar un <b>audio</b> 🎤</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (!form.copy) return
                    try {
                      await navigator.clipboard.writeText(form.copy)
                      toast.success('Copy copiado al portapapeles 📋')
                    } catch {
                      toast.error('No se pudo copiar — copiá manualmente')
                    }
                  }}
                  disabled={!form.copy}
                  title="Copiar copy al portapapeles"
                  className="flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[10px] font-medium border border-input bg-background hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <CopyIcon className="w-3 h-3" />
                  Copiar
                </button>
              </div>
            </div>
            {/* Panel de copys generados por IA (Claude). Aparece al tocar
                "Generar con IA"; Pedro elige una opción y se carga en el
                textarea (sin guardar todavía). */}
            {(isGenerando || iaOpciones) && (
              <div className="mx-3 mt-3 rounded-lg border border-[#ba41f7]/30 bg-[#ba41f7]/[0.04]">
                <div className="flex items-center justify-between px-3 py-2 border-b border-[#ba41f7]/20">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#7c3aed]">
                    <Sparkles className={`w-3.5 h-3.5 ${isGenerando ? 'animate-pulse' : ''}`} />
                    {isGenerando ? 'OpenAI está escribiendo copys…' : 'Elige una opción'}
                  </div>
                  {iaOpciones && !isGenerando && (
                    <button
                      type="button"
                      onClick={() => setIaOpciones(null)}
                      className="text-muted-foreground hover:text-foreground"
                      title="Cerrar"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {isGenerando ? (
                  <div className="px-3 py-6 text-center text-xs text-muted-foreground">
                    Analizando el guion y la voz de la marca… toma unos segundos.
                  </div>
                ) : (
                  <div className="p-3 space-y-2">
                    {iaOpciones!.map((op, i) => (
                      <div key={i} className="rounded-md border bg-background p-2.5">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#7c3aed]">
                            Opción {i + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => usarOpcionCopy(op)}
                            className="flex items-center gap-1 h-6 px-2 rounded text-[10px] font-semibold text-white"
                            style={{ background: '#ba41f7' }}
                          >
                            <Check className="w-3 h-3" /> Usar este
                          </button>
                        </div>
                        <p className="text-xs whitespace-pre-wrap text-foreground/90 max-h-40 overflow-y-auto">{op}</p>
                      </div>
                    ))}
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => handleGenerarCopy()}
                        disabled={isGenerando}
                        className="text-[10px] text-[#7c3aed] hover:underline disabled:opacity-50"
                      >
                        ↻ Regenerar opciones
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
            {/* Copy textarea — altura modesta porque copy suele ser corto.
                Crece hasta ~280px con su propio contenido, no se estira
                al alto del preview (eso causaba hueco gigante). */}
            <div className="px-3 pt-3 flex flex-col">
              <textarea
                ref={copyTextareaRef}
                value={form.copy}
                onChange={(e) => {
                  setForm((s) => ({ ...s, copy: e.target.value }))
                  autoResizeTextarea()
                }}
                placeholder="Escribí el copy de la publicación aquí…"
                maxLength={COPY_MAX}
                style={{ minHeight: '110px', maxHeight: '280px' }}
                className="w-full p-3 rounded-md border-0 bg-background text-sm focus:outline-none resize-none overflow-y-auto"
              />
              <div className="flex items-center justify-between text-xs text-muted-foreground px-2 py-2 border-t mt-2">
                <div className="flex items-center gap-3">
                  <span className={hashtagCount > 30 ? 'text-orange-600 font-medium' : ''}>{hashtagCount} / 30 #</span>
                  <span className={form.copy.length > COPY_MAX * 0.9 ? 'text-orange-600 font-medium' : ''}>{form.copy.length} / {COPY_MAX}</span>
                </div>
                <span className="text-[10px]">Preview: {PLATAFORMAS.find((p) => p.key === previewPlatform)?.label}</span>
              </div>
            </div>

            {/* TOOLBAR con popovers expandibles.
                IMPORTANTE: NO usar overflow-x-auto aquí. Los browsers
                convierten overflow-y: visible → auto cuando el otro eje
                tiene auto, y eso recorta los popovers que salen hacia
                arriba (Pedro hizo clic en "Tipo" y no veía el popover).
                Con min-w-[68px] × 6 + gap-2 los iconos caben en ~440px,
                en desktop normal no hace falta scroll. Si en mobile no
                caben, flex-wrap los pasa a 2 filas (mejor que clipear). */}
            <div ref={toolbarRef} className="border-t bg-muted/20 px-3 py-2 relative">
              <div className="flex items-end justify-start gap-1 flex-wrap">
                {/* Tipo de contenido */}
                <ToolbarBtnPopover
                  icon={<Film className="w-5 h-5" />}
                  label="Tipo"
                  title="Tipo de contenido"
                  active={openPopover === 'tipo'}
                  onClick={() => setOpenPopover(openPopover === 'tipo' ? null : 'tipo')}
                  badge={form.tipo_contenido[0]}
                >
                  <div className="font-semibold text-xs mb-2 text-muted-foreground">Tipo de contenido</div>
                  {/* Antes flex-wrap con max-w 280px provocaba que
                      "REEL FRASE" y "VIDEO REEL TIKTOK" se cortaran en
                      varias líneas dentro del chip. Ahora: lista vertical
                      con whitespace-nowrap así cada chip queda en 1 línea. */}
                  <div className="flex flex-col gap-1.5 w-[200px]">
                    {TIPO_OPTS.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => toggleArrayItem('tipo_contenido', t)}
                        className={`text-xs px-3 py-1.5 rounded-full border transition-colors whitespace-nowrap text-center ${
                          form.tipo_contenido.includes(t)
                            ? 'bg-secondary text-secondary-foreground border-secondary'
                            : 'bg-background hover:bg-muted border-border'
                        }`}
                      >{t}</button>
                    ))}
                  </div>
                </ToolbarBtnPopover>

                {/* Objetivos */}
                <ToolbarBtnPopover
                  icon={<Target className="w-5 h-5" />}
                  label="Objetivo"
                  title="Objetivos de la publicación"
                  active={openPopover === 'objetivos'}
                  onClick={() => setOpenPopover(openPopover === 'objetivos' ? null : 'objetivos')}
                  badge={form.objetivos[0]}
                >
                  <div className="font-semibold text-xs mb-2 text-muted-foreground">Objetivos</div>
                  <div className="flex flex-wrap gap-1.5 max-w-[260px]">
                    {OBJETIVO_OPTS.map((o) => (
                      <button
                        key={o}
                        type="button"
                        onClick={() => toggleArrayItem('objetivos', o)}
                        className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                          form.objetivos.includes(o)
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-background hover:bg-muted border-border'
                        }`}
                      >{o}</button>
                    ))}
                  </div>
                </ToolbarBtnPopover>

                {/* Portada (imagen) */}
                <ToolbarBtnPopover
                  icon={<ImageIcon className="w-5 h-5" />}
                  label="Portada"
                  title="Portada cruda y editada"
                  active={openPopover === 'portada'}
                  onClick={() => setOpenPopover(openPopover === 'portada' ? null : 'portada')}
                  badge={form.portada_editada_url ? '✓' : form.portada_cruda_url ? '~' : undefined}
                >
                  <div className="space-y-2 w-[min(280px,90vw)]">
                    <div className="font-semibold text-xs text-muted-foreground">Portada</div>
                    <div className="block text-xs">
                      <span className="text-muted-foreground flex items-center gap-1.5"><ImageIcon className="w-3 h-3" /> Cruda (sin editar)</span>
                      <div className="mt-1">
                        <LinkInput
                          value={form.portada_cruda_url}
                          onChange={(v) => setForm((s) => ({ ...s, portada_cruda_url: v }))}
                          placeholder="https://drive.google.com/…"
                        />
                        {form.portada_cruda_url && <div className="mt-1"><DescargarPortada id={initial.id} titulo={initial.nombre} url={form.portada_cruda_url} tipo="cruda" /></div>}
                      </div>
                    </div>
                    <div className="block text-xs">
                      <span className="text-muted-foreground flex items-center gap-1.5"><Palette className="w-3 h-3" /> Editada (final)</span>
                      <div className="mt-1">
                        <LinkInput
                          value={form.portada_editada_url}
                          onChange={(v) => setForm((s) => ({ ...s, portada_editada_url: v }))}
                          placeholder="https://drive.google.com/…"
                        />
                        {form.portada_editada_url && <div className="mt-1"><DescargarPortada id={initial.id} titulo={initial.nombre} url={form.portada_editada_url} tipo="editada" /></div>}
                      </div>
                    </div>
                  </div>
                </ToolbarBtnPopover>

                {/* Música */}
                <ToolbarBtnPopover
                  icon={<Music2 className="w-5 h-5" />}
                  label="Música"
                  title="Enlace de música"
                  active={openPopover === 'musica'}
                  onClick={() => setOpenPopover(openPopover === 'musica' ? null : 'musica')}
                  badge={form.enlace_musica ? '✓' : undefined}
                >
                  <div className="space-y-2 w-[min(280px,90vw)]">
                    <div className="font-semibold text-xs text-muted-foreground">Música</div>
                    <LinkInput
                      value={form.enlace_musica}
                      onChange={(v) => setForm((s) => ({ ...s, enlace_musica: v }))}
                      placeholder="https://vt.tiktok.com/… o Spotify"
                    />
                  </div>
                </ToolbarBtnPopover>

                {/* Videos editados — 2 versiones (sin música + con música).
                    El editor pega ambos URLs Drive acá. Pedro descarga
                    desde los botones grandes bajo el preview. */}
                <ToolbarBtnPopover
                  icon={<VideoIcon className="w-5 h-5" />}
                  label="Videos"
                  title="Versiones del video editado (con/sin música)"
                  active={openPopover === 'videos'}
                  onClick={() => setOpenPopover(openPopover === 'videos' ? null : 'videos')}
                  badge={
                    form.video_sin_musica_url && form.video_con_musica_url ? '2'
                    : form.video_sin_musica_url || form.video_con_musica_url ? '1'
                    : undefined
                  }
                >
                  <div className="space-y-3 w-[min(320px,90vw)]">
                    <div className="font-semibold text-xs text-muted-foreground">Videos editados (Drive)</div>
                    <div className="block text-xs">
                      <span className="text-muted-foreground flex items-center gap-1.5">
                        <VideoIcon className="w-3 h-3" /> Sin música
                      </span>
                      <div className="mt-1">
                        <LinkInput
                          value={form.video_sin_musica_url}
                          onChange={(v) => setForm((s) => ({ ...s, video_sin_musica_url: v }))}
                          placeholder="https://drive.google.com/file/d/…"
                        />
                      </div>
                    </div>
                    <div className="block text-xs">
                      <span className="text-muted-foreground flex items-center gap-1.5">
                        <Music2 className="w-3 h-3" /> Con música
                      </span>
                      <div className="mt-1">
                        <LinkInput
                          value={form.video_con_musica_url}
                          onChange={(v) => setForm((s) => ({ ...s, video_con_musica_url: v }))}
                          placeholder="https://drive.google.com/file/d/…"
                        />
                      </div>
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      Los botones de descarga aparecen debajo del preview cuando hay URL.
                    </p>
                  </div>
                </ToolbarBtnPopover>

                {/* Tomas */}
                <ToolbarBtnPopover
                  icon={<FolderOpen className="w-5 h-5" />}
                  label="Tomas"
                  title="Enlace de tomas (Drive)"
                  active={openPopover === 'tomas'}
                  onClick={() => setOpenPopover(openPopover === 'tomas' ? null : 'tomas')}
                  badge={form.enlace_tomas ? '✓' : undefined}
                >
                  <div className="space-y-2 w-[min(280px,90vw)]">
                    <div className="font-semibold text-xs text-muted-foreground">Carpeta de tomas</div>
                    <LinkInput
                      value={form.enlace_tomas}
                      onChange={(v) => setForm((s) => ({ ...s, enlace_tomas: v }))}
                      placeholder="https://drive.google.com/drive/folders/…"
                    />
                    <p className="text-[10px] text-muted-foreground">
                      Si compartís el folder como público, vas a ver las tomas en el preview →
                    </p>
                    {form.enlace_tomas && (
                      <a href={form.enlace_tomas} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-600 hover:underline">
                        ↗ Abrir carpeta
                      </a>
                    )}
                  </div>
                </ToolbarBtnPopover>

                {/* Diseño — enlace del diseño TERMINADO que sube Ailyn (Drive),
                    igual que Portada/Tomas (Pedro 19-jun-2026). Badge ✓ cuando
                    ya hay enlace = "diseño listo". */}
                <ToolbarBtnPopover
                  icon={<Palette className="w-5 h-5" />}
                  label="Diseño"
                  title="Enlace del diseño terminado"
                  active={openPopover === 'diseno'}
                  onClick={() => setOpenPopover(openPopover === 'diseno' ? null : 'diseno')}
                  badge={form.drive_resultado_url ? '✓' : undefined}
                >
                  <div className="space-y-2 w-[min(280px,90vw)]">
                    <div className="font-semibold text-xs text-muted-foreground">Diseño terminado</div>
                    <LinkInput
                      value={form.drive_resultado_url}
                      onChange={(v) => setForm((s) => ({ ...s, drive_resultado_url: v }))}
                      placeholder="https://drive.google.com/… o Canva"
                    />
                    <p className="text-[10px] text-muted-foreground">
                      Ailyn pega acá el enlace del diseño ya listo.
                    </p>
                    {form.drive_resultado_url && (
                      <a href={form.drive_resultado_url} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-600 hover:underline">
                        ↗ Abrir diseño
                      </a>
                    )}
                  </div>
                </ToolbarBtnPopover>

                {/* Removidos por pedido de Pedro (2026-06-05):
                    Hashtag, Enlace, Emoji, IA — no se usan en el flujo
                    operativo y agregan ruido al toolbar. */}
              </div>
            </div>

            {/* GUION TÉCNICO inline — debajo del toolbar, dentro del Card
                del copy. Pedro pidió tenerlo acá en vez de en una card
                separada al final. Textarea libre que acepta cualquier
                contenido pegado (incluido tablas de Word con tabs y
                newlines preservados). Auto-save al onBlur del form. */}
            <div className="border-t bg-background">
              <div className="px-4 py-2 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Film className="w-3.5 h-3.5 text-[#ba41f7]" />
                  <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                    Guion técnico
                  </span>
                  {form.guion && (
                    <span className="text-[10px] text-muted-foreground/60">
                      · {form.guion.split('\n').length} líneas
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setGuionModalOpen(true)}
                  className="text-[10px] text-[#ba41f7] hover:underline flex items-center gap-1 font-medium"
                  title="Abrir guion completo en popup"
                >
                  <Maximize2 className="w-3 h-3" />
                  Ver guion completo
                </button>
              </div>
              <textarea
                value={form.guion ?? ''}
                onChange={(e) => setForm((s) => ({ ...s, guion: e.target.value }))}
                onPaste={(e) => {
                  const html = e.clipboardData.getData('text/html')
                  const pipes = html ? htmlTableToPipes(html) : null
                  if (!pipes) return // paste normal (texto plano / tabs)
                  e.preventDefault()
                  const ta = e.currentTarget
                  const cur = form.guion ?? ''
                  const start = ta.selectionStart ?? cur.length
                  const end = ta.selectionEnd ?? cur.length
                  setForm((s) => ({ ...s, guion: cur.slice(0, start) + pipes + cur.slice(end) }))
                }}
                placeholder="Pega el guion técnico aquí. Acepta tablas de Word, Google Docs/Drive, Notion, o texto plano."
                rows={4}
                /* Textarea inline siempre 4 filas. La vista "completa"
                   ahora abre en modal (ver GuionModal abajo) en lugar
                   de expandir aquí, así no empuja el resto de la
                   página hacia abajo. */
                className="w-full px-4 pt-1 pb-3 text-[12px] font-mono leading-snug bg-background border-0 focus:outline-none focus:ring-0 resize-y placeholder:text-muted-foreground/40 placeholder:font-sans transition-all"
                spellCheck={false}
              />
            </div>

            {/* FRASE — el texto que aparece EN PANTALLA del video (TikTok),
                debajo del guion. Aparece como "Paso 6: Frase de video" en
                /publicaciones/publicar-hoy SOLO si tiene contenido. */}
            <div className="border-t bg-background">
              <div className="px-4 py-2 flex items-center gap-2 flex-wrap">
                <TypeIcon className="w-3.5 h-3.5 text-[#ba41f7]" />
                <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Frase</span>
                <span className="text-[10px] text-muted-foreground/60 normal-case">· la que va en pantalla del video (opcional)</span>
              </div>
              <textarea
                value={form.frase ?? ''}
                onChange={(e) => setForm((s) => ({ ...s, frase: e.target.value }))}
                placeholder="Ej. ¿Mi hijo también podría tener TEA o TDAH? — la frase que aparece sobre el video. Si no tiene, déjalo vacío."
                rows={2}
                className="w-full px-4 pt-1 pb-3 text-[13px] leading-snug bg-background border-0 focus:outline-none focus:ring-0 resize-y placeholder:text-muted-foreground/40"
                spellCheck={false}
              />
            </div>

            {/* ESPACIO DEL EDITOR — debajo del guion y la frase, mismo estilo
                (Pedro 09-oct-2026: el bloque grande arriba desordenaba la vista). */}
            <div className="border-t bg-background">
              <div className="px-4 py-2 flex items-center gap-2 flex-wrap">
                <Scissors className="w-3.5 h-3.5 text-[#ba41f7]" />
                <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Indicaciones para edición</span>
                <span className="text-[10px] text-muted-foreground/60 normal-case">· para el editor</span>
                {form.enlace_tomas && (
                  <a href={form.enlace_tomas} target="_blank" rel="noopener noreferrer"
                    className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-[#7c3aed] hover:underline">
                    <FolderOpen className="w-3.5 h-3.5" /> Material en Drive
                  </a>
                )}
              </div>
              <textarea
                value={form.indicaciones_edicion ?? ''}
                onChange={(e) => setForm((s) => ({ ...s, indicaciones_edicion: e.target.value }))}
                placeholder="Ritmo, cortes, textos en pantalla, subtítulos, estilo, correcciones…"
                rows={Math.min(8, Math.max(2, (form.indicaciones_edicion ?? '').split('\n').length + 1))}
                className="w-full px-4 pt-1 pb-3 text-[13px] leading-snug bg-background border-0 focus:outline-none focus:ring-0 resize-y placeholder:text-muted-foreground/40"
              />
            </div>

            {/* REFERENCIAS DE VIDEO — links de ejemplo para el editor, uno por
                línea (columna `opcion_2`). Los links se pueden abrir con un clic. */}
            <div id="referencias-editor" className="border-t bg-background">
              <div className="px-4 py-2 flex items-center gap-2 flex-wrap">
                <Film className="w-3.5 h-3.5 text-[#ba41f7]" />
                <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Referencias de video</span>
                <span className="text-[10px] text-muted-foreground/60 normal-case">· un link por línea</span>
              </div>
              {(() => {
                const links = (form.opcion_2 ?? '').split(/\s+/).filter((l) => /^https?:\/\//i.test(l))
                return links.length > 0 && (
                  <div className="px-4 pb-1.5 flex flex-wrap gap-1.5">
                    {links.map((l, i) => {
                      let host = l
                      try { host = new URL(l).hostname.replace(/^www\./, '') } catch {}
                      return (
                        <a key={l + i} href={l} target="_blank" rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 max-w-full rounded-full border border-purple-200 bg-purple-50 px-2.5 py-0.5 text-[11px] font-medium text-[#7c3aed] hover:bg-purple-100 transition-colors">
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">Ref {i + 1} · {host}</span>
                        </a>
                      )
                    })}
                  </div>
                )
              })()}
              <textarea
                value={form.opcion_2 ?? ''}
                onChange={(e) => setForm((s) => ({ ...s, opcion_2: e.target.value }))}
                placeholder="Pega links de referencia (TikTok, Drive, YouTube…), uno por línea."
                rows={Math.min(6, Math.max(2, (form.opcion_2 ?? '').split('\n').length + 1))}
                className="w-full px-4 pt-1 pb-3 text-[13px] leading-snug bg-background border-0 focus:outline-none focus:ring-0 resize-y placeholder:text-muted-foreground/40"
                spellCheck={false}
              />
            </div>
            </div>{/* Fin contenido del Card del copy (sidebar workflow al lado) */}
          </div>{/* Fin flex wrapper Card del copy */}
        </Card>

        {/* INDICACIONES DE PUBLICACIÓN — Lorena escribe acá las notas/
            recomendaciones para quien publica (Ruth). Aparecen como "Paso 5"
            en /publicaciones/publicar-hoy. Se guarda en la columna `notas`
            (estaba libre). Pedro 15-jun-2026. */}
        <Card>
          <CardContent className="p-0">
            <div className="flex items-center gap-2 px-4 py-3 border-b">
              <StickyNote className="w-4 h-4 text-[#16a34a]" />
              <div>
                <h3 className="text-sm font-semibold uppercase tracking-wide">Indicaciones de publicación</h3>
                <p className="text-[10px] text-muted-foreground">
                  Notas para quien publica (Ruth): horario sugerido, primer comentario, cuidados, etc.
                </p>
              </div>
            </div>
            <textarea
              value={form.notas ?? ''}
              onChange={(e) => setForm((s) => ({ ...s, notas: e.target.value }))}
              placeholder="Ej: Publicar a las 7 pm. Fijar el primer comentario con los hashtags. Etiquetar a @cliente en la story…"
              rows={4}
              className="w-full px-4 py-3 text-[13px] leading-relaxed bg-background border-0 focus:outline-none focus:ring-0 resize-y placeholder:text-muted-foreground/40"
            />
          </CardContent>
        </Card>

        {/* PROPIEDADES movido al sidebar lateral izquierdo del Card del
            copy (junto con el Workflow). Pedro pidió tener Estado/Editor/
            Publicación/Edición/Sub-estado siempre visible al costado del
            editor de copy, sin scrollear. */}

        {/* PROGRESO WORKFLOW: el bloque grande se movió al sidebar lateral
            izquierdo del Card del COPY (más arriba en este mismo archivo).
            Pedro pidió tenerlo al costado del editor de copy en vez de
            apilado abajo, así puede ver el avance del workflow mientras
            edita el texto del post. */}

        {/* Removidos por pedido de Pedro (2026-06-05):
            "Versión 2 (video alt.)" y "Notas internas". La versión 2 se
            superpone con el panel "Videos editados (Drive)" del header
            del copy (que ya tiene Sin/Con música). Las notas internas
            no se usan en el flujo. Los campos form.opcion_2 y form.notas
            se preservan en BD por si los reactivamos. */}
        </div>
        {/* Fin columna izquierda */}

        {/* COLUMNA DERECHA — Preview sticky. Solo el preview, lo demás
            quedó apilado en la columna izquierda según pedido de Pedro. */}
        {/* Preview — en mobile lo limitamos a un ancho tipo teléfono y centrado
            (un 9/16 a pantalla completa se veía gigante). Desktop: sticky 340px. */}
        <div className="w-full max-w-[300px] mx-auto lg:max-w-none lg:mx-0 lg:sticky lg:top-4 lg:self-start space-y-3">
          <Card className="overflow-hidden">
            <CardContent className="p-0">
              <div className="flex items-center gap-2 px-3 py-2 border-b bg-background">
                {marca ? (
                  <MarcaLogo slug={marca.slug} nombre={marca.nombre} emoji={marca.emoji_marca} size={32} className="!rounded-full" />
                ) : (
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold"
                    style={{ backgroundColor: '#283B6F20', color: '#283B6F' }}
                  >📊</div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold truncate">{brandHandle}</div>
                  <div className="text-[10px] text-muted-foreground">
                    {form.fecha_publicacion
                      ? new Date(form.fecha_publicacion + 'T12:00:00').toLocaleDateString('es-PE', { day: 'numeric', month: 'short' })
                      : 'Sin fecha'}
                    {' · '}{PLATAFORMAS.find((p) => p.key === previewPlatform)?.label}
                  </div>
                </div>
                <Badge variant="outline" className="text-[9px]">
                  {haySlides ? `🎠 Carrusel · ${slidesPub.length} slides`
                    : esCarrusel && carruselFolderId ? '🎠 Carrusel'
                    : previewMode === 'diseno' ? '🎨 Diseño'
                    : previewMode === 'editada' ? '✅ Editada'
                    : previewMode === 'cruda' ? '🖼️ Cruda'
                    : previewMode === 'drive' ? '📁 Tomas'
                    : '➖'}
                </Badge>
              </div>
              {/* Aspect 9:16 (vertical TikTok/Reel 1920×1080 → invertido).
                  Si hay video URL: render iframe de Drive con toggle
                  audio (con música / sin música). Si no, fallback a la
                  portada (editada > cruda > carpeta tomas > placeholder). */}
              {(() => {
                const conMusicaId = extractDriveFileId(form.video_con_musica_url)
                const sinMusicaId = extractDriveFileId(form.video_sin_musica_url)
                const hayVideo = !!(conMusicaId || sinMusicaId)
                // Default audio mode: si solo hay sin música, mostrar esa
                const effectiveMode: 'con' | 'sin' =
                  videoAudioMode === 'con' && !conMusicaId ? 'sin'
                  : videoAudioMode === 'sin' && !sinMusicaId ? 'con'
                  : videoAudioMode
                const activeId = effectiveMode === 'con' ? conMusicaId : sinMusicaId

                return (
                  <div className={`${haySlides ? 'aspect-[4/5]' : 'aspect-[9/16]'} bg-black flex items-center justify-center relative`}>
                    {haySlides ? (
                      <div className="w-full h-full relative flex items-center justify-center">
                        {slidesPub[slideSel]?.link ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img key={slideSel} src={slidesPub[slideSel].src} alt={`Slide ${slideSel + 1}`} className="w-full h-full object-contain" />
                        ) : (
                          <div className="text-white/60 text-xs text-center px-4">Falta el diseño del slide {slideSel + 1}</div>
                        )}
                        <div className="absolute top-2 left-2 text-[13px] font-bold bg-black/65 text-white px-2.5 py-1 rounded-full backdrop-blur-sm">
                          Slide {slideSel + 1} de {slidesPub.length}
                        </div>
                        {slidesPub.length > 1 && (
                          <>
                            <button type="button" aria-label="Slide anterior"
                              onClick={() => setSlideSel((i) => (i - 1 + slidesPub.length) % slidesPub.length)}
                              className="absolute left-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center backdrop-blur-sm transition-colors">
                              <ChevronLeft className="w-5 h-5" />
                            </button>
                            <button type="button" aria-label="Slide siguiente"
                              onClick={() => setSlideSel((i) => (i + 1) % slidesPub.length)}
                              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center backdrop-blur-sm transition-colors">
                              <ChevronRight className="w-5 h-5" />
                            </button>
                          </>
                        )}
                      </div>
                    ) : esCarrusel && carruselFolderId ? (
                      <div className="w-full h-full relative flex items-center justify-center">
                        {carruselEstado === 'cargando' && (
                          <div className="text-white/60 text-xs">Cargando imágenes…</div>
                        )}
                        {carruselEstado === 'sin_token' && (
                          <div className="text-white/70 text-[11px] text-center px-4 leading-relaxed">
                            Conecta Google Drive para ver el carrusel.
                            <div className="text-white/40 text-[10px] mt-1">Reconecta Google (con permiso de Drive).</div>
                          </div>
                        )}
                        {carruselEstado === 'vacio' && (
                          <div className="text-white/60 text-xs text-center px-4">La carpeta no tiene imágenes.</div>
                        )}
                        {carruselEstado === 'error' && (
                          <div className="text-white/60 text-xs text-center px-4">No se pudieron cargar las imágenes.</div>
                        )}
                        {carruselEstado === 'listo' && carruselImgs && carruselImgs[carruselIdx] && (
                          <>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              key={carruselImgs[carruselIdx].id}
                              src={`https://drive.google.com/thumbnail?id=${carruselImgs[carruselIdx].id}&sz=w1000`}
                              alt={carruselImgs[carruselIdx].name}
                              className="w-full h-full object-contain"
                            />
                            {carruselImgs.length > 1 && (
                              <>
                                <button type="button" aria-label="Imagen anterior"
                                  onClick={() => setCarruselIdx((i) => (i - 1 + carruselImgs.length) % carruselImgs.length)}
                                  className="absolute left-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center backdrop-blur-sm transition-colors">
                                  <ChevronLeft className="w-5 h-5" />
                                </button>
                                <button type="button" aria-label="Imagen siguiente"
                                  onClick={() => setCarruselIdx((i) => (i + 1) % carruselImgs.length)}
                                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center backdrop-blur-sm transition-colors">
                                  <ChevronRight className="w-5 h-5" />
                                </button>
                                <div className="absolute top-2 right-2 text-[10px] font-semibold bg-black/60 text-white px-2 py-0.5 rounded-full">
                                  {carruselIdx + 1}/{carruselImgs.length}
                                </div>
                                <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1">
                                  {carruselImgs.map((_, i) => (
                                    <button key={i} type="button" aria-label={`Imagen ${i + 1}`}
                                      onClick={() => setCarruselIdx(i)}
                                      className={`w-1.5 h-1.5 rounded-full transition-colors ${i === carruselIdx ? 'bg-white' : 'bg-white/40 hover:bg-white/70'}`} />
                                  ))}
                                </div>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    ) : hayVideo && activeId ? (
                      <>
                        <iframe
                          key={activeId} // forzar reload al cambiar audio mode
                          src={`https://drive.google.com/file/d/${activeId}/preview`}
                          className="w-full h-full"
                          allow="autoplay"
                          allowFullScreen
                          title={effectiveMode === 'con' ? 'Video con música' : 'Video sin música'}
                        />
                        {/* Toggle audio overlay — solo si HAY ambos URLs */}
                        {conMusicaId && sinMusicaId && (
                          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1 p-1 rounded-full bg-black/70 backdrop-blur-sm">
                            <button
                              type="button"
                              onClick={() => setVideoAudioMode('sin')}
                              title="Sin música (track limpio)"
                              className={`flex items-center justify-center w-9 h-9 rounded-full transition-all ${
                                effectiveMode === 'sin'
                                  ? 'bg-white text-black shadow-md'
                                  : 'text-white/70 hover:text-white hover:bg-white/10'
                              }`}
                            >
                              <VolumeX className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setVideoAudioMode('con')}
                              title="Con música (video final)"
                              className={`flex items-center justify-center w-9 h-9 rounded-full transition-all ${
                                effectiveMode === 'con'
                                  ? 'bg-[#ba41f7] text-white shadow-md'
                                  : 'text-white/70 hover:text-white hover:bg-white/10'
                              }`}
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </>
                    ) : previewMode === 'diseno' || previewMode === 'editada' || previewMode === 'cruda' ? (
                      <PreviewImagen
                        url={previewMode === 'diseno' ? form.drive_resultado_url : previewMode === 'editada' ? form.portada_editada_url : form.portada_cruda_url}
                      />
                    ) : previewMode === 'drive' && driveFolderId ? (
                      <iframe
                        src={`https://drive.google.com/embeddedfolderview?id=${driveFolderId}#grid`}
                        className="w-full h-full bg-white"
                        title="Carpeta de tomas en Drive"
                      />
                    ) : (
                      <div className="text-white/60 text-sm text-center px-4">
                        Sin video ni portada
                        <div className="text-[10px] mt-1 text-white/40">
                          Pegá URL en Videos, Portada o Tomas
                        </div>
                      </div>
                    )}
                  </div>
                )
              })()}
              {/* Removido por pedido de Pedro (2026-06-05):
                  vista previa del copy con @brandHandle (estilo
                  Instagram caption). Pedro la ve redundante con el
                  Card del copy editable a la izquierda — solo necesita
                  el video preview, no el mock del caption. */}
            </CardContent>
          </Card>
          {haySlides && (
            <div className="rounded-[16px] border border-slate-200/80 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-[12px] font-bold uppercase tracking-[0.08em] text-slate-500">Orden de publicación</span>
                <span className="text-[11.5px] text-slate-400">Súbelos en este orden</span>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {slidesPub.map((sl, i) => (
                  <button key={i} type="button" onClick={() => setSlideSel(i)} title={`Slide ${sl.n}`}
                    className={`relative aspect-[4/5] rounded-[10px] overflow-hidden border-2 transition-all ${i === slideSel ? 'border-[#7170ff] shadow-[0_4px_12px_-4px_rgba(113,112,255,0.6)]' : 'border-transparent hover:border-slate-300'} bg-slate-100`}>
                    {sl.link
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={sl.id ? `https://drive.google.com/thumbnail?id=${sl.id}&sz=w300` : sl.src} alt="" className="w-full h-full object-cover" />
                      : <span className="absolute inset-0 flex items-center justify-center text-[10px] text-slate-400">falta</span>}
                    <span className={`absolute bottom-1 left-1 min-w-[22px] h-[22px] px-1 rounded-full text-[12px] font-bold flex items-center justify-center ${i === slideSel ? 'bg-[#7170ff] text-white' : 'bg-white/95 text-slate-800 shadow-sm'}`}>{sl.n}</span>
                  </button>
                ))}
              </div>
              {slidesPub[slideSel]?.link && (
                <a href={slidesPub[slideSel].link} target="_blank" rel="noopener noreferrer" className="mt-2.5 block text-center text-xs font-semibold text-[#6d5dfc] hover:underline">
                  ↗ Abrir slide {slideSel + 1} en Drive
                </a>
              )}
            </div>
          )}
          {!haySlides && esCarrusel && carruselFolderId && (form.drive_resultado_url || form.enlace_tomas) && (
            <a href={form.drive_resultado_url || form.enlace_tomas} target="_blank" rel="noopener noreferrer" className="block text-center text-xs text-blue-600 hover:underline">
              ↗ Abrir carpeta del carrusel en Drive
            </a>
          )}
          {form.enlace_tomas && (
            <a href={form.enlace_tomas} target="_blank" rel="noopener noreferrer" className="block text-center text-xs text-blue-600 hover:underline">
              ↗ Abrir material para editar en Drive
            </a>
          )}

          {/* Removido por pedido de Pedro (2026-06-05):
              "Descargar video" con cards Sin/Con música. Era duplicado
              porque el popover "Videos" del toolbar ya tiene los enlaces
              con el componente LinkInput (copiar/abrir/editar). */}
        </div>
      </div>
      {/* Fin SPLIT */}

      {/* META footer */}
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <div>
          Creada {new Date(initial.created_at).toLocaleString('es-PE')}
          {' · '}
          Editada {new Date(initial.updated_at).toLocaleString('es-PE')}
        </div>
        {initial.notion_url && (
          <a href={initial.notion_url} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
            ↗ Notion (ref)
          </a>
        )}
      </div>

      {/* STICKY save bar
          "Volver" regresa A DONDE ESTABAS (editor, diseño, calendario…) usando
          el historial del navegador, salvo que haya un ?volver= explícito. */}
      <div className="fixed bottom-0 left-0 right-0 px-3 sm:px-6 py-2.5 sm:py-3 bg-background/95 backdrop-blur border-t flex items-center justify-end gap-2 z-30">
        <Button
          variant="outline"
          onClick={handleEditarHoy}
          disabled={isMarcandoHoy}
          className="mr-auto gap-1.5 px-2.5 sm:px-4"
          title='Marca este video para editar HOY — aparece en el editor bajo "Mi trabajo para hoy", sin ir al módulo editor'
        >
          <Scissors className="w-4 h-4 shrink-0" />
          {/* En mobile solo el ícono (la tijera) para no saturar la barra. */}
          <span className="hidden sm:inline">{isMarcandoHoy ? 'Enviando…' : 'Enviar a editar hoy'}</span>
        </Button>
        <Button variant="ghost" onClick={handleVolver} className="px-2.5 sm:px-4">
          ← Volver
        </Button>
        <span className="hidden sm:inline-flex items-center gap-1.5 text-[12px] text-muted-foreground shrink-0" aria-live="polite">
          {autoEstado === 'guardando' || autoEstado === 'pendiente' ? <>Guardando…</>
            : autoEstado === 'guardado' ? <><span style={{ color: '#16a34a' }}>✓</span> Guardado</>
            : autoEstado === 'error' ? <span style={{ color: '#dc2626' }}>No se guardó</span> : null}
        </span>
        <Button onClick={handleSave} disabled={isPending} className="shrink-0">
          {isPending ? 'Guardando…' : <>💾 Guardar<span className="hidden sm:inline">&nbsp;cambios</span></>}
        </Button>
      </div>

      {/* MODAL GUION COMPLETO
          Se abre con el botón "Ver guion completo" del Card del copy.
          Patrón: backdrop + card centrada. El textarea adentro edita
          el MISMO form.guion que el textarea inline (no hay copia de
          estado), así cualquier cambio se persiste al cerrar y se
          refleja en el textarea pequeño. */}
      {guionModalOpen && (
        <GuionModal
          value={form.guion ?? ''}
          onChange={(v) => setForm((s) => ({ ...s, guion: v }))}
          onClose={() => setGuionModalOpen(false)}
        />
      )}

      {/* MODAL PROMPT DE MARCA — Pedro edita el contexto/reglas/ejemplos que usa
          la IA para generar el copy de ESTA marca. Se guarda por marca. */}
      {promptOpen && (
        <div
          onClick={() => setPromptOpen(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-background rounded-2xl shadow-2xl w-full max-w-3xl h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between gap-3 px-5 py-3 border-b">
              <div className="flex items-center gap-2 min-w-0">
                <SlidersHorizontal className="w-4 h-4 text-[#ba41f7] shrink-0" />
                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground truncate">
                  Prompt de {marca?.nombre ?? 'la marca'}
                </span>
              </div>
              <button type="button" onClick={() => setPromptOpen(false)} aria-label="Cerrar"
                className="w-8 h-8 rounded-lg hover:bg-muted flex items-center justify-center text-muted-foreground">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="px-5 pt-3 text-[11px] text-muted-foreground">
              Contexto, reglas y ejemplos que la IA usa para escribir el copy de esta marca.
              Edita lo que necesites (precios, teléfono, ejemplos…) y guarda. Aplica a TODAS
              las publicaciones de la marca.
            </p>
            <textarea
              value={promptValue}
              onChange={(e) => setPromptValue(e.target.value)}
              placeholder="Pega aquí el contexto de la marca: descripción, tono, datos de contacto, reglas y ejemplos de copy…"
              className="flex-1 w-full px-5 py-4 text-[13px] font-mono leading-relaxed bg-background border-0 focus:outline-none focus:ring-0 resize-none"
              spellCheck={false}
            />
            <div className="px-5 py-3 border-t bg-muted/30 flex items-center justify-between gap-2">
              <span className="text-[11px] text-muted-foreground">{promptValue.length} caracteres</span>
              <div className="flex items-center gap-2">
                <Button variant="ghost" onClick={() => setPromptOpen(false)}>Cancelar</Button>
                <Button onClick={handleSavePrompt} disabled={isSavingPrompt || !marca?.id}>
                  {isSavingPrompt ? 'Guardando…' : '💾 Guardar prompt'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL GRABAR AUDIO — Pedro habla por el micrófono; al detener se
          transcribe (Whisper) y se genera el copy con el contexto de la marca. */}
      {audioModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-background rounded-2xl shadow-2xl w-full max-w-sm p-6 text-center">
            <div className={`mx-auto w-16 h-16 rounded-full flex items-center justify-center mb-3 ${grabando ? 'bg-red-500/15' : 'bg-[#ba41f7]/12'}`}>
              <Mic className={`w-7 h-7 ${grabando ? 'text-red-500 animate-pulse' : 'text-[#ba41f7]'}`} />
            </div>
            <h3 className="text-sm font-semibold">
              {grabando ? '🔴 Grabando… habla ahora' : 'Preparando micrófono…'}
            </h3>
            <p className="text-3xl font-mono mt-1 tabular-nums">
              {`${Math.floor(segGrab / 60)}:${String(segGrab % 60).padStart(2, '0')}`}
            </p>
            <p className="text-[12px] text-muted-foreground mt-2 leading-relaxed">
              Di lo que quieres que comunique el copy. Al terminar, toca <b>“Detener y generar”</b> y la IA escribirá el copy con la voz de la marca.
            </p>
            <div className="flex gap-2 mt-5 justify-center">
              <Button variant="ghost" onClick={cancelarGrabacion}>Cancelar</Button>
              <Button
                onClick={detenerYGenerar}
                disabled={!grabando}
                className="bg-[#ba41f7] hover:bg-[#a020e0] text-white gap-1.5"
              >
                ⏹ Detener y generar
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/* ============================================================
   GuionModal — popup full-size para editar el guion
   ============================================================ */

/**
 * Parsea un guion que viene como tabla (con `|` o `\t` entre columnas)
 * y devuelve headers + rows. Si no parece tabla → null y se muestra
 * el texto plano.
 *
 * Heurística:
 *  - Necesita al menos 2 líneas no vacías.
 *  - Detecta separador dominante: prefiere `|` (lo más común en Notion);
 *    cae a `\t` si pegaron desde Word o Google Docs.
 *  - Todas las filas deben dividirse en >= 2 columnas con ese separador.
 */
function parseGuionAsTable(
  text: string,
): { headers: string[]; rows: string[][]; looseLines: string[] } | null {
  const raw = text.split('\n').map((l) => l.trim()).filter(Boolean)
  if (raw.length < 2) return null

  // Detectar separador dominante mirando TODAS las líneas (no solo la 1ra:
  // a veces la 1ra línea es un título o un enlace de referencia).
  const usePipe = raw.some((l) => l.includes('|'))
  const useTab = !usePipe && raw.some((l) => l.includes('\t'))
  if (!usePipe && !useTab) return null

  const sep = usePipe ? /\s*\|\s*/ : /\t+/
  const sepChar = usePipe ? '|' : '\t'
  // .filter(Boolean) elimina celdas vacías que aparecen si el texto
  // tiene un `|` al inicio o al final ("| a | b |" → ['', 'a', 'b', '']).
  const split = (l: string) => l.split(sep).filter((c) => c.length > 0)

  // TOLERANTE (15-jun-2026, fix Pedro: "poner un enlace de referencia me
  // cambia la tabla a texto"). Las líneas SIN separador (ej. un enlace de
  // referencia, una nota) se guardan aparte como `looseLines` en vez de
  // anular toda la tabla. Mientras haya ≥2 filas de tabla (header + 1),
  // seguimos mostrando la tabla y los enlaces debajo.
  const tableRows: string[][] = []
  const looseLines: string[] = []
  for (const l of raw) {
    if (l.includes(sepChar)) {
      const cells = split(l)
      if (cells.length >= 2) {
        tableRows.push(cells)
        continue
      }
    }
    looseLines.push(l)
  }
  if (tableRows.length < 2) return null

  const [headers, ...body] = tableRows
  return { headers, rows: body, looseLines }
}

/**
 * Convierte una tabla HTML (la que mandan Word / Google Docs / Drive al
 * portapapeles como `text/html`) a texto con columnas separadas por ` | `,
 * que es lo que entiende parseGuionAsTable. Devuelve null si el HTML no
 * contiene una tabla → el paste sigue su curso normal (texto plano).
 *
 * Fix Pedro (15-jun-2026): "no deja pegar tablas de Word/Drive". Antes el
 * textarea recibía la tabla como texto suelto (a veces con espacios en vez
 * de tabs) y no se reconocía como tabla.
 */
function htmlTableToPipes(html: string): string | null {
  if (typeof window === 'undefined' || !/<table[\s>]/i.test(html)) return null
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const table = doc.querySelector('table')
    if (!table) return null
    const lines: string[] = []
    for (const tr of Array.from(table.querySelectorAll('tr'))) {
      const cells = Array.from(tr.querySelectorAll('th,td')).map((c) =>
        (c.textContent ?? '').replace(/\s+/g, ' ').trim(),
      )
      if (cells.length === 0) continue
      lines.push(cells.join(' | '))
    }
    return lines.length >= 1 ? lines.join('\n') : null
  } catch {
    return null
  }
}

function GuionModal({
  value, onChange, onClose,
}: {
  value: string
  onChange: (v: string) => void
  onClose: () => void
}) {
  /* Modo de visualización: tabla renderizada vs textarea editable.
     Por default arranca en 'table' si el contenido parece tabla; sino
     en 'text' para no mostrar una tabla vacía/rara. */
  const tableData = useMemo(() => parseGuionAsTable(value), [value])
  const [mode, setMode] = useState<'table' | 'text'>(() => (tableData ? 'table' : 'text'))

  /* Si Pedro pega contenido en modo texto y de pronto pasa a parecer
     tabla, dejarlo decidir cuándo cambiar — no forzar el mode aquí.
     Solo forzamos a 'text' si elige 'table' pero no hay tabla parseable. */
  useEffect(() => {
    if (mode === 'table' && !tableData) setMode('text')
  }, [tableData, mode])

  // Cerrar con tecla Esc + bloquear scroll del body mientras está abierto.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [onClose])

  const lineCount = value ? value.split('\n').length : 0
  const charCount = value.length

  return (
    /* z-50 por encima del STICKY save bar (z-30) y popovers del
       toolbar (z-20). Backdrop click cierra; clicks dentro NO. */
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        /* max-w-5xl y max-h-[95vh] = look "hoja de Word" pidió Pedro.
           Tan grande como caiga en pantalla, no centrado en un cuadrito
           chico como antes. */
        className="bg-background rounded-2xl shadow-2xl w-full max-w-5xl h-[95vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
      >
        {/* HEADER con título + toggle Tabla/Texto + close */}
        <div className="flex items-center justify-between gap-3 px-5 py-3 border-b">
          <div className="flex items-center gap-2 min-w-0">
            <Film className="w-4 h-4 text-[#ba41f7] shrink-0" />
            <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground whitespace-nowrap">
              Guion técnico
            </span>
            <span className="text-[11px] text-muted-foreground/60 whitespace-nowrap">
              · {lineCount} {lineCount === 1 ? 'línea' : 'líneas'} · {charCount} chars
            </span>
          </div>

          {/* TOGGLE Tabla / Texto — segmented control estilo iOS.
              Si no hay tabla detectada, el botón Tabla queda disabled
              con tooltip explicativo. */}
          <div className="flex items-center gap-2">
            <div className="flex items-center bg-muted/60 p-0.5 rounded-lg text-[11px]">
              <button
                type="button"
                onClick={() => tableData && setMode('table')}
                disabled={!tableData}
                title={tableData ? 'Ver como tabla' : 'No se detectó formato de tabla (con | o tabs)'}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors ${
                  mode === 'table'
                    ? 'bg-background text-foreground shadow-sm ring-1 ring-black/[0.04]'
                    : 'text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:hover:text-muted-foreground'
                }`}
              >
                <Table2 className="w-3 h-3" /> Tabla
              </button>
              <button
                type="button"
                onClick={() => setMode('text')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors ${
                  mode === 'text'
                    ? 'bg-background text-foreground shadow-sm ring-1 ring-black/[0.04]'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <TypeIcon className="w-3 h-3" /> Texto
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="w-8 h-8 rounded-lg hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* BODY — tabla renderizada O textarea editable */}
        {mode === 'table' && tableData ? (
          <div className="flex-1 overflow-auto px-6 py-6 bg-muted/10">
            {/* Render tipo "hoja de doc": fondo levemente diferente,
                tabla con bordes claros, headers con fondo, padding
                generoso. */}
            <div className="max-w-4xl mx-auto bg-background rounded-lg ring-1 ring-border shadow-sm overflow-hidden">
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr className="bg-muted/40">
                    {tableData.headers.map((h, i) => (
                      <th
                        key={i}
                        className="text-left font-semibold text-foreground px-4 py-3 border-b border-border align-top"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tableData.rows.map((row, ri) => (
                    <tr key={ri} className="hover:bg-muted/20 transition-colors">
                      {tableData.headers.map((_, ci) => (
                        <td
                          key={ci}
                          className="text-foreground px-4 py-3 border-b border-border/60 align-top leading-relaxed whitespace-pre-wrap break-words"
                        >
                          {row[ci] ?? ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Líneas sueltas (enlaces de referencia, notas) — se muestran
                debajo de la tabla en vez de romperla. Fix Pedro #2. */}
            {tableData.looseLines.length > 0 && (
              <div className="max-w-4xl mx-auto mt-4 space-y-1.5">
                {tableData.looseLines.map((line, i) => {
                  const urlMatch = line.match(/https?:\/\/\S+/)
                  return (
                    <div key={i} className="text-[12px] text-muted-foreground flex items-start gap-2">
                      <LinkIcon className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#ba41f7]" />
                      {urlMatch ? (
                        <a
                          href={urlMatch[0]}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#ba41f7] hover:underline break-all"
                        >
                          {line}
                        </a>
                      ) : (
                        <span className="break-words">{line}</span>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            <p className="text-[11px] text-muted-foreground text-center mt-4">
              Modo lectura. Para editar, cambia a <span className="font-medium">Texto</span>.
            </p>
          </div>
        ) : (
          <textarea
            autoFocus
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onPaste={(e) => {
              const html = e.clipboardData.getData('text/html')
              const pipes = html ? htmlTableToPipes(html) : null
              if (!pipes) return // paste normal (texto plano / tabs)
              e.preventDefault()
              const ta = e.currentTarget
              const start = ta.selectionStart ?? value.length
              const end = ta.selectionEnd ?? value.length
              onChange(value.slice(0, start) + pipes + value.slice(end))
            }}
            placeholder="Pega el guion técnico aquí. Acepta tablas de Word, Google Docs/Drive, Notion (con | o tabs entre columnas), o texto plano."
            className="flex-1 w-full px-6 py-5 text-[13px] font-mono leading-relaxed bg-background border-0 focus:outline-none focus:ring-0 resize-none placeholder:text-muted-foreground/40 placeholder:font-sans"
            spellCheck={false}
          />
        )}

        {/* FOOTER */}
        <div className="px-5 py-2.5 border-t bg-muted/30 flex items-center justify-between text-[11px] text-muted-foreground">
          <span>
            {mode === 'table'
              ? 'Vista tabla detectada. Esc para cerrar.'
              : 'Esc para cerrar. Los cambios se guardan con el botón Guardar abajo.'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-[#ba41f7] hover:underline font-medium"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  )
}

// ============================================================
// Sub-componentes
// ============================================================

function ToolbarBtn({
  icon, label, title, onClick, disabled, active,
}: {
  icon: React.ReactNode    // Lucide icon, ReactNode o (legacy) string
  label: string
  title: string
  onClick?: () => void
  disabled?: boolean
  active?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={title}
      className={`flex flex-col items-center justify-center gap-1.5 min-w-[68px] px-2.5 pt-5 pb-2 rounded-lg transition-colors ${
        disabled
          ? 'opacity-30 cursor-not-allowed'
          : active
            ? 'bg-[#ba41f7]/12 text-[#ba41f7]'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
      }`}
    >
      <span className="leading-none">{icon}</span>
      <span className="text-[11px] font-medium leading-none whitespace-nowrap">{label}</span>
    </button>
  )
}

function ToolbarBtnPopover({
  icon, label, title, onClick, active, children, badge,
}: {
  icon: React.ReactNode    // Acepta lucide icon, string emoji, o cualquier ReactNode
  label: string
  title: string
  onClick?: () => void
  active?: boolean
  children: React.ReactNode
  badge?: string
}) {
  return (
    <div className="relative">
      {active && (
        <div
          className="absolute bottom-full left-0 mb-2 z-20 bg-background border rounded-lg shadow-lg p-3 animate-in fade-in slide-in-from-bottom-2 duration-150"
        >
          {children}
        </div>
      )}
      <button
        type="button"
        onClick={onClick}
        aria-label={title}
        className={`relative flex flex-col items-center justify-center gap-1.5 min-w-[46px] px-1.5 pt-5 pb-2 rounded-lg transition-colors ${
          active
            ? 'bg-[#ba41f7]/12 text-[#ba41f7]'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
        }`}
      >
        <span className="leading-none">{icon}</span>
        <span className="text-[10px] font-medium leading-none whitespace-nowrap">{label}</span>
        {badge && (
          /* Badge ANCLADO al ancho del botón (inset-x-0.5) en vez de
             `right-1`. Antes valores largos como "REEL FRASE" se anclaban a
             la derecha y se desbordaban hacia la IZQUIERDA, invadiendo la
             columna del workflow (el botón "En diseño") → colisión que Pedro
             reportó. Ahora el badge nunca excede el botón: ocupa su ancho y
             trunca con … si el texto no entra. */
          <span className="absolute top-0.5 right-1 max-w-[calc(100%-8px)] h-[18px] px-1.5 rounded-full bg-[#ba41f7] text-white text-[9px] font-bold flex items-center justify-center leading-none shadow-sm overflow-hidden">
            <span className="truncate">{badge}</span>
          </span>
        )}
      </button>
    </div>
  )
}

function ChecklistRow({ label, icon, value, onToggle }: { label: string; icon: string; value: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`w-full flex items-center gap-3 p-2 rounded-md border transition-colors text-left ${
        value
          ? 'bg-primary/10 border-primary/40'
          : 'bg-background border-border hover:bg-muted/50'
      }`}
    >
      <span className={`inline-flex items-center justify-center w-5 h-5 rounded border text-[11px] ${
        value ? 'bg-primary border-primary text-primary-foreground' : 'border-input'
      }`}>
        {value ? '✓' : ''}
      </span>
      <span className="text-base">{icon}</span>
      <span className={`text-sm flex-1 ${value ? 'text-foreground' : 'text-muted-foreground'}`}>{label}</span>
    </button>
  )
}

/* Versión compacta del ChecklistRow para el sidebar derecho del SPLIT.
   Sin borde card-like, más slim, óptimo cuando hay 6 items uno encima
   del otro en columna estrecha (~340px). */
function ChecklistRowCompact({ label, icon, value, onToggle }: { label: string; icon: React.ReactNode; value: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`w-full flex items-center gap-2 px-1.5 py-1 rounded transition-colors text-left text-xs ${
        value ? 'text-foreground' : 'text-muted-foreground hover:bg-muted/40'
      }`}
    >
      <span className={`inline-flex items-center justify-center w-4 h-4 rounded border text-[10px] flex-shrink-0 ${
        value ? 'bg-[#ba41f7] border-[#ba41f7] text-white' : 'border-input'
      }`}>
        {value ? '✓' : ''}
      </span>
      <span className="leading-none shrink-0 text-muted-foreground">{icon}</span>
      <span className={`flex-1 leading-tight ${value ? 'line-through opacity-60' : ''}`}>{label}</span>
    </button>
  )
}

/**
 * Input para URLs con 3 zonas de interacción cuando hay valor:
 *   [📋 Copy] [centro = link openable que truncate] [✏️ Edit]
 *
 * Estados:
 *   - Sin valor o `editing=true` → input editable normal
 *   - Con valor → vista compacta de 3 zonas (sin botón editar permite
 *     editar = botón ✏️ a la derecha)
 *
 * Interacción:
 *   - Click 📋   → copia al clipboard + feedback ✓ por 1.5s
 *   - Click centro → abre en nueva pestaña (target=_blank)
 *   - Click ✏️   → entra en modo edit (input con autoFocus)
 *   - En edit: Enter / blur guarda, Escape cancela
 *
 * Usado para portada cruda/editada, música, videos editados, tomas.
 * Si el equipo necesita cambiar el link, click en ✏️ y nuevo URL.
 */
function LinkInput({
  value,
  onChange,
  placeholder,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [copied, setCopied] = useState(false)

  // Sincronizar draft si el valor cambia desde afuera (ej. sync Notion)
  useEffect(() => {
    setDraft(value)
  }, [value])

  function commitEdit() {
    const next = draft.trim()
    if (next !== value) onChange(next)
    setEditing(false)
  }
  function cancelEdit() {
    setDraft(value)
    setEditing(false)
  }
  async function handleCopy(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Silenciar — algunos browsers bloquean clipboard en non-https
    }
  }

  // Sin valor o editando → input normal editable
  if (editing || !value) {
    return (
      <input
        type="url"
        value={draft}
        autoFocus={editing}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitEdit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            ;(e.target as HTMLInputElement).blur()
          } else if (e.key === 'Escape') {
            cancelEdit()
          }
        }}
        placeholder={placeholder}
        className="w-full h-8 px-2 rounded border bg-background text-xs"
      />
    )
  }

  // Con valor → vista 3 zonas
  return (
    <div className="flex items-stretch h-8 rounded border border-input bg-background overflow-hidden">
      <button
        type="button"
        onClick={handleCopy}
        title={copied ? '¡Copiado!' : 'Copiar link'}
        className="px-2 flex items-center justify-center border-r border-input hover:bg-muted shrink-0 transition-colors"
      >
        {copied
          ? <Check className="w-3.5 h-3.5 text-green-600" />
          : <CopyIcon className="w-3.5 h-3.5 text-muted-foreground" />}
      </button>
      <a
        href={value}
        target="_blank"
        rel="noopener noreferrer"
        title="Abrir en nueva pestaña"
        className="flex-1 min-w-0 px-2 flex items-center text-xs text-blue-600 hover:underline truncate"
      >
        {value}
      </a>
      <button
        type="button"
        onClick={() => setEditing(true)}
        title="Editar / cambiar link"
        className="px-2 flex items-center justify-center border-l border-input hover:bg-muted shrink-0 transition-colors"
      >
        <Pencil className="w-3.5 h-3.5 text-muted-foreground" />
      </button>
    </div>
  )
}

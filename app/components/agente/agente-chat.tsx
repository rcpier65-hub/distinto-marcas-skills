"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUp, Check, ChevronDown, Copy, History, Loader2, Maximize2, MessageSquare, Minimize2, Minus,
  Paperclip, Pencil, Plus, Settings, Square, Trash2, X, Archive, ArchiveRestore, CircleAlert, FileText,
} from "lucide-react";
import { formatAnswer } from "@/components/ads/chat-answer";
import { Pieza, type Acciones } from "./piezas";
import "./agente.css";

// Chat de agente común de Distinto: varias conversaciones, pasos en vivo, piezas,
// adjuntos, botones que mueven la pantalla y configuración. Cada módulo lo monta con lo suyo.
type Paso = { id: string; nombre: string; etiqueta: string; estado: "corriendo" | "ok" | "error"; inicio: number; fin?: number; entrada?: unknown };
type Adj = { id: string; nombre: string; tipo: string; tamano: number };
type Msg = { id: string; rol: "user" | "assistant"; texto: string; pasos: Paso[]; estado: string; creado: string; adjuntos: Adj[] };
type Conv = { id: string; titulo: string; archivada: boolean; actualizada: string; mensajes: number; trabajando: boolean };
type Config = { general: string; marca: string; modelo: string };
type Pend = { nombre: string; tipo: string; datos: string; url: string; tamano: number };
export type AgenteProps = {
  modulo: string;
  marca?: string | null;
  refId?: string;
  titulo: string;
  subtitulo?: string;
  contexto?: () => Record<string, unknown>;
  onIr?: (accion: Record<string, unknown>) => boolean | void;
  sugerencias?: string[];
  modo?: "flotante" | "panel";
  placeholder?: string;
  moneda?: string;
};
const TIPOS = ["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf"];

async function pedir<T = Record<string, unknown>>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers || {}) }, cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "No se pudo completar");
  return d as T;
}
const hora = (s: string) => {
  const d = new Date(s), hoy = new Date();
  return d.toDateString() === hoy.toDateString()
    ? d.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("es-PE", { day: "2-digit", month: "short" });
};
const seg = (ms: number) => (ms < 60000 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`);

// Texto con piezas: separa los bloques ```rz del markdown. Un bloque sin cerrar (aún llegando) no se dibuja.
function Respuesta({ texto, x, vivo }: { texto: string; x: Acciones; vivo: boolean }) {
  const partes: { md?: string; rz?: string }[] = [];
  const re = /```rz\s*\n([\s\S]*?)```/g;
  let i = 0, m: RegExpExecArray | null;
  while ((m = re.exec(texto))) { if (m.index > i) partes.push({ md: texto.slice(i, m.index) }); partes.push({ rz: m[1].trim() }); i = re.lastIndex; }
  let resto = texto.slice(i), armando = false;
  const abierto = resto.indexOf("```rz");
  if (abierto >= 0) { resto = resto.slice(0, abierto); armando = true; }
  if (resto.trim()) partes.push({ md: resto });
  return (
    <>
      {partes.map((p, k) => p.rz != null ? <Pieza key={k} json={p.rz} x={x} /> : <div key={k} className="ag-md">{formatAnswer(p.md!)}</div>)}
      {armando && vivo && <p className="ag-tenue"><Loader2 size={13} className="ag-gira" /> Armando la pieza…</p>}
    </>
  );
}

function Pasos({ pasos, vivo }: { pasos: Paso[]; vivo: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [, tic] = useState(0);
  useEffect(() => { if (!vivo) return; const t = setInterval(() => tic((n) => n + 1), 1000); return () => clearInterval(t); }, [vivo]);
  if (!pasos.length) return null;
  const total = (pasos.at(-1)?.fin ?? Date.now()) - pasos[0].inicio;
  const lista = (
    <ol className="ag-pasos">
      {pasos.map((p) => (
        <li key={p.id} className={p.estado}>
          {p.estado === "corriendo" ? <Loader2 size={13} className="ag-gira" /> : p.estado === "ok" ? <Check size={13} /> : <CircleAlert size={13} />}
          <span>{p.etiqueta}{resumenEntrada(p.entrada)}</span>
          <time>{seg((p.fin ?? Date.now()) - p.inicio)}</time>
        </li>
      ))}
    </ol>
  );
  if (vivo) return lista;
  return (
    <div className="ag-pasos-cerrado">
      <button type="button" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto}>
        <Check size={12} /> {pasos.length} {pasos.length === 1 ? "consulta" : "consultas"} · {seg(total)} <ChevronDown size={12} className={abierto ? "rot" : ""} />
      </button>
      {abierto && lista}
    </div>
  );
}
function resumenEntrada(e: unknown) {
  if (!e || typeof e !== "object") return "";
  const o = e as Record<string, unknown>, t: string[] = [];
  if (o.desde || o.hasta) t.push(`${o.desde ?? "…"} → ${o.hasta ?? "hoy"}`);
  if (o.campana) t.push(`campaña ${o.campana}`);
  if (o.buscar) t.push(`«${String(o.buscar).slice(0, 30)}»`);
  return t.length ? ` · ${t.join(" · ")}` : "";
}

function Copiar({ texto }: { texto: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" className="ag-mini" onClick={async () => {
      try { await navigator.clipboard.writeText(texto.replace(/```rz[\s\S]*?```/g, "").trim()); setOk(true); setTimeout(() => setOk(false), 2000); } catch {}
    }}>{ok ? <Check size={13} /> : <Copy size={13} />} {ok ? "Copiado" : "Copiar"}</button>
  );
}

export function AgenteChat(props: AgenteProps) {
  const { modulo, marca = null, refId = "", titulo, subtitulo, modo = "flotante" } = props;
  const router = useRouter();
  const [abierto, setAbierto] = useState(modo === "panel");
  const [grande, setGrande] = useState(false);
  const [vista, setVista] = useState<"chat" | "lista" | "config">("chat");
  const [convs, setConvs] = useState<Conv[]>([]);
  const [actual, setActual] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [texto, setTexto] = useState("");
  const [pend, setPend] = useState<Pend[]>([]);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);
  const [info, setInfo] = useState<{ listo: boolean; puedeConfigurar: boolean; config: Config } | null>(null);
  const [verArchivadas, setVerArchivadas] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const fuente = useRef<EventSource | null>(null);
  const pegado = useRef(true);
  const trabajando = msgs.some((m) => m.estado === "pendiente");
  const qs = new URLSearchParams({ modulo, ...(marca ? { marca } : {}), ...(refId ? { ref: refId } : {}) }).toString();

  const ir: Acciones["ir"] = useCallback((b) => {
    if (b.accion && props.onIr?.(b.accion) !== false) { if (modo === "flotante" && !grande) setAbierto(false); return; }
    if (b.ruta && b.ruta.startsWith("/") && !b.ruta.startsWith("//")) router.push(b.ruta);
  }, [props, router, modo, grande]);

  // Seguir una respuesta en curso (texto que va llegando + pasos).
  const seguir = useCallback((id: string) => {
    fuente.current?.close();
    const es = new EventSource(`/api/agente/vivo/${id}`);
    fuente.current = es;
    es.onmessage = (ev) => {
      let e: Record<string, unknown>;
      try { e = JSON.parse(ev.data); } catch { return; }
      setMsgs((old) => old.map((m) => {
        if (m.id !== id) return m;
        if (e.t === "delta") return { ...m, texto: m.texto + String(e.texto) };
        if (e.t === "paso") { const p = e.paso as Paso; const ya = m.pasos.some((x) => x.id === p.id); return { ...m, pasos: ya ? m.pasos.map((x) => (x.id === p.id ? p : x)) : [...m.pasos, p] }; }
        if (e.t === "estado") return { ...m, texto: String(e.texto ?? ""), pasos: (e.pasos as Paso[]) || [] };
        if (e.t === "fin") return { ...m, texto: String(e.texto ?? m.texto), pasos: (e.pasos as Paso[]) || m.pasos, estado: String(e.estado) };
        return m;
      }));
      if (e.t === "fin") { es.close(); if (fuente.current === es) fuente.current = null; void lista(); }
    };
    es.onerror = () => {
      es.close();
      if (fuente.current === es) fuente.current = null;
      // Se cayó la conexión: se reintenta leyendo lo guardado.
      setTimeout(() => { void abrir(id, true); }, 3000);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lista = useCallback(async () => {
    const d = await pedir<{ conversaciones: Conv[]; listo: boolean; puedeConfigurar: boolean; config: Config }>(`/api/agente/conversaciones?${qs}`);
    setConvs(d.conversaciones);
    setInfo({ listo: d.listo, puedeConfigurar: d.puedeConfigurar, config: d.config });
    return d.conversaciones;
  }, [qs]);

  const cargarConv = useCallback(async (id: string) => {
    const d = await pedir<{ mensajes: Msg[] }>(`/api/agente/conversaciones/${id}`);
    setActual(id);
    setMsgs(d.mensajes);
    const p = d.mensajes.find((m) => m.estado === "pendiente");
    if (p) seguir(p.id);
  }, [seguir]);
  // abrir(idMensaje, reintento): vuelve a cargar la conversación que tiene ese mensaje.
  const abrir = useCallback(async (msgId: string, reintento = false) => {
    if (!reintento || !actualRef.current) return;
    try { await cargarConv(actualRef.current); } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargarConv]);
  const actualRef = useRef<string | null>(null);
  useEffect(() => { actualRef.current = actual; }, [actual]);

  useEffect(() => {
    let vivo = true;
    setCargando(true); setActual(null); setMsgs([]); setError(""); setVista("chat");
    fuente.current?.close();
    lista().then(async (cs) => {
      if (!vivo) return;
      // Retoma la última solo si sigue en curso o se usó hace poco (6 h); si no, empieza una nueva.
      const ultima = cs.find((c) => !c.archivada && (c.trabajando || Date.now() - Date.parse(c.actualizada) < 6 * 3600000));
      if (ultima) await cargarConv(ultima.id);
    }).catch((e) => vivo && setError((e as Error).message)).finally(() => vivo && setCargando(false));
    return () => { vivo = false; fuente.current?.close(); };
  }, [lista, cargarConv]);

  useEffect(() => {
    if (!input.current) return;
    input.current.style.height = "auto";
    input.current.style.height = `${Math.min(input.current.scrollHeight, 140)}px`;
  }, [texto]);
  useLayoutEffect(() => {
    const v = log.current;
    if (v && pegado.current) v.scrollTop = v.scrollHeight;
  }, [msgs, abierto, vista]);

  async function sumarArchivos(files: FileList | File[]) {
    setError("");
    for (const f of Array.from(files)) {
      if (!TIPOS.includes(f.type)) { setError("Solo imágenes (PNG, JPG, WEBP, GIF) o PDF."); continue; }
      if (f.size > 6_000_000) { setError(`«${f.name}» pesa más de 6 MB.`); continue; }
      const datos = await new Promise<string>((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = mal; r.readAsDataURL(f); });
      setPend((p) => (p.length >= 4 ? p : [...p, { nombre: f.name || "captura.png", tipo: f.type, datos, url: f.type.startsWith("image/") ? URL.createObjectURL(f) : "", tamano: f.size }]));
    }
  }

  async function enviar(mensaje: string) {
    const t = mensaje.trim();
    if ((!t && !pend.length) || trabajando) return;
    setError(""); setAbierto(true); setVista("chat"); pegado.current = true;
    const adj = pend;
    setTexto(""); setPend([]);
    const tmp = `tmp-${Date.now()}`;
    setMsgs((m) => [...m, { id: tmp, rol: "user", texto: t, pasos: [], estado: "listo", creado: new Date().toISOString(), adjuntos: adj.map((a, i) => ({ id: `${tmp}-${i}`, nombre: a.nombre, tipo: a.tipo, tamano: a.tamano })) }]);
    try {
      const d = await pedir<{ conversacionId: string; usuario: Msg; asistente: Msg }>("/api/agente/enviar", {
        method: "POST",
        body: JSON.stringify({ conversacionId: actual, modulo, marca, ref: refId, texto: t, contexto: props.contexto?.() ?? {}, adjuntos: adj.map(({ nombre, tipo, datos }) => ({ nombre, tipo, datos })) }),
      });
      setActual(d.conversacionId);
      setMsgs((m) => [...m.filter((x) => x.id !== tmp), { ...d.usuario, pasos: [] }, { ...d.asistente, texto: "", pasos: [], adjuntos: [] }]);
      seguir(d.asistente.id);
      void lista();
    } catch (e) {
      setMsgs((m) => m.filter((x) => x.id !== tmp));
      setTexto(t); setPend(adj);
      setError((e as Error).message);
    }
  }
  async function parar() {
    const p = msgs.find((m) => m.estado === "pendiente");
    if (p) await pedir(`/api/agente/detener/${p.id}`, { method: "POST" }).catch(() => {});
  }
  function nueva() {
    fuente.current?.close();
    setActual(null); setMsgs([]); setVista("chat"); setError("");
    setTimeout(() => input.current?.focus(), 50);
  }
  async function renombrar(c: Conv) {
    const t = window.prompt("Nombre de la conversación", c.titulo);
    if (!t?.trim()) return;
    await pedir(`/api/agente/conversaciones/${c.id}`, { method: "PATCH", body: JSON.stringify({ titulo: t.trim() }) }).catch((e) => setError(e.message));
    void lista();
  }
  async function archivar(c: Conv) {
    await pedir(`/api/agente/conversaciones/${c.id}`, { method: "PATCH", body: JSON.stringify({ archivada: !c.archivada }) }).catch((e) => setError(e.message));
    if (c.id === actual && !c.archivada) nueva();
    void lista();
  }
  async function borrar(c: Conv) {
    if (!window.confirm(`¿Borrar «${c.titulo}»? Se borran sus mensajes y archivos.`)) return;
    await pedir(`/api/agente/conversaciones/${c.id}`, { method: "DELETE" }).catch((e) => setError(e.message));
    if (c.id === actual) nueva();
    void lista();
  }

  const acciones: Acciones = { responder: (t) => void enviar(t), ir, moneda: props.moneda, ocupado: trabajando };
  const conv = convs.find((c) => c.id === actual);
  const visibles = convs.filter((c) => c.archivada === verArchivadas);
  const clase = `ag ${modo === "panel" ? "ag-incrustado" : "ag-flotante"} ${abierto ? "abierto" : ""} ${grande ? "grande" : ""}`;

  return (
    <aside className={clase} aria-label={`${titulo}`} onKeyDown={(e) => { if (e.key === "Escape" && modo === "flotante" && abierto) { e.stopPropagation(); setAbierto(false); } }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
      onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); setAbierto(true); void sumarArchivos(e.dataTransfer.files); } }}>
      <section className="ag-panel" hidden={!abierto}>
        <header className="ag-cab">
          <span className="ag-ico"><MessageSquare size={17} /></span>
          <div className="ag-tit">
            <strong>{vista === "lista" ? "Conversaciones" : vista === "config" ? "Configuración del asistente" : conv?.titulo || titulo}</strong>
            <small>{vista === "chat" ? (conv ? `${titulo}${subtitulo ? " · " + subtitulo : ""}` : subtitulo || "Conversación nueva") : titulo}</small>
          </div>
          <button type="button" title="Conversación nueva" aria-label="Conversación nueva" onClick={nueva}><Plus size={17} /></button>
          <button type="button" title="Conversaciones" aria-label="Conversaciones" className={vista === "lista" ? "on" : ""} onClick={() => setVista(vista === "lista" ? "chat" : "lista")}><History size={16} /></button>
          <button type="button" title="Configuración" aria-label="Configuración" className={vista === "config" ? "on" : ""} onClick={() => setVista(vista === "config" ? "chat" : "config")}><Settings size={16} /></button>
          {modo === "flotante" && <button type="button" title={grande ? "Restaurar" : "Ampliar"} aria-label={grande ? "Restaurar" : "Ampliar"} onClick={() => setGrande((v) => !v)}>{grande ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button>}
          {modo === "flotante" && <button type="button" title="Minimizar" aria-label="Minimizar" onClick={() => setAbierto(false)}><Minus size={17} /></button>}
        </header>

        {vista === "lista" && (
          <div className="ag-lista">
            <div className="ag-lista-top">
              <button type="button" className="ag-primario" onClick={nueva}><Plus size={14} /> Nueva conversación</button>
              <button type="button" className="ag-mini" onClick={() => setVerArchivadas((v) => !v)}>{verArchivadas ? "Ver activas" : "Ver archivadas"}</button>
            </div>
            {!visibles.length && <p className="ag-tenue">{verArchivadas ? "No hay archivadas." : "Todavía no hay conversaciones."}</p>}
            {visibles.map((c) => (
              <div key={c.id} className={`ag-conv ${c.id === actual ? "on" : ""}`}>
                <button type="button" className="ag-conv-abrir" onClick={() => { setVista("chat"); void cargarConv(c.id).catch((e) => setError(e.message)); }}>
                  <strong>{c.titulo}</strong>
                  <small>{hora(c.actualizada)} · {Math.ceil(c.mensajes / 2)} {Math.ceil(c.mensajes / 2) === 1 ? "pregunta" : "preguntas"}{c.trabajando ? " · respondiendo…" : ""}</small>
                </button>
                <button type="button" title="Cambiar nombre" aria-label="Cambiar nombre" onClick={() => renombrar(c)}><Pencil size={14} /></button>
                <button type="button" title={c.archivada ? "Sacar de archivadas" : "Archivar"} aria-label="Archivar" onClick={() => archivar(c)}>{c.archivada ? <ArchiveRestore size={14} /> : <Archive size={14} />}</button>
                <button type="button" title="Borrar" aria-label="Borrar" onClick={() => borrar(c)}><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        )}

        {vista === "config" && info && (
          <Configuracion modulo={modulo} marca={marca} refId={refId} info={info} onGuardado={() => { void lista(); setVista("chat"); }} />
        )}

        {vista === "chat" && (
          <div className="ag-log" ref={log} role="log" aria-live="polite"
            onScroll={(e) => { const v = e.currentTarget; pegado.current = v.scrollHeight - v.scrollTop - v.clientHeight < 60; }}>
            {cargando && <p className="ag-tenue"><Loader2 size={13} className="ag-gira" /> Cargando…</p>}
            {!cargando && !msgs.length && (
              <div className="ag-bienvenida">
                <h3>¿En qué te ayudo?</h3>
                <p>Consulto los datos por mi cuenta, te muestro tablas y gráficos y te llevo a la parte de la pantalla que sirve. Puedes adjuntar capturas o PDF.</p>
                {!!props.sugerencias?.length && (
                  <div className="ag-sug">{props.sugerencias.map((s) => <button key={s} type="button" onClick={() => void enviar(s)}>{s}</button>)}</div>
                )}
              </div>
            )}
            {msgs.map((m) => m.rol === "user" ? (
              <div key={m.id} className="ag-yo">
                {!!m.adjuntos?.length && (
                  <div className="ag-adjs">{m.adjuntos.map((a) => a.tipo.startsWith("image/") && !a.id.startsWith("tmp")
                    ? <a key={a.id} href={`/api/agente/adjunto/${a.id}`} target="_blank" rel="noreferrer"><img src={`/api/agente/adjunto/${a.id}`} alt={a.nombre} /></a>
                    : <a key={a.id} className="ag-chip" href={a.id.startsWith("tmp") ? undefined : `/api/agente/adjunto/${a.id}`} target="_blank" rel="noreferrer"><FileText size={13} /> {a.nombre}</a>)}</div>
                )}
                {m.texto && <div className="ag-burbuja">{m.texto}</div>}
              </div>
            ) : (
              <article key={m.id} className={`ag-resp ${m.estado}`}>
                <Pasos pasos={m.pasos || []} vivo={m.estado === "pendiente"} />
                {m.texto ? <Respuesta texto={m.texto} x={acciones} vivo={m.estado === "pendiente"} /> : m.estado === "pendiente" && !m.pasos?.length && (
                  <p className="ag-tenue"><Loader2 size={13} className="ag-gira" /> Pensando…</p>
                )}
                {m.estado === "error" && !m.texto && <p className="ag-alerta">No se completó esta respuesta.</p>}
                {m.estado !== "pendiente" && m.texto && <div className="ag-pie"><Copiar texto={m.texto} /></div>}
              </article>
            ))}
            {error && <p role="alert" className="ag-alerta">{error}</p>}
            {info && !info.listo && <p className="ag-alerta">El asistente no está conectado todavía.</p>}
          </div>
        )}
      </section>

      <form className="ag-compo" onSubmit={(e: FormEvent) => { e.preventDefault(); void enviar(texto); }}>
        {!!pend.length && (
          <div className="ag-pend">
            {pend.map((a, i) => (
              <span key={i} className="ag-chip">
                {a.url ? <img src={a.url} alt="" /> : <FileText size={13} />} {a.nombre.slice(0, 24)}
                <button type="button" aria-label="Quitar" onClick={() => setPend((p) => p.filter((_, k) => k !== i))}><X size={12} /></button>
              </span>
            ))}
          </div>
        )}
        <div className="ag-fila">
          {modo === "flotante" && (
            <button type="button" className="ag-toggle" aria-label={abierto ? "Minimizar" : "Ver conversación"} title={abierto ? "Minimizar" : `Ver conversación · ${titulo}`} onClick={() => setAbierto((v) => !v)}>
              {abierto ? <ChevronDown size={20} /> : <MessageSquare size={20} />}
            </button>
          )}
          <button type="button" className="ag-clip" aria-label="Adjuntar imagen o PDF" title="Adjuntar imagen o PDF (también puedes pegar una captura)" onClick={() => archivo.current?.click()}><Paperclip size={18} /></button>
          <input ref={archivo} type="file" hidden multiple accept={TIPOS.join(",")} onChange={(e) => { if (e.target.files) void sumarArchivos(e.target.files); e.target.value = ""; }} />
          <textarea ref={input} rows={1} value={texto} maxLength={8000}
            placeholder={trabajando ? "Respondiendo… puedes ir escribiendo" : props.placeholder || `Escribe a ${titulo}…`}
            onChange={(e) => setTexto(e.target.value)}
            onFocus={() => modo === "flotante" && msgs.length > 0 && setAbierto(true)}
            onPaste={(e) => { const fs = Array.from(e.clipboardData.files || []); if (fs.length) { e.preventDefault(); setAbierto(true); void sumarArchivos(fs); } }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!trabajando) e.currentTarget.form?.requestSubmit(); } }} />
          {trabajando ? (
            <button type="button" className="ag-enviar parar" aria-label="Detener" title="Detener la respuesta" onClick={parar}><Square size={15} fill="currentColor" /></button>
          ) : (
            <button type="submit" className="ag-enviar" aria-label="Enviar" title="Enviar" disabled={!texto.trim() && !pend.length}><ArrowUp size={20} /></button>
          )}
        </div>
      </form>
    </aside>
  );
}

function Configuracion({ modulo, marca, refId, info, onGuardado }: { modulo: string; marca: string | null; refId: string; info: { puedeConfigurar: boolean; config: Config }; onGuardado: () => void }) {
  const [general, setGeneral] = useState(info.config.general);
  const [propia, setPropia] = useState(info.config.marca);
  const [modelo, setModelo] = useState(info.config.modelo || "sonnet");
  const [estado, setEstado] = useState("");
  const puede = info.puedeConfigurar;
  async function guardar() {
    setEstado("Guardando…");
    try {
      await pedir("/api/agente/config", { method: "PUT", body: JSON.stringify({ modulo, marca, ref: refId, alcance: "general", instrucciones: general, modelo }) });
      if (marca) await pedir("/api/agente/config", { method: "PUT", body: JSON.stringify({ modulo, marca, ref: refId, alcance: "marca", instrucciones: propia, modelo }) });
      setEstado("Guardado");
      onGuardado();
    } catch (e) { setEstado((e as Error).message); }
  }
  return (
    <div className="ag-config">
      {!puede && <p className="ag-tenue">Solo gerencia puede cambiar esto. Así está configurado:</p>}
      <label>
        <span>Instrucciones para este asistente (todas las marcas)</span>
        <textarea rows={5} value={general} disabled={!puede} maxLength={6000} onChange={(e) => setGeneral(e.target.value)} placeholder="Cómo debe responder, qué priorizar, qué evitar…" />
      </label>
      {marca && (
        <label>
          <span>Instrucciones solo para esta marca</span>
          <textarea rows={5} value={propia} disabled={!puede} maxLength={6000} onChange={(e) => setPropia(e.target.value)} placeholder="Objetivos, tono, productos, topes, lo que el cliente pidió…" />
        </label>
      )}
      <label>
        <span>Modelo</span>
        <select value={modelo} disabled={!puede} onChange={(e) => setModelo(e.target.value)}>
          <option value="sonnet">Sonnet · rápido y bueno (recomendado)</option>
          <option value="opus">Opus · más profundo, más lento</option>
          <option value="haiku">Haiku · el más rápido, más simple</option>
        </select>
      </label>
      {puede && <div className="ag-lista-top"><button type="button" className="ag-primario" onClick={guardar}>Guardar</button><small className="ag-tenue">{estado}</small></div>}
    </div>
  );
}

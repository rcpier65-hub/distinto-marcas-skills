"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";

// Piezas que el asistente dibuja dentro de su respuesta (bloques ```rz con un JSON).
// Nunca se inserta HTML del modelo: solo estos componentes conocidos.
type Formato = "numero" | "dinero" | "porcentaje" | undefined;
export type Acciones = {
  responder: (texto: string) => void;
  ir: (boton: { accion?: Record<string, unknown>; ruta?: string }) => void;
  moneda?: string;
  ocupado?: boolean;
};

function fmt(v: unknown, f: Formato, moneda = "USD") {
  if (typeof v !== "number" || !Number.isFinite(v)) return v == null ? "—" : String(v);
  if (f === "dinero") {
    try { return new Intl.NumberFormat("es-PE", { style: "currency", currency: moneda, maximumFractionDigits: 2 }).format(v); }
    catch { return `${moneda} ${v.toFixed(2)}`; }
  }
  if (f === "porcentaje") return `${new Intl.NumberFormat("es-PE", { maximumFractionDigits: 1 }).format(v)}%`;
  return new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 }).format(v);
}
const txt = (v: unknown, n = 200) => (typeof v === "string" ? v.slice(0, n) : "");

function Tabla({ p, x }: { p: Record<string, unknown>; x: Acciones }) {
  const cols = (Array.isArray(p.columnas) ? p.columnas : []).slice(0, 10).map((c) =>
    typeof c === "string" ? { nombre: c, formato: undefined as Formato } : { nombre: txt((c as Record<string, unknown>)?.nombre, 60), formato: (c as Record<string, unknown>)?.formato as Formato });
  const filas = (Array.isArray(p.filas) ? p.filas : []).slice(0, 200).filter(Array.isArray) as unknown[][];
  const total = p.total === true && cols.some((_, i) => filas.some((f) => typeof f[i] === "number"));
  return (
    <figure className="ag-pieza">
      {txt(p.titulo) && <figcaption>{txt(p.titulo)}</figcaption>}
      <div className="ag-tabla" tabIndex={0}>
        <table>
          <thead><tr>{cols.map((c, i) => <th key={i}>{c.nombre}</th>)}</tr></thead>
          <tbody>
            {filas.map((f, r) => (
              <tr key={r}>{cols.map((c, i) => <td key={i} className={typeof f[i] === "number" ? "num" : ""}>{typeof f[i] === "number" ? fmt(f[i], c.formato, x.moneda) : <Enlinea texto={String(f[i] ?? "")} x={x} />}</td>)}</tr>
            ))}
          </tbody>
          {total && (
            <tfoot><tr>{cols.map((c, i) => {
              const nums = filas.map((f) => f[i]).filter((v): v is number => typeof v === "number");
              return <td key={i} className="num">{i === 0 && !nums.length ? "Total" : nums.length && c.formato !== "porcentaje" ? fmt(nums.reduce((s, v) => s + v, 0), c.formato, x.moneda) : ""}</td>;
            })}</tr></tfoot>
          )}
        </table>
      </div>
    </figure>
  );
}
// Enlaces internos [texto](/ruta) dentro de una celda.
function Enlinea({ texto, x }: { texto: string; x: Acciones }) {
  const m = texto.match(/^\[([^\]]{1,80})\]\((\/[^)\s]{0,300})\)$/);
  if (m && !m[2].startsWith("//")) return <button type="button" className="ag-link" onClick={() => x.ir({ ruta: m[2] })}>{m[1]}</button>;
  return <>{texto.slice(0, 300)}</>;
}

function Cifras({ p, x }: { p: Record<string, unknown>; x: Acciones }) {
  const items = (Array.isArray(p.items) ? p.items : []).slice(0, 6) as Record<string, unknown>[];
  return (
    <div className="ag-pieza ag-cifras">
      {items.map((it, i) => {
        const cambio = typeof it.cambio === "number" ? it.cambio : null;
        return (
          <div key={i} className="ag-cifra">
            <span>{txt(it.etiqueta, 60)}</span>
            <strong>{fmt(it.valor, it.formato as Formato, x.moneda)}</strong>
            {(txt(it.nota) || cambio != null) && (
              <small>
                {cambio != null && <b className={cambio >= 0 ? "sube" : "baja"}>{cambio >= 0 ? "▲" : "▼"} {fmt(Math.abs(cambio), "porcentaje")}</b>} {txt(it.nota, 80)}
              </small>
            )}
          </div>
        );
      })}
    </div>
  );
}

const COLORES = ["#7c3aed", "#0ea5e9", "#f59e0b"];
function Grafico({ p, x }: { p: Record<string, unknown>; x: Acciones }) {
  const etiquetas = (Array.isArray(p.etiquetas) ? p.etiquetas : []).slice(0, 40).map((e) => String(e).slice(0, 14));
  const series = (Array.isArray(p.series) ? p.series : []).slice(0, 3).map((s) => ({
    nombre: txt((s as Record<string, unknown>)?.nombre, 40),
    datos: ((s as Record<string, unknown>)?.datos as unknown[] || []).slice(0, etiquetas.length).map((v) => (typeof v === "number" && Number.isFinite(v) ? v : 0)),
  }));
  const destacar = new Set((Array.isArray(p.destacar) ? p.destacar : []).map(String));
  const forma = p.forma === "lineas" ? "lineas" : p.forma === "barras_h" ? "barras_h" : "barras";
  const f = p.formato as Formato;
  const max = Math.max(1, ...series.flatMap((s) => s.datos));
  const [sel, setSel] = useState<number | null>(null);
  if (!etiquetas.length || !series.length) return null;
  const color = (si: number, i: number) => {
    if (destacar.size === 0) return COLORES[si];
    return destacar.has(etiquetas[i]) || destacar.has(series[si].nombre) ? COLORES[si] : "#cbd5e1";
  };
  let dibujo: ReactNode;
  if (forma === "barras_h") {
    const alto = 26, W = 560, izq = 150;
    dibujo = (
      <svg viewBox={`0 0 ${W} ${etiquetas.length * alto + 6}`} role="img" aria-label={txt(p.titulo)}>
        {etiquetas.map((e, i) => {
          const v = series[0].datos[i], w = ((W - izq - 70) * v) / max;
          return (
            <g key={i} transform={`translate(0 ${i * alto + 3})`}>
              <text x={izq - 8} y={alto / 2 + 4} textAnchor="end" className="ag-eje">{e}</text>
              <rect x={izq} y={4} width={Math.max(w, 1)} height={alto - 10} rx={3} fill={color(0, i)} />
              <text x={izq + w + 6} y={alto / 2 + 4} className="ag-valor">{fmt(v, f, x.moneda)}</text>
            </g>
          );
        })}
      </svg>
    );
  } else {
    const W = 560, H = 200, b = 22, t = 14, ancho = W / etiquetas.length;
    const y = (v: number) => t + (H - b - t) * (1 - v / max);
    dibujo = (
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={txt(p.titulo)} onMouseLeave={() => setSel(null)}>
        <line x1={0} x2={W} y1={H - b} y2={H - b} stroke="#e5e7eb" />
        {forma === "barras" && etiquetas.map((_, i) => series.map((s, si) => {
          const bw = (ancho * 0.7) / series.length, xx = i * ancho + ancho * 0.15 + si * bw;
          return <rect key={`${i}-${si}`} x={xx} y={y(s.datos[i])} width={bw - 1} height={Math.max(H - b - y(s.datos[i]), 0.5)} rx={2} fill={color(si, i)} onMouseEnter={() => setSel(i)} />;
        }))}
        {forma === "lineas" && series.map((s, si) => (
          <polyline key={si} fill="none" stroke={destacar.size && !destacar.has(s.nombre) ? "#cbd5e1" : COLORES[si]} strokeWidth={2.2}
            points={s.datos.map((v, i) => `${i * ancho + ancho / 2},${y(v)}`).join(" ")} />
        ))}
        {forma === "lineas" && etiquetas.map((_, i) => <rect key={i} x={i * ancho} y={0} width={ancho} height={H} fill="transparent" onMouseEnter={() => setSel(i)} />)}
        {etiquetas.map((e, i) => (etiquetas.length <= 16 || i % Math.ceil(etiquetas.length / 12) === 0) && (
          <text key={i} x={i * ancho + ancho / 2} y={H - 6} textAnchor="middle" className="ag-eje">{e}</text>
        ))}
      </svg>
    );
  }
  return (
    <figure className="ag-pieza ag-grafico">
      {txt(p.titulo) && <figcaption>{txt(p.titulo)}{txt(p.subtitulo) && <small>{txt(p.subtitulo)}</small>}</figcaption>}
      {dibujo}
      <div className="ag-leyenda">
        {sel != null ? (
          <span><b>{etiquetas[sel]}</b> · {series.map((s) => `${s.nombre ? s.nombre + ": " : ""}${fmt(s.datos[sel], f, x.moneda)}`).join(" · ")}</span>
        ) : series.length > 1 ? series.map((s, si) => <span key={si}><i style={{ background: COLORES[si] }} />{s.nombre}</span>) : null}
      </div>
    </figure>
  );
}

function Opciones({ p, x }: { p: Record<string, unknown>; x: Acciones }) {
  const [hecho, setHecho] = useState<string | null>(null);
  const multiple = p.multiple === true;
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const ops = (Array.isArray(p.opciones) ? p.opciones : []).slice(0, 8).map((o) => typeof o === "string" ? o.slice(0, 80) : txt((o as Record<string, unknown>)?.texto, 80));
  const elegir = (o: string) => { if (hecho || x.ocupado) return; setHecho(o); x.responder(`↩ ${txt(p.pregunta, 200)}\n${o}`); };
  return (
    <div className="ag-pieza ag-opciones">
      {txt(p.pregunta) && <p>{txt(p.pregunta)}</p>}
      <div>
        {ops.map((o) => multiple ? (
          <label key={o} className={marcadas.includes(o) ? "on" : ""}>
            <input type="checkbox" disabled={!!hecho} checked={marcadas.includes(o)} onChange={(e) => setMarcadas((m) => e.target.checked ? [...m, o] : m.filter((z) => z !== o))} />{o}
          </label>
        ) : (
          <button key={o} type="button" disabled={!!hecho || x.ocupado} className={hecho === o ? "on" : ""} onClick={() => elegir(o)}>{o}</button>
        ))}
        {multiple && <button type="button" className="ag-primario" disabled={!!hecho || !marcadas.length || x.ocupado} onClick={() => elegir(marcadas.join(", "))}>Listo</button>}
      </div>
    </div>
  );
}

function Formulario({ p, x }: { p: Record<string, unknown>; x: Acciones }) {
  const campos = (Array.isArray(p.campos) ? p.campos : []).slice(0, 12) as Record<string, unknown>[];
  const [valores, setValores] = useState<Record<string, string>>(() => Object.fromEntries(campos.map((c) => [String(c.id), c.valor == null ? "" : String(c.valor)])));
  const [hecho, setHecho] = useState(false);
  function enviar(e: FormEvent) {
    e.preventDefault();
    if (hecho || x.ocupado) return;
    setHecho(true);
    x.responder(`↩ ${txt(p.titulo) || "Formulario"}\n` + campos.map((c) => `${txt(c.etiqueta, 80) || c.id}: ${valores[String(c.id)] || "—"}`).join("\n"));
  }
  return (
    <form className="ag-pieza ag-form" onSubmit={enviar}>
      {txt(p.titulo) && <strong>{txt(p.titulo)}</strong>}
      {campos.map((c) => {
        const id = String(c.id), tipo = String(c.tipo || "texto"), val = valores[id] ?? "";
        const set = (v: string) => setValores((s) => ({ ...s, [id]: v }));
        const ops = (Array.isArray(c.opciones) ? c.opciones : []).map((o) => String(o).slice(0, 80));
        return (
          <label key={id}>
            <span>{txt(c.etiqueta, 80) || id}{c.requerido === true && " *"}</span>
            {tipo === "parrafo" ? <textarea rows={3} value={val} disabled={hecho} required={c.requerido === true} onChange={(e) => set(e.target.value)} />
              : tipo === "lista" || tipo === "opciones" ? (
                <select value={val} disabled={hecho} required={c.requerido === true} onChange={(e) => set(e.target.value)}>
                  <option value="">Elige…</option>{ops.map((o) => <option key={o}>{o}</option>)}
                </select>
              ) : tipo === "si_no" ? (
                <select value={val} disabled={hecho} onChange={(e) => set(e.target.value)}><option value="">Elige…</option><option>Sí</option><option>No</option></select>
              ) : (
                <input type={tipo === "numero" || tipo === "soles" ? "number" : tipo === "fecha" ? "date" : tipo === "hora" ? "time" : "text"} step="any"
                  value={val} disabled={hecho} required={c.requerido === true} onChange={(e) => set(e.target.value)} />
              )}
            {txt(c.ayuda) && <small>{txt(c.ayuda)}</small>}
          </label>
        );
      })}
      <button type="submit" className="ag-primario" disabled={hecho || x.ocupado}>{hecho ? "Enviado" : txt(p.boton, 30) || "Enviar"}</button>
    </form>
  );
}

function Ir({ p, x }: { p: Record<string, unknown>; x: Acciones }) {
  const botones = (Array.isArray(p.botones) ? p.botones : []).slice(0, 6) as Record<string, unknown>[];
  return (
    <div className="ag-pieza ag-ir">
      {txt(p.titulo) && <p>{txt(p.titulo)}</p>}
      <div>
        {botones.map((b, i) => (
          <button key={i} type="button" onClick={() => x.ir({ accion: b.accion as Record<string, unknown> | undefined, ruta: typeof b.ruta === "string" ? b.ruta : undefined })}>
            {txt(b.texto, 40) || "Abrir"} <ArrowRight size={14} />
          </button>
        ))}
      </div>
    </div>
  );
}

export function Pieza({ json, x }: { json: string; x: Acciones }) {
  let p: Record<string, unknown>;
  try { p = JSON.parse(json); } catch { return <pre className="ag-pieza-mala">{json.slice(0, 400)}</pre>; }
  switch (p?.tipo) {
    case "tabla": return <Tabla p={p} x={x} />;
    case "cifras": return <Cifras p={p} x={x} />;
    case "grafico": return <Grafico p={p} x={x} />;
    case "opciones": return <Opciones p={p} x={x} />;
    case "formulario": return <Formulario p={p} x={x} />;
    case "ir": return <Ir p={p} x={x} />;
    default: return null;
  }
}

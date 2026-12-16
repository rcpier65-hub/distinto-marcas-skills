import "server-only";
import { strategyDB } from "@/lib/estrategia/db";
import { etiqueta } from "./herramientas";

// Corre UNA respuesta del agente: habla con el motor (Claude del plan, en su contenedor),
// guarda el avance en la base cada poco y lo reparte en vivo a quien esté mirando.
export type Paso = {
  id: string;
  nombre: string;
  etiqueta: string;
  entrada?: unknown;
  estado: "corriendo" | "ok" | "error";
  inicio: number;
  fin?: number;
};
export type Evento =
  | { t: "paso"; paso: Paso }
  | { t: "delta"; texto: string }
  | { t: "fin"; estado: "listo" | "error" | "detenido"; texto: string; pasos: Paso[] };
type Vivo = {
  texto: string;
  pasos: Paso[];
  subs: Set<(e: Evento) => void>;
  abort: AbortController;
  fin?: Evento;
};
const g = globalThis as unknown as { __agenteVivos?: Map<string, Vivo> };
const vivos = (g.__agenteVivos ??= new Map());

export function mirar(id: string, fn: (e: Evento) => void) {
  const v = vivos.get(id);
  if (!v) return null;
  if (v.fin) {
    fn(v.fin);
    return { texto: v.texto, pasos: v.pasos, quitar: () => {} };
  }
  v.subs.add(fn);
  return { texto: v.texto, pasos: v.pasos, quitar: () => v.subs.delete(fn) };
}
export function detener(id: string) {
  const v = vivos.get(id);
  if (!v || v.fin) return false;
  v.abort.abort();
  return true;
}
export function ocupados() {
  return [...vivos.values()].filter((v) => !v.fin).length;
}

export function arrancar(o: {
  mensajeId: string;
  conversacionId: string;
  system: string;
  content: unknown[];
  token: string | null;
  modelo: string;
}) {
  const v: Vivo = { texto: "", pasos: [], subs: new Set(), abort: new AbortController() };
  vivos.set(o.mensajeId, v);
  const emitir = (e: Evento) => v.subs.forEach((fn) => { try { fn(e); } catch {} });
  let guardado = 0;
  const guardar = async (estado = "pendiente", costo: number | null = null) => {
    guardado = Date.now();
    await strategyDB().query(
      `UPDATE agente_mensaje SET texto=$2,pasos=$3,estado=$4,costo=coalesce($5,costo),terminado=CASE WHEN $4<>'pendiente' THEN now() ELSE terminado END WHERE id=$1`,
      [o.mensajeId, v.texto, JSON.stringify(v.pasos), estado, costo],
    ).catch(() => {});
  };
  const cerrar = async (estado: "listo" | "error" | "detenido", costo: number | null = null) => {
    if (v.fin) return;
    const ahora = Date.now();
    v.pasos.forEach((p) => { if (p.estado === "corriendo") { p.estado = estado === "listo" ? "ok" : "error"; p.fin = ahora; } });
    v.fin = { t: "fin", estado, texto: v.texto, pasos: v.pasos };
    await guardar(estado, costo);
    await strategyDB().query("UPDATE agente_conversacion SET actualizada=now() WHERE id=$1", [o.conversacionId]).catch(() => {});
    emitir(v.fin);
    v.subs.clear();
    setTimeout(() => vivos.delete(o.mensajeId), 120000);
  };
  (async () => {
    const url = (process.env.ADS_AGENT_URL || "").replace(/\/analyze$/, "/run");
    const r = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.ADS_AGENT_SECRET}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        system: o.system,
        content: o.content,
        model: o.modelo,
        maxTurns: 16,
        timeoutMs: 420000,
        mcp: o.token ? { url: `http://${process.env.AGENTE_MCP_HOST || "distinto-agencia"}:3000/api/agente/mcp`, token: o.token } : null,
      }),
      signal: v.abort.signal,
      redirect: "error",
      cache: "no-store",
    });
    if (r.status === 429) {
      v.texto = "El asistente está atendiendo varias consultas a la vez. Vuelve a enviar en un momento.";
      return cerrar("error");
    }
    if (!r.ok || !r.body) {
      v.texto = "El asistente no está disponible ahora. Puede estar sin cupo o desconectado.";
      return cerrar("error");
    }
    const lector = r.body.getReader(), dec = new TextDecoder();
    let buf = "", nuevoBloque = false;
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const linea = buf.slice(0, i); buf = buf.slice(i + 1);
        if (!linea.trim()) continue;
        let e: Record<string, unknown>;
        try { e = JSON.parse(linea); } catch { continue; }
        if (e.t === "delta" && typeof e.texto === "string") {
          const pre = nuevoBloque && v.texto ? "\n\n" : "";
          nuevoBloque = false;
          v.texto += pre + e.texto;
          emitir({ t: "delta", texto: pre + e.texto });
        } else if (e.t === "corte") {
          nuevoBloque = true;
        } else if (e.t === "paso") {
          const p: Paso = { id: String(e.id), nombre: String(e.nombre), etiqueta: etiqueta(String(e.nombre)), entrada: e.entrada, estado: "corriendo", inicio: Date.now() };
          v.pasos.push(p);
          emitir({ t: "paso", paso: p });
        } else if (e.t === "resultado") {
          const p = v.pasos.find((x) => x.id === e.id);
          if (p) { p.estado = e.error ? "error" : "ok"; p.fin = Date.now(); emitir({ t: "paso", paso: p }); }
        } else if (e.t === "fin") {
          if (typeof e.texto === "string" && e.texto.length > v.texto.length) v.texto = e.texto;
          if (e.error && !v.texto) v.texto = e.motivo === "error_max_turns"
            ? "Me quedé sin vueltas para terminar. Pídeme lo mismo más acotado."
            : "No pude completar la respuesta. Vuelve a intentar.";
          return cerrar(e.error ? "error" : "listo", typeof e.costo === "number" ? e.costo : null);
        }
        if (Date.now() - guardado > 1500) void guardar();
      }
    }
    if (!v.fin) cerrar(v.texto ? "listo" : "error");
  })().catch(() => {
    if (v.abort.signal.aborted) {
      v.texto = (v.texto ? v.texto + "\n\n" : "") + "_Detenido._";
      return cerrar("detenido");
    }
    if (!v.texto) v.texto = "Se cortó la conexión con el asistente. Vuelve a intentar.";
    return cerrar("error");
  });
}

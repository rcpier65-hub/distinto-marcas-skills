"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { amount, type Charge, type Receipt } from "@/lib/finanzas/model";
import styles from "./finance.module.css";

// Embedded in the payment form: no nested form, and every RH action is a non-submit button.
export function PaymentReceipt({ charge, disabled, onBusy }: {
  charge: Charge; disabled: boolean; onBusy: (value: boolean) => void;
}) {
  const [docs, setDocs] = useState<Receipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const number = useRef<HTMLInputElement>(null);
  const period = useRef<HTMLInputElement>(null);
  const withholding = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    const r = await fetch(`/api/finanzas/documentos?payment=${charge.id}`, {cache: "no-store", signal});
    const body = await r.json();
    if (!r.ok) throw new Error(body.error || "No se pudo consultar el RH");
    return body as Receipt[];
  }, [charge.id]);
  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal).then(setDocs).catch(e => {
      if (!controller.signal.aborted) setError(e.message);
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refresh]);
  const linked = docs.filter(d => d.charge_id === charge.id);
  const current = linked.find(d => d.status !== "rejected");
  const available = docs.filter(d => !d.charge_id && d.status !== "rejected");

  async function save(upload: boolean) {
    if (inFlight.current || disabled) return;
    setError(""); setNotice("");
    const f = new FormData();
    if (upload) {
      const attachment = file.current?.files?.[0];
      if (!attachment || !number.current?.value.trim() || !period.current?.value) {
        setError("Adjunta el archivo e indica el número y periodo del RH."); return;
      }
      if (attachment.size > 8388608) { setError("El archivo debe pesar como máximo 8 MB."); return; }
      if (![number, period, withholding].every(ref => ref.current?.reportValidity())) return;
      f.set("file", attachment); f.set("kind", "rh"); f.set("for_charge_id", charge.id);
      f.set("number", number.current.value); f.set("period", period.current.value);
      f.set("gross", String(charge.base + charge.tax)); f.set("currency", charge.currency);
      f.set("withholding", String(Math.round(Number(withholding.current?.value || 0) * 100)));
    } else if (!selected) { setError("Selecciona el RH que corresponde a este pago."); return; }
    inFlight.current = true; setBusy(true); onBusy(true);
    try {
      const r = await fetch(upload ? "/api/finanzas/documentos" : "/api/finanzas", {
        method: "POST",
        ...(upload ? {body: f} : {headers: {"Content-Type": "application/json"}, body: JSON.stringify({action: "assignReceipt", id: selected, charge_id: charge.id, requestId: crypto.randomUUID()})}),
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error || "No se pudo guardar el RH");
      setEditing(false); setSelected("");
      setNotice("RH guardado y vinculado. El pago todavía no se ha registrado.");
      window.dispatchEvent(new Event("rh-updated"));
      try { setDocs(await refresh()); } catch { setError("El RH se guardó. Pulsa Actualizar RH para verlo; no vuelvas a subirlo."); }
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo guardar el RH"); }
    finally { inFlight.current = false; setBusy(false); onBusy(false); }
  }

  return <section className={styles.paymentReceipt} aria-label="RH del pago" onKeyDown={e => {
    if (e.key === "Enter" && (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) e.preventDefault();
  }}>
    <h3>📄 RH del pago</h3>
    <p className={styles.hint}>Recibo por honorarios del integrante. Adjuntarlo no marca el pago como realizado.</p>
    {loading ? <p role="status">Consultando RH…</p> : <>
      {current ? <div className={styles.receiptInfo}>
        <strong>RH {current.number} · {current.status === "reviewed" ? "Revisado" : "Recibido"}</strong>
        <span>{current.member_name} · {current.period} · {amount(current.gross, current.currency)}</span>
        <a href={`/api/finanzas/documentos/${current.id}`} target="_blank" rel="noopener noreferrer">Ver / descargar RH ↗</a>
      </div> : <>
        <p><strong>Este pago todavía no tiene un RH vinculado.</strong></p>
        {available.length > 0 && <div className={styles.receiptInfo}>
          <label>RH ya subido por el integrante
            <select aria-label="RH ya subido por el integrante" value={selected} disabled={busy || disabled} onChange={e => setSelected(e.target.value)}>
              <option value="">Selecciona el recibo correspondiente</option>
              {available.map(d => <option key={d.id} value={d.id}>{d.number} · {d.period} · {amount(d.gross, d.currency)}</option>)}
            </select>
          </label>
          <button type="button" disabled={!selected || busy || disabled} onClick={() => void save(false)}>Vincular RH a este pago</button>
        </div>}
        {!editing && <button type="button" disabled={busy || disabled} onClick={() => setEditing(true)}>Adjuntar RH</button>}
        {editing && <fieldset className={styles.receiptFields} disabled={busy || disabled}>
          <legend>Adjuntar recibo al integrante de este pago</legend>
          <label>Archivo del RH (PDF o imagen, hasta 8 MB)<input ref={file} type="file" accept="application/pdf,image/jpeg,image/png,image/webp"/></label>
          <label>Número del RH<input ref={number} placeholder="E001-123" maxLength={100}/></label>
          <label>Periodo del RH<input ref={period} type="month" defaultValue={charge.due.slice(0, 7)}/></label>
          <p>Importe bruto: <strong>{amount(charge.base + charge.tax, charge.currency)}</strong></p>
          <label>Retención indicada en el RH<input ref={withholding} type="number" min="0" max={(charge.base + charge.tax) / 100} step="0.01" defaultValue="0"/></label>
          <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={() => void save(true)}>{busy ? "Adjuntando…" : "Guardar RH"}</button>
            <button type="button" onClick={() => setEditing(false)}>Cancelar adjunto</button>
          </div>
        </fieldset>}
      </>}
      {linked.filter(d => d.status === "rejected").map(d => <p key={d.id} className={styles.hint}>RH {d.number} observado: {d.review_note || "Requiere corrección"}. <a href={`/api/finanzas/documentos/${d.id}`} target="_blank" rel="noopener noreferrer">Ver anterior</a></p>)}
    </>}
    {notice && <p role="status">{notice}</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    <button type="button" disabled={busy || disabled || loading} onClick={async () => {
      setLoading(true); setError("");
      try { setDocs(await refresh()); } catch(e) { setError(e instanceof Error ? e.message : "No se pudo consultar el RH"); }
      finally { setLoading(false); }
    }}>Actualizar RH</button>
  </section>;
}

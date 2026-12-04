"use client";
import { PaymentDetailsButton } from '@/components/finance/PaymentDetails';
import { useRef, useState, type FormEvent } from "react";
import { amount, today, type Receipt, type ReceiptPayment, type Charge } from "@/lib/finanzas/model";
import styles from "./receipts.module.css";
import { rhDateLabel, type RHRequirement } from '@/lib/finanzas/rh-requirement-model';
export const paymentLabels = {unlinked:'Por vincular al pago', pending:'Pendiente de pago', partial:'Pago parcial',paid:'Pagado',void:'Pago anulado'};
export function PaymentStatus({payment:p,currency}:{payment:ReceiptPayment;currency:string}) {
  return <div className={styles.payment}>
    <span className={styles.badge} data-state={p.state}>{paymentLabels[p.state]}</span>
    {p.state==='unlinked' ? <small>Pedro o Nayeli vincularán este RH con el pago correspondiente.</small> : <>
      <div className={styles.totals}><span>Registrado<strong>{amount(p.paid,currency)}</strong></span><span>Por pagar<strong>{amount(p.remaining,currency)}</strong></span></div>
      {!!p.history.length && <small>Último pago registrado: {p.history.at(-1)!.date}</small>}
      {(p.history.length>0 || p.prior>0) && <details><summary>Ver pagos registrados</summary>
        {p.prior>0 && <p>Abono anterior: {amount(p.prior,currency)} (sin fecha detallada).</p>}
        <ul className={styles.history}>{p.history.map(h=><li key={h.id}><time>{h.date}</time><span>{amount(h.amount,currency)}{h.credit>0 && <small>Más {amount(h.credit,currency)} acreditados por retención/detracción.</small>}</span></li>)}</ul>
      </details>}
    </>}
  </div>;
}
export function DocumentsPanel({initial,charges=[],manager,month,onReview,onAssign,onPay,onChange,requirement,uploadOnly=false}:{
  initial:Receipt[]; charges?: {id:string;title:string}[];manager:boolean;month:string;
  onReview?:(id:string,status:string,note:string)=>Promise<void>;
  onAssign?:(id:string,chargeId:string|null,due?:string)=>Promise<void>;
  onPay?:(id:string)=>Promise<void>;
  onChange?:()=>Promise<void>;
  requirement?: RHRequirement | null;
  uploadOnly?: boolean;
}) {
  const [local,setLocal]=useState<{source:Receipt[];rows:Receipt[]}|null>(null);
  const docs=local?.source===initial?local.rows:initial;
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState(''),[review,setReview]=useState<string|null>(null),[assign,setAssign]=useState<string|null>(null),[create,setCreate]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null),inFlight=useRef(false);
  async function refresh(){
    const r=await fetch('/api/finanzas/documentos'+(manager?'':'?mine=1'),{cache:'no-store'}),j=await r.json();
    if(!r.ok)throw Error(j.error||'No se pudo actualizar');
    setLocal({source:initial,rows:j});
  }
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(inFlight.current)return;inFlight.current=true;setBusy(true);setError('');setSuccess('');
    const form=e.currentTarget;
    try {
      const f=new FormData(form);
      f.set('gross',String(Math.round(Number(f.get('gross'))*100)));
      f.set('withholding',String(Math.round(Number(f.get('withholding')||0)*100)));
      const r=await fetch('/api/finanzas/documentos',{method:'POST',body:f}),j=await r.json();
      if(!r.ok)throw Error(j.error||'No se pudo subir el RH');
      form.reset();dialog.current?.close();setSuccess('RH recibido. Verás aquí el estado y los pagos que registre administración.');
      window.dispatchEvent(new Event('rh-updated'));
      try {await refresh();await onChange?.();} catch {setError('El RH se guardó, pero el historial no pudo actualizarse. Pulsa Actualizar; no vuelvas a subirlo.');}
    }catch(e){setError((e as Error).message);}finally{inFlight.current=false;setBusy(false);}
  }
  async function perform(fn:()=>Promise<void>){
    if(inFlight.current)return;inFlight.current=true;setBusy(true);setError('');setSuccess('');
    try {await fn();setReview(null);setAssign(null);await refresh();setSuccess('Historial actualizado.');}
    catch(e){setError((e as Error).message);}finally{inFlight.current=false;setBusy(false);}
  }
  function available(d:Receipt){return (charges as Charge[]).filter(c=>c.kind==='expense' && c.member_id===d.member_id && c.currency===d.currency && c.base+c.tax===d.gross && c.state!=='void' && !docs.some(x=>x.id!==d.id && x.charge_id===c.id && x.status!=='rejected'));}
  return <section className={styles.section}>
    <header className={styles.heading}>{!uploadOnly && <div><h2>{manager?'RH del equipo y documentos':'Mis recibos por honorarios'}</h2><p>{manager?'Revisa el RH, vincúlalo con el pago y registra el abono realizado.':'Adjunta tu RH en PDF o imagen. La revisión y el pago se muestran por separado.'}</p></div>}
      <button className={styles.primary} onClick={()=>{setError('');dialog.current?.showModal();}}>＋ {manager?'Subir documento':'Subir RH'}</button>
    </header>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {success && <p className={styles.success} role="status">{success}</p>}
    {!uploadOnly && <div className={styles.grid}>{docs.map(d=><article className={styles.card} key={d.id}>
      <header className={styles.cardHead}><div>{manager && <small>{d.member_name}</small>}<h3>{d.kind==='rh'?'RH':'Comprobante'} {d.number}</h3><small>Periodo: {d.period}</small></div><strong>{amount(d.gross,d.currency)}</strong></header>
      <small>Neto del documento: {amount(d.gross-d.withholding,d.currency)}</small>
      {d.payroll_due && <small>RH para el pago del {rhDateLabel(d.payroll_due)}</small>}
      <div className={styles.review}><span className={styles.badge} data-state={d.status}>{d.status==='received'?'Recibido':d.status==='reviewed'?'Revisado':'Requiere corrección'}</span>{d.review_note && <p>{d.review_note}</p>}</div>
      {d.charge_title && <small>{d.charge_title}</small>}
      <PaymentStatus payment={d.payment} currency={d.currency}/>
      <div className={styles.actions}><a href={'/api/finanzas/documentos/'+d.id}>Ver / descargar RH ↗</a>
        {manager && d.kind==='rh' && <PaymentDetailsButton memberId={d.member_id} name={d.member_name}/> }
        {manager && <button disabled={busy} onClick={()=>setReview(review===d.id?null:d.id)}>Revisar</button>}
        {manager && d.kind==='rh' && !d.charge_id && d.status!=='rejected' && <button disabled={busy} onClick={()=>{setAssign(assign===d.id?null:d.id);setCreate(false);}}>Vincular pago</button>}
        {manager && d.charge_id && d.status!=='rejected' && ['pending','partial'].includes(d.payment.state) && <button disabled={busy} className={styles.primary} onClick={()=>void perform(async()=>{await onPay?.(d.charge_id!);})}>Registrar pago</button>}
      </div>
      {manager && review===d.id && <form className={styles.inlineForm} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void perform(async()=>{await onReview?.(d.id,String(f.get('status')),String(f.get('note')));});}}>
        <label>Revisión<select name="status" defaultValue={d.status==='rejected'?'rejected':'reviewed'}><option value="reviewed">Revisado</option><option value="rejected">Requiere corrección</option></select></label>
        <label>Nota para el integrante<input name="note" required maxLength={300} defaultValue={d.review_note}/></label><button disabled={busy}>Guardar revisión</button>
      </form>}
      {manager && assign===d.id && <form className={styles.inlineForm} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void perform(async()=>{await onAssign?.(d.id,create?null:String(f.get('charge_id')),create?String(f.get('due')):undefined);});}}>
        <label>Cómo vincular<select value={create?'new':'existing'} onChange={e=>setCreate(e.target.value==='new')}><option value="existing">Usar pago existente</option><option value="new">Crear un pendiente nuevo</option></select></label>
        {create?<><p>Solo si este servicio aún no figura en Gastos y equipo. Crea una obligación, sin registrar salida de dinero.</p><label>Fecha prevista<input type="date" name="due" required defaultValue={today()}/></label></>:<label>Pago del integrante<select name="charge_id" required defaultValue=""><option value="">Selecciona el pago</option>{available(d).map(c=><option key={c.id} value={c.id}>{c.title} · {c.due}</option>)}</select><small>Solo pagos del mismo integrante, moneda e importe. Los ya pagados también pueden vincularse.</small></label>}
        <button disabled={busy}>{create?'Crear pendiente y vincular':'Vincular RH'}</button>
      </form>}
    </article>)}</div>}
    {!docs.length && !requirement && <div className={styles.empty}><h3>Aún no hay recibos</h3><p>Usa “Subir RH” para adjuntar el primero. Aquí quedarán el documento, su revisión y sus pagos.</p></div>}
    <dialog className={styles.dialog} ref={dialog} aria-labelledby="rh-upload-title" onCancel={e=>{if(busy)e.preventDefault();}}>
      <header className={styles.heading}><h2 id="rh-upload-title">{manager?'Subir documento':'Subir RH'}</h2><button type="button" disabled={busy} aria-label="Cerrar formulario" onClick={()=>dialog.current?.close()}>✕</button></header>
      <p>PDF, JPG, PNG o WebP, máximo 8 MB. Subir el archivo no lo marca como pagado.</p>
      {requirement && <p><strong>Para gestionar tu pago del {rhDateLabel(requirement.due)}.</strong> Envía el RH correspondiente a esta fecha.</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      <form className={styles.form} onSubmit={submit}><fieldset disabled={busy}>
        {manager?<label>Tipo<select name="kind"><option value="rh">Mi recibo por honorarios</option><option value="expense">Comprobante de gasto</option></select></label>:<input type="hidden" name="kind" value="rh"/>}
        {requirement && <input type="hidden" name="payroll_due" value={requirement.due}/>}
        <label>Archivo<input name="file" type="file" required accept="application/pdf,image/png,image/jpeg,image/webp"/></label>
        <div className={styles.fields}><label>Número del RH<input name="number" required maxLength={100} placeholder="E001-123"/></label><label>Periodo<input type="month" name="period" defaultValue={requirement?.due.slice(0,7) ?? month} required/></label>
        <label>Importe bruto<input type="number" name="gross" min="0.01" step="0.01" required inputMode="decimal" defaultValue={requirement ? requirement.gross/100 : undefined}/></label><label>Moneda<select name="currency" defaultValue={requirement?.currency ?? 'PEN'}><option value="PEN">Soles</option><option value="USD">Dólares</option></select></label></div>
        {requirement ? <input type="hidden" name="charge_id" value={requirement.chargeId ?? ''}/> : <label>Pago correspondiente (opcional)<select name="charge_id"><option value="">Administración lo vinculará</option>{charges.map(c=><option value={c.id} key={c.id}>{c.title}</option>)}</select></label>}
        <details><summary>¿Tu documento tiene retención?</summary><label>Retención indicada en el RH<input type="number" name="withholding" min="0" step="0.01" defaultValue="0" inputMode="decimal"/></label></details>
        <button className={styles.primary} type="submit">{busy?'Guardando…':'Subir RH'}</button>
      </fieldset></form>
    </dialog>
  </section>;
}

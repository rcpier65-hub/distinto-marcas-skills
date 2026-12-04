"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Receipt, MemberPayment } from "@/lib/finanzas/model";
import { amount } from "@/lib/finanzas/model";
import { DocumentsPanel, PaymentStatus } from "../finanzas/documents-panel";
import styles from "../finanzas/receipts.module.css";
import type { RHRequirement } from '@/lib/finanzas/rh-requirement-model';
type Data = {documents:Receipt[]; payments:MemberPayment[]; requirement?: RHRequirement | null};
export function MemberReceipts({initial,month}:{initial:Data;month:string}) {
  const [data,setData]=useState(initial),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const pending=useRef(false);
  const refresh=useCallback(async()=>{
    if(pending.current) return;
    pending.current=true;setBusy(true);
    try {
      const r=await fetch('/api/finanzas/documentos?mine=1&summary=1',{cache:'no-store'});
      const j=await r.json();if(!r.ok)throw Error(j.error||'No se pudo actualizar');
      setData(j);setError('');
    } catch {setError('No se pudo actualizar. Se conserva la última lectura; vuelve a intentarlo.');}
    finally {pending.current=false;setBusy(false);}
  },[]);
  useEffect(()=>{
    const update=()=>{if(document.visibilityState==='visible' && navigator.onLine) void refresh();};
    const timer=setInterval(update,30000);
    window.addEventListener('focus',update);window.addEventListener('online',update);
    document.addEventListener('visibilitychange',update);
    return()=>{clearInterval(timer);window.removeEventListener('focus',update);window.removeEventListener('online',update);document.removeEventListener('visibilitychange',update);};
  },[refresh]);
  return <>
    <div className={styles.toolbar}><span>Los estados se actualizan al registrar cada pago.</span><button onClick={()=>void refresh()} disabled={busy}>{busy?'Actualizando…':'Actualizar'}</button></div>
    {error && <p role="alert">{error}</p>}
    <DocumentsPanel initial={data.documents} manager={false} month={month} onChange={refresh} requirement={data.requirement}
      charges={data.payments.filter(p=>p.payment.state!=='void').map(p=>({id:p.id,title:`${p.title} · ${p.due} · ${amount(p.payment.total,p.currency)}`}))}/>
    <section className={styles.section}>
      <h2>Mis pagos</h2><p>Pagos previstos y registrados a tu nombre, incluso si todavía no adjuntaste el RH.</p>
      <div className={styles.grid}>{data.payments.map(p=><article className={styles.card} key={p.id}>
        <h3>{p.title}</h3><small>Fecha prevista: {p.due}</small>
        <PaymentStatus payment={p.payment} currency={p.currency}/>
      </article>)}</div>
      {!data.payments.length && <p>Aún no hay pagos programados a tu nombre. Puedes subir tu RH para que lo vinculen.</p>}
    </section>
  </>;
}

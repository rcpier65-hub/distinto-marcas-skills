"use client";
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Mail, Paperclip, Send, ShieldCheck, RefreshCw, ArrowLeft } from 'lucide-react';
import { FINANCE_SENDER, MAX_NOTICE_FILE, noticeStatusLabels, type NoticeList, type PaymentNotice } from '@/lib/finanzas/payment-notice-model';
import styles from './payment-notices.module.css';

const defaultMessage='Hola,\n\nTe compartimos el comprobante de tu pago. Por favor, confirma la recepción.\n\nFinanzas · Distinto';
const stamp=(value:string)=>new Intl.DateTimeFormat('es-PE',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Lima'}).format(new Date(value));
async function fetchNotices(before?:string):Promise<NoticeList>{
  const r=await fetch('/api/finanzas/avisos'+(before?'?before='+before:''),{cache:'no-store'}),j=await r.json();
  if(!r.ok)throw Error(j.error||'No se pudo leer el historial.');
  return j;
}
export function PaymentNotices() {
  const [data,setData]=useState<NoticeList|null>(null),[selected,setSelected]=useState<PaymentNotice|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [file,setFile]=useState<File|null>(null),[preview,setPreview]=useState(''),[ready,setReady]=useState(false);
  const inFlight=useRef(false),top=useRef<HTMLDivElement>(null);
  async function load(before?:string) {
    const j=await fetchNotices(before);
    setData(old=>before&&old?{...j,notices:[...old.notices,...j.notices]}:j);
    setSelected(old=>old?j.notices.find(n=>n.id===old.id)||old:null);
  }
  useEffect(()=>{let active=true;void fetchNotices().then(j=>{if(active)setData(j);}).catch(e=>{if(active)setError(e.message);});return ()=>{active=false;};},[]);
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
  useEffect(()=>{
    if(!data?.notices.some(n=>n.status==='sending'))return;
    const timer=setInterval(()=>{void load().catch(()=>{});},5000);
    return ()=>clearInterval(timer);
  },[data]);
  function focusTop(){top.current?.scrollIntoView({behavior:'smooth',block:'start'});}
  async function prepare(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();if(inFlight.current)return;inFlight.current=true;setBusy(true);setError('');setNotice('');
    const form=e.currentTarget;
    try{
      if(!file || file.size>MAX_NOTICE_FILE)throw Error('Adjunta una captura o PDF de hasta 8 MB.');
      const r=await fetch('/api/finanzas/avisos',{method:'POST',body:new FormData(form)}),j=await r.json();
      if(!r.ok)throw Error(j.error||'No se pudo preparar el aviso.');
      setSelected(j);setReady(false);focusTop();await load();
    }catch(e){setError((e as Error).message);}finally{inFlight.current=false;setBusy(false);}
  }
  async function send() {
    if(inFlight.current||!selected||!ready)return;inFlight.current=true;setBusy(true);setError('');setNotice('');
    try{
      const r=await fetch('/api/finanzas/avisos/'+selected.id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmed:true})}),j=await r.json();
      if(!r.ok)throw Error(j.error||'No se pudo confirmar el resultado. Revisa el historial antes de intentar otra vez.');
      setSelected(j);setReady(false);
      setNotice(j.status==='sent'?'Enviado: Google aceptó el correo para su entrega.':j.status==='failed'?'Google rechazó el envío. Puedes revisarlo y reintentar.':'El envío está por verificar. No lo repitas para evitar duplicados.');
      try{await load();}catch{setError('El resultado está arriba. No se pudo actualizar la lista; pulsa Actualizar.');}
    }catch(e){setError((e as Error).message);try{await load();}catch{ /* Retain current draft. */ }}
    finally{inFlight.current=false;setBusy(false);}
  }
  const canSend=selected&&['draft','failed'].includes(selected.status)&&selected.attempts<3;
  return <section className={styles.panel} aria-label="Avisos privados de pago" ref={top}>
    <header className={styles.heading}><div><span className={styles.eyebrow}><ShieldCheck size={15}/> PRIVADO · FINANZAS</span><h2>Avisos de pago</h2><p>Adjunta el comprobante y envíalo desde <strong>{FINANCE_SENDER}</strong>.</p></div><Mail size={28}/></header>
    <p className={styles.privacy}>El historial queda en Finanzas para Pedro y Nayeli. El envío no usa el buzón de team@distintostudio.com.</p>
    {error&&<p className={styles.error} role="alert">{error}</p>}
    {notice&&<p className={styles.notice} role="status">{notice}</p>}
    {data&&!data.configured&&<p className={styles.pending}>El envío privado está pendiente de activar. Puedes preparar y guardar el aviso; todavía no se enviará.</p>}
    {!selected?<form onSubmit={prepare} className={styles.form}>
      <fieldset disabled={busy}>
        <label className={styles.upload}><Paperclip size={22}/><strong>Subir captura o comprobante</strong><span>JPG, PNG, WebP o PDF · hasta 8 MB</span><input type="file" name="file" required accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>{const f=e.target.files?.[0]||null;setFile(f);setPreview(f?.type.startsWith('image/')?URL.createObjectURL(f):'');}}/></label>
        {/* Local blob preview: never upload the image to an optimization service. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {file&&preview&&<img className={styles.preview} src={preview} alt="Captura seleccionada para el aviso"/>}
        <label>Correo del destinatario<input name="to" type="email" required autoComplete="email" placeholder="nombre@correo.com" maxLength={180}/></label>
        <label>Asunto<input name="subject" required maxLength={160} defaultValue="Comprobante de pago · Distinto"/></label>
        <label>Mensaje<textarea aria-label="Mensaje" name="message" required maxLength={3000} rows={6} defaultValue={defaultMessage}/></label>
        <button className={styles.primary} type="submit"><Mail size={18}/>{busy?'Preparando…':'Revisar antes de enviar'}</button>
      </fieldset>
    </form>:<div className={styles.review}>
      <button disabled={busy} onClick={()=>{setSelected(null);setFile(null);setPreview('');setNotice('');setError('');}}><ArrowLeft size={16}/> Preparar otro aviso</button>
      <h3>{noticeStatusLabels[selected.status]}</h3>
      <dl><dt>De</dt><dd>Finanzas · {FINANCE_SENDER}</dd><dt>Para</dt><dd><strong>{selected.recipient}</strong></dd><dt>Asunto</dt><dd>{selected.subject}</dd></dl>
      <details className={styles.emailPreview} open={canSend || undefined}><summary>Vista previa del correo corporativo</summary><p className={styles.hint}>Diseño del mensaje. La foto del remitente depende del servicio de correo.</p><iframe title="Vista previa del correo de Finanzas" src={'/api/finanzas/avisos/'+selected.id+'?vista=1'} sandbox="" referrerPolicy="no-referrer" loading="lazy"/></details>
      <a className={styles.attachment} href={'/api/finanzas/avisos/'+selected.id+'?archivo=1'}><Paperclip size={17}/> Ver / descargar comprobante · {Math.ceil(selected.size_bytes/1024)} KB</a>
      <p className={styles.hint}>Este aviso no registra una salida de dinero ni cambia el estado del RH. Registra el pago en Gastos y equipo.</p>
      {selected.status==='uncertain'&&<p className={styles.pending}>No pudimos confirmar si Google recibió el correo. Comprueba la recepción antes de preparar otro aviso.</p>}
      {selected.status==='failed'&&selected.attempts>=3&&<p className={styles.pending}>Se alcanzaron tres intentos. Revisa la configuración de correo antes de continuar.</p>}
      {canSend&&<><label className={styles.check}><input type="checkbox" checked={ready} disabled={busy} onChange={e=>setReady(e.target.checked)}/>Revisé el destinatario y el comprobante que voy a compartir.</label><button className={styles.primary} disabled={busy||!ready||!data?.configured} onClick={()=>void send()}><Send size={18}/>{busy?'Enviando…':selected.status==='failed'?'Reintentar envío':'Enviar comprobante'}</button></>}
    </div>}
    <div className={styles.history}>
      <div className={styles.heading}><div><h3>Historial privado</h3><p>Incluye avisos preparados y enviados · hora de Lima.</p></div><button disabled={busy} onClick={()=>{void load().catch(e=>setError(e.message));}} aria-label="Actualizar avisos"><RefreshCw size={18}/></button></div>
      {!data?<p>Cargando historial…</p>:!data.notices.length?<p>Aquí aparecerán tus avisos de pago.</p>:<ul>{data.notices.map(n=><li key={n.id}><button disabled={busy} className={styles.historyRow} onClick={()=>{setSelected(n);setReady(false);setNotice('');setError('');focusTop();}}><span><strong>{n.recipient}</strong><span>{n.subject}</span><small>{stamp(n.sent_at||n.created_at)}{n.sent_by_name?' · '+n.sent_by_name:''}</small></span><span className={styles.badge} data-state={n.status}>{noticeStatusLabels[n.status]}</span></button></li>)}</ul>}
      {data?.next&&<button disabled={busy} onClick={()=>{void load(data.next!).catch(e=>setError(e.message));}}>Ver anteriores</button>}
    </div>
  </section>;
}

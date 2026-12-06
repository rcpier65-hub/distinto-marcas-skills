'use client';
import {useCallback, useEffect, useRef, useState, type FormEvent} from 'react';
import {Wallet, Copy, Check} from 'lucide-react';
import {paymentKinds, paymentNames, paymentProfileInput, type PaymentKind, type PaymentProfile, type PaymentDestination} from '@/lib/finanzas/payment-profile-model';
import styles from './payment-details.module.css';

function useProfile(memberId?:string) {
  const [revision,setRevision]=useState(0);
  const [state,setState]=useState<{data:PaymentProfile|null;error:string;busy:boolean}>({data:null,error:'',busy:true});
  const url='/api/finanzas/datos-pago'+(memberId?'?memberId='+encodeURIComponent(memberId):'');
  useEffect(()=>{
    const controller=new AbortController();
    fetch(url,{cache:'no-store',signal:controller.signal}).then(async r=>{
      const data=await r.json();if(!r.ok)throw Error(data.error||'No se pudieron cargar los datos de pago');
      if(!controller.signal.aborted)setState({data,error:'',busy:false});
    }).catch(e=>{if(!controller.signal.aborted)setState(s=>({...s,error:e.message,busy:false}));});
    return()=>controller.abort();
  },[url,revision]);
  const refresh=useCallback(()=>{setState(s=>({...s,busy:true,error:''}));setRevision(n=>n+1);},[]);
  return {...state,refresh,saved:(data:PaymentProfile)=>setState({data,error:'',busy:false})};
}
function CopyValue({label,value}:{label:string;value:string}) {
  const [copied,setCopied]=useState(false),[error,setError]=useState(false);
  return <div className={styles.value}><div><small>{label}</small><strong>{value}</strong></div><button type="button" aria-label={'Copiar '+label} onClick={async()=>{try{await navigator.clipboard.writeText(value);setCopied(true);setError(false);}catch{setError(true);}}}>{copied?<Check size={16}/>:<Copy size={16}/>}</button>{error&&<small role="status">Selecciona el número para copiarlo.</small>}</div>;
}
function ProfileView({data}:{data:PaymentProfile}) {
  return <>
    {data.email?<div className={styles.card}><CopyValue label="Correo para comprobantes" value={data.email}/></div>:<p className={styles.explanation}>Falta registrar el correo donde recibirás los comprobantes de pago.</p>}
    {!data.destinations.length?<p>No hay datos de pago registrados todavía.</p>:<div className={styles.cards}>{data.destinations.map(d=><article className={styles.card} key={d.kind}>
      <header><strong>{paymentNames[d.kind]}</strong>{data.preferred===d.kind&&<span>Preferida</span>}</header>
      <p>Titular: <b>{d.holder}</b></p>
      {d.kind==='yape'?<CopyValue label="Celular Yape" value={d.phone}/>:<><small>{d.currency==='PEN'?'Cuenta en soles':'Cuenta en dólares'}</small>{d.account&&<CopyValue label={'Cuenta '+paymentNames[d.kind]} value={d.account}/>}{d.cci&&<CopyValue label={'CCI '+paymentNames[d.kind]} value={d.cci}/>}</>}
    </article>)}</div>}
    {data.updatedAt&&<small className={styles.updated}>Actualizado: {new Date(data.updatedAt).toLocaleString('es-PE',{timeZone:'America/Lima'})}</small>}
  </>;
}
export function PaymentDetailsPanel() {
  const p=useProfile(),[editing,setEditing]=useState(false),[success,setSuccess]=useState(false);
  return <section className={styles.section} aria-labelledby="payment-details-title">
    <header className={styles.heading}><div><h2 id="payment-details-title"><Wallet size={21}/> Datos para recibir mi pago</h2><p>Actualiza tus cuentas y el correo para recibir tus comprobantes. Solo tú, Pedro y Nayeli pueden ver estos datos.</p></div>
      <button type="button" className={styles.primary} disabled={!p.data||p.busy} onClick={()=>{setEditing(true);setSuccess(false);}}>{p.data?.destinations.length?'Editar datos':'Agregar datos de pago'}</button>
    </header>
    {p.busy&&<p role="status">Cargando datos de pago…</p>}{p.error&&<p className={styles.error} role="alert">{p.error}</p>}
    {p.data&&<ProfileView data={p.data}/>}{success&&<p className={styles.success} role="status">Datos de pago guardados. Administración ya puede consultarlos.</p>}
    <button type="button" className={styles.refresh} disabled={p.busy} onClick={p.refresh}>Actualizar datos</button>
    {editing&&p.data&&<ProfileForm profile={p.data} onClose={()=>setEditing(false)} onSaved={data=>{p.saved(data);setSuccess(true);setEditing(false);}}/>}
  </section>;
}
// En administración solo se consultan los datos actuales; cada integrante edita los suyos.
export function PaymentDetailsButton({memberId,name}:{memberId:string;name:string}) {
  const [open,setOpen]=useState(false);
  return <><button type="button" onClick={()=>setOpen(true)}>Datos para pagar</button>{open&&<MemberProfileDialog memberId={memberId} name={name} onClose={()=>setOpen(false)}/>}</>;
}
export function PaymentDestinationDetails({memberId}:{memberId:string}) {
  const p=useProfile(memberId);
  return <section className={styles.section} aria-label="Cuentas de destino del pago">
    <header className={styles.heading}><h2><Wallet size={20}/> Cuentas para pagar{p.data?' a '+p.data.name:''}</h2></header>
    <p className={styles.explanation}>Copia la cuenta o el CCI para hacer la transferencia. Comprueba el titular y la moneda en tu banco antes de enviarla.</p>
    {p.busy&&<p role="status">Cargando cuentas…</p>}{p.error&&<p className={styles.error} role="alert">{p.error}</p>}
    {p.data&&!p.busy&&!p.error&&<ProfileView data={p.data}/>}
    <button type="button" className={styles.refresh} disabled={p.busy} onClick={p.refresh}>Actualizar cuentas</button>
  </section>;
}
function MemberProfileDialog({memberId,name,onClose}:{memberId:string;name:string;onClose:()=>void}) {
  const p=useProfile(memberId),dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const d=dialog.current;d?.showModal();return()=>d?.close();},[]);
  return <dialog ref={dialog} className={styles.dialog} onCancel={onClose} aria-label={'Datos para pagar a '+name}>
    <header className={styles.heading}><h2>Datos para pagar a {name}</h2><button type="button" aria-label="Cerrar datos de pago" onClick={onClose}>✕</button></header>
    <p>Datos de pago actuales del integrante. Revisa el titular y la moneda antes de realizar el abono.</p>
    {p.busy&&<p role="status">Cargando…</p>}{p.error&&<p className={styles.error} role="alert">{p.error}</p>}{p.data&&<ProfileView data={p.data}/>}
    <button type="button" disabled={p.busy} onClick={p.refresh}>Actualizar datos</button>
  </dialog>;
}
type Draft={enabled:boolean;holder:string;phone:string;account:string;cci:string;currency:'PEN'|'USD'};
function ProfileForm({profile,onClose,onSaved}:{profile:PaymentProfile;onClose:()=>void;onSaved:(data:PaymentProfile)=>void}) {
  const dialog=useRef<HTMLDialogElement>(null),pending=useRef(false);
  const [draft,setDraft]=useState<Record<PaymentKind,Draft>>(()=>Object.fromEntries(paymentKinds.map(kind=>{const d=profile.destinations.find(d=>d.kind===kind);return [kind,{enabled:!!d,holder:d?.holder??profile.name,phone:d?.kind==='yape'?d.phone:'',account:d&&d.kind!=='yape'?d.account:'',cci:d&&d.kind!=='yape'?d.cci:'',currency:d&&d.kind!=='yape'?d.currency:'PEN'}];})) as Record<PaymentKind,Draft>);
  const [preferred,setPreferred]=useState<PaymentKind|null>(profile.preferred),[email,setEmail]=useState(profile.email??''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{const d=dialog.current;d?.showModal();return()=>d?.close();},[]);
  function change(kind:PaymentKind,patch:Partial<Draft>){setDraft(s=>({...s,[kind]:{...s[kind],...patch}}));}
  function enable(kind:PaymentKind,value:boolean){change(kind,{enabled:value});if(value&&!preferred)setPreferred(kind);if(!value&&preferred===kind)setPreferred(paymentKinds.find(k=>k!==kind&&draft[k].enabled)??null);}
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();if(pending.current)return;setError('');
    const destinations:PaymentDestination[]=paymentKinds.filter(k=>draft[k].enabled).map(kind=>{const d=draft[kind];return kind==='yape'?{kind,holder:d.holder,phone:d.phone}:{kind,holder:d.holder,account:d.account,cci:d.cci,currency:d.currency};});
    const parsed=paymentProfileInput.safeParse({version:profile.version,email,destinations,preferred});
    if(!parsed.success){setError(parsed.error.issues[0].message);return;}
    pending.current=true;setBusy(true);
    try{const r=await fetch('/api/finanzas/datos-pago',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(parsed.data)});const j=await r.json();if(!r.ok)throw Error(j.error||'No se pudieron guardar los datos');onSaved(j);}
    catch(e){setError(e instanceof Error?e.message:'No se pudo guardar. Tus datos siguen en el formulario.');}
    finally{pending.current=false;setBusy(false);}
  }
  return <dialog ref={dialog} className={styles.dialog} onCancel={e=>{if(busy)e.preventDefault();else onClose();}} aria-labelledby="payment-edit-title">
    <header className={styles.heading}><h2 id="payment-edit-title">Mis datos de pago</h2><button type="button" disabled={busy} aria-label="Cerrar formulario de pago" onClick={onClose}>✕</button></header>
    <p>Activa únicamente las opciones que uses. Puedes guardar una o varias.</p>
    <form className={styles.form} onSubmit={submit}><fieldset disabled={busy} className={styles.formBody}>
      <section className={styles.method}>
        <label>Correo para recibir comprobantes<input type="email" required value={email} maxLength={180} autoComplete="email" placeholder="tucorreo@ejemplo.com" onChange={e=>setEmail(e.target.value)}/></label>
        <p className={styles.explanation}>Administración usará este correo para enviarte el comprobante del pago. No cambia tu correo de acceso a la app.</p>
      </section>
      {paymentKinds.map(kind=>{const d=draft[kind];return <section className={styles.method} key={kind}>
        <label className={styles.toggle}><input type="checkbox" checked={d.enabled} onChange={e=>enable(kind,e.target.checked)}/> Registrar {paymentNames[kind]}</label>
        {d.enabled&&<div className={styles.inputs}>
          <label>Titular de {paymentNames[kind]}<input value={d.holder} required maxLength={120} autoComplete="off" onChange={e=>change(kind,{holder:e.target.value})}/></label>
          {kind==='yape'?<label>Celular Yape<input type="tel" inputMode="tel" value={d.phone} required maxLength={20} placeholder="9 dígitos" onChange={e=>change(kind,{phone:e.target.value})}/></label>:<>
            <label>Cuenta {paymentNames[kind]}<input inputMode="numeric" value={d.account} maxLength={40} autoComplete="off" placeholder="Número de cuenta" onChange={e=>change(kind,{account:e.target.value})}/></label>
            <label>CCI {paymentNames[kind]} (opcional)<input inputMode="numeric" value={d.cci} maxLength={40} autoComplete="off" placeholder="20 dígitos" onChange={e=>change(kind,{cci:e.target.value})}/></label>
            <label>Moneda de {paymentNames[kind]}<select value={d.currency} onChange={e=>change(kind,{currency:e.target.value as 'PEN'|'USD'})}><option value="PEN">Soles</option><option value="USD">Dólares</option></select></label>
            <small>Puedes registrar el número de cuenta, el CCI o ambos.</small>
          </>}
        </div>}
      </section>;})}
      {paymentKinds.some(k=>draft[k].enabled)&&<label>Opción preferida<select required value={preferred??''} onChange={e=>setPreferred(e.target.value as PaymentKind)}><option value="">Selecciona una opción</option>{paymentKinds.filter(k=>draft[k].enabled).map(k=><option value={k} key={k}>{paymentNames[k]}</option>)}</select></label>}
      {error&&<p className={styles.error} role="alert">{error}</p>}
    </fieldset><footer className={styles.footer}><button type="button" disabled={busy} onClick={onClose}>Cancelar</button><button type="submit" disabled={busy} className={styles.primary}>{busy?'Guardando…':'Guardar datos de pago'}</button></footer></form>
  </dialog>;
}

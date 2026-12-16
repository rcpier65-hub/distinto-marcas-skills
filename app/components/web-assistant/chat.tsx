'use client'
import {useCallback,useEffect,useRef,useState} from 'react'
import {ArrowUpRight,Check,MessageCircle,Plus,RefreshCw,Send,Sparkles,X} from 'lucide-react'
import dynamic from 'next/dynamic'
import {JDH_BRAND} from '@/lib/web-images/model'
import {fieldLabels,type PilotState,type RequestRow} from '@/lib/web-assistant/model'

const count=(n:number)=>n.toLocaleString('es-PE')
function errorLabel(r:RequestRow) {
  if(r.status==='uncertain') return 'La respuesta quedó pendiente de verificación. Su cupo sigue reservado para evitar un doble consumo. No se aplicó ningún cambio.'
  if(r.status==='processing') return 'Preparando propuesta… Puedes cerrar este panel y volver.'
  if(r.error_code==='provider_quota') return 'La conexión de IA no tiene saldo disponible. La agencia debe revisar su cuenta de API.'
  if(r.status==='failed') return 'No se pudo preparar una propuesta válida. Puedes iniciar otra solicitud.'
  return ''
}

type AssistantProps={brandId:string;embedded?:boolean;onVisibilityChange?:()=>void}
const Maintenance=dynamic(()=>import('@/components/web-prices/maintenance'))
export function WebAssistant(props:AssistantProps) {
  if(props.brandId===JDH_BRAND)return <Maintenance embedded={props.embedded} onVisibilityChange={props.onVisibilityChange}/>
  return <Pilot {...props}/>
}

function Pilot({brandId,embedded=false,onVisibilityChange}:AssistantProps) {
  const [state,setState]=useState<PilotState|null>(null),[open,setOpen]=useState(false)
  const [error,setError]=useState(''),[text,setText]=useState(''),[busy,setBusy]=useState(false)
  const [parent,setParent]=useState<string|null>(null),[selected,setSelected]=useState<string|null>(null)
  const [retry,setRetry]=useState<{id:string;text:string;parent:string|null}|null>(null)
  const dialog=useRef<HTMLDialogElement>(null),input=useRef<HTMLTextAreaElement>(null),flight=useRef(false)
  const endpoint=`/api/cliente/asistente-web?brandId=${encodeURIComponent(brandId)}`
  const refresh=useCallback(async(signal?:AbortSignal)=>{
    const r=await fetch(endpoint,{cache:'no-store',signal});const data=await r.json()
    if(!r.ok) {if(embedded)throw new Error(data.error||'No se pudo cargar el piloto.');return}
    setState(data)
  },[endpoint,embedded])
  // State changes only after the asynchronous fetch resolves; cancel on unmount.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(()=>{const c=new AbortController();void refresh(c.signal).catch(e=>{if(!c.signal.aborted)setError(e.message)});return()=>c.abort()},[refresh])
  useEffect(()=>{if(open&&!dialog.current?.open)dialog.current?.showModal();if(!open&&dialog.current?.open)dialog.current?.close()},[open])
  const processing=state?.requests.some(r=>r.status==='processing')
  useEffect(()=>{
    if(!processing||(!open&&!embedded))return
    const t=setInterval(()=>{if(document.visibilityState==='visible')void refresh().catch(()=>{})},4000)
    return()=>clearInterval(t)
  },[processing,open,embedded,refresh])

  async function post(body:Record<string,unknown>) {
    if(flight.current)return
    flight.current=true;setBusy(true);setError('')
    try {
      const r=await fetch('/api/cliente/asistente-web',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,brandId})})
      const data=await r.json();if(!r.ok)throw new Error(data.error||'No se pudo completar la operación.')
      setState(data)
      if(body.action==='toggle')onVisibilityChange?.()
      if(body.action==='message'){
        setText('');setRetry(null);setSelected(String(body.requestId))
        const item=data.requests.find((r:RequestRow)=>r.id===body.requestId)
        setParent(item?.status==='ready'?item.id:null)
      }
    }catch(e){setError(e instanceof Error?e.message:'No se pudo conectar.');void refresh().catch(()=>{})}finally{flight.current=false;setBusy(false)}
  }
  function send(){
    if(!text.trim()||busy)return
    const pending=retry??{id:crypto.randomUUID(),text:text.trim(),parent}
    setRetry(pending)
    void post({action:'message',requestId:pending.id,text:pending.text,parentId:pending.parent})
  }
  function newRequest(){setParent(null);setSelected(null);setRetry(null);setText('');setError('');input.current?.focus()}
  const active=state?.requests.find(r=>r.id===(selected??parent))
  const used=(state?.used??0)+(state?.reserved??0)
  const panel=<>
    <header className="flex shrink-0 items-center gap-3 border-b border-violet-100 p-4">
      <span className="rounded-2xl bg-violet-100 p-2.5 text-violet-700"><Sparkles size={22}/></span>
      <div className="min-w-0 flex-1"><h2 id={`assistant-${brandId}`} className="font-semibold text-slate-950">Asistente web</h2><p className="truncate text-xs text-slate-500">{state?.brand.nombre??'Distinto'} · Piloto</p></div>
      <button aria-label="Actualizar consumo e historial" title="Actualizar" disabled={busy} onClick={()=>void refresh().catch(e=>setError(e.message))} className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl p-2 hover:bg-slate-100"><RefreshCw size={18}/></button>
      {!embedded&&<button aria-label="Cerrar asistente" onClick={()=>setOpen(false)} className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl p-2 hover:bg-slate-100"><X size={22}/></button>}
    </header>
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"><strong>Espacio de prueba</strong><p className="mt-1 text-xs leading-relaxed">Trabajamos sobre un ejemplo. Aplicar una propuesta solo cambia este borrador; todavía no publica en tu tienda.</p></div>
      {state&&<>
        <section aria-label="Cupo mensual" className="space-y-2">
          <div className="flex justify-between gap-2 text-xs"><span>{count(state.remaining)} tokens disponibles</span><span className="text-slate-500">de {count(state.monthlyLimit)}</span></div>
          <div role="progressbar" aria-label="Consumo del cupo mensual" aria-valuemin={0} aria-valuemax={state.monthlyLimit} aria-valuenow={used} className="h-2 w-full overflow-hidden rounded-full bg-violet-100"><div className="h-full rounded-full bg-violet-600" style={{width:`${Math.min(100,used/state.monthlyLimit*100)}%`}}/></div>
          <p className="text-xs text-slate-500">{count(state.used)} usados{state.reserved>0?` · ${count(state.reserved)} reservados`:''} · máximo {count(state.requestLimit)} por solicitud</p>
          {used>=state.monthlyLimit*.8&&<p role="status" className="text-xs font-medium text-amber-800">Has utilizado o reservado al menos el 80% de tu cupo.</p>}
        </section>
        {state.owner&&<label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-violet-50 p-3 text-sm"><span>Mostrar piloto al cliente</span><input aria-label="Mostrar piloto al cliente" type="checkbox" checked={state.enabled} disabled={busy} onChange={e=>void post({action:'toggle',enabled:e.target.checked})}/></label>}
        <details className="rounded-2xl border border-slate-200 bg-white p-3">
          <summary className="cursor-pointer text-sm font-medium">Ver borrador de prueba · versión {state.revision}</summary>
          <div className="mt-3 rounded-xl bg-slate-50 p-4"><p className="text-[10px] uppercase tracking-widest text-violet-600">Ejemplo · {state.brand.nombre}</p><h3 className="mt-2 break-words text-xl font-semibold">{state.draft.headline}</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-600">{state.draft.description}</p><span className="mt-4 inline-block rounded-lg bg-violet-600 px-4 py-2 text-sm text-white">{state.draft.button}</span></div>
        </details>
        {!active&&<div className="space-y-3 py-2"><h3 className="text-lg font-semibold">¿Qué te gustaría cambiar?</h3><p className="text-sm text-slate-500">Prueba con el título, la descripción o el botón. Verás el antes y el después para decidir.</p><button className="w-full rounded-xl border border-violet-200 bg-violet-50 p-3 text-left text-sm text-violet-800" onClick={()=>{setText('Cambia el texto del botón a Ver catálogo');input.current?.focus()}}>Cambia el botón a «Ver catálogo» <ArrowUpRight size={14} className="inline"/></button></div>}
        {active&&<article className="space-y-3">
          <p className="ml-8 whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-violet-600 p-3 text-sm text-white">{active.prompt}</p>
          {errorLabel(active)&&<p role="status" className="rounded-xl bg-slate-100 p-3 text-sm">{errorLabel(active)}</p>}
          {active.result&&<><p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{active.result.reply}</p>
            {active.result.changes.map(c=><div key={c.field} className="overflow-hidden rounded-xl border border-violet-100 text-sm"><p className="bg-violet-50 px-3 py-2 font-medium">{fieldLabels[c.field]}</p><div className="space-y-3 p-3"><div><span className="text-xs text-slate-500">Antes</span><p className="whitespace-pre-wrap break-words text-slate-600">{active.base_draft[c.field]}</p></div><div><span className="text-xs text-violet-600">Propuesta</span><p className="whitespace-pre-wrap break-words">{c.value}</p></div></div></div>)}
            {active.decision?<p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900"><Check size={16}/>{active.decision==='applied'?'Aplicado al borrador de prueba':active.decision==='review'?'Guardado para revisión de la agencia':'Propuesta descartada'}</p>:
              <div className="flex flex-wrap gap-2">
                {active.result.kind==='proposal'&&<button disabled={busy} className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50" onClick={()=>void post({action:'apply',requestId:active.id})}>Aplicar al borrador</button>}
                {active.result.kind==='agency_review'&&<button disabled={busy} className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm text-white" onClick={()=>void post({action:'review',requestId:active.id})}>Guardar para la agencia</button>}
                {active.result.kind==='proposal'&&<button disabled={busy} className="rounded-xl border px-4 py-2.5 text-sm" onClick={()=>void post({action:'discard',requestId:active.id})}>Descartar</button>}
              </div>}
          </>}
          {active.input_tokens!==null&&<p className="text-xs text-slate-500">Esta solicitud: {count((active.input_tokens??0)+(active.output_tokens??0))} tokens de entrada y respuesta.</p>}
        </article>}
        {state.requests.length>0&&<details className="border-t pt-3"><summary className="cursor-pointer text-sm font-medium">Mis solicitudes ({state.requests.length})</summary><div className="mt-2 space-y-2">{state.requests.map(r=><button key={r.id} onClick={()=>{setSelected(r.id);setParent(r.status==='ready'?r.id:null);setRetry(null);setText('')}} className="w-full rounded-xl border p-3 text-left text-sm hover:bg-violet-50"><span className="line-clamp-2 break-words">{r.prompt}</span><span className="mt-1 block text-xs text-slate-500">{new Date(r.created_at).toLocaleDateString('es-PE',{timeZone:'America/Lima'})} · {r.decision==='applied'?'Aplicado al borrador':r.decision==='review'?'Para la agencia':r.decision==='discarded'?'Descartado':r.status==='ready'?'Propuesta lista':r.status==='failed'?'No completado':'En revisión'}</span></button>)}</div></details>}
      </>}
      {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!state&&!error&&<p className="text-sm text-slate-500">Cargando asistente…</p>}
    </div>
    <footer className="shrink-0 space-y-2 border-t bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between text-xs"><span className="text-slate-500">{parent?'Continuando conversación':'Nueva solicitud'}</span><button disabled={busy} onClick={newRequest} className="flex items-center gap-1 rounded p-1 text-violet-700"><Plus size={14}/>Nueva</button></div>
      <label className="sr-only" htmlFor={`prompt-${brandId}`}>Describe el cambio</label>
      <textarea ref={input} id={`prompt-${brandId}`} value={text} onChange={e=>{setText(e.target.value);if(retry)setRetry(null)}} disabled={busy||!!processing} maxLength={2500} rows={3} placeholder="Escribe el cambio que necesitas…" className="w-full resize-none rounded-xl border border-violet-200 p-3 text-base outline-none focus:ring-2 focus:ring-violet-400"/>
      <button onClick={send} disabled={!state||!text.trim()||busy||!!processing||state.remaining<=0} className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"><Send size={16}/>{busy?'Preparando…':retry?'Consultar / reintentar solicitud':'Preparar propuesta'}</button>
    </footer>
  </>
  if(embedded)return <section className="flex h-[min(880px,90dvh)] min-h-[500px] flex-col overflow-hidden rounded-3xl border border-violet-200 bg-white text-slate-900 shadow-sm">{panel}</section>
  if(!state)return null
  return <>
    <button onClick={()=>setOpen(true)} className="fixed bottom-5 right-4 z-40 flex items-center gap-2 rounded-full bg-violet-600 px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-violet-200 hover:bg-violet-700" aria-label="Abrir asistente web"><MessageCircle size={21}/>Asistente web</button>
    <dialog ref={dialog} onClose={()=>setOpen(false)} aria-labelledby={`assistant-${brandId}`} className="fixed inset-0 m-0 h-[100dvh] max-h-[100dvh] w-full max-w-none bg-transparent p-0 text-slate-900 backdrop:bg-slate-900/30 sm:left-auto sm:right-3 sm:top-3 sm:m-0 sm:h-[calc(100dvh-1.5rem)] sm:max-w-[470px]">
      <div className="flex h-full min-h-0 flex-col overflow-hidden bg-white shadow-2xl sm:rounded-3xl">{panel}</div>
    </dialog>
  </>
}

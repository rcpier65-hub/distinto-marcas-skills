'use client'
import Link from 'next/link'
import {useCallback,useEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowUpRight,MessageSquare,MessagesSquare,RefreshCw,Search,Sparkles,X} from 'lucide-react'
import type {AdminBrand,AdminHistory,AdminRequest,Review} from '@/lib/web-assistant/admin-model'
import {fieldLabels} from '@/lib/web-assistant/model'
import {JDH_BRAND} from '@/lib/web-images/model'
import {WebAssistant} from './chat'
const endpoint='/api/admin/asistente-web'
const number=(n:number)=>n.toLocaleString('es-PE')
const date=(s:string)=>new Date(s).toLocaleString('es-PE',{timeZone:'America/Lima',dateStyle:'short',timeStyle:'short'})
const button='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-violet-200 bg-white px-3 py-2 text-sm font-medium text-violet-800 hover:bg-violet-50 disabled:opacity-40'
async function read<T>(url:string,signal?:AbortSignal):Promise<T>{
  const r=await fetch(url,{cache:'no-store',signal});const body=await r.json().catch(()=>null)
  if(!r.ok||!body)throw new Error(body?.error||'No se pudo cargar. Actualiza e inténtalo nuevamente.')
  return body
}
function requestStatus(r:AdminRequest) {
  if(r.review?.state==='resolved')return 'Resuelta por la agencia'
  if(r.review?.state==='reviewing')return 'En revisión por la agencia'
  if(r.decision==='applied')return 'Aplicada al borrador'
  if(r.decision==='discarded')return 'Descartada por el usuario'
  if(r.decision==='review'||r.result?.kind==='agency_review')return 'Necesita a la agencia'
  if(r.status==='ready')return r.result?.kind==='question'?'Esperando información':'Propuesta lista'
  if(r.status==='failed')return r.error_code==='provider_quota'?'IA sin saldo':'No completada'
  return r.status==='processing'?'Preparando respuesta':'Respuesta por verificar'
}
function RequestReview({item,brandId,onSaved}:{item:AdminRequest;brandId:string;onSaved:()=>void}) {
  const [state,setState]=useState<Review['state']>(item.review?.state??'pending')
  const [note,setNote]=useState(item.review?.note??''),[busy,setBusy]=useState(false),[error,setError]=useState('')
  async function save(){
    if(busy)return;setBusy(true);setError('')
    try{
      const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({brandId,requestId:item.id,state,note})})
      const data=await r.json();if(!r.ok)throw new Error(data.error);onSaved()
    }catch(e){setError(e instanceof Error?e.message:'No se pudo guardar.')}finally{setBusy(false)}
  }
  return <div className="mt-4 space-y-3 rounded-xl border border-violet-100 bg-violet-50/60 p-3">
    <p className="text-sm font-semibold">Seguimiento interno</p>
    <label className="block text-xs text-slate-600">Estado<select aria-label="Estado de seguimiento" value={state} onChange={e=>setState(e.target.value as Review['state'])} className="mt-1 block min-h-11 w-full rounded-lg border bg-white p-2 text-sm"><option value="pending">Pendiente</option><option value="reviewing">En revisión</option><option value="resolved">Resuelta</option></select></label>
    <label className="block text-xs text-slate-600">Nota para la agencia<textarea aria-label="Nota interna" value={note} maxLength={2000} onChange={e=>setNote(e.target.value)} rows={2} className="mt-1 block w-full resize-y rounded-lg border bg-white p-3 text-base" placeholder="Qué falta revisar o qué se resolvió…"/></label>
    <p className="text-xs text-slate-500">No envía mensajes al cliente ni aplica cambios en su web.</p>
    {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
    <button className={button} disabled={busy} onClick={()=>void save()}>{busy?'Guardando…':'Guardar seguimiento'}</button>
  </div>
}
function History({brand,refresh}:{brand:AdminBrand;refresh:()=>void}) {
  const [page,setPage]=useState(0),[data,setData]=useState<AdminHistory|null>(null),[error,setError]=useState(''),[version,setVersion]=useState(0)
  // Async state follows the scoped fetch; abort prevents a late brand/page response.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(()=>{
    const c=new AbortController();setData(null);setError('')
    void read<AdminHistory>(`${endpoint}?brandId=${brand.id}&page=${page}`,c.signal).then(setData).catch(e=>{if(!c.signal.aborted)setError(e.message)})
    return()=>c.abort()
  },[brand.id,page,version])
  /* eslint-enable react-hooks/set-state-in-effect */
  return <section className="space-y-3" aria-label={`Conversaciones de ${brand.nombre}`}>
    <div className="flex items-center justify-between gap-2"><p className="text-sm text-slate-500">Todos los usuarios · {data?number(data.total):'…'} solicitudes</p><button className={button} onClick={()=>{setVersion(v=>v+1);refresh()}} aria-label="Actualizar conversaciones"><RefreshCw size={16}/></button></div>
    {error&&<p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
    {!data&&!error&&<p className="py-6 text-sm text-slate-500">Cargando conversaciones…</p>}
    {data?.requests.length===0&&<div className="rounded-2xl border border-dashed p-7 text-center"><MessageSquare className="mx-auto text-violet-400" size={30}/><h3 className="mt-3 font-semibold">Sin conversaciones todavía</h3><p className="mt-2 text-sm text-slate-500">Aquí aparecerán los pedidos y respuestas de {brand.nombre}, junto con tus pruebas.</p></div>}
    {data?.requests.map(r=><details key={r.id} className="group overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <summary className="cursor-pointer list-none p-4"><div className="flex flex-wrap justify-between gap-2 text-xs text-slate-500"><span>{r.author}{r.is_owner?' · Prueba de Pedro':''}</span><time>{date(r.created_at)}</time></div><p className="mt-2 line-clamp-3 break-words text-sm font-medium">{r.prompt}</p><div className="mt-3 flex flex-wrap items-center justify-between gap-2"><span className="rounded-lg bg-violet-50 px-2 py-1 text-xs text-violet-800">{requestStatus(r)}</span><span className="text-xs text-violet-700">Ver conversación y seguimiento ↓</span></div></summary>
      <div className="border-t p-4"><p className="text-xs font-semibold text-slate-500">PEDIDO</p><p className="mt-2 whitespace-pre-wrap break-words text-sm">{r.prompt}</p>
        {r.result&&<><p className="mt-4 text-xs font-semibold text-violet-700">RESPUESTA DEL ASISTENTE</p><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed">{r.result.reply}</p>{r.result.changes.map(c=><div key={c.field} className="mt-3 rounded-xl bg-slate-50 p-3 text-sm"><strong>{fieldLabels[c.field]}</strong><p className="mt-2 text-xs text-slate-500">Antes</p><p className="whitespace-pre-wrap break-words">{r.base_draft[c.field]}</p><p className="mt-2 text-xs text-violet-600">Propuesta</p><p className="whitespace-pre-wrap break-words">{c.value}</p></div>)}</>}
        {r.error_code==='provider_quota'&&<p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">La API de IA no tiene saldo disponible. Esta solicitud no produjo una respuesta.</p>}
        <p className="mt-4 text-xs text-slate-500">{r.input_tokens===null?`${number(r.reserved_tokens)} tokens reservados; consumo por confirmar`:`${number((r.input_tokens??0)+(r.output_tokens??0))} tokens de entrada y respuesta`}</p>
        <RequestReview key={r.review?.updated_at??'new'} item={r} brandId={brand.id} onSaved={()=>{setVersion(v=>v+1);refresh()}}/>
      </div>
    </details>)}
    {data&&data.total>25&&<nav aria-label="Páginas de conversaciones" className="flex items-center justify-between gap-2"><button className={button} disabled={page===0} onClick={()=>setPage(p=>p-1)}>Anterior</button><span className="text-xs">{page+1} / {Math.ceil(data.total/25)}</span><button className={button} disabled={(page+1)*25>=data.total} onClick={()=>setPage(p=>p+1)}>Siguiente</button></nav>}
  </section>
}
export function WebChatsAdmin({initialBrands,initialBrandId,compact=false}:{initialBrands?:AdminBrand[];initialBrandId?:string;compact?:boolean}) {
  const [brands,setBrands]=useState<AdminBrand[]|null>(initialBrands??null),[selected,setSelected]=useState<string|null>(initialBrandId??null)
  const [search,setSearch]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[mode,setMode]=useState<'history'|'test'>(initialBrandId===JDH_BRAND?'test':'history')
  const refresh=useCallback(async(signal?:AbortSignal)=>{
    setBusy(true)
    try{const data=await read<{brands:AdminBrand[]}>(endpoint,signal);setBrands(data.brands);setError('')}
    catch(e){if(!signal?.aborted)setError(e instanceof Error?e.message:'No se pudo cargar.')}
    finally{if(!signal?.aborted)setBusy(false)}
  },[])
  // Refresh only this panel, never data from other modules; nothing runs when closed.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(()=>{if(initialBrands)return;const c=new AbortController();void refresh(c.signal);return()=>c.abort()},[refresh,initialBrands])
  const current=brands?.find(b=>b.id===selected)
  const jdh=current?.id===JDH_BRAND
  const filtered=brands?.filter(b=>b.nombre.toLocaleLowerCase().includes(search.toLocaleLowerCase())).sort((a,b)=>Number(b.configured)-Number(a.configured)||(b.last_activity??'').localeCompare(a.last_activity??'')||a.nombre.localeCompare(b.nombre))
  const pending=brands?.reduce((s,b)=>s+b.pending,0)??0
  return <div className="space-y-5 text-slate-900">
    {!compact&&<header><p className="text-xs font-semibold uppercase tracking-widest text-violet-600">Distinto · Administración</p><h1 className="mt-2 text-3xl font-semibold">Chats de clientes</h1><p className="mt-2 text-sm text-slate-500">Revisa qué pide cada cliente, qué respondió su asistente y qué necesita al equipo.</p></header>}
    {(!compact||!current)&&<div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-600"><strong>{brands?.filter(b=>b.configured).length??0}</strong> marcas preparadas · <strong>{pending}</strong> para la agencia</p><button className={button} disabled={busy} onClick={()=>void refresh()}><RefreshCw size={16} className={busy?'animate-spin':''}/>Actualizar</button></div>}
    {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div className={compact?'space-y-4':'grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]'}>
      {(!compact||!current)&&<aside className="min-w-0 space-y-3">
        <label className="flex min-h-11 items-center gap-2 rounded-xl border bg-white px-3"><Search size={17} className="shrink-0 text-slate-400"/><input aria-label="Buscar marca" placeholder="Buscar marca…" value={search} onChange={e=>setSearch(e.target.value)} className="min-w-0 flex-1 bg-transparent py-3 text-base outline-none"/></label>
        {!brands&&!error&&<p className="p-4 text-sm text-slate-500">Cargando marcas…</p>}
        {filtered?.length===0&&<p className="p-4 text-sm text-slate-500">No hay marcas con ese nombre.</p>}
        <div className={!compact?'max-h-[70dvh] space-y-2 overflow-y-auto pr-1':'space-y-2'}>{filtered?.map(b=><button key={b.id} aria-pressed={current?.id===b.id} onClick={()=>{setSelected(b.id);setMode(b.id===JDH_BRAND?'test':'history')}} className={`w-full rounded-2xl border p-4 text-left ${current?.id===b.id?'border-violet-400 bg-violet-50':'border-slate-200 bg-white hover:border-violet-300'}`}>
          <div className="flex items-center justify-between gap-2"><strong className="break-words text-sm">{b.nombre}</strong>{b.pending>0&&<span className="rounded-full bg-amber-100 px-2 text-xs text-amber-900">{b.pending}</span>}</div>
          <p className="mt-2 text-xs text-slate-500">{!b.configured?'Sin asistente configurado':b.enabled?'Visible para clientes':'Piloto privado · solo Pedro'} · {b.total} solicitudes</p>
          {b.last_prompt&&<p className="mt-2 line-clamp-2 break-words text-xs text-slate-600">{b.last_prompt}</p>}
          {b.last_activity&&<p className="mt-2 text-[11px] text-slate-400">Última actividad: {date(b.last_activity)}</p>}
        </button>)}</div>
      </aside>}
      <div className="min-w-0">
        {!current?<div className={`rounded-2xl border border-dashed p-8 text-center ${compact?'hidden':''}`}><MessagesSquare size={32} className="mx-auto text-violet-500"/><h2 className="mt-4 text-xl font-semibold">Todas las marcas, en un lugar</h2><p className="mt-2 text-sm text-slate-500">Elige una marca para ver sus conversaciones y administrar su asistente.</p></div>:
          <section className="space-y-4">
            {compact&&<button className={button} onClick={()=>setSelected(null)}><ArrowLeft size={16}/>Todas las marcas</button>}
            <div className="rounded-2xl border border-violet-200 bg-white p-4"><h2 className="text-xl font-semibold">{current.nombre}</h2>
              <p className="mt-1 text-xs text-slate-500">{!current.configured?'Todavía no tiene asistente':jdh?(current.enabled?'Mantenimiento de precios activo':'Mantenimiento pausado'):current.enabled?'Piloto visible para clientes':'Piloto privado; los clientes aún no ven el chat'}</p>
              {current.configured&&<><div className="mt-4 flex items-end justify-between gap-2"><p className="text-sm"><strong>{number(Math.max(0,(current.monthly_limit??0)-current.used-current.reserved))}</strong> tokens disponibles</p><p className="text-xs text-slate-500">de {number(current.monthly_limit??0)}</p></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-violet-100"><div className="h-full bg-violet-500" style={{width:`${Math.min(100,(current.used+current.reserved)/(current.monthly_limit||1)*100)}%`}}/></div><p className="mt-2 text-xs text-slate-500">{current.month.slice(0,7)} · {number(current.used)} usados · {number(current.reserved)} reservados</p></>}
            </div>
            {!current.configured?<p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Esta marca aún no tiene asistente habilitado. Se conservarán aquí sus conversaciones cuando se habilite.</p>:<>
              <div className="flex flex-wrap gap-2"><button className={button} aria-pressed={mode==='history'} onClick={()=>setMode('history')}><MessagesSquare size={16}/>Conversaciones</button><button className={button} aria-pressed={mode==='test'} onClick={()=>setMode('test')}><Sparkles size={16}/>{jdh?'Mantenimiento y precios':'Probar y configurar'}</button></div>
              {mode==='history'?<History key={current.id} brand={current} refresh={()=>void refresh()}/>:<>{!jdh&&<p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Espacio de prueba: solo modifica un borrador. Verifica la conexión de IA antes de mostrarlo a tus clientes.</p>}<WebAssistant key={current.id} brandId={current.id} embedded onVisibilityChange={()=>void refresh()}/></>}
            </>}
          </section>}
      </div>
    </div>
  </div>
}
export function OwnerWebChatsLauncher({finance=false}:{finance?:boolean}) {
  const [open,setOpen]=useState(false),dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{if(open)dialog.current?.showModal();else dialog.current?.close()},[open])
  return <>
    <button aria-label="Abrir chats de clientes" onClick={()=>setOpen(true)} style={{bottom:`calc(${finance?88:160}px + env(safe-area-inset-bottom, 0px))`,zIndex:8999}} className="fixed right-4 inline-flex min-h-12 items-center gap-2 rounded-full border border-violet-300 bg-violet-700 px-4 py-3 text-sm font-semibold text-white shadow-lg hover:bg-violet-800"><MessagesSquare size={21}/><span className="hidden sm:inline">Chats de clientes</span><span className="sm:hidden">Chats IA</span></button>
    <dialog ref={dialog} onClose={()=>setOpen(false)} aria-labelledby="owner-web-chats-title" className="fixed inset-0 m-0 h-[100dvh] max-h-[100dvh] w-full max-w-none bg-transparent p-0 text-slate-900 backdrop:bg-slate-900/35 sm:left-auto sm:right-3 sm:top-3 sm:h-[calc(100dvh-1.5rem)] sm:max-w-[520px]">
      <div className="flex h-full min-h-0 flex-col overflow-hidden bg-white shadow-2xl sm:rounded-3xl"><header className="flex shrink-0 items-center gap-3 border-b p-4"><MessagesSquare className="text-violet-600"/><div className="min-w-0 flex-1"><h2 id="owner-web-chats-title" className="font-semibold">Chats de clientes</h2><p className="text-xs text-slate-500">Administración de Pedro</p></div><button onClick={()=>setOpen(false)} aria-label="Cerrar chats de clientes" className="flex min-h-11 min-w-11 items-center justify-center rounded-xl hover:bg-slate-100"><X size={22}/></button></header>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{open&&<WebChatsAdmin compact/>}</div>
        <footer className="shrink-0 border-t p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]"><Link href="/settings/asistente-web" onClick={()=>setOpen(false)} className={`${button} w-full`}>Abrir panel completo<ArrowUpRight size={16}/></Link></footer>
      </div>
    </dialog>
  </>
}

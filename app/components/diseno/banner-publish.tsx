'use client'
/* eslint-disable @next/next/no-img-element */
import {useCallback,useEffect,useRef,useState} from 'react'
import {Check,ExternalLink,Eye,Globe,LoaderCircle,RefreshCw,Undo2,X} from 'lucide-react'
import {orderSlides} from '@/lib/web-images/model'
import {PUBLIC_CHECK_WARNING,type BannerBatch,type BannerPublishData} from '@/lib/web-images/batch-model'
const API='/api/web-images/banners'
const button='inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-violet-200 bg-white px-3 py-2 text-sm font-medium text-violet-700 disabled:opacity-40'
async function api<T>(path:string,body?:unknown):Promise<T>{
 const res=await fetch(path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,cache:'no-store'})
 const data=await res.json();if(!res.ok)throw Error(data.error||'No se pudo completar la solicitud.');return data
}
export function BannerPublishButton({taskId,label='Publicar',compact=false}:{taskId:string;label?:string;compact?:boolean}){
 const dialog=useRef<HTMLDialogElement>(null),requestId=useRef<string|null>(null)
 const [open,setOpen]=useState(false),[data,setData]=useState<BannerPublishData|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[approved,setApproved]=useState(false)
 const load=useCallback(async()=>{const value=await api<BannerPublishData>(API+'?task='+taskId);setData(value);return value},[taskId])
 const [operation,setOperation]=useState<'apply'|'revert'|'cancel'|null>(null)
 const batch=data?.batch
 const unverified=batch?.reply.endsWith(PUBLIC_CHECK_WARNING)
 const inserting=batch?.carousel_plan?.mode==='insert'
 const [broken,setBroken]=useState(false)
 const incomplete=batch?.status==='ready'&&(broken||!batch.items.length||batch.items.some(item=>!item.preview))
 const applied=batch?.status==='applied'
 const restored=batch?.status==='reverted'
 const processing=!!batch&&['processing','applying'].includes(batch.status)
 useEffect(()=>{if(!open||!processing)return;const timer=setInterval(()=>{void load().catch(e=>setError(e.message))},4000);return()=>clearInterval(timer)},[open,processing,load])
 async function prepare(){
  setBusy(true);setError('');setApproved(false);setBroken(false)
  try{
   requestId.current??=crypto.randomUUID()
   const result=await api<{batch:BannerBatch}>(API,{action:'prepare',taskId,id:requestId.current})
   requestId.current=null;setData(d=>d?{...d,batch:result.batch}:d)
  }catch(e){setError((e as Error).message);await load().catch(()=>{})}finally{setBusy(false)}
 }
 async function show(){
  dialog.current?.showModal();setOpen(true);setBusy(true);setError('');setApproved(false);setBroken(false);setData(null)
  try{const d=await load();if(d.canPrepare&&(!d.batch||['cancelled','failed'].includes(d.batch.status)))await prepare()}catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 async function decide(action:'apply'|'cancel'|'revert'){
  if(!batch||busy||processing||(action==='apply'&&(!approved||incomplete)))return
  if(action==='revert'&&!window.confirm(inserting?'¿Retirar los banners añadidos con esta tarea y recuperar el orden anterior de JDH Outdoor?':'¿Restaurar las imágenes anteriores de JDH Outdoor en las posiciones que reemplazaste?'))return
  setOperation(action)
  setBusy(true);setError('')
  try{const result=await api<{batch:BannerBatch}>(API,{action,id:batch.id,...(action==='apply'?{approved:true}:{})});if(action==='cancel'){await load();return}setData(d=>d?{...d,batch:result.batch}:d);setApproved(false)}catch(e){setError((e as Error).message);await load().catch(()=>{})}finally{setOperation(null);setBusy(false)}
 }
 function close(){if(busy)return;dialog.current?.close();setOpen(false)}
 return <span onClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()}>
  <button type="button" className={button+(compact?' !min-h-8 !px-2 !py-1 !text-xs':'')} onClick={()=>void show()} title="Vista previa y publicación de todos los banners"><Globe size={compact?14:16}/>{label}</button>
  <dialog aria-label="Vista previa de banners web" ref={dialog} onCancel={e=>{if(busy)e.preventDefault();else setOpen(false)}} onClose={()=>setOpen(false)} className="fixed inset-0 z-[100] m-auto max-h-[92dvh] w-[calc(100%_-_24px)] max-w-[960px] overflow-y-auto rounded-3xl border border-white bg-[#faf8ff] p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50 backdrop:backdrop-blur-sm">
   <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-violet-100 bg-white/95 px-5 py-4 backdrop-blur-xl"><div><p className="text-xs font-semibold uppercase tracking-wide text-violet-600">JDH Outdoor · Página de inicio</p><h2 className="mt-1 text-xl font-semibold">{restored?'Orden restaurado':applied?'Orden al publicar':'Vista previa del carrusel'}</h2><p className="mt-1 text-sm text-slate-500">{data?.name}</p></div><button type="button" aria-label="Cerrar vista previa" className={button} disabled={busy} onClick={close}><X size={18}/></button></header>
   <div className="space-y-5 p-5">
    <p className="rounded-2xl bg-violet-100/60 p-3 text-sm text-violet-900">{inserting?'Los banners nuevos se insertan en las posiciones elegidas. Los anteriores conservan su orden.':'Solo se reemplazan las posiciones elegidas en Diseño. Los demás banners se conservan.'}</p>
    {(busy||processing)&&<p role="status" className="flex items-center gap-2 text-sm text-violet-700"><LoaderCircle className="animate-spin" size={18}/>{operation==='revert'?'Restaurando y verificando la portada…':operation==='apply'?'Publicando y verificando la portada…':operation==='cancel'?'Cancelando…':batch?.status==='applying'?'Actualizando la portada…':'Preparando tus banners…'}</p>}
    {error&&<p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    {data?.reason&&<p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{data.reason}</p>}
    {batch&&!operation&&<p role={unverified?'alert':'status'} className={`flex items-center gap-2 rounded-xl p-3 text-sm ${unverified?'bg-amber-50 text-amber-900':applied||restored?'bg-emerald-50 text-emerald-800':'bg-white text-slate-600'}`}>{!unverified&&(applied||restored)&&<Check size={18}/>} {batch.reply||'Preparando la vista previa del conjunto.'}</p>}
    {incomplete&&<p role="alert" className="text-sm text-rose-700">Faltan imágenes por cargar. Actualiza la vista previa para revisarlas antes de aprobar.</p>}
    {batch?.carousel_plan?<CarouselPreview batch={batch} onBroken={()=>setBroken(true)}/>:batch?.items.map(item=><article key={item.id} className="overflow-hidden rounded-2xl border border-violet-100 bg-white shadow-sm"><div className="flex items-center justify-between border-b border-violet-100 px-4 py-3"><h3 className="font-semibold">Banner {item.position}</h3><span className="text-xs text-violet-600">Posición {item.position} del carrusel</span></div><div className="grid gap-3 p-4 sm:grid-cols-[1fr_2fr]"><div><p className="mb-2 text-xs text-slate-500">{restored?'Restaurado':'Antes'}</p>{item.target?.image.url&&<img src={item.target.image.url} alt={`Antes: banner ${item.position}`} className="aspect-[3.84/1] w-full rounded-lg bg-slate-50 object-contain"/>}</div><div><p className="mb-2 text-xs font-semibold text-violet-700">{restored?'Revertido':applied?(unverified?'Guardado en WordPress':'Publicado'):'Por publicar'}</p>{item.preview&&<img src={item.preview} onError={()=>setBroken(true)} alt={`Vista previa: banner ${item.position}`} className="aspect-[3.84/1] w-full rounded-lg bg-violet-50 object-contain"/>}</div></div></article>)}
    {!batch?.carousel_plan&&!!batch?.preserved_positions.length&&<p className="text-xs text-slate-500">Se conservan las otras posiciones del carrusel: {batch.preserved_positions.join(', ')}.</p>}
    {batch?.status==='ready'&&<label className="flex items-start gap-3 rounded-2xl border border-violet-200 bg-white p-4 text-sm"><input type="checkbox" checked={approved&&!incomplete} disabled={busy||!!incomplete||!data?.canPrepare} onChange={e=>setApproved(e.target.checked)} className="mt-0.5 h-4 w-4 accent-violet-600"/><span>Revisé las imágenes y apruebo este orden para publicarlo en JDH Outdoor.</span></label>}
   </div>
   <footer className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-violet-100 bg-white/95 p-4 backdrop-blur-xl">
    {batch?.status==='ready'&&<><button type="button" className={button} disabled={busy||processing} onClick={()=>void decide('cancel')}>Cancelar</button><button type="button" className={button+' !bg-violet-600 !text-white'} disabled={!approved||!!incomplete||busy||processing||!data?.canPrepare} onClick={()=>void decide('apply')}><Globe size={16}/>Publicar en la página web</button></>}
    {applied&&<button type="button" className={button} disabled={busy} onClick={()=>void decide('revert')}><Undo2 size={16}/>Revertir publicación</button>}
    {(applied||restored)&&<a className={button+' !bg-violet-600 !text-white'} href="https://jdhoutdoor.com" target="_blank" rel="noreferrer">Ver página web <ExternalLink size={16}/></a>}
    {!(applied&&inserting)&&!processing&&batch?.status!=='uncertain'&&<button type="button" className={button} disabled={busy||!data?.canPrepare} onClick={()=>void prepare()}>{batch?<RefreshCw size={16}/>:<Eye size={16}/>} {applied?'Preparar otro cambio':batch?'Actualizar vista previa':'Preparar vista previa'}</button>}
    {batch?.status==='uncertain'&&<a className={button} href="https://jdhoutdoor.com" target="_blank" rel="noreferrer">Revisar web <ExternalLink size={16}/></a>}
   </footer>
  </dialog>
 </span>
}

type Slide={url:string|null;previous?:number;before?:string}
function CarouselPreview({batch,onBroken}:{batch:BannerBatch;onBroken:()=>void}){
 const plan=batch.carousel_plan
 if(!plan)return null
 const original:Slide[]=plan.before.map((image,i)=>({url:image.url,previous:i+1}))
 const updates:Slide[]=batch.items.map(item=>({url:item.preview,before:item.target.image.url}))
 const restored=batch.status==='reverted'
 const slides=restored?original:orderSlides(original,plan.positions,updates,plan.mode)
 return <section>
  <div className="mb-3 flex items-center justify-between gap-3">
   <h3 className="font-semibold">{restored?'Carrusel anterior':'Orden final'}</h3>
   <span className="text-xs font-medium text-slate-600">{restored||plan.count===slides.length?'':`${plan.count} → `}{slides.length} {slides.length===1?'banner':'banners'}</span>
  </div>
  <ol className="grid gap-3 sm:grid-cols-2">
   {slides.map((slide,i)=>{
    const changed=!slide.previous
    const label=restored?'Restaurado':changed?(plan.mode==='insert'?'Nuevo':'Reemplazo'):slide.previous===i+1?'Se conserva':`Antes en posición ${slide.previous}`
    return <li key={i} className={'rounded-2xl border bg-white p-3 shadow-sm '+(changed?'border-violet-300':'border-slate-100')}>
     <div className="mb-2 flex items-center justify-between gap-2">
      <span className="flex items-center gap-2 text-sm font-semibold">
       <span className={'grid h-7 w-7 place-items-center rounded-lg '+(changed?'bg-violet-600 text-white':'bg-slate-100 text-slate-700')}>{i+1}</span>
       Banner {i+1}
      </span>
      <span className={'rounded-full px-2 py-1 text-xs font-medium '+(changed?'bg-violet-100 text-violet-800':'bg-slate-100 text-slate-600')}>{label}</span>
     </div>
     {slide.url&&<a href={slide.url} target="_blank" rel="noreferrer" title="Ver imagen completa">
      <img className="aspect-[3.84/1] w-full rounded-xl bg-slate-50 object-contain" onError={onBroken} src={slide.url} alt={`Posición ${i+1} · ${label}`}/>
     </a>}
     {slide.before&&<details className="mt-2 text-xs text-slate-600"><summary className="cursor-pointer">Ver imagen anterior</summary><img src={slide.before} className="mt-2 w-full rounded-lg" alt={`Banner anterior ${i+1}`}/></details>}
    </li>
   })}
  </ol>
 </section>
}

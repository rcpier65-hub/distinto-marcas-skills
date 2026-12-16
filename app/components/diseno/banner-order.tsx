'use client'
/* eslint-disable @next/next/no-img-element */
import {useEffect,useState} from 'react'
import {Check,Plus,RefreshCw,Replace} from 'lucide-react'
import {positionsFrom,type WebPlan} from '@/lib/diseno/banner-model'

const choice='inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-colors disabled:opacity-50'
const tone=(active:boolean)=>active?' border-violet-600 bg-violet-600 text-white shadow-sm':' border-violet-200 bg-white text-violet-800 hover:border-violet-400'

type Props={brand:string;plan?:WebPlan;onChange:(plan?:WebPlan)=>void}

export function BannerOrder({brand,plan,onChange}:Props){
 const [images,setImages]=useState<string[]|null>()
 const [error,setError]=useState('')
 const [attempt,setAttempt]=useState(0)
 const [manualCount,setManualCount]=useState(plan?.count??0)
 useEffect(()=>{
  if(!brand||brand==='interno')return
  const controller=new AbortController()
  fetch('/api/diseno/banners?brand='+encodeURIComponent(brand),{cache:'no-store',signal:controller.signal})
   .then(async response=>{
    const data=await response.json()
    if(!response.ok)throw Error(data.error||'No se pudo consultar el carrusel.')
    if(!controller.signal.aborted)setImages(data.images)
   }).catch(e=>{if(!controller.signal.aborted)setError(e.message)})
  return ()=>controller.abort()
 },[brand,attempt])

 if(!brand||brand==='interno')return <p className="text-sm text-slate-600">Elige una marca para organizar los banners web.</p>
 if(error)return <p role="alert" className="text-sm text-rose-700">{error} <button className="underline" type="button" onClick={()=>{setError('');setAttempt(n=>n+1)}}>Reintentar</button></p>
 if(images===undefined)return <p role="status" className="flex items-center gap-2 text-sm text-violet-800"><RefreshCw size={15} className="animate-spin"/>Consultando el carrusel…</p>
 const count=images?.length??manualCount
 const selected=plan?.positions??[]
 const total=count+(plan?.mode==='insert'?selected.length:0)
 const all=selected.length===count
 function insert(first:number,quantity:number){
  onChange({mode:'insert',count,positions:positionsFrom(first,quantity)})
 }
 function replace(positions:number[]){
  onChange({mode:'replace',count,positions:positions.slice().sort((a,b)=>a-b)})
 }
 return <div className="space-y-3">
  {images?<p className="text-xs font-medium text-slate-600">Inicio · {count} {count===1?'banner publicado':'banners publicados'}</p>:
   <label className="block text-sm">¿Cuántos banners hay ahora en la web?
    <input type="number" min={0} max={200} className="ml-2 w-20 rounded-lg border border-violet-200 bg-white p-2" value={manualCount}
     onChange={e=>{setManualCount(Math.min(200,Math.max(0,Math.trunc(Number(e.target.value)))));onChange()}}/>
    <span className="mt-1 block text-xs text-slate-500">Esta marca usa publicación manual.</span>
   </label>}
  <div className="grid grid-cols-2 gap-2" role="group" aria-label="Acción en la web">
   <button type="button" className={choice+tone(plan?.mode==='insert')} aria-pressed={plan?.mode==='insert'} onClick={()=>{if(plan?.mode!=='insert')insert(count+1,1)}}><Plus size={16}/>Nuevo banner</button>
   <button type="button" className={choice+tone(plan?.mode==='replace')} aria-pressed={plan?.mode==='replace'} disabled={!count} onClick={()=>{if(plan?.mode!=='replace')replace([])}}><Replace size={16}/>Reemplazar</button>
  </div>
  {plan?.mode==='insert'&&<>
   <div className="flex items-center justify-between gap-2 text-sm font-medium">
    <label htmlFor="new-banner-count">Cantidad de banners nuevos</label>
    <select id="new-banner-count" className="w-20 rounded-lg border border-violet-200 bg-white p-2" value={selected.length}
     onChange={e=>insert(selected[0],Number(e.target.value))}>{positionsFrom(1,20).map(n=><option key={n}>{n}</option>)}</select>
   </div>
   <p className="text-sm font-medium">{selected.length===1?'¿En qué posición va?':'¿Dónde empieza el bloque de banners?'}</p>
   <div className="flex flex-wrap gap-2">{positionsFrom(1,count+1).map(n=>
    <button key={n} type="button" className={choice+tone(selected[0]===n)} aria-pressed={selected[0]===n} onClick={()=>insert(n,selected.length)}>
     {n}{n===1?' · Inicio':n===count+1?' · Final':''}
    </button>)}</div>
   <p aria-live="polite" className="text-xs leading-relaxed text-slate-600">Posición{selected.length>1?'es':''} {selected.join(', ')} de {total}. {count>0&&'Se conserva el orden de los banners actuales.'}</p>
  </>}
  {plan?.mode==='replace'&&<>
   <div className="flex items-center justify-between gap-2"><p className="text-sm font-medium">¿Cuáles quieres reemplazar?</p>
    {count<=20&&<button type="button" aria-pressed={all} className={choice+tone(all)} onClick={()=>replace(all?[]:positionsFrom(1,count))}>{all&&<Check size={14}/>}Todos</button>}
   </div>
   <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
    {positionsFrom(1,count).map(n=>{
     const active=selected.includes(n)
     return <button key={n} type="button" aria-pressed={active} disabled={!active&&selected.length>=20}
      onClick={()=>replace(active?selected.filter(x=>x!==n):[...selected,n])}
      className={'overflow-hidden rounded-xl border p-1.5 text-sm font-medium'+tone(active)}>
      {images&&<img src={images[n-1]} alt="" loading="lazy" className="mb-1 aspect-[3.84/1] w-full rounded-lg bg-white object-contain"/>}
      <span className="inline-flex items-center gap-1">{active&&<Check size={14}/>}Banner {n}</span>
     </button>
    })}
   </div>
   <p aria-live="polite" className="text-xs leading-relaxed text-slate-600">{selected.length?`Se reemplazarán las posiciones ${selected.join(', ')}. El carrusel tendrá ${count} banners.`:'Elige al menos una posición. Se pedirá un archivo de Drive por cada banner seleccionado.'}</p>
  </>}
 </div>
}

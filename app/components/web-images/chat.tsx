'use client'
/* eslint-disable @next/next/no-img-element */
import Link from 'next/link'
import {BannerPublishButton} from '@/components/diseno/banner-publish'
import {bannerLabel,bannerPosition,bannerPublication,type BannerPiece} from '@/lib/diseno/banner-model'
import {useCallback,useEffect,useRef,useState} from 'react'
import {ArrowUp,ExternalLink,ImagePlus,RefreshCw,Sparkles,Check,Undo2} from 'lucide-react'
import {driveLink,orderedBannerTarget,type ImageTarget,type ImageRequest} from '@/lib/web-images/model'
const API='/api/web-images'
const btn='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-violet-200 bg-white/80 px-4 py-2 text-sm font-medium text-violet-800 disabled:opacity-40 hover:bg-violet-50'
const status:Record<string,string>={processing:'Preparando…',reply:'Asistente',ready:'Lista para revisar',applying:'Publicando…',applied:'Publicada',failed:'Revisar solicitud',uncertain:'Revisión necesaria',reverted:'Restaurada',cancelled:'Cancelada'}
type Data={banners:BannerPiece[];messages:ImageRequest[];targets:ImageTarget[];owner:boolean;drivePrivate:boolean;connectionError:string}
async function api<T>(url=API,body?:unknown):Promise<T>{const r=await fetch(url,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'No se pudo completar la solicitud.');return d}
export function ImageChat(){
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[prompt,setPrompt]=useState(''),[target,setTarget]=useState(''),[search,setSearch]=useState(''),[files,setFiles]=useState<{id:string;name:string}[]>([]),[file,setFile]=useState(''),[more,setMore]=useState(false)
 const [mode,setMode]=useState<'tasks'|'manual'>('tasks'),[pieceId,setPieceId]=useState('')
 const bottom=useRef<HTMLDivElement>(null),sending=useRef(false)
 const load=useCallback(async(refresh=false)=>{try{setData(await api<Data>(`${API}${refresh?'?refresh=1':''}`));setError('')}catch(e){setError((e as Error).message)}},[])
 useEffect(()=>{let alive=true;api<Data>().then(d=>{if(alive)setData(d)}).catch(e=>{if(alive)setError(e.message)});return()=>{alive=false}},[])
 useEffect(()=>{if(data?.messages.some(x=>['processing','applying'].includes(x.status))){const timer=setInterval(()=>void load(),5000);return()=>clearInterval(timer)}},[data?.messages,load])
 const piece=data?.banners.find(p=>p.id===pieceId)
 const destination=piece&&data&&piece.web_plan?.mode!=='insert'?orderedBannerTarget(data.targets,bannerPosition(piece)):null
 const current=mode==='tasks'?destination:data?.targets.find(x=>x.key===target)
 const shown=data?.targets.filter(t=>!search||t.name.toLowerCase().includes(search.toLowerCase()))??[]
 async function send(){
  if(sending.current|| (mode==='tasks'? !piece?.ready_at||!destination : !prompt.trim()))return
  sending.current=true;setBusy(true);setError('')
  try{
   const message=prompt.trim()||(piece?`Cambiar Banner ${piece.position} · ${piece.task_name}`:'')
   const link=mode==='manual'?driveLink(prompt):null
   if(link?.folder&&!file){const d=await api<{files:{id:string;name:string}[];more:boolean}>(`${API}?folder=${link.id}`);setFiles(d.files);setMore(d.more);if(!d.files.length)throw Error('Esta carpeta no tiene fotos JPG, PNG o WebP.');setError('Elige una foto de la carpeta y pulsa Preparar imagen.');return}
   const d=await api<{messages:ImageRequest[]}>(API,{action:'chat',id:crypto.randomUUID(),prompt:message,target:mode==='manual'?target||undefined:undefined,file:mode==='manual'?file||undefined:undefined,designPiece:mode==='tasks'?pieceId:undefined})
   setData(old=>old?{...old,messages:d.messages}:old);setPrompt('');setFiles([]);setFile('');setMore(false);setTimeout(()=>bottom.current?.scrollIntoView({behavior:'smooth',block:'end'}),100)
  }catch(e){setError((e as Error).message)}finally{sending.current=false;setBusy(false)}
 }
 async function decide(id:string,action:'apply'|'revert'|'cancel'){
  if(sending.current)return;sending.current=true;setBusy(true);setError('')
  try{const d=await api<{messages:ImageRequest[]}>(API,{id,action});setData(old=>old?{...old,messages:d.messages}:old);await load(true)}catch(e){await load();setError((e as Error).message)}finally{sending.current=false;setBusy(false)}
 }
 return <div className="min-h-screen bg-[radial-gradient(ellipse_at_top_left,#eee7ff,transparent_60%)] px-4 py-6 pb-28 md:px-8">
  <header className="mx-auto mb-6 flex max-w-6xl flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-widest text-violet-600">Distinto Studio · JDH Outdoor</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Tu chat de imágenes</h1><p className="mt-2 max-w-xl text-sm text-slate-500">Elige una tarea de Diseño de JDH y publica sus banners en orden, con el archivo guardado en cada pieza.</p></div><button className={btn} disabled={busy} onClick={()=>void load(true)}><RefreshCw size={16}/>Actualizar</button></header>
  <div className="mx-auto grid max-w-6xl items-start gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
   <aside className="rounded-3xl border border-white bg-white/75 p-5 shadow-sm backdrop-blur-xl lg:sticky lg:top-5"><div className="mb-4 flex items-center gap-2 font-semibold"><ImagePlus size={19} className="text-violet-600"/>¿Qué imagen cambiamos?</div>
    <div className="mb-4 flex gap-1 rounded-xl bg-violet-50 p-1">{([['tasks','Tareas de Diseño'],['manual','Otra foto']] as const).map(([key,label])=><button type="button" key={key} onClick={()=>setMode(key)} className={`flex-1 rounded-lg px-2 py-2 text-xs font-medium ${mode===key?'bg-white text-violet-700 shadow-sm':'text-slate-500'}`}>{label}</button>)}</div>
    {mode==='tasks'?<div className="space-y-3">
     <label htmlFor="design-task" className="block text-xs text-slate-500">Tarea de Diseño · JDH Outdoor</label>
     <select id="design-task" value={piece?.task_id??''} onChange={e=>{setPieceId(data?.banners.find(p=>p.task_id===e.target.value)?.id??'');setPrompt('')}} className="w-full rounded-xl border border-violet-200 bg-white p-3 text-sm"><option value="">Seleccionar tarea…</option>{Array.from(new Map((data?.banners??[]).map(p=>[p.task_id,p.task_name])).entries()).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
     {data&&!data.banners.length&&<p className="text-sm text-slate-500">Aún no hay tareas de banners web de JDH. Crea una en Diseño o abre una tarea existente y pulsa «Organizar esta tarea como banners».</p>}
     {piece&&<><p className="text-xs text-slate-500">Todos los banners de esta tarea se publican juntos, en el orden guardado en Diseño.</p><ol className="space-y-2">{data?.banners.filter(p=>p.task_id===piece.task_id).map(p=><li key={p.id} className="flex justify-between rounded-xl bg-violet-50 p-3 text-xs"><span className="font-medium">{bannerLabel(p)}</span><span>{p.ready_at?'Listo':'En diseño'} · {bannerPublication(p)}</span></li>)}</ol><BannerPublishButton taskId={piece.task_id} label="Ver banners y publicar"/><Link href={`/diseno/${piece.task_id}`} className="inline-flex items-center gap-1 text-xs text-violet-700">Abrir tarea y archivos <ExternalLink size={13}/></Link></>}
     <Link href="/diseno" className="block text-sm font-medium text-violet-700">Ir a Diseño →</Link>
    </div>:<>
    <label className="text-xs text-slate-500" htmlFor="image-search">Buscar producto o sección</label><input id="image-search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Ej. Dinamic o Inicio" className="mb-3 mt-1 w-full rounded-xl border border-violet-100 bg-white p-3 text-sm"/>
    <label className="text-xs text-slate-500" htmlFor="image-target">Imagen de la web</label><select id="image-target" value={target} onChange={e=>setTarget(e.target.value)} className="mt-1 w-full rounded-xl border border-violet-200 bg-white p-3 text-sm"><option value="">Elegir imagen…</option>{current&&!shown.some(x=>x.key===current.key)&&<option value={current.key}>{current.name}</option>}{shown.map(t=><option value={t.key} key={t.key}>{t.name}</option>)}</select>
    </>}
    {mode==='manual'&&current&&<div className="mt-4">{current.image.url?<img src={current.image.url} alt={`Actual: ${current.name}`} className="max-h-60 w-full rounded-2xl bg-slate-50 object-contain"/>:<div className="rounded-xl bg-violet-50 p-5 text-sm">Sin foto actual</div>}<p className="mt-3 text-sm font-medium">{current.name}</p><a href={current.link} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs text-violet-700">Ver en la web <ExternalLink size={13}/></a></div>}
    <p className="mt-5 rounded-xl bg-violet-50 p-3 text-xs leading-relaxed text-violet-800">Solo portadas y fotos. Los precios, textos y configuración de la web quedan fuera de este chat.</p>{data?.owner&&<p className="mt-3 text-xs text-slate-500">Como Pedro, ves también el historial de Ailyn.</p>}{data&&!data.drivePrivate&&<div className="mt-3 rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">Por ahora usa el enlace directo de una foto ya compartida. Para archivos privados y carpetas, falta conectar Drive.{data.owner&&<a className="mt-2 block font-semibold underline" href="/api/auth/google/start?drive=1&from=/asistente-imagenes">Conectar Drive</a>}</div>}
   </aside>
   <section aria-label="Chat de imágenes de JDH" className="overflow-hidden rounded-3xl border border-white bg-white/75 shadow-sm backdrop-blur-xl">
    <div className="flex items-center gap-2 border-b border-violet-100 px-5 py-4 font-medium"><Sparkles size={18} className="text-violet-600"/>Asistente de imágenes <span className="ml-auto text-xs font-normal text-slate-500">JDH Outdoor</span></div>
    <div className="max-h-[58vh] min-h-64 space-y-6 overflow-y-auto p-5" aria-live="polite">
     {!data&&!error&&<p className="text-sm text-slate-500">Conectando con JDH…</p>}
     {data?.connectionError&&<p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{data.connectionError}</p>}
     {data?.messages.length===0&&<div className="py-8"><h2 className="text-xl font-semibold">Una nueva foto, sin complicaciones.</h2><ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-slate-600"><li>Elige la tarea de Diseño de JDH.</li><li>Pulsa Ver banners y publicar para revisar todas las piezas.</li><li>Aprueba las imágenes y pulsa Publicar en la página web.</li></ol><p className="mt-5 text-sm text-slate-500">El archivo se toma de la tarea. Para una foto fuera de Diseño, utiliza «Otra foto».</p></div>}
     {data&&[...data.messages].reverse().map(m=><article key={m.id} className="space-y-3"><div className="ml-6 rounded-2xl rounded-tr-sm bg-violet-100/70 p-4"><div className="mb-2 text-xs text-violet-600">{m.author} · {new Date(m.created_at).toLocaleString('es-PE',{timeZone:'America/Lima',dateStyle:'short',timeStyle:'short'})}</div><p className="whitespace-pre-wrap break-words text-sm">{m.prompt}</p></div><div className="mr-3 rounded-2xl bg-white p-4 shadow-sm"><p className={`mb-2 inline-flex items-center gap-1 text-xs font-semibold ${m.status==='applied'?'text-emerald-700':'text-violet-700'}`}>{m.status==='applied'&&<Check size={14}/>} {status[m.status]??m.status}</p><p className="whitespace-pre-wrap text-sm leading-relaxed">{m.reply||'Revisando tu solicitud…'}</p>
      {m.design_snapshot&&<Link className="mt-3 block text-xs font-medium text-violet-700" href={`/diseno/${m.design_snapshot.taskId}`}>{m.design_snapshot.taskName} · Banner {m.design_snapshot.position} ↗</Link>}
      {m.preview&&m.target&&<><p className="mt-4 text-xs font-medium">{m.target.name}</p><div className="mt-2 grid grid-cols-2 gap-3"><div><p className="mb-1 text-xs text-slate-500">Anterior</p>{m.target.image.url?<img src={m.target.image.url} alt="Imagen anterior" className="h-36 w-full rounded-xl bg-slate-50 object-contain"/>:<div className="h-36 rounded-xl bg-slate-50 p-3 text-xs">Sin foto</div>}</div><div><p className="mb-1 text-xs text-slate-500">Nueva · {m.source_name}</p><img src={m.preview} alt="Nueva imagen preparada" className="h-36 w-full rounded-xl bg-slate-50 object-contain"/></div></div></>}
      {m.status==='ready'&&<div className="mt-4 flex flex-wrap gap-2">{m.design_snapshot?<BannerPublishButton taskId={m.design_snapshot.taskId} label="Revisar tarea completa"/>:<button disabled={busy} className={`${btn} !bg-violet-600 !text-white`} onClick={()=>void decide(m.id,'apply')}>Publicar imagen</button>}<button disabled={busy} className={btn} onClick={()=>void decide(m.id,'cancel')}>Cancelar</button></div>}
      {m.status==='applied'&&<div className="mt-4 flex flex-wrap gap-2"><a className={btn} href={m.target?.link} target="_blank" rel="noreferrer">Ver web <ExternalLink size={14}/></a><button disabled={busy} className={btn} onClick={()=>void decide(m.id,'revert')}><Undo2 size={14}/>Restaurar anterior</button></div>}
      {m.status==='uncertain'&&<p className="mt-2 text-xs text-amber-800">El estado necesita revisión de Pedro antes de repetir el cambio.</p>}
     </div></article>)}<div ref={bottom}/>
    </div>
    {mode==='manual'?<div className="border-t border-violet-100 bg-white/90 p-4">
     {error&&<p role="alert" className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}
     {!!files.length&&<label className="mb-3 block text-sm">Foto de Drive<select value={file} onChange={e=>setFile(e.target.value)} className="mt-1 w-full rounded-xl border p-3"><option value="">Selecciona la foto…</option>{files.map(f=><option value={f.id} key={f.id}>{f.name}</option>)}</select>{more&&<span className="mt-1 block text-xs text-slate-500">Se muestran las primeras 100. Para otra foto, pega el enlace directo del archivo.</span>}</label>}
     <form onSubmit={e=>{e.preventDefault();void send()}} className="flex items-end gap-2 rounded-2xl border border-violet-200 bg-white p-2"><textarea aria-label="Mensaje para el asistente de imágenes" value={prompt} onChange={e=>{setPrompt(e.target.value);setFiles([]);setFile('')}} disabled={busy} maxLength={3000} rows={2} placeholder="Pega el enlace de Drive o pide cambiar una portada…" className="min-w-0 flex-1 resize-none bg-transparent p-2 text-sm outline-none"/><button type="submit" disabled={busy||!prompt.trim()||!data?.targets.length} aria-label="Preparar imagen" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white disabled:opacity-40"><ArrowUp size={20}/></button></form><p className="mt-2 text-xs text-slate-500">{busy?'Trabajando en tu solicitud…':'JPG, PNG o WebP · hasta 12 MB · la web cambia al pulsar Publicar imagen'}</p>
    </div>:<div className="border-t border-violet-100 bg-white/90 p-5"><p className="mb-3 text-sm text-slate-500">Selecciona la tarea para revisar sus imágenes y aprobar la publicación completa.</p>{piece&&<BannerPublishButton taskId={piece.task_id} label="Vista previa de todos los banners"/>}</div>}
   </section>
  </div>
 </div>
}
export function ImageChatLauncher(){return <Link href="/asistente-imagenes" className="fixed bottom-56 right-4 z-40 inline-flex min-h-11 items-center gap-2 rounded-full border border-white/80 bg-white/90 px-4 py-3 text-sm font-semibold text-violet-800 shadow-lg backdrop-blur-xl md:right-6"><ImagePlus size={18}/>IA · Imágenes web</Link>}

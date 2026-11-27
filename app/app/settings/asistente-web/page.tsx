import Link from 'next/link'
import {notFound} from 'next/navigation'
import {WebAssistant} from '@/components/web-assistant/chat'
import {ownerPilotBrands,webActor} from '@/lib/web-assistant/server'
export const dynamic='force-dynamic'
export default async function Page({searchParams}:{searchParams:Promise<{marca?:string}>}) {
  const brands=await ownerPilotBrands().catch(()=>null)
  if(!brands)notFound()
  const {marca}=await searchParams
  const normalized=brands.map(b=>({enabled:b.enabled,brand:(Array.isArray(b.marcas)?b.marcas[0]:b.marcas) as {id:string;nombre:string;slug:string}}))
  const current=normalized.find(b=>b.brand.id===marca)??normalized[0]
  if(!current)return <main className="p-8">El piloto todavía no está configurado.</main>
  const a=await webActor(current.brand.id)
  const review=await a.service.from('web_assistant_requests').select('id,prompt,created_at,result').eq('brand_id',current.brand.id).eq('decision','review').order('created_at',{ascending:false}).limit(30)
  return <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
    <Link href="/settings" className="text-sm text-violet-600">← Configuración</Link>
    <div><p className="text-xs font-semibold uppercase tracking-widest text-violet-600">Distinto · Piloto controlado</p><h1 className="mt-2 text-3xl font-semibold">Asistente web para clientes</h1><p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-500">Prueba cambios de texto, revisa el resultado y confirma sobre un borrador. Las tiendas publicadas siguen separadas hasta configurar sus permisos de edición.</p></div>
    <nav className="flex flex-wrap gap-2">{normalized.map(b=><Link key={b.brand.id} href={`/settings/asistente-web?marca=${b.brand.id}`} className={`rounded-xl border px-4 py-2 text-sm ${b.brand.id===current.brand.id?'border-violet-500 bg-violet-50 text-violet-800':'bg-white'}`}>{b.brand.nombre}</Link>)}</nav>
    <div className="grid gap-6 lg:grid-cols-[1fr_470px]">
      <div className="space-y-5">
        <section className="rounded-2xl border bg-white p-5"><h2 className="font-semibold">Límites del piloto</h2><ul className="mt-3 space-y-2 text-sm text-slate-600"><li>100.000 tokens por marca y mes, sumando entrada y respuesta.</li><li>20.000 tokens como máximo por solicitud; una llamada de IA por envío.</li><li>Aviso al 80% y bloqueo cuando no queda cupo suficiente.</li><li>Tope adicional de US$1 por marca al mes, con estimación conservadora. No es un cargo ni una factura.</li><li>Modelo fijo GPT-6.1 Terra. Las pruebas también consumen el cupo.</li></ul></section>
        <section className="rounded-2xl border bg-white p-5"><h2 className="font-semibold">Pruebas sugeridas</h2><p className="mt-2 text-sm text-slate-600">Cambiar título, simplificar descripción, ajustar el botón, revisar una propuesta y descartarla. Después prueba un rediseño o una integración: debe pedir revisión de la agencia.</p></section>
        <section className="rounded-2xl border bg-white p-5"><h2 className="font-semibold">Guardadas para la agencia</h2><p className="mt-1 text-xs text-slate-500">Solicitudes de esta marca. Sin envío automático de correos.</p><div className="mt-3 space-y-3">{review.error?<p className="text-sm text-red-700">No se pudo cargar esta lista. Actualiza la página.</p>:!review.data?.length?<p className="text-sm text-slate-500">No hay solicitudes pendientes de revisión.</p>:review.data.map(r=><article key={r.id} className="rounded-xl bg-slate-50 p-3"><p className="whitespace-pre-wrap break-words text-sm">{r.prompt}</p><p className="mt-2 text-xs text-slate-500">{new Date(r.created_at).toLocaleDateString('es-PE',{timeZone:'America/Lima'})}</p></article>)}</div></section>
      </div>
      <WebAssistant key={current.brand.id} brandId={current.brand.id} embedded/>
    </div>
  </main>
}

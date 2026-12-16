import 'server-only'
import {verifyCarousel} from './public-carousel'
import {writeBannerSet} from './batch-write'
import {createHash} from 'node:crypto'
import {SITE,homeImages,homeCarousel,type CarouselOperation,replaceHomeImage,replaceProductImage,imageUrl,type ImageTarget,type ImageValue} from './model'
const HOME=29164
export class ImageError extends Error {constructor(message:string,public status=400){super(message)}}
const hash=(x:unknown)=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
async function wp(path:string,method='GET',body?:unknown):Promise<any>{ // eslint-disable-line @typescript-eslint/no-explicit-any
 const refresh=path==='elementor/v1/cache'&&method==='DELETE'&&body===undefined
 if(!refresh&&(!['GET','POST','PUT'].includes(method)||!/^(wp\/v2\/(pages(?:\/\d+)?|media(?:\/\d+)?)|wc\/v3\/products(?:\/categories)?(?:\/\d+)?)(?:\?|$)/.test(path)))throw new ImageError('Ruta no permitida',403)
 const user=process.env.JDH_WP_USER,pass=process.env.JDH_WP_APP_PASSWORD
 if(!user||!pass)throw new ImageError('La conexión de JDH necesita revisión del administrador.',503)
 const binary=body instanceof Uint8Array
 const r=await fetch(`${SITE}/wp-json/${path}`,{method,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(35000),headers:{Authorization:`Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`,'User-Agent':'curl/8.10.1',...(body?{'Content-Type':binary?'image/webp':'application/json'}:{}),...(binary?{'Content-Disposition':'attachment; filename="distinto-imagen.webp"'}:{})},body:body?(binary?body as BodyInit:JSON.stringify(body)):undefined})
 if(!r.ok)throw new ImageError(`JDH no pudo ${method==='GET'?'consultar':'guardar'} la imagen (HTTP ${r.status}).`,502)
 if(refresh)return
 return r.json()
}
async function checkHomepage(tree:unknown){
 return verifyCarousel(tree,async()=>{
  const r=await fetch(SITE+'/',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000)})
  if(!r.ok)throw new Error('No se pudo consultar Inicio.')
  return r.text()
 },()=>wp('elementor/v1/cache','DELETE'))
}
function homeData(p:any){return typeof p.meta?._elementor_data==='string'?JSON.parse(p.meta._elementor_data):p.meta?._elementor_data} // eslint-disable-line @typescript-eslint/no-explicit-any
export async function readHome(){
 const data=homeData(await wp(`wp/v2/pages/${HOME}?context=edit&_fields=id,meta`))
 return {data,revision:hash(data)}
}
export async function readCarousel(){
 const {data,revision}=await readHome()
 try{return {...homeCarousel(data),revision,homeId:HOME}}
 catch(e){throw new ImageError((e as Error).message,409)}
}
export async function catalog():Promise<ImageTarget[]>{
 const [page,products,cats]=await Promise.all([wp(`wp/v2/pages/${HOME}?context=edit&_fields=id,link,meta`),wp('wc/v3/products?per_page=100&status=publish&_fields=id,name,images,permalink'),wp('wc/v3/products/categories?per_page=100&_fields=id,name,image')])
 if(!Array.isArray(products)||!Array.isArray(cats))throw new ImageError('No se pudo leer el catálogo de JDH.',502)
 const tree=homeData(page),rev=hash(tree),out:ImageTarget[]=homeImages(tree).map(x=>({key:`home:${HOME}:${x.path}`,kind:'home',id:HOME,slot:x.path,name:x.label,image:x.image,link:SITE,revision:rev}))
 for(const p of products){const imgs=p.images as {id:number;src:string}[];for(let i=0;i<Math.max(1,imgs.length);i++)out.push({key:`product:${p.id}:${i}`,kind:'product',id:p.id,slot:String(i),name:`${p.name} · ${i===0?'Portada':`Foto ${i+1}`}`,image:{id:imgs[i]?.id??0,url:imageUrl(imgs[i]?.src)},link:p.permalink,revision:hash(imgs.map(x=>x.id))})}
 for(const c of cats)out.push({key:`category:${c.id}:0`,kind:'category',id:c.id,slot:'0',name:`Categoría ${c.name} · Portada`,image:{id:c.image?.id??0,url:imageUrl(c.image?.src)},link:SITE,revision:hash(c.image?.id??0)})
 return out
}
export async function current(t:ImageTarget){
 if(t.kind==='home'){
  if(t.id!==HOME)throw new ImageError('Página no autorizada',403)
  const {data,revision}=await readHome(),slot=homeImages(data).find(x=>x.path===t.slot)
  if(!slot)throw new ImageError('La portada cambió de posición. Vuelve a seleccionarla.',409)
  return {revision,image:slot.image,data}
 }
 if(t.kind==='product'){
  const p=await wp(`wc/v3/products/${t.id}?_fields=id,images`),ids=(p.images as {id:number}[]).map(x=>x.id),i=Number(t.slot)
  if(!Number.isInteger(i)||i<0||i>=Math.max(1,ids.length))throw new ImageError('La galería cambió. Prepara otra solicitud.',409)
  return {revision:hash(ids),image:{id:p.images[i]?.id??0,url:imageUrl(p.images[i]?.src)},data:ids}
 }
 if(t.kind!=='category')throw new ImageError('Destino no autorizado',403)
 const c=await wp(`wc/v3/products/categories/${t.id}?_fields=id,image`)
 return {revision:hash(c.image?.id??0),image:{id:c.image?.id??0,url:imageUrl(c.image?.src)},data:c.image?.id??0}
}
export async function setImage(t:ImageTarget,value:ImageValue,revision:string){
 const old=await current(t)
 if(old.revision!==revision)throw new ImageError('La web cambió desde la vista previa. Prepara el cambio otra vez para conservar lo nuevo.',409)
 if(t.kind==='home')await wp(`wp/v2/pages/${t.id}`,'POST',{meta:{_elementor_data:JSON.stringify(replaceHomeImage(old.data,t.slot,value))}})
 else if(t.kind==='product')await wp(`wc/v3/products/${t.id}`,'PUT',{images:replaceProductImage(old.data,Number(t.slot),value.id).map(id=>({id}))})
 else await wp(`wc/v3/products/categories/${t.id}`,'PUT',{image:value.id?{id:value.id}:null})
 const after=await current(t)
 if(after.image.id!==value.id)throw new ImageError('No se pudo confirmar el resultado en JDH. Se conservará para revisión.',502)
 const visible=t.kind!=='home'||!t.slot.includes('.settings.carousel.')||await checkHomepage(after.data)
 return {...after,visible}
}
export async function uploadImage(id:string,bytes:Uint8Array):Promise<ImageValue>{
 // Unique slug lets an uncertain upload be reconciled without creating another file.
 const slug=`distinto-${id}`
 const prior=await wp(`wp/v2/media?slug=${slug}&_fields=id,source_url`)
 if(prior.length)return {id:prior[0].id,url:imageUrl(prior[0].source_url)}
 const m=await wp(`wp/v2/media?slug=${slug}&title=${slug}`,'POST',bytes)
 const url=imageUrl(m.source_url)
 if(!url||!Number.isInteger(m.id))throw new ImageError('JDH devolvió una imagen inválida.',502)
 return {id:m.id,url}
}

export async function setHomeImages(changes:{target:ImageTarget;value:ImageValue}[],revision:string,operation:CarouselOperation='replace',restoreRevision?:string){
 if(!changes.length||changes.some(c=>c.target.kind!=='home'||c.target.id!==HOME))throw new ImageError('Solo portadas de Inicio de JDH.',403)
 try{
  const after=await writeBannerSet(changes.map(c=>({slot:c.target.slot,value:c.value})),revision,readHome,tree=>wp(`wp/v2/pages/${HOME}`,'POST',{meta:{_elementor_data:JSON.stringify(tree)}}),operation,restoreRevision)
  return {...after,visible:await checkHomepage(after.data)}
 }catch(e){throw new ImageError(e instanceof Error?e.message:'No se pudo confirmar la publicación.',409)}
}

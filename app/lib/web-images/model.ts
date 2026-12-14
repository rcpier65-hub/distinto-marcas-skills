import {z} from 'zod'
export const JDH_BRAND = '25f7d1e5-edfd-4e8b-98de-c248b0466b7e'
export const SITE = 'https://jdhoutdoor.com'
export type ImageValue = {id:number;url:string}
export type ImageTarget = {key:string;kind:'home'|'product'|'category';id:number;slot:string;name:string;image:ImageValue;link:string;revision:string}
export type ImageRequest = {id:string;prompt:string;reply:string;status:string;target:ImageTarget|null;preview?:string|null;created_at:string;author:string;source_name:string|null;new_media:ImageValue|null;design_snapshot?:{taskId:string;taskName:string;position:number;version:string}|null}
export const requestSchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('chat'),id:z.string().uuid(),prompt:z.string().trim().min(1).max(3000),target:z.string().max(200).optional(),file:z.string().regex(/^[\w-]{10,150}$/).optional(),designPiece:z.string().uuid().optional()}).strict(),
 z.object({action:z.enum(['apply','revert','cancel']),id:z.string().uuid()}).strict(),
])
export const intentSchema=z.object({reply:z.string().max(2000),targetKey:z.string().max(200).nullable(),allowed:z.boolean()}).strict()
export function driveLink(text:string): {id:string;folder:boolean}|null {
 const links=text.match(/https:\/\/[^\s<>]+/g)??[]
 for(const raw of links){try{const u=new URL(raw.replace(/[).,;]+$/,''));if(u.hostname!=='drive.google.com'||u.username||u.password||u.port)continue
 const folder=u.pathname.match(/^\/drive\/(?:u\/\d+\/)?folders\/([\w-]{10,150})\/?$/)
 const file=u.pathname.match(/^\/file\/d\/([\w-]{10,150})(?:\/|$)/)
 const id=folder?.[1]??file?.[1]??(['/', '/open','/uc'].includes(u.pathname)?u.searchParams.get('id'):null)
 if(id&&/^[\w-]{10,150}$/.test(id))return {id,folder:!!folder}
 }catch{/* Not a Drive URL. */}}
 return null
}
export function imageUrl(v:unknown):string {
 if(typeof v!=='string')return ''
 try{const u=new URL(v);return u.protocol==='https:'&&['jdhoutdoor.com','www.jdhoutdoor.com'].includes(u.hostname)&&u.pathname.startsWith('/wp-content/uploads/')?u.href:''}catch{return ''}
}
export function atPath(tree:unknown,parts:string[]):unknown {
 let item=tree
 for(const p of parts){if(!/^(?:\d+|elements|settings|carousel|image|background_image|background_image_tablet|background_image_mobile|image_tablet|image_mobile|gallery)$/.test(p)||!item||typeof item!=='object')throw Error('Posición de imagen inválida');item=(item as Record<string,unknown>)[p]}
 return item
}
// Only enumerate actual image values under known Elementor media controls.
export function homeImages(tree:unknown){
 const found:{path:string;image:ImageValue;label:string}[]=[]
 function walk(x:unknown,path:string[],widget:string){
  if(!x||typeof x!=='object')return
  if(Array.isArray(x)){x.forEach((v,i)=>walk(v,[...path,String(i)],widget));return}
  const obj=x as Record<string,unknown>
  const w=typeof obj.widgetType==='string'?obj.widgetType:widget
  if(path.includes('settings')&&typeof obj.id==='number'&&imageUrl(obj.url)){
   try{atPath(tree,path);found.push({path:path.join('.'),image:{id:obj.id,url:imageUrl(obj.url)},label:path.includes('carousel')?`Portada de Inicio ${Number(path.at(-1))+1}`:`Imagen de Inicio ${found.length+1} · ${w||'sección'}`})}catch{/* Other controls cannot be changed. */}
   return
  }
  for(const [key,v]of Object.entries(obj))if(['elements','settings','carousel','image','background_image','background_image_tablet','background_image_mobile','image_tablet','image_mobile','gallery'].includes(key))walk(v,[...path,key],w)
 }
 walk(tree,[],'');return found
}
export function replaceHomeImage(tree:unknown,path:string,value:ImageValue){
 const parts=path.split('.'),copy=structuredClone(tree),old=atPath(copy,parts)
 if(!old||typeof old!=='object'||!homeImages(tree).some(x=>x.path===path))throw Error('Imagen fuera de las posiciones permitidas')
 if(!Number.isSafeInteger(value.id)||value.id<=0||!imageUrl(value.url))throw Error('Imagen de destino inválida')
 Object.assign(old,{id:value.id,url:value.url})
 return copy
}
export function replaceProductImage(ids:number[],index:number,newId:number){
 if(!Number.isSafeInteger(index)||index<0||index>=Math.max(1,ids.length)||!Number.isSafeInteger(newId)||newId<0)throw Error('Posición inválida')
 const copy=[...ids];copy[index]=newId;return copy.filter(Boolean)
}

export function supportedImage(bytes:Uint8Array){
 const starts=(seq:number[],offset=0)=>seq.every((v,i)=>bytes[offset+i]===v)
 return starts([0xff,0xd8,0xff])||starts([137,80,78,71,13,10,26,10])||(starts([82,73,70,70])&&starts([87,69,66,80],8))
}

export function orderedBannerTarget(list:ImageTarget[],position:number){
 const choices=list.filter(t=>t.kind==='home' && t.name===`Portada de Inicio ${position}`)
 return choices.length===1?choices[0]:null
}

// All replacements are composed in memory before a single WordPress page write.
export function replaceHomeImages(tree:unknown,changes:{slot:string;value:ImageValue}[]){
 if(!changes.length||new Set(changes.map(x=>x.slot)).size!==changes.length)throw Error('Posiciones de banners inválidas')
 return changes.reduce((next,change)=>replaceHomeImage(next,change.slot,change.value),structuredClone(tree))
}

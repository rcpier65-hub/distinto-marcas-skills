import {createHash} from 'node:crypto'
import {homeImages,replaceHomeImages,type ImageValue} from './model'
const hash=(data:unknown)=>createHash('sha256').update(JSON.stringify(data)).digest('hex')
type Snapshot={data:unknown;revision:string}
export async function writeBannerSet<T extends Snapshot>(changes:{slot:string;value:ImageValue}[],revision:string,read:()=>Promise<T>,write:(tree:unknown)=>Promise<unknown>){
 const before=await read()
 if(before.revision!==revision)throw Error('La web cambió. Prepara otra vista previa antes de publicar.')
 const tree=replaceHomeImages(before.data,changes)
 await write(tree)
 const after=await read(),images=homeImages(after.data)
 if(changes.some(c=>images.find(i=>i.path===c.slot)?.image.id!==c.value.id)||hash(after.data)!==hash(tree))throw Error('No se pudo confirmar el conjunto completo. Revisa la web antes de repetir.')
 return after
}

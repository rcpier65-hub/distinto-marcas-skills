import {createHash} from 'node:crypto'
import {changeCarousel,type CarouselOperation,type ImageValue} from './model'
const hash=(data:unknown)=>createHash('sha256').update(JSON.stringify(data)).digest('hex')
type Snapshot={data:unknown;revision:string}
export async function writeBannerSet<T extends Snapshot>(changes:{slot:string;value:ImageValue}[],revision:string,read:()=>Promise<T>,write:(tree:unknown)=>Promise<unknown>,operation:CarouselOperation='replace',restoreRevision?:string){
 const before=await read()
 if(before.revision!==revision)throw Error('La web cambió. Prepara otra vista previa antes de publicar.')
 const tree=changeCarousel(before.data,changes,operation)
 if(restoreRevision&&hash(tree)!==restoreRevision)throw Error('No se pudo reconstruir la portada anterior. No se realizaron cambios.')
 await write(tree)
 const after=await read()
 if(hash(after.data)!==hash(tree))throw Error('No se pudo confirmar el conjunto completo. Revisa la web antes de repetir.')
 return after
}

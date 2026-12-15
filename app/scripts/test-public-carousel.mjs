import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import fs from 'node:fs'
import ts from 'typescript'
import * as model from '../lib/web-images/model.ts'
const require=createRequire(import.meta.url)
const source=fs.readFileSync(new URL('../lib/web-images/public-carousel.ts',import.meta.url),'utf8')
const mod={exports:{}}
new Function('require','module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(id=>id==='./model'?model:require(id),mod,mod.exports)
const {matchesPublicCarousel,verifyCarousel}=mod.exports
const url=id=>`https://jdhoutdoor.com/wp-content/uploads/image-${id}.webp`
const tree=ids=>[{elements:[{id:'hero1',widgetType:'image-carousel',settings:{carousel:ids.map(id=>({id,url:url(id)}))}}]}]
const html=ids=>`<div class="elementor-widget-image-carousel" data-id="hero1"><div class="elementor-image-carousel">${ids.map((id,i)=>
 `<div class="swiper-slide"><figure><img class="swiper-slide-image" ${i?'src="data:image/placeholder" data-':''}src="${url(id)}?v=1"><noscript><img class="swiper-slide-image" src="${url(id)}"></noscript></figure></div>`
).join('')}</div></div>`
const old=[1,2,3,4],next=[5,6,7,4]
for(const [before,after] of [[old,next],[next,old]]){
 let page=html(before),refreshes=0,reads=0
 const read=async()=>{reads++;return page}
 const refresh=async()=>{refreshes++;page=html(after)}
 assert(!matchesPublicCarousel(tree(after),page))
 assert(await verifyCarousel(tree(after),read,refresh))
 assert.equal(reads,2);assert.equal(refreshes,1)
 assert(await verifyCarousel(tree(after),read,refresh))
 assert.equal(reads,3);assert.equal(refreshes,1)
}
const saved=tree(next)
for(const invalid of [html([6,5,7,4]),html([5,6,7,9]),html([5,6,7]),html(next).replace('hero1','other'),html(next).replace('jdhoutdoor.com','example.com'),html(next)+html(next),'']){
 assert(!matchesPublicCarousel(saved,invalid))
}
assert.equal(await verifyCarousel(saved,async()=>html(old),async()=>{}),false)
assert.equal(await verifyCarousel(saved,async()=>{throw Error('offline')},async()=>{throw Error('timeout')}),false)
console.log('PASS public carousel, cache refresh on publish and restore, stale/partial HTML and failure handling')

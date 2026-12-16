import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import ts from 'typescript'
import * as model from '../lib/web-images/model.ts'
const require=createRequire(import.meta.url)
const source=fs.readFileSync(new URL('../lib/web-images/batch-write.ts',import.meta.url),'utf8')
const module={exports:{}}
new Function('require','module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(id=>id==='./model'?model:require(id),module,module.exports)
const {writeBannerSet}=module.exports
const url='https://jdhoutdoor.com/wp-content/uploads/example.webp'
const original=[{widgetType:'image-carousel',settings:{carousel:[1,2,3,4].map(id=>({id,url,alt:'Keep '+id})),title:'Keep title',autoplay:true}}]
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
let tree=structuredClone(original),writes=0
const read=async()=>({data:structuredClone(tree),revision:digest(tree)})
const write=async next=>{writes++;tree=structuredClone(next)}
const changes=[11,12,13].map((id,i)=>({slot:`0.settings.carousel.${i}`,value:{id,url}}))
await writeBannerSet(changes,digest(original),read,write)
assert.equal(writes,1);assert.deepEqual(tree[0].settings.carousel.map(x=>x.id),[11,12,13,4]);assert.equal(tree[0].settings.carousel[0].alt,'Keep 1');assert.equal(tree[0].settings.title,'Keep title');assert.equal(tree[0].settings.autoplay,true)
await assert.rejects(()=>writeBannerSet(changes,digest(original),read,write),/cambió/);assert.equal(writes,1)
await assert.rejects(()=>writeBannerSet([changes[0],changes[0]],digest(tree),read,write),/inválidas/);assert.equal(writes,1)
await assert.rejects(()=>writeBannerSet([{slot:'0.settings.title',value:{id:10,url}}],digest(tree),read,write));assert.equal(writes,1)
await assert.rejects(()=>writeBannerSet(changes,digest(tree),read,async()=>{throw Error('Network lost')}),/Network lost/)
await assert.rejects(()=>writeBannerSet([{slot:'0.settings.carousel.0',value:{id:99,url}}],digest(tree),read,async()=>{}),/confirmar/)
const restore=original[0].settings.carousel.slice(0,3).map((value,i)=>({slot:`0.settings.carousel.${i}`,value}))
await writeBannerSet(restore,digest(tree),read,write);assert.deepEqual(tree,original)
console.log('PASS single page write, ordered set, untouched fourth banner/text/settings, stale revision, duplicate/invalid slots, write/readback failures and restore')

const {bannerConfigSchema,WEB_CATEGORY,bannerPosition,bannerLabel}=await import('../lib/diseno/banner-model.ts')
const config=(mode,positions,count=4,quantity=positions.length)=>bannerConfigSchema.safeParse({categoryId:WEB_CATEGORY,quantity,webPlan:{mode,positions,count}}).success
assert(config('insert',[4],3))
assert(config('insert',[1,2,3,4]))
assert(config('insert',[5,6,7,8]))
assert(config('replace',[2,4]))
assert(config('replace',[1,2,3,4]))
for(const bad of [['insert',[6]],['insert',[1,7]],['replace',[2,2]],['replace',[2,1]],['replace',[5]],['replace',[0]],['replace',[]],['replace',[2],4,2],['remove',[2]]])assert.equal(config(...bad),false)
const piece={position:2,web_plan:{mode:'replace',count:4,positions:[1,3]}}
assert.equal(bannerPosition(piece),3)
assert.equal(bannerLabel(piece),'Reemplazar banner 3')
assert.equal(bannerPosition({position:3}),3)
const {prefix,images}=model.homeCarousel(original)
const ids=()=>tree[0].settings.carousel.map(x=>x.id)
for(const [mode,positions,expected] of [
 ['replace',[1,3],[11,2,12,4]],
 ['replace',[1,2,3,4],[11,12,13,14]],
 ['insert',[1],[11,1,2,3,4]],
 ['insert',[4],[1,2,3,11,4]],
 ['insert',[5],[1,2,3,4,11]],
 ['insert',[2,3,4,5],[1,11,12,13,14,2,3,4]],
 ['insert',[1,3,7],[11,1,12,2,3,4,13]],
]){
 const before=writes
 const edits=positions.map((n,i)=>({slot:prefix+(n-1),value:{id:i+11,url}}))
 const preview=model.orderSlides(images,positions,edits.map(edit=>edit.value),mode)
 assert.deepEqual(preview.map(x=>x.id),expected)
 await writeBannerSet(edits,digest(original),read,write,mode)
 assert.equal(writes,before+1)
 assert.deepEqual(ids(),expected)
 assert.equal(tree[0].settings.title,'Keep title')
 const reverse=mode==='insert'?edits:edits.map((c,i)=>({...c,value:images[positions[i]-1]}))
 const undo=mode==='insert'?'remove':'replace'
 await assert.rejects(()=>writeBannerSet(reverse,digest(tree),read,write,undo,'wrong'),/reconstruir/)
 await assert.rejects(()=>writeBannerSet(reverse,'stale',read,write,undo,digest(original)),/cambió/)
 assert.equal(writes,before+1)
 await writeBannerSet(reverse,digest(tree),read,write,undo,digest(original))
 assert.equal(writes,before+2);assert.deepEqual(tree,original)
}
const invalid=async(slot,value,mode='insert')=>writeBannerSet([{slot,value}],digest(original),read,write,mode)
const oldWrites=writes
await assert.rejects(()=>invalid(prefix+5,{id:5,url}))
await assert.rejects(()=>invalid('0.settings.gallery.0',{id:5,url}))
await assert.rejects(()=>invalid(prefix+1,{id:5,url:'https://example.org/fake.webp'}))
await assert.rejects(()=>invalid(prefix+2,{id:7,url},'remove'))
assert.throws(()=>model.homeCarousel([...original,...original]))
assert.throws(()=>model.homeCarousel([{...original[0],widgetType:'other'}]))
assert.equal(writes,oldWrites)
assert.deepEqual(tree,original)
console.log('PASS new first/middle/last, four new, selected or all replacements, same preview order, strict rollback and no writes on stale/unsafe requests')

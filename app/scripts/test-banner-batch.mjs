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

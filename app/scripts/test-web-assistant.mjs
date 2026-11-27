import assert from 'node:assert/strict'
import {buildPayload,usageFromResponse,validateAnswer} from '../lib/web-assistant/model.ts'
const draft={headline:'Título de prueba',description:'Descripción de prueba',button:'Ver más'}
assert.deepEqual(usageFromResponse({input_tokens:1000,input_tokens_details:{cached_tokens:800},output_tokens:100}),{input:1000,cached:800,output:100,total:1100})
assert.throws(()=>usageFromResponse({input_tokens:100,output_tokens:10,input_tokens_details:{cached_tokens:200}}))
assert.throws(()=>usageFromResponse({output_tokens:10}))
assert.throws(()=>validateAnswer({reply:'Listo',kind:'proposal',changes:[{field:'price',value:'10'}]},draft))
assert.throws(()=>validateAnswer({reply:'Listo',kind:'proposal',changes:[{field:'button',value:'<script>x</script>'}]},draft))
assert.throws(()=>validateAnswer({reply:'Listo',kind:'proposal',changes:[{field:'button',value:'Ver más'}]},draft))
assert.throws(()=>validateAnswer({reply:'Listo',kind:'proposal',changes:[{field:'button',value:'Uno'},{field:'button',value:'Dos'}]},draft))
assert.throws(()=>validateAnswer({reply:'Listo',kind:'question',changes:[{field:'button',value:'Otro'}]},draft))
assert.throws(()=>validateAnswer({reply:'Listo',kind:'proposal',changes:[{field:'button',value:'x'.repeat(81)}]},draft))
assert.equal(validateAnswer({reply:'Propuesta',kind:'proposal',changes:[{field:'button',value:'Ver catálogo'}]},draft).changes.length,1)
assert.throws(()=>buildPayload('QA',draft,'💚'.repeat(5000),[]))
const {payload,reservation}=buildPayload('QA',draft,'Cambia el título a Bienvenidos',[])
assert(reservation<20000);assert.equal(payload.store,false);assert.equal(payload.max_output_tokens,3000);assert.equal(payload.tools,undefined)
console.log('PASS: usage without double counting, bounded context, typed fields, duplicates, HTML, invalid and empty changes')

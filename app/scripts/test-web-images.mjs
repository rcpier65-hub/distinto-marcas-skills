import assert from 'node:assert/strict'
import {driveLink,homeImages,replaceHomeImage,replaceProductImage,requestSchema,imageUrl,supportedImage} from '../lib/web-images/model.ts'
const url='https://jdhoutdoor.com/wp-content/uploads/old.webp'
const tree=[{id:'abc',elements:[{widgetType:'image-carousel',settings:{carousel:[{id:10,url,alt:'a'},{id:20,url,alt:'b'}],title:'Keep',link:{url:'https://example.com',id:40}},elements:[]}]}]
assert.equal(homeImages(tree).length,2)
const next=replaceHomeImage(tree,'0.elements.0.settings.carousel.1',{id:30,url:'https://jdhoutdoor.com/wp-content/uploads/new.webp'})
assert.equal(tree[0].elements[0].settings.carousel[1].id,20)
assert.equal(next[0].elements[0].settings.carousel[1].alt,'b')
assert.deepEqual({...next[0].elements[0].settings,carousel:[]},{...tree[0].elements[0].settings,carousel:[]})
assert.throws(()=>replaceHomeImage(tree,'0.elements.0.settings.link',{id:99,url}))
assert.throws(()=>replaceHomeImage(tree,'__proto__.url',{id:99,url}))
assert.throws(()=>replaceHomeImage(tree,'0.elements.0.settings.carousel.1',{id:99,url:'https://evil.example/photo.png'}))
assert.deepEqual(replaceProductImage([10,20,30],1,40),[10,40,30])
assert.deepEqual(replaceProductImage([],0,40),[40])
assert.deepEqual(replaceProductImage([40],0,0),[])
assert.throws(()=>replaceProductImage([10],9,40))
assert.deepEqual(driveLink('Cambia por https://drive.google.com/file/d/12345678901234567890/view'),{id:'12345678901234567890',folder:false})
assert(driveLink('https://drive.google.com/drive/folders/12345678901234567890').folder)
for(const bad of ['https://drive.google.com.evil.com/file/d/12345678901234567890','https://drive.google.com@evil.com/file/d/12345678901234567890','http://drive.google.com/file/d/12345678901234567890','https://localhost/x'])assert.equal(driveLink(bad),null)
assert.equal(imageUrl('javascript:alert(1)'), '')
assert.equal(requestSchema.safeParse({action:'apply',id:crypto.randomUUID(),price:9}).success,false)
assert.equal(requestSchema.safeParse({action:'delete',id:crypto.randomUUID()}).success,false)
console.log('PASS: image-only patch, gallery preservation, mutation isolation, destination/Drive allowlists and strict command schema')

assert.equal(supportedImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')),false)
assert.equal(supportedImage(Buffer.from('<html>access denied</html>')),false)
assert.equal(supportedImage(new Uint8Array([137,80,78,71,13,10,26,10])),true)

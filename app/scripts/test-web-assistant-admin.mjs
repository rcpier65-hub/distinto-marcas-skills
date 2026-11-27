// Isolated fixtures. Does not invoke AI or send emails. Owner session is revoked locally.
import assert from 'node:assert/strict'
import {randomUUID,randomBytes} from 'node:crypto'
import {readFile,writeFile,unlink} from 'node:fs/promises'
import env from '@next/env'
import {createClient} from '@supabase/supabase-js'
import {createServerClient} from '@supabase/ssr'
env.loadEnvConfig(process.cwd(),false,{info(){},error(){}})
const s=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
const base=process.env.TEST_BASE_URL||'http://localhost:3137',run=randomUUID(),brand=randomUUID(),users=[],sessions=[]
const ok=async p=>{const r=await p;assert.ifError(r.error);return r.data}
async function clean(f){
 await ok(s.from('web_assistant_requests').delete().eq('brand_id',f.brand));await ok(s.from('web_assistant_brands').delete().eq('brand_id',f.brand));await ok(s.from('marca_clientes').delete().eq('marca_id',f.brand));for(const id of f.users)await ok(s.auth.admin.deleteUser(id));await ok(s.from('marcas').delete().eq('id',f.brand))
 if(f.ownerToken){await ok(s.auth.admin.signOut(f.ownerToken,'local'))}
}
if(process.env.CLEANUP_ADMIN_FILE){const f=JSON.parse(await readFile(process.env.CLEANUP_ADMIN_FILE,'utf8'));await clean(f);await unlink(process.env.CLEANUP_ADMIN_FILE);console.log('Admin QA fixtures removed');process.exit()}
async function login(email,password){
 const jar=new Map(),auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{cookies:{getAll:()=>[...jar].map(([name,value])=>({name,value})),setAll:cs=>cs.forEach(c=>jar.set(c.name,c.value))}})
 let data
 if(password)data=await ok(auth.auth.signInWithPassword({email,password}))
 else{const link=await ok(s.auth.admin.generateLink({type:'magiclink',email}));data=await ok(auth.auth.verifyOtp({type:'magiclink',token_hash:link.properties.hashed_token}))}
 sessions.push(auth);return {id:data.user.id,token:data.session.access_token,cookie:()=>[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}
}
async function api(user,path='/api/admin/asistente-web',body,extra={}){
 const r=await fetch(base+path,{redirect:'manual',method:body?'POST':'GET',headers:{...(user?{cookie:user.cookie()}:{}),...(body?{'content-type':'application/json',origin:new URL(base).origin}:{}),...extra},...(body?{body:JSON.stringify(body)}:{})});let data;try{data=await r.json()}catch{}return {status:r.status,data}
}
let kept=false
try{
 await ok(s.from('marcas').insert({id:brand,slug:`qa-web-admin-${run}`,nombre:'QA Supervisión',activa:true}));await ok(s.from('web_assistant_brands').insert({brand_id:brand,enabled:true}))
 const clients=[]
 for(let n=0;n<2;n++){
  const email=`qa-web-admin-${n}-${run}@example.com`,password=randomBytes(20).toString('base64url'),u=await ok(s.auth.admin.createUser({email,password,email_confirm:true}));users.push(u.user.id)
  await ok(s.from('marca_clientes').insert({auth_user_id:u.user.id,marca_id:brand,email,nombre:`QA Cliente ${n}`}));clients.push(await login(email,password))
 }
 const owner=await login('pedro@agenciadistinto.com'),month=await ok(s.rpc('web_assistant_month'))
 const rows=Array.from({length:28},(_,i)=>({id:randomUUID(),brand_id:brand,user_id:clients[i%2].id,month,payload_hash:'qa',prompt:`QA pedido ${i} para revisar imagen`,model:'qa-no-provider',base_revision:1,base_draft:{headline:'Inicial',description:'Descripción',button:'Ver'},status:'ready',reserved_tokens:500,input_tokens:100,cached_tokens:0,output_tokens:50,result:{kind:'agency_review',reply:'La agencia revisará esta imagen de prueba.',changes:[]},created_at:new Date(Date.now()-i*1000).toISOString()}))
 await ok(s.from('web_assistant_requests').insert(rows))
 assert([401,307].includes((await api(null)).status))
 for(const c of clients){
  assert.equal((await api(c)).status,307)
  // Forging a middleware hint must never bypass the API's owner check.
  assert.equal((await api(c,undefined,undefined,{cookie:c.cookie()+`; dq_cli=${c.id}:n`})).status,403)
  assert((await cAuth(c).from('web_assistant_reviews').select('*')).error)
  assert((await cAuth(c).rpc('web_assistant_admin_summary')).error)
 }
 function cAuth(c){return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{auth:{persistSession:false},global:{headers:{Authorization:`Bearer ${c.token}`}}})}
 const other=await ok(s.from('team_members').select('email').eq('activo',true).neq('email','pedro@agenciadistinto.com').limit(1));assert(other.length)
 const staff=await login(other[0].email);assert.equal((await api(staff)).status,403)
 const summary=await api(owner);assert.equal(summary.status,200);const b=summary.data.brands.find(b=>b.id===brand);assert.equal(b.total,28);assert.equal(b.pending,28);assert.equal(b.used,4200)
 const first=await api(owner,`/api/admin/asistente-web?brandId=${brand}`);assert.equal(first.data.requests.length,25);assert.equal(first.data.total,28);assert.equal(new Set(first.data.requests.map(r=>r.user_id)).size,2)
 const second=await api(owner,`/api/admin/asistente-web?brandId=${brand}&page=1`);assert.equal(second.data.requests.length,3);assert.equal(new Set([...first.data.requests,...second.data.requests].map(r=>r.id)).size,28)
 const own=await api(clients[0],`/api/cliente/asistente-web?brandId=${brand}`);assert.equal(own.data.requests.length,14);assert(own.data.requests.every(r=>r.user_id===clients[0].id))
 const review={brandId:brand,requestId:rows[0].id,state:'resolved',note:'QA nota privada de Pedro'}
 assert.equal((await api(owner,undefined,review,{origin:'https://evil.example'})).status,403)
 assert.equal((await api(owner,undefined,{...review,brandId:randomUUID()})).status,404)
 assert.equal((await api(owner,undefined,review)).status,200)
 const after=await api(owner);assert.equal(after.data.brands.find(b=>b.id===brand).pending,27)
 const history=await api(owner,`/api/admin/asistente-web?brandId=${brand}`);assert.equal(history.data.requests.find(r=>r.id===rows[0].id).review.note,review.note)
 assert(!JSON.stringify((await api(clients[0],`/api/cliente/asistente-web?brandId=${brand}`)).data).includes(review.note))
 const original=await ok(s.from('web_assistant_requests').select('status,decision').eq('id',rows[0].id).single());assert.deepEqual(original,{status:'ready',decision:null})
 assert.equal((await api(owner,`/api/admin/asistente-web?brandId=${brand}&page=-1`)).status,400)
 const html=await fetch(base+'/settings/asistente-web',{headers:{cookie:owner.cookie()}}).then(r=>r.text());assert(html.includes('Abrir chats de clientes'));assert(html.toLowerCase().includes('mil ideas'))
 console.log('PASS owner access, staff/client denial, forged cookie, private notes/RLS, all-user history, pagination, exact totals, scoped review, CSRF, client isolation, shell launcher')
 if(process.env.KEEP_ADMIN_FILE){await writeFile(process.env.KEEP_ADMIN_FILE,JSON.stringify({brand,users,ownerCookie:owner.cookie(),ownerToken:owner.token,clientCookie:clients[0].cookie(),staffCookie:staff.cookie()}),{mode:0o600});kept=true}
 for(const auth of sessions)if(!kept||auth!==sessions[2])await auth.auth.signOut({scope:'local'})
}finally{if(!kept){for(const auth of sessions)await auth.auth.signOut({scope:'local'});await clean({brand,users})}}

// Candidato o producción: solo perfiles temporales, sin sesiones de integrantes reales.
const assert=require('node:assert/strict'),fs=require('node:fs'),{randomUUID,randomBytes}=require('node:crypto');
const {Pool}=require('pg'),{createClient}=require('@supabase/supabase-js'),{createServerClient}=require('@supabase/ssr');
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:3000',file='/tmp/finance-notice-qa.json';
const pool=new Pool({connectionString:process.env.SUPABASE_DB_URL,ssl:{rejectUnauthorized:false}});
const service=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const run='QA-NOTICE-'+randomUUID(),members=[],users=[],sessions=[];
async function cleanup(m,u){
 await pool.query('DELETE FROM finance_payment_notices WHERE created_by=ANY($1::uuid[])',[m]);
 await pool.query('DELETE FROM finance_audit WHERE member_id=ANY($1::uuid[])',[m]);
 await pool.query('DELETE FROM finance_member_payment_profiles WHERE member_id=ANY($1::uuid[])',[m]);
 await pool.query('DELETE FROM finance_documents WHERE member_id=ANY($1::uuid[])',[m]);
 await pool.query('DELETE FROM finance_access WHERE member_id=ANY($1::uuid[])',[m]);
 await pool.query('DELETE FROM team_members WHERE id=ANY($1::uuid[])',[m]);
 for(const id of u)assert.ifError((await service.auth.admin.deleteUser(id)).error);
}
async function member(n,manager=false,active=true){
 const email=`${run}-${n}@example.com`.toLowerCase(),password=randomBytes(24).toString('base64url');
 const {data,error}=await service.auth.admin.createUser({email,password,email_confirm:true});assert.ifError(error);users.push(data.user.id);
 const id=randomUUID();members.push(id);
 await pool.query("INSERT INTO team_members(id,auth_user_id,email,nombre,rol_base,activo,permisos_override,marcas_acceso) VALUES($1,$2,$3,$4,'editor',$5,$6,'{}')",[id,data.user.id,email,'Integrante de prueba '+n,active,JSON.stringify(manager?{finanzas:{acceso:true}}:{})]);
 if(manager)await pool.query('INSERT INTO finance_access(member_id) VALUES($1)',[id]);
 const jar=new Map(),auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{cookies:{getAll:()=>[...jar].map(([name,value])=>({name,value})),setAll:cs=>cs.forEach(c=>jar.set(c.name,c.value))}});
 assert.ifError((await auth.auth.signInWithPassword({email,password})).error);sessions.push(auth);
 return {id,cookie:()=>[...jar].map(([k,v])=>`${k}=${v}`).join('; '),cookies:()=>[...jar].map(([name,value])=>({name,value})),token:async()=>(await auth.auth.getSession()).data.session.access_token};
}
async function api(a,body,path='/api/finanzas/avisos',origin=base){
 const r=await fetch(base+path,{redirect:'manual',method:body===undefined?'GET':'POST',headers:{...(a?{cookie:a.cookie()}:{}),...(body!==undefined?{origin,...(body instanceof FormData?{}:{'content-type':'application/json'})}:{})},body:body===undefined?undefined:body instanceof FormData?body:JSON.stringify(body)});
 return{status:r.status,headers:r.headers,data:r.headers.get('content-type')?.includes('json')?await r.json():await r.arrayBuffer()};
}
function form(type='pdf'){const f=new FormData();f.set('to','qa-notice@example.com');f.set('subject',run);f.set('message','Prueba privada, sin pago real.');f.set('file',new Blob([type==='pdf'?'%PDF-1.7\n'+run:'<svg onload="alert(1)"></svg>'],{type:'application/pdf'}),'test.pdf');return f;}
(async()=>{
 if(process.argv.includes('--cleanup')){try{const f=JSON.parse(fs.readFileSync(file));await cleanup(f.members,f.users);fs.unlinkSync(file);console.log('QA retirado.');}finally{await pool.end()}return;}
 let keep=false;
 try {
  const admin=await member('admin',true),staff=await member('staff'),other=await member('manager',true),inactive=await member('inactive',false,false);
  assert([401,307].includes((await api(null)).status));assert.equal((await api(staff)).status,403);assert.equal((await api(inactive)).status,401);
  assert.equal((await api(admin,form(),undefined,'https://invalid.example')).status,403);
  assert.equal((await api(staff,form())).status,403);
  const initial=(await pool.query('SELECT count(*)::int AS n FROM finance_movements WHERE created_by=ANY($1::uuid[])',[members])).rows[0].n;
  let r=await api(admin);assert.equal(r.status,200);assert.equal(r.data.configured,false);assert.equal(r.data.sender,'finanzas@distintostudio.com');assert.match(r.headers.get('cache-control'),/no-store/);
  assert.equal((await api(admin,form('svg'))).status,400);
  const big=form();big.set('file',new Blob([Buffer.alloc(8*1024*1024+1)]),'big.pdf');assert.equal((await api(admin,big)).status,400);
  const injection=form();injection.set('to','someone@example.com\r\nBcc: other@example.com');assert.equal((await api(admin,injection)).status,400);
  const pair=await Promise.all([api(admin,form()),api(other,form())]);assert.equal(pair[0].status,200);assert.equal(pair[1].status,200);assert.equal(pair[0].data.id,pair[1].data.id);const id=pair[0].data.id;
  assert.equal(pair[0].data.status,'draft');assert.equal(pair[0].data.filename,'comprobante.pdf');
  assert.equal((await api(staff,undefined,'/api/finanzas/avisos/'+id)).status,403);
  assert.equal((await api(staff,undefined,'/api/finanzas/avisos/'+id+'?archivo=1')).status,403);
  assert.equal((await api(staff,undefined,'/api/finanzas/avisos/'+id+'?vista=1')).status,403);
  r=await api(other,undefined,'/api/finanzas/avisos/'+id+'?vista=1');assert.equal(r.status,200);assert.match(r.headers.get('content-security-policy'),/sandbox/);assert.match(r.headers.get('cache-control'),/no-store/);assert.match(Buffer.from(r.data).toString(),/data:image\/png;base64/);assert.match(Buffer.from(r.data).toString(),/Documento PDF/);
  r=await api(other,undefined,'/api/finanzas/avisos/'+id+'?archivo=1');assert.equal(r.status,200);assert.equal(Buffer.from(r.data).toString(),'%PDF-1.7\n'+run);assert.match(r.headers.get('content-disposition'),/attachment/);assert.match(r.headers.get('cache-control'),/no-store/);
  assert.equal((await api(admin,{confirmed:false},'/api/finanzas/avisos/'+id)).status,400);
  assert.equal((await api(admin,{confirmed:true},'/api/finanzas/avisos/'+id)).status,503);
  assert.equal((await api(admin,undefined,'/api/finanzas/avisos/'+id)).data.attempts,0);
  await pool.query("UPDATE finance_payment_notices SET status='sending',updated_at=now()-interval '3 minutes' WHERE id=$1",[id]);
  assert.equal((await api(admin,undefined,'/api/finanzas/avisos/'+id)).data.status,'uncertain');
  await pool.query("UPDATE finance_payment_notices SET status='draft',updated_at=now() WHERE id=$1",[id]);
  const anon=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{auth:{persistSession:false}});
  assert((await anon.from('finance_payment_notices').select('*')).error);
  const signed=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{global:{headers:{Authorization:'Bearer '+await staff.token()}},auth:{persistSession:false}});
  assert((await signed.from('finance_payment_notices').select('*')).error);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM finance_movements WHERE created_by=ANY($1::uuid[])',[members])).rows[0].n,initial);
  console.log('PASS integración: permisos, origen, archivo/descarga privados, RLS, validación, deduplicación entre gestores, preparación sin movimiento ni envío, envío deshabilitado, estado incierto.');
  if(process.env.QA_KEEP==='1'){fs.writeFileSync(file,JSON.stringify({members,users,admin:{id:admin.id,cookies:admin.cookies()},staff:{id:staff.id,cookies:staff.cookies()},noticeId:id}),{mode:0o600});keep=true;console.log('Fixture QA privado conservado para prueba visual.');}
 } finally {if(!keep){for(const s of sessions)await s.auth.signOut({scope:'local'});await cleanup(members,users);console.log('QA retirado.');}await pool.end();}
})().catch(e=>{console.error(e.message);process.exit(1)});

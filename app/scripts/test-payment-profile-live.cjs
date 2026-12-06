// Candidato o producción: solo perfiles temporales, sin sesiones de integrantes reales.
const assert=require('node:assert/strict'),fs=require('node:fs'),{randomUUID,randomBytes}=require('node:crypto');
const {Pool}=require('pg'),{createClient}=require('@supabase/supabase-js'),{createServerClient}=require('@supabase/ssr');
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:3000',file='/tmp/rh-payment-qa.json';
const pool=new Pool({connectionString:process.env.SUPABASE_DB_URL,ssl:{rejectUnauthorized:false}});
const service=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const run='QA-PAYMENT-'+randomUUID(),members=[],users=[],sessions=[];
async function cleanup(m,u){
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
async function api(a,body,path='/api/finanzas/datos-pago',origin=base){
 const r=await fetch(base+path,{redirect:'manual',method:body===undefined?'GET':'PUT',headers:{...(a?{cookie:a.cookie()}:{}),...(body!==undefined?{origin,'content-type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});
 return{status:r.status,headers:r.headers,data:r.headers.get('content-type')?.includes('json')?await r.json():await r.text()};
}
const yape={kind:'yape',holder:'Persona de prueba',phone:'900000001'},bcp={kind:'bcp',holder:'Persona de prueba',account:'00000000000001',cci:'00200000000000000001',currency:'PEN'},interbank={kind:'interbank',holder:'Persona de prueba',account:'0000000000001',cci:'00300000000000000001',currency:'USD'};
(async()=>{
 if(process.argv.includes('--cleanup')){try{const f=JSON.parse(fs.readFileSync(file));await cleanup(f.members,f.users);fs.unlinkSync(file);console.log('QA retirado.');}finally{await pool.end()}return;}
 let keep=false;
 try{
 const admin=await member('admin',true),staff=await member('equipo'),other=await member('otro'),inactive=await member('inactivo',false,false);
 const initial=(await pool.query('SELECT (SELECT count(*) FROM finance_movements WHERE created_by=ANY($1::uuid[]))::int AS movements, (SELECT count(*) FROM finance_documents WHERE member_id=ANY($1::uuid[]))::int AS docs',[members])).rows[0];
 assert([401,307].includes((await api(null)).status));assert.equal((await api(inactive)).status,401);assert.equal((await api(staff,undefined,'/api/finanzas')).status,403);
 let r=await api(staff);assert.equal(r.status,200);assert.equal(r.data.version,0);assert.deepEqual(r.data.destinations,[]);assert.match(r.headers.get('cache-control'),/no-store/);
 const input={version:0,email:'qa-receipts@example.com',destinations:[yape,bcp,interbank],preferred:'bcp'};
 assert.equal((await api(staff,input,undefined,'https://invalid.example')).status,403);
 assert.equal((await api(staff,{...input,memberId:other.id})).status,400);
 r=await api(staff,input);assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.version,1);assert.deepEqual(r.data.destinations,input.destinations);assert.equal(r.data.email,input.email);
 assert.equal((await api(staff,{...input,version:1,email:'incorrecto'})).status,400);
 assert.equal((await api(other,undefined,'/api/finanzas/datos-pago?memberId='+staff.id)).status,403);
 assert.equal((await api(other,{...input,version:1},'/api/finanzas/datos-pago?memberId='+staff.id)).status,403);
 assert.equal((await api(admin,{...input,version:1},'/api/finanzas/datos-pago?memberId='+staff.id)).status,403);
 r=await api(admin,undefined,'/api/finanzas/datos-pago?memberId='+staff.id);assert.equal(r.status,200);assert.equal(r.data.preferred,'bcp');
 assert.equal((await api(staff,input)).status,409);
 assert.equal((await api(staff,{...input,version:1,destinations:[{...yape,phone:'123'}],preferred:'yape'})).status,400);
 assert.equal((await api(staff)).data.version,1);
 const both=await Promise.all([api(staff,{...input,version:1,preferred:'yape'}),api(staff,{...input,version:1,preferred:'interbank'})]);assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);
 r=await api(staff,{version:2,destinations:[],preferred:null});assert.equal(r.status,200);assert.equal(r.data.version,3);assert.equal(r.data.destinations.length,0);assert.equal(r.data.email,input.email,'Un cliente antiguo sin campo email conserva el correo');
 r=await api(staff,{version:3,destinations:[{...yape,phone:'+51 900 000 001'},bcp,interbank],preferred:'yape'});assert.equal(r.status,200);assert.equal(r.data.version,4);assert.equal(r.data.destinations[0].phone,yape.phone);
 const anon=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{auth:{persistSession:false}});
 assert((await anon.from('finance_member_payment_profiles').select('*')).error);
 const signed=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{global:{headers:{Authorization:'Bearer '+await staff.token()}},auth:{persistSession:false}});
 assert((await signed.from('finance_member_payment_profiles').select('*')).error);
 const audit=(await pool.query('SELECT detail FROM finance_audit WHERE member_id=$1',[staff.id])).rows;assert.equal(audit.length,4);for(const r of audit){assert(!JSON.stringify(r).includes(yape.phone));assert(!JSON.stringify(r).includes(bcp.account));assert(!JSON.stringify(r).includes(input.email));}
 assert.equal((await service.auth.admin.getUserById(users[1])).data.user.email.endsWith('-equipo@example.com'),true,'El correo de acceso no cambia');
 const current=(await pool.query('SELECT (SELECT count(*) FROM finance_movements WHERE created_by=ANY($1::uuid[]))::int AS movements, (SELECT count(*) FROM finance_documents WHERE member_id=ANY($1::uuid[]))::int AS docs',[members])).rows[0];assert.deepEqual(current,initial);
 const html=await(await fetch(base+'/mis-recibos',{headers:{cookie:staff.cookie()}})).text();assert(html.includes('Datos para recibir mi pago'));assert(html.includes('Subir RH'));assert(!html.includes(bcp.account));
 console.log('PASS API: guardar/leer/borrar, versión concurrente, preferencias, formatos, acceso individual/administrativo, CSRF, RLS, auditoría sin números y RH/movimientos sin alteraciones.');
 if(process.env.QA_KEEP==='1'){
  fs.writeFileSync(file,JSON.stringify({members,users,staff:{id:staff.id,cookies:staff.cookies()},admin:{id:admin.id,cookies:admin.cookies()}}),{mode:0o600});keep=true;console.log('Fixture QA privado listo para navegador.');
 }
 }finally{
 if(!keep){for(const s of sessions)await s.auth.signOut({scope:'local'});await cleanup(members,users);console.log('QA retirado; cero sesiones reales utilizadas.');}
 await pool.end();
 }
})().catch(e=>{console.error(e.stack);process.exit(1)});

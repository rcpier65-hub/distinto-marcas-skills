// Ejecutar en el candidato con su entorno privado. Usuarios/filas QA propios;
// los tres diseños reportados se verifican exclusivamente con SELECT.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {randomUUID,randomBytes}=require('node:crypto'),{Pool}=require('pg');
const {createClient}=require('@supabase/supabase-js'),{createServerClient}=require('@supabase/ssr');
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:3000';
const pool=new Pool({connectionString:process.env.SUPABASE_DB_URL,ssl:{rejectUnauthorized:false}});
const service=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const file='/tmp/diseno-completados-qa.json';
const reported=['f081172d-a1b7-4ca0-ab8c-d20f8d0cfd58','7ca8812f-0ec0-464f-9de6-a1e71c299b5e','3f97d08f-0b3f-4e39-97b1-d1e4e8aa8c0a'];
const f={id:randomUUID(),legacy:randomUUID(),excluded:randomUUID(),brand:randomUUID(),member:randomUUID(),slug:'qa-diseno-completados-'+randomUUID(),email:'qa-diseno-'+randomUUID()+'@example.com',password:randomBytes(24).toString('base64url')};
async function ok(p){const r=await p;assert.ifError(r.error);return r.data;}
async function cleanup(x){
 assert(x.slug.startsWith('qa-diseno-completados-'));
 await pool.query('DELETE FROM actividad WHERE entidad_id=ANY($1::text[]) OR team_member_id=$2',[ [x.id,x.legacy,x.excluded],x.member]);
 await pool.query('DELETE FROM publicaciones WHERE marca_id=$1',[x.brand]);
 await pool.query('DELETE FROM team_members WHERE id=$1',[x.member]);
 if(x.user)await ok(service.auth.admin.deleteUser(x.user));
 await pool.query('DELETE FROM marcas WHERE id=$1',[x.brand]);
 if(fs.existsSync(file))fs.unlinkSync(file);
 console.log('QA retirado; sesiones y registros reales intactos.');
}
(async()=>{
 if(process.argv.includes('--cleanup')){await cleanup(JSON.parse(fs.readFileSync(file)));await pool.end();return;}
 let auth,keep=false;
 try{
 const snapshot=async()=>JSON.stringify((await pool.query('SELECT to_jsonb(p) AS original FROM publicaciones p WHERE id=ANY($1::uuid[]) ORDER BY id',[reported])).rows);
 const before=await snapshot();assert.equal(JSON.parse(before).length,3);
 await ok(service.from('marcas').insert({id:f.brand,slug:f.slug,nombre:'QA Diseño terminado',activa:true}));
 f.user=(await ok(service.auth.admin.createUser({email:f.email,password:f.password,email_confirm:true}))).user.id;
 await ok(service.from('team_members').insert({id:f.member,auth_user_id:f.user,email:f.email,nombre:'QA Diseño terminado',rol_base:'disenador',activo:true,marcas_acceso:[f.brand],permisos_override:{diseno:{acceso:true},marcas:{acceso:true}}}));
 const jar=new Map();auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{cookies:{getAll:()=>[...jar].map(([name,value])=>({name,value})),setAll:cs=>cs.forEach(c=>jar.set(c.name,c.value))}});
 const login=await ok(auth.auth.signInWithPassword({email:f.email,password:f.password}));
 f.cookies=[...jar].map(([name,value])=>({name,value}));
 const cookie=()=>[...jar].map(([k,v])=>`${k}=${v}`).join('; ');
 const manifest=JSON.parse(fs.readFileSync('/app/.next/server/server-reference-manifest.json','utf8'));
 async function action(name,args,path='/diseno'){
  const id=Object.entries(manifest.node).find(([,v])=>v.exportedName===name)?.[0];assert(id,name);
  const r=await fetch(base+path,{method:'POST',headers:{cookie:cookie(),Origin:base,'Content-Type':'application/json','Next-Action':id,Accept:'text/x-component'},body:JSON.stringify(args)});
  const text=await r.text();for(const l of text.split('\n')){try{const v=JSON.parse(l.slice(l.indexOf(':')+1));if(typeof v.ok==='boolean'){assert.equal(v.ok,true,JSON.stringify(v));return v;}}catch(e){if(e.code==='ERR_ASSERTION')throw e;}}
  throw Error(`Action ${name}: HTTP ${r.status} sin resultado`);
 }
 const row=async id=>(await ok(service.from('publicaciones').select('*').eq('id',id).single()));
 const board=async()=>{const r=await fetch(base+'/api/v1/diseno',{headers:{Authorization:'Bearer '+login.session.access_token}});assert.equal(r.status,200);return (await r.json()).piezas;};
 for(const [id,flag,stamp] of [[f.id,true,null],[f.legacy,false,'2026-12-04T13:00:00Z'],[f.excluded,false,null]])await ok(service.from('publicaciones').insert({id,marca_id:f.brand,nombre:'QA Navidad '+id,fecha_publicacion:'2026-12-24',estado:'disenar',estado_tarea:stamp?'listo':'sin_empezar',es_tarea_diseno:flag,diseno_terminado_at:stamp,tipo_contenido:['POST'],plataformas:['Instagram']}));
 let b=await board();assert(b.some(r=>r.id===f.legacy));assert(!b.some(r=>r.id===f.excluded),'La etapa Diseñar no incorpora publicaciones no asignadas');
 for(const id of reported)assert(b.some(r=>r.id===id&&r.estado==='listo'),'Original recuperado en Listo: '+id);
 for(const state of ['en_progreso','listo','enviado']){await action('updateDisenoEntry',[f.id,{subEstado:state}]);assert((await board()).some(r=>r.id===f.id&&r.estado===state));}
 const seal=(await row(f.id)).diseno_terminado_at;await action('updateDisenoEntry',[f.id,{subEstado:'listo'}]);assert.equal((await row(f.id)).diseno_terminado_at,seal,'Sello estable al completar de nuevo');
 await action('updatePublicacion',[f.id,{estado:'programar'}],'/publicaciones/'+f.id);assert((await row(f.id)).es_tarea_diseno);assert((await board()).some(r=>r.id===f.id));
 const link='https://example.com/diseno-qa.pdf';await action('updatePublicacion',[f.id,{drive_resultado_url:link}],'/publicaciones/'+f.id);assert.equal((await row(f.id)).drive_resultado_url,link);
 const detail=await(await fetch(base+'/publicaciones/'+f.id,{headers:{cookie:cookie()}})).text();assert(detail.includes(link),'Detalle conserva enlace final');
 await action('updateDisenoEntry',[f.legacy,{subEstado:'en_progreso'}]);assert.equal((await row(f.legacy)).diseno_terminado_at,null);assert((await row(f.legacy)).es_tarea_diseno);
 await action('updatePublicacion',[f.legacy,{estado_tarea:'listo'}],'/publicaciones/'+f.legacy);assert((await row(f.legacy)).diseno_terminado_at);assert((await row(f.legacy)).es_tarea_diseno);
 await action('archivarTarea',[f.legacy,true]);assert((await board()).some(r=>r.id===f.legacy&&r.estado==='archivado'));
 await action('archivarTarea',[f.legacy,false]);assert.equal((await row(f.legacy)).diseno_terminado_at,null);assert((await board()).some(r=>r.id===f.legacy&&r.estado==='sin_empezar'));
 await action('marcarParaDiseno',[f.id,true],'/publicaciones/'+f.id);assert.equal((await row(f.id)).diseno_terminado_at,null);assert.equal((await row(f.id)).estado_tarea,'sin_empezar');
 await action('updateDisenoEntry',[f.id,{subEstado:'listo'}]);
 const html=await(await fetch(base+'/diseno',{headers:{cookie:cookie()}})).text();assert(!html.includes('Internal Server Error'));for(const id of reported)assert(html.includes(id),'Original en HTML del tablero: '+id);
 assert.equal(await snapshot(),before,'Los tres originales no se modificaron');
 const anon=await fetch(base+'/api/v1/diseno',{redirect:'manual'});assert.equal(anon.status,401);
 console.log('PASS tres originales recuperados sin cambios, opt-in, completar/enviar, sello estable, pipeline conserva diseño, enlace final, reapertura, archivo, volver desde Publicaciones, HTML/API y acceso anónimo.');
 if(process.env.QA_KEEP==='1'){fs.writeFileSync(file,JSON.stringify(f),{mode:0o600});keep=true;console.log('Fixture QA reservado para navegador.');}
 }finally{if(auth&&!keep)await auth.auth.signOut({scope:'local'});if(!keep)await cleanup(f);await pool.end();}
})().catch(e=>{console.error(e.message);process.exit(1)});

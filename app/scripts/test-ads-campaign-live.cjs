// Only owned QA users/brands, no real staff sessions, no Meta writes or messages.
const assert=require('node:assert/strict'),fs=require('node:fs'),{randomUUID,randomBytes}=require('node:crypto');
const {Pool}=require('pg'),{createClient}=require('@supabase/supabase-js'),{createServerClient}=require('@supabase/ssr');
const db=new Pool({connectionString:process.env.SUPABASE_DB_URL,ssl:{rejectUnauthorized:false}}),base=process.env.TEST_BASE_URL||'http://127.0.0.1:3000',file='/tmp/ads-qa.json';
const service=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
let f={run:randomUUID(),users:[],members:[],brands:[]},keep=false;const sessions=[];
async function cleanup(){
 const paths=(await db.query('select storage_path from ads_files where marca_id=any($1::uuid[])',[f.brands])).rows.map(x=>x.storage_path);if(paths.length)assert.ifError((await service.storage.from('ads-videos').remove(paths)).error);
 await db.query('delete from publicaciones where marca_id=any($1::uuid[])',[f.brands]);await db.query('delete from marcas where id=any($1::uuid[])',[f.brands]);await db.query('delete from team_members where id=any($1::uuid[])',[f.members]);for(const id of f.users)assert.ifError((await service.auth.admin.deleteUser(id)).error);if(fs.existsSync(file))fs.unlinkSync(file);
}
async function member(role,allowed){const email=`qa-ads-${f.run}-${role}@example.com`,password=randomBytes(22).toString('base64url');const u=await service.auth.admin.createUser({email,password,email_confirm:true});assert.ifError(u.error);f.users.push(u.data.user.id);const id=randomUUID();f.members.push(id);await db.query('insert into team_members(id,auth_user_id,email,nombre,rol_base,activo,permisos_override,marcas_acceso) values($1,$2,$3,$4,$5,true,$6,$7)',[id,u.data.user.id,email,'QA Ads '+role,role==='admin'?'director':'editor',JSON.stringify({marcas:{acceso:true},metricas:{acceso:true},tareas:{acceso:true}}),allowed]);const jar=new Map(),auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{cookies:{getAll:()=>[...jar].map(([name,value])=>({name,value})),setAll:cs=>cs.forEach(c=>jar.set(c.name,c.value))}});assert.ifError((await auth.auth.signInWithPassword({email,password})).error);sessions.push(auth);return {id,userId:u.data.user.id,cookies:[...jar].map(([name,value])=>({name,value})),token:(await auth.auth.getSession()).data.session.access_token}}
async function api(w,path,body,origin=base){const r=await fetch(base+path,{method:body?'POST':'GET',redirect:'manual',headers:{...(w?{cookie:w.cookies.map(c=>`${c.name}=${c.value}`).join('; ')}:{}),...(body?{origin}:{}),...(body&&!(body instanceof FormData)?{'content-type':'application/json'}:{})},body:body instanceof FormData?body:body?JSON.stringify(body):undefined});return {status:r.status,data:r.headers.get('content-type')?.includes('json')?await r.json():null,headers:r.headers}}
(async()=>{try{
 if(process.argv.includes('--cleanup')){f=JSON.parse(fs.readFileSync(file));await cleanup();keep=true;console.log('Ads QA retirado');return}
 if(process.argv.includes('--verify')){f=JSON.parse(fs.readFileSync(file));const r=await api(f.admin,f.path);assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.contents.filter(x=>x.id===f.pubId).length,1);assert.equal(r.data.settings.mode,'simulate');console.log('PASS lectura producción Ads con usuario QA');keep=true;return}
 f.slug='qa-ads-'+f.run.slice(0,8);for(const slug of [f.slug,f.slug+'-other']){const id=randomUUID();f.brands.push(id);await db.query('insert into marcas(id,slug,nombre,activa) values($1,$2,$3,true)',[id,slug,'QA Ads '+slug])}
 f.admin=await member('admin',f.brands);f.reader=await member('reader',[f.brands[0]]);f.range={since:'2026-12-01',until:'2026-12-07'};f.path='/api/ads?'+new URLSearchParams({marca:f.slug,...f.range});
 assert([401,307].includes((await api(null,f.path)).status));assert.equal((await api(f.reader,f.path.replace(f.slug,f.slug+'-other'))).status,403);
 let r=await api(f.admin,f.path);assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.snapshot,null);assert.equal(r.data.integrations.messages,false);const settings={...r.data.settings,mode:'simulate',monthlyCap:1000,targetCost:5};
 const request={action:'settings',marca:f.slug,settings,revision:0};assert.equal((await api(f.reader,'/api/ads',request)).status,403);assert.equal((await api(f.admin,'/api/ads',request,'https://evil.example')).status,403);assert.equal((await api(f.admin,'/api/ads',{...request,settings:{...settings,mode:'live'}})).status,400);
 const pair=await Promise.all([api(f.admin,'/api/ads',request),api(f.admin,'/api/ads',request)]);assert.deepEqual(pair.map(x=>x.status).sort(),[200,409]);
 f.pubId=randomUUID();await db.query("insert into publicaciones(id,marca_id,nombre,objetivos,tipo_contenido,editado,video_aprobado,video_con_musica_url,estado) values($1,$2,'QA anuncio',ARRAY['Anuncio'],ARRAY['REEL'],true,true,'https://example.com/qa.mp4','aprobar')",[f.pubId,f.brands[0]]);
 r=await api(f.admin,f.path);assert.equal(r.data.contents[0].changed,false);const oldFingerprint=r.data.contents[0].fingerprint;
 await db.query("update publicaciones set aprobado_cliente_at=now() where id=$1",[f.pubId]);await db.query("update publicaciones set copy='QA versión nueva' where id=$1",[f.pubId]);r=await api(f.admin,f.path);assert.equal(r.data.contents[0].changed,true);assert.notEqual(r.data.contents[0].fingerprint,oldFingerprint);
 await db.query('update publicaciones set video_aprobado=false where id=$1',[f.pubId]);await db.query('update publicaciones set video_aprobado=true where id=$1',[f.pubId]);r=await api(f.admin,f.path);assert.equal(r.data.contents[0].changed,false);
 assert.equal((await api(f.reader,'/api/ads',{action:'simulate',marca:f.slug,range:f.range})).status,403);
 assert.equal((await api(f.admin,'/api/ads',{action:'link',marca:f.slug,range:f.range,contentId:f.pubId,fingerprint:oldFingerprint,adId:'123',stage:'prueba'})).status,404);
 const form=new FormData();form.set('marca',f.slug);form.set('nombre','QA subida por enlace');form.set('url','javascript:alert(1)');assert.equal((await api(f.admin,'/api/ads/media',form)).status,400);form.set('url','https://example.com/ads-qa.mp4');r=await api(f.admin,'/api/ads/media',form);assert.equal(r.status,200,JSON.stringify(r));
 const d=(await db.query('select estado,video_aprobado,editado,objetivos from publicaciones where id=$1',[r.data.id])).rows[0];assert.equal(d.estado,'aprobar');assert.equal(d.video_aprobado,false);assert.equal(d.editado,true);
 const large=new FormData();large.set('marca',f.slug);large.set('nombre','QA archivo 11MB');const bytes=Buffer.alloc(11*1024*1024);bytes.write('ftyp',4);bytes.write('isom',8);large.set('file',new Blob([bytes],{type:'video/mp4'}),'qa.mp4');r=await api(f.admin,'/api/ads/media',large);assert.equal(r.status,200,JSON.stringify(r));
 const stored=(await db.query('select id from ads_files where publicacion_id=$1',[r.data.id])).rows[0];assert(stored);assert.equal((await api(null,'/api/ads/media/'+stored.id)).status,401);assert.equal((await api(f.admin,'/api/ads/media/'+stored.id)).status,302);
 const direct=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{global:{headers:{Authorization:'Bearer '+f.reader.token}},auth:{persistSession:false,autoRefreshToken:false}});const read=await direct.from('ads_settings').select('*');assert(read.error||read.data.length===0,'RLS must not expose private settings');
 // Owned fixture proves objective-only library and per-campaign planning, without touching Meta.
 const otherPub=randomUUID();await db.query("insert into publicaciones(id,marca_id,nombre,objetivos,tipo_contenido,editado,video_aprobado,video_con_musica_url,estado) values($1,$2,'QA organic with Ads type',ARRAY['Contenido'],ARRAY['ADS'],true,true,'https://example.com/organic.mp4','aprobar')",[otherPub,f.brands[0]]);
 r=await api(f.admin,f.path);assert(!r.data.contents.some(c=>c.id===otherPub),'No objective Ads must be excluded even when type=ADS');
 await db.query('insert into meta_brand_accounts(marca_id,ad_account_id,configured_by) values($1,$2,$3)',[f.brands[0],'998877665544',f.admin.userId]);
 const fakeSnapshot={schemaVersion:2,accountId:'998877665544',accountName:'QA owned',currency:'PEN',timezone:'America/Lima',range:f.range,at:new Date().toISOString(),totals:{spend:0},daily:[],ads:[],campaigns:[{id:'111',name:'QA campaign',objective:'OUTCOME_SALES',status:'ACTIVE',goals:['OFFSITE_CONVERSIONS'],destinations:['WEBSITE'],metrics:{spend:0},daily:[]}]};
 await db.query('insert into ads_snapshots(marca_id,account_id,since_date,until_date,data) values($1,$2,$3,$4,$5)',[f.brands[0],fakeSnapshot.accountId,f.range.since,f.range.until,JSON.stringify(fakeSnapshot)]);
 r=await api(f.admin,f.path);const fixture=r.data.contents.find(c=>c.id===f.pubId),select={action:'select',marca:f.slug,range:f.range,campaignId:'111',items:[{id:f.pubId,fingerprint:fixture.fingerprint}]};
 assert.equal((await api(f.reader,'/api/ads',select)).status,403);assert.equal((await api(f.admin,'/api/ads',select,'https://evil.example')).status,403);
 assert.equal((await api(f.admin,'/api/ads',{...select,campaignId:'222'})).status,404);
 assert.equal((await api(f.admin,'/api/ads',{...select,items:[{id:otherPub,fingerprint:fixture.fingerprint}]})).status,409);
 assert.equal((await api(f.admin,'/api/ads',{...select,items:[{id:f.pubId,fingerprint:oldFingerprint}]})).status,409);
 r=await api(f.admin,'/api/ads',select);assert.equal(r.status,200,JSON.stringify(r));
 r=await api(f.admin,f.path);assert.equal(r.data.contents.find(c=>c.id===f.pubId).targetCampaignId,'111');
 assert.equal((await db.query('select ad_id from ads_content_state where publicacion_id=$1',[f.pubId])).rows[0].ad_id,null,'Selection cannot claim publication');
 assert.equal((await api(f.admin,'/api/ads',{...select,items:[]})).status,200);
 r=await api(f.admin,f.path);assert.equal(r.data.contents.find(c=>c.id===f.pubId).targetCampaignId,null);
 assert.equal((await api(f.admin,'/api/ads',{action:'simulate',marca:f.slug,range:f.range,campaignId:'222'})).status,404);
 console.log('PASS objective-only files, planned selection, stale versions, campaign scope, CSRF and manager-only controls');

 const autoPath='/api/ads/automation?marca='+f.slug;
 assert.equal((await api(f.admin,autoPath)).status,200);
 assert.equal((await api(f.reader,autoPath.replace(f.slug,f.slug+'-other'))).status,403);
 assert.equal((await api(f.reader,'/api/ads/automation',{action:'stop',marca:f.slug})).status,403);
 assert.equal((await api(f.admin,'/api/ads/automation',{action:'stop',marca:f.slug},'https://evil.example')).status,403);
 assert.equal((await api(f.admin,'/api/ads/automation',{action:'run',marca:f.slug})).status,409);
 for(const table of ['ads_automation_plans','ads_automation_jobs','ads_automation_operations']){const r=await direct.from(table).select('*');assert(r.error||r.data.length===0,'private automation table '+table);}
 console.log('PASS automation API: scoped reading, manager-only mutations, Origin, missing plan, private RLS tables');
 f.contents=(await api(f.admin,f.path)).data.contents.length;
 if(process.env.QA_KEEP==='1'){fs.writeFileSync(file,JSON.stringify(f),{mode:0o600});keep=true}
 console.log('PASS Ads: acceso/aislamiento, origen, RLS, concurrencia, aprobación ligada a versión, carga a Contenidos y ejecución real rechazada.');
 }finally{if(!keep)await cleanup();if(!keep)for(const s of sessions)await s.auth.signOut().catch(()=>{});await db.end()}})().catch(e=>{console.error(e.stack);process.exitCode=1})

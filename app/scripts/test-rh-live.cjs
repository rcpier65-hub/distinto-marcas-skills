// Ejecutar en el candidato con su entorno privado. Solo crea usuarios y datos QA.
const assert=require('node:assert/strict'),{randomUUID,randomBytes}=require('node:crypto');
const {Pool}=require('pg'),{createClient}=require('@supabase/supabase-js'),{createServerClient}=require('@supabase/ssr');
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:3000';
const pool=new Pool({connectionString:process.env.SUPABASE_DB_URL,ssl:{rejectUnauthorized:false}});
const service=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const run='QA-RH-'+randomUUID(),members=[],users=[],sessions=[];
const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima'}).format(new Date()),month=day.slice(0,7);
let account;
async function member(n,manager=false,active=true){
 const email=`${run}-${n}@example.com`.toLowerCase(),password=randomBytes(24).toString('base64url');
 const {data,error}=await service.auth.admin.createUser({email,password,email_confirm:true});assert.ifError(error);users.push(data.user.id);
 const id=randomUUID();members.push(id);
 await pool.query("INSERT INTO team_members(id,auth_user_id,email,nombre,rol_base,activo,permisos_override,marcas_acceso) VALUES($1,$2,$3,$4,'editor', $5,$6,'{}')",[id,data.user.id,email,run+' '+n,active,JSON.stringify(manager?{finanzas:{acceso:true}}:{})]);
 if(manager) await pool.query('INSERT INTO finance_access(member_id) VALUES($1)',[id]);
 const jar=new Map(),auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{cookies:{getAll:()=>[...jar].map(([name,value])=>({name,value})),setAll:cs=>cs.forEach(c=>jar.set(c.name,c.value))}});
 assert.ifError((await auth.auth.signInWithPassword({email,password})).error);sessions.push(auth);
 return {id,cookie:()=>[...jar].map(([k,v])=>`${k}=${v}`).join('; ')};
}
async function api(a,path='/api/finanzas/documentos',body,origin=base){
 const response=await fetch(base+path,{redirect:'manual',method:body?'POST':'GET',headers:{...(a?{cookie:a.cookie()}:{}),...(body?{origin,...(body instanceof FormData?{}:{'content-type':'application/json'})}:{})},body:body?(body instanceof FormData?body:JSON.stringify(body)):undefined});
 return {status:response.status,data:response.headers.get('content-type')?.includes('json')?await response.json():await response.text()};
}
async function change(a,body,expected=200){const r=await api(a,'/api/finanzas',{...body,requestId:body.requestId||randomUUID()});assert.equal(r.status,expected,JSON.stringify(r.data));return r.data;}
async function charge(a,amount=180000){return (await pool.query("INSERT INTO finance_charges(title,kind,scope,owner,currency,base,due,state,member_id) VALUES($1,'expense','agency','agency','PEN',$2,$3,'confirmed',$4) RETURNING id",[run,amount,day,a.id])).rows[0].id;}
function upload(n,chargeId='',gross=180000){const f=new FormData();for(const[k,v]of Object.entries({kind:'rh',number:'E001-'+n,period:month,gross,withholding:0,currency:'PEN',charge_id:chargeId}))f.set(k,String(v));f.set('file',new Blob(['%PDF-1.7\n'+run+n],{type:'application/pdf'}),'rh.pdf');return f;}
(async()=>{
 try{
 const admin=await member('admin',true),staff=await member('staff'),other=await member('other'),inactive=await member('inactive',false,false);
 assert([401,307].includes((await api(null)).status));assert.equal((await api(inactive)).status,401);assert.equal((await api(staff,'/api/finanzas')).status,403);
 const own=await charge(staff),foreign=await charge(other);account=(await pool.query("INSERT INTO finance_accounts(name,owner,currency,opening,opening_date,usage) VALUES($1,'agency','PEN',0,$2,'agency') RETURNING id",[run,day])).rows[0].id;
 assert.equal((await api(staff,undefined,upload('bad',foreign))).status,403);
 assert.equal((await api(staff,undefined,upload('money',own,100000))).status,403);
 assert.equal((await api(staff,undefined,upload('csrf',own), 'https://invalid.example')).status,403);
 let r=await api(staff,undefined,upload('1',own));assert.equal(r.status,200,JSON.stringify(r.data));const doc=r.data.id;
 assert.equal((await api(staff,undefined,upload('1',own))).status,409);
 assert.equal((await api(other)).data.length,0);assert.equal((await api(other,'/api/finanzas/documentos/'+doc)).status,404);
 let ownDocs=(await api(staff)).data;assert.equal(ownDocs.length,1);assert.equal(ownDocs[0].payment.state,'pending');assert.equal(ownDocs[0].payment.paid,0);
 assert.equal((await api(admin,'/api/finanzas/documentos?mine=1')).data.length,0);
 assert((await api(admin)).data.some(d=>d.id===doc));
 await change(staff,{action:'reviewReceipt',id:doc,status:'reviewed',note:'qa'},403);
 await change(admin,{action:'reviewReceipt',id:doc,status:'reviewed',note:'Conforme QA'});
 const first=await change(admin,{action:'payment',charge_id:own,account_id:account,amount:90000,credit:0,credit_kind:'none',date:day});
 assert.equal((await api(staff)).data[0].payment.state,'partial');
 const req=randomUUID(),body={action:'payment',charge_id:own,account_id:account,amount:90000,credit:0,credit_kind:'none',date:day,requestId:req};
 const both=await Promise.all([change(admin,body),change(admin,body)]);assert.equal(both[0].id,both[1].id);
 ownDocs=(await api(staff)).data;assert.equal(ownDocs[0].payment.state,'paid');assert.equal(ownDocs[0].payment.history.length,2);assert.equal(ownDocs[0].payment.remaining,0);
 const summary=(await api(staff,'/api/finanzas/documentos?mine=1&summary=1')).data;assert.equal(summary.payments.length,1);assert.equal(summary.payments[0].payment.state,'paid');assert(!JSON.stringify(summary).includes(account));
 await change(admin,{action:'voidMovement',id:both[0].id,reason:'QA anulación'});
 assert.equal((await api(staff)).data[0].payment.state,'partial');
 await change(admin,{action:'reviewReceipt',id:doc,status:'rejected',note:'Adjunta corrección QA'});
 r=await api(staff,undefined,upload('1-corregido',own));assert.equal(r.status,200);assert.equal((await api(staff)).data.length,2);
 r=await api(other,undefined,upload('2'));assert.equal(r.status,200);const unlinked=r.data.id;
 await change(admin,{action:'assignReceipt',id:unlinked,charge_id:own},400);
 await change(admin,{action:'assignReceipt',id:unlinked,charge_id:null,due:day},400);
 await change(admin,{action:'assignReceipt',id:unlinked,charge_id:foreign});assert.equal((await api(other)).data[0].payment.state,'pending');
 r=await api(other,undefined,upload('3','',99000));assert.equal(r.status,200);const another=r.data.id;
 const prepare={action:'assignReceipt',id:another,charge_id:null,due:day,requestId:randomUUID()};
 await Promise.all([change(admin,prepare),change(admin,prepare)]);const row=(await api(other)).data.find(d=>d.id===another);assert(row.charge_id);assert.equal(row.payment.state,'pending');assert.equal(row.payment.history.length,0);
 const original=(await pool.query('SELECT count(*)::int AS n FROM finance_movements WHERE charge_id=$1',[row.charge_id])).rows[0];assert.equal(original.n,0);
 const file=await fetch(base+'/api/finanzas/documentos/'+doc,{headers:{cookie:staff.cookie()}});assert.equal(file.status,200);assert.equal(file.headers.get('content-type'),'application/pdf');
 // Mandatory RH uses real server dates and its own QA recurring schedule.
 const next=new Date(day+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+((6-next.getUTCDay()+7)%7));const due=next.toISOString().slice(0,10);
 const rule=(await pool.query("INSERT INTO finance_rules(title,kind,scope,owner,currency,base,frequency,day,starts,member_id) VALUES($1,'expense','agency','agency','PEN',37500,'weekly',6,$2,$3) RETURNING id",[run,day,staff.id])).rows[0].id;
 await pool.query('INSERT INTO finance_rh_policies(member_id,rule_id,starts) VALUES($1,$2,$3)',[staff.id,rule,day]);
 assert.equal((await api(other,'/api/finanzas/rh-requerimiento')).data,null);
 let requiredRH=(await api(staff,'/api/finanzas/rh-requerimiento')).data;assert.equal(requiredRH.due,due);assert.equal(requiredRH.gross,37500);assert.equal(requiredRH.blocked,requiredRH.deadline<=day);
 const form=upload('weekly','',37500);form.set('period',due.slice(0,7));form.set('payroll_due',due);
 const wrong=upload('wrong-amount','',100);wrong.set('period',due.slice(0,7));wrong.set('payroll_due',due);assert.equal((await api(staff,undefined,wrong)).status,400);
 const foreignDue=upload('foreign-due','',37500);foreignDue.set('payroll_due','2020-01-01');assert.equal((await api(staff,undefined,foreignDue)).status,409);
 const result=await api(staff,undefined,form);assert.equal(result.status,200,JSON.stringify(result.data));const weeklyDoc=result.data.id;
 requiredRH=(await api(staff,'/api/finanzas/rh-requerimiento')).data;assert(requiredRH.due>due);assert.equal(requiredRH.blocked,false);
 assert.equal((await api(staff,undefined,form)).status,409);
 await change(admin,{action:'reviewReceipt',id:weeklyDoc,status:'rejected',note:'Corrige el documento QA'});
 requiredRH=(await api(staff,'/api/finanzas/rh-requerimiento')).data;assert.equal(requiredRH.due,due);assert.equal(requiredRH.correction,'Corrige el documento QA');
 const fixed=upload('weekly-fixed','',37500);fixed.set('period',due.slice(0,7));fixed.set('payroll_due',due);assert.equal((await api(staff,undefined,fixed)).status,200);
 assert((await api(staff,'/api/finanzas/rh-requerimiento')).data.due>due);
 console.log('PASS RH obligatorio: política individual, fecha del servidor, importe/periodo/fecha, semana independiente, rechazo/corrección, doble envío y desbloqueo al recibir.');
 console.log('PASS API: usuarios QA aislados, equipo activo, permisos, origen, RH privado, moneda/importe/propietario, duplicados, revisión, pago parcial/completo, idempotencia, anulación, historial, vinculación y pendiente sin salida de dinero.');
 }finally{
 for(const s of sessions)await s.auth.signOut({scope:'local'});
 await pool.query('DELETE FROM finance_audit WHERE member_id=ANY($1::uuid[])',[members]);
 await pool.query('DELETE FROM finance_requests WHERE member_id=ANY($1::uuid[])',[members]);
 await pool.query('DELETE FROM finance_documents WHERE member_id=ANY($1::uuid[])',[members]);
 await pool.query('DELETE FROM finance_movements WHERE created_by=ANY($1::uuid[])',[members]);
 await pool.query('DELETE FROM finance_charges WHERE member_id=ANY($1::uuid[])',[members]);
 await pool.query('DELETE FROM finance_rh_policies WHERE member_id=ANY($1::uuid[])',[members]);
 await pool.query('DELETE FROM finance_rules WHERE member_id=ANY($1::uuid[])',[members]);
 if(account)await pool.query('DELETE FROM finance_accounts WHERE id=$1',[account]);
 await pool.query('DELETE FROM finance_access WHERE member_id=ANY($1::uuid[])',[members]);
 await pool.query('DELETE FROM team_members WHERE id=ANY($1::uuid[])',[members]);
 for(const id of users){const {error}=await service.auth.admin.deleteUser(id);assert.ifError(error);}
 await pool.end();console.log('QA retirado; no se usaron sesiones de integrantes reales ni se enviaron correos.');
 }
})().catch(e=>{console.error(e.message);process.exit(1)});

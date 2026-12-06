// Requires the isolated test-payment-profile-live fixture. Never uses a real staff session.
const assert=require('node:assert/strict'),fs=require('node:fs'),{randomUUID}=require('node:crypto'),{Pool}=require('pg');
const file='/tmp/rh-payment-qa.json',f=JSON.parse(fs.readFileSync(file)),base=process.env.TEST_BASE_URL||'http://127.0.0.1:3000';
const pool=new Pool({connectionString:process.env.SUPABASE_DB_URL,ssl:{rejectUnauthorized:false}});
const cookie=a=>a.cookies.map(c=>`${c.name}=${c.value}`).join('; ');
async function api(a,path,body){const r=await fetch(base+path,{redirect:'manual',method:body?'POST':'GET',headers:{cookie:cookie(a),...(body?{origin:base}:{}),...(body && !(body instanceof FormData)?{'content-type':'application/json'}:{})},body:body instanceof FormData?body:body?JSON.stringify(body):undefined});return {status:r.status,headers:r.headers,data:r.headers.get('content-type')?.includes('json')?await r.json():await r.text()};}
function upload(charge,number,extra={}){const data=new FormData();Object.entries({kind:'rh',for_charge_id:charge,number,period:'2026-12',gross:'100',currency:'PEN',...extra}).forEach(([k,v])=>{if(v!==null)data.set(k,v)});data.set('file',new Blob(['%PDF-1.7\nQA '+randomUUID()],{type:'application/pdf'}),'QA-RH.pdf');return data;}
(async()=>{try{
 if(process.argv.includes('--cleanup')){
  await pool.query('DELETE FROM finance_documents WHERE member_id=ANY($1::uuid[])',[f.members]);
  await pool.query('DELETE FROM finance_charges WHERE id=ANY($1::uuid[]) AND member_id=$2',[f.receiptCharges||[],f.staff.id]);
  await pool.query('DELETE FROM finance_requests WHERE member_id=ANY($1::uuid[])',[f.members]);
  console.log('RH y obligaciones QA retirados.');return;
 }
 assert(!f.receiptCharges);f.receiptCharges=[];
 for(let i=0;i<4;i++){const r=await pool.query("INSERT INTO finance_charges(title,kind,scope,owner,currency,base,due,member_id,state) VALUES($1,'expense','agency','agency','PEN',100,'2026-12-06',$2,'confirmed') RETURNING id",['QA RH pago '+i+' '+f.staff.id,f.staff.id]);f.receiptCharges.push(r.rows[0].id);fs.writeFileSync(file,JSON.stringify(f),{mode:0o600});}
 const [id,concurrent]=f.receiptCharges;
 assert.equal((await api(f.staff,'/api/finanzas/documentos?payment='+id)).status,403);
 assert.equal((await api(f.staff,'/api/finanzas/documentos',upload(id,'FORGED'))).status,403);
 let r=await api(f.admin,'/api/finanzas/documentos',upload(id,'QA-RH-ADMIN',{gross:'200'}));assert.equal(r.status,403);
 r=await api(f.admin,'/api/finanzas/documentos',upload(id,'QA-RH-ADMIN'));assert.equal(r.status,200,JSON.stringify(r.data));
 f.receiptId=r.data.id;fs.writeFileSync(file,JSON.stringify(f),{mode:0o600});
 const row=(await pool.query('SELECT member_id,charge_id,status FROM finance_documents WHERE id=$1',[r.data.id])).rows[0];assert.equal(row.member_id,f.staff.id);assert.equal(row.charge_id,id);assert.equal(row.status,'received');
 const audit=(await pool.query("SELECT member_id,detail FROM finance_audit WHERE action='uploadReceiptForMember' AND record_id=$1",[f.receiptId])).rows;assert.equal(audit.length,1);assert.equal(audit[0].member_id,f.admin.id);assert.equal(audit[0].detail.targetMemberId,f.staff.id);
 r=await api(f.admin,'/api/finanzas/documentos?payment='+id);assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);assert.equal(r.data[0].id,f.receiptId);assert.equal(r.data[0].payment.state,'pending');
 assert((await api(f.staff,'/api/finanzas/documentos?mine=1')).data.some(d=>d.id===f.receiptId));
 assert.equal((await api(f.admin,'/api/finanzas/documentos/'+f.receiptId)).status,200);
 assert.equal((await api(f.admin,'/api/finanzas/documentos',upload(id,'QA-REPEAT'))).status,409);
 const both=await Promise.all([api(f.admin,'/api/finanzas/documentos',upload(concurrent,'QA-CONCURRENT-1')),api(f.admin,'/api/finanzas/documentos',upload(concurrent,'QA-CONCURRENT-2'))]);assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);
 // Existing self-upload remains owned by the staff account; it can later be explicitly linked.
 r=await api(f.staff,'/api/finanzas/documentos',upload(null,'QA-SELF'));assert.equal(r.status,200,JSON.stringify(r.data));f.unlinkedReceiptId=r.data.id;fs.writeFileSync(file,JSON.stringify(f),{mode:0o600});
 assert((await api(f.admin,'/api/finanzas/documentos?payment='+f.receiptCharges[2])).data.some(d=>d.id===f.unlinkedReceiptId&&!d.charge_id));
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM finance_movements WHERE created_by=ANY($1::uuid[])',[f.members])).rows[0].n,0);
 console.log('PASS: administrador adjunta al integrante correcto, auditoría, aislamiento, importe, duplicados/concurrencia, descarga privada, carga propia y cero pagos registrados.');
}finally{await pool.end()}})().catch(e=>{console.error(e.stack);process.exitCode=1});

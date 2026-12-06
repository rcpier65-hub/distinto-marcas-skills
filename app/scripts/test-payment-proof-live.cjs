// Uses test-payment-profile-live.cjs's temporary fixture; no real staff sessions or mail.
const assert=require('node:assert/strict'),fs=require('node:fs'),{randomUUID}=require('node:crypto'),{Pool}=require('pg');
const file='/tmp/rh-payment-qa.json',f=JSON.parse(fs.readFileSync(file)),base=process.env.TEST_BASE_URL||'http://127.0.0.1:3000';
const p=new Pool({connectionString:process.env.SUPABASE_DB_URL,ssl:{rejectUnauthorized:false}});
const cookies=a=>a.cookies.map(c=>`${c.name}=${c.value}`).join('; ');
async function api(a,path,body){const r=await fetch(base+path,{redirect:'manual',method:body?'POST':'GET',headers:{cookie:cookies(a),...(body?{origin:base}:{}),...(body&&!(body instanceof FormData)?{'content-type':'application/json'}:{})},body:body instanceof FormData?body:body?JSON.stringify(body):undefined});return{status:r.status,data:r.headers.get('content-type')?.includes('json')?await r.json():null};}
function form(charge,movement){const d=new FormData();Object.entries({to:'qa-proof@example.com',subject:'QA prueba de comprobante',message:'Ningún pago real.',charge_id:charge,...(movement?{movement_id:movement}:{})}).forEach(([k,v])=>d.set(k,v));d.set('file',new Blob(['%PDF-1.7\nQA '+f.staff.id]),'QA.pdf');return d;}
(async()=>{try{
 if(process.argv.includes('--cleanup')){
  await p.query('DELETE FROM finance_payment_notices WHERE created_by=ANY($1::uuid[])',[f.members]);
  await p.query('DELETE FROM finance_movements WHERE created_by=ANY($1::uuid[])',[f.members]);
  await p.query('DELETE FROM finance_charges WHERE id=ANY($1::uuid[]) AND member_id=$2',[f.proofCharges||[],f.staff.id]);
  await p.query('DELETE FROM finance_accounts WHERE id=$1 AND external_key=$2',[f.proofAccount,'QA-PROOF-'+f.staff.id]);
  await p.query('DELETE FROM finance_requests WHERE member_id=ANY($1::uuid[])',[f.members]);console.log('Comprobantes, movimientos, cuenta y obligaciones QA retirados.');return;
 }
 if(process.argv.includes('--verify')){
  const moves=(await p.query('SELECT id,amount,charge_id FROM finance_movements WHERE charge_id=$1',[f.proofCharges[0]])).rows;assert.equal(moves.length,1);assert.equal(moves[0].amount,100);
  const notices=(await p.query('SELECT id,charge_id,movement_id,status,attempts FROM finance_payment_notices WHERE charge_id=$1',[f.proofCharges[0]])).rows;assert.equal(notices.length,1);assert.equal(notices[0].movement_id,moves[0].id);assert.equal(notices[0].status,'draft');assert.equal(notices[0].attempts,0);
  const info=await api(f.admin,'/api/finanzas/avisos?charge='+f.proofCharges[0]+'&movement='+moves[0].id);assert.equal(info.data.payment.amount,100);assert.equal(info.data.payment.recipient,'qa-receipts@example.com');console.log('PASS: un solo abono QA, un comprobante vinculado, pago parcial exacto y cero envíos.');return;
 }
 assert(!f.proofAccount);f.proofCharges=[];
 f.proofAccount=(await p.query("INSERT INTO finance_accounts(external_key,name,owner,usage,currency,opening,opening_date) VALUES($1,$2,'agency','agency','PEN',10000,(now() AT TIME ZONE 'America/Lima')::date) RETURNING id",['QA-PROOF-'+f.staff.id,'QA cuenta comprobante '+f.staff.id])).rows[0].id;fs.writeFileSync(file,JSON.stringify(f),{mode:0o600});
 for(let i=0;i<3;i++){f.proofCharges.push((await p.query("INSERT INTO finance_charges(title,kind,scope,owner,currency,base,due,member_id,state) VALUES($1,'expense','agency','agency','PEN',200,(now() AT TIME ZONE 'America/Lima')::date,$2,'confirmed') RETURNING id",['QA comprobante '+i+' '+f.staff.id,f.staff.id])).rows[0].id);fs.writeFileSync(file,JSON.stringify(f),{mode:0o600});}
 assert.equal((await api(f.admin,'/api/finanzas/avisos?charge='+f.proofCharges[1])).status,409);
 assert.equal((await api(f.staff,'/api/finanzas/avisos?charge='+f.proofCharges[1])).status,403);
 assert.equal((await api(f.admin,'/api/finanzas/avisos',form(f.proofCharges[1]))).status,409);
 const movement=(await p.query("INSERT INTO finance_movements(kind,scope,owner,currency,amount,account_id,charge_id,title,date,created_by) VALUES('expense','agency','agency','PEN',100,$1,$2,'QA previo',(now() AT TIME ZONE 'America/Lima')::date,$3) RETURNING id",[f.proofAccount,f.proofCharges[2],f.admin.id])).rows[0].id;
 assert.equal((await api(f.admin,'/api/finanzas/avisos',form(f.proofCharges[1],movement))).status,409);
 const pair=await Promise.all([api(f.admin,'/api/finanzas/avisos',form(f.proofCharges[2],movement)),api(f.admin,'/api/finanzas/avisos',form(f.proofCharges[2],movement))]);assert.equal(pair[0].status,200,JSON.stringify(pair));assert.equal(pair[0].data.id,pair[1].data.id);
 const n=pair[0].data;assert.equal(n.charge_id,f.proofCharges[2]);assert.equal(n.movement_id,movement);
 assert.equal((await api(f.admin,'/api/finanzas/avisos/'+n.id,{confirmed:true})).status,503);
 assert.equal((await api(f.staff,'/api/finanzas/avisos/'+n.id+'?archivo=1')).status,403);
 await p.query("UPDATE finance_movements SET void_reason='QA cancelado' WHERE id=$1",[movement]);assert.equal((await api(f.admin,'/api/finanzas/avisos?charge='+f.proofCharges[2]+'&movement='+movement)).status,409);
 await p.query('UPDATE finance_movements SET void_reason=NULL WHERE id=$1',[movement]);
 console.log('PASS: impago/ajeno/anulado bloqueados, vínculo exacto, deduplicación, privacidad y correo desactivado. Fixture UI listo.');
}finally{await p.end()}})().catch(e=>{console.error(e.stack);process.exitCode=1});

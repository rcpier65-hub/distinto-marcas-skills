const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),path=require('node:path');
function compiled(file,deps={}){const source=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/finanzas',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;const m={exports:{}};vm.runInNewContext('(function(require,module,exports,process,Buffer,File){'+source+'})',{console})(name=>name in deps?deps[name]:require(name),m,m.exports,process,Buffer,File);return m.exports;}
const model=compiled('payment-notice-model.ts');
const email=compiled('payment-notice-email.ts',{'server-only':{},'./payment-notice-model':model});
assert.equal(model.noticeInput.parse({to:' TEST@example.com ',subject:'Pago',message:'Prueba'}).to,'test@example.com');
for(const x of [{to:'a@b.com,b@b.com'},{subject:'Pago\r\nBcc: a@b.com'},{from:'team@distintostudio.com'},{to:'x'},{message:''}])assert(!model.noticeInput.safeParse({to:'test@example.com',subject:'Pago',message:'Prueba',...x}).success);
assert.equal(model.noticeMime(Buffer.from('<svg>test</svg>')),null);
assert.equal(model.noticeMime(Buffer.from('%PDF-1.7')).mime,'application/pdf');
assert.equal(model.noticeMime(Buffer.from([137,80,78,71,13,10,26,10])).mime,'image/png');
assert.equal(model.noticeSendFailure({command:'DATA',code:'ETIMEDOUT'}),'uncertain');
assert.equal(model.noticeSendFailure({responseCode:550}),'failed');
assert.equal(model.noticeSendFailure({command:'CONN',code:'ETIMEDOUT'}),'failed');
const id='a9bbfcb8-6f9b-4342-823b-fbd12b1eceda';let row,sends=0,smtpError=null,options,mail,failPersist=false;
const reset=()=>{row={id,status:'draft',attempts:0,recipient:'test@example.com',subject:'Prueba',message:'Sin pagos reales',file_data:Buffer.from('%PDF-1.7'),mime_type:'application/pdf',filename:'comprobante.pdf'};sends=0;smtpError=null;failPersist=false;};
const pool={async query(sql,args){
 if(sql.startsWith('UPDATE finance_payment_notices SET status=\'sending\'')){
   if(!['draft','failed'].includes(row.status)||row.attempts>=3)return{rows:[]};
   row.status='sending';row.attempts++;return{rows:[{...row}]};
 }
 if(sql.startsWith('UPDATE finance_payment_notices SET status=$2')){if(failPersist)throw Error('DB offline');row.status=args[1];return{rows:[]};}
 if(sql.startsWith('SELECT '))return{rows:[{...row}]};
 throw Error('Unexpected query');
}};
const api=compiled('payment-notice-server.ts',{'server-only':{},'./payment-notice-model':model,'./payment-notice-email':email,'./server':{FinanceError:class FinanceError extends Error{constructor(m,s){super(m);this.status=s;}}},'@/lib/estrategia/db':{strategyDB:()=>pool},nodemailer:{createTransport(o){options=o;return{async sendMail(m){sends++;mail=m;await new Promise(r=>setTimeout(r,5));if(smtpError)throw smtpError;return{accepted:[row.recipient]};},close(){}};}}});
(async()=>{
 reset();delete process.env.FINANCE_MAIL_RELAY_ENABLED;
 await assert.rejects(api.sendNotice(id,id),/pendiente/);assert.equal(sends,0);assert.equal(row.attempts,0);
 process.env.FINANCE_MAIL_RELAY_ENABLED='1';process.env.SMTP_USER='shared@example.com';process.env.SMTP_PASS='DO-NOT-USE';
 await Promise.all([api.sendNotice(id,id),api.sendNotice(id,id)]);assert.equal(sends,1);assert.equal(row.status,'sent');
 await api.sendNotice(id,id);assert.equal(sends,1);
 assert.equal(options.host,'smtp-relay.gmail.com');assert.equal(options.requireTLS,true);assert.equal(options.auth,undefined);assert.equal(options.disableFileAccess,true);assert.equal(options.disableUrlAccess,true);
 assert.equal(mail.from.address,model.FINANCE_SENDER);assert.equal(mail.replyTo,model.FINANCE_SENDER);assert.equal(mail.envelope.from,model.FINANCE_SENDER);assert.equal(mail.bcc,undefined);assert.equal(mail.cc,undefined);assert.equal(mail.to,'test@example.com');assert.equal(mail.attachments[0].content.toString(),'%PDF-1.7');
 reset();smtpError={responseCode:550};await api.sendNotice(id,id);assert.equal(row.status,'failed');smtpError=null;await api.sendNotice(id,id);assert.equal(row.status,'sent');assert.equal(sends,2);
 reset();smtpError={command:'DATA',code:'ETIMEDOUT'};await api.sendNotice(id,id);assert.equal(row.status,'uncertain');await api.sendNotice(id,id);assert.equal(sends,1);
 reset();failPersist=true;await assert.rejects(api.sendNotice(id,id));assert.equal(row.status,'sending');await api.sendNotice(id,id);assert.equal(sends,1);
 reset();smtpError={responseCode:550};for(let i=0;i<5;i++)await api.sendNotice(id,id);assert.equal(sends,3);
 console.log('PASS validación, tipos de archivo, remitente privado/TLS sin buzón compartido, doble clic, rechazo y reintento, máximo de intentos y fallo tras DATA sin reenvío automático. No se envió correo.');
})().catch(e=>{console.error(e);process.exit(1)});

// Tests the real email renderer and MIME composition. Never connects to SMTP.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),sharp=require('sharp'),nodemailer=require('nodemailer');
function compile(file,deps={}){const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/finanzas',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;const m={exports:{}};vm.runInNewContext('(function(require,module,exports,process,Buffer){'+code+'})',{})(n=>n in deps?deps[n]:require(n),m,m.exports,process,Buffer);return m.exports;}
const model=compile('payment-notice-model.ts'),{paymentNoticeEmail}=compile('payment-notice-email.ts',{'server-only':{},'./payment-notice-model':model});
(async()=>{
 const out=process.env.EMAIL_QA_OUTPUT||'/tmp/finance-email-qa';fs.mkdirSync(out,{recursive:true});
 const png=process.env.EMAIL_QA_SAMPLE?fs.readFileSync(process.env.EMAIL_QA_SAMPLE):await sharp({create:{width:500,height:280,channels:3,background:'#faf7ff'}}).png().toBuffer();
 const input={subject:'Pago realizado · PRUEBA de diseño corporativo',message:'Hola Pedro,\n\nTe compartimos el comprobante de tu pago de servicios.\n\nConcepto: Servicios de diseño (demostración)\nImporte de ejemplo: S/ 100.00\n\nEsta es una prueba del nuevo correo corporativo. No se realizó ninguna transferencia ni se modificaron saldos o RH.\n\nPor favor, confirma la recepción.\nFinanzas · Distinto',filename:'comprobante.png',mime_type:'image/png',file_data:png};
 const mail=await paymentNoticeEmail(input),preview=await paymentNoticeEmail(input,true);
 assert(mail.html.includes('cid:distinto-logo@distintostudio.com'));assert(mail.html.includes('cid:distinto-comprobante@distintostudio.com'));
 assert(!mail.html.includes('data:image'));assert(!/<script|<iframe|https?:\/\//.test(mail.html));
 assert(preview.html.includes('data:image/png;base64,'));assert(!preview.html.includes('cid:'));
 assert.equal(mail.attachments[0].contentDisposition,'attachment');assert.deepEqual(mail.attachments[0].content,png);assert.equal(mail.attachments.length,3);assert(mail.text.includes(input.message));
 const attack=await paymentNoticeEmail({...input,subject:'</title><script>alert(1)</script>',message:'<img src="https://evil.invalid" onerror="alert(1)">\n& "texto"'});
 assert(!attack.html.includes('<script>'));assert(!attack.html.includes('<img src="https://evil'));assert(attack.html.includes('&lt;img'));assert(attack.html.includes('&amp; &quot;texto&quot;'));
 for(const type of ['jpeg','webp']){const file_data=await sharp(png)[type]().toBuffer();const m=await paymentNoticeEmail({...input,filename:'comprobante.'+type,mime_type:'image/'+type,file_data});assert.deepEqual(m.attachments[0].content,file_data);assert.equal(m.attachments[2].contentType,type==='webp'?'image/png':'image/jpeg');}
 const broken=await paymentNoticeEmail({...input,mime_type:'image/webp',file_data:Buffer.from('broken')});assert.equal(broken.attachments.length,2);assert(!broken.html.includes('cid:distinto-comprobante'));
 const pdf=await paymentNoticeEmail({...input,mime_type:'application/pdf',filename:'comprobante.pdf',file_data:Buffer.from('%PDF-1.7')});assert.equal(pdf.attachments.length,2);assert(pdf.html.includes('Documento PDF'));assert(!pdf.html.includes('cid:distinto-comprobante'));
 const stream=nodemailer.createTransport({streamTransport:true,buffer:true,newline:'unix'});
 const result=await stream.sendMail({from:'Finanzas · Distinto <finanzas@distintostudio.com>',to:'qa@example.com',subject:input.subject,...mail});
 const mime=result.message.toString();assert(mime.includes('multipart/alternative'));assert(mime.includes('multipart/related'));assert(mime.includes('Content-ID: <distinto-logo@distintostudio.com>'));assert(mime.includes('Content-ID: <distinto-comprobante@distintostudio.com>'));assert(mime.includes('Content-Disposition: attachment; filename=comprobante.png'));assert(!/^Bcc:|^Cc:/m.test(mime));
 fs.writeFileSync(path.join(out,'correo-corporativo.html'),preview.html);fs.writeFileSync(path.join(out,'correo-corporativo.eml'),result.message);fs.writeFileSync(path.join(out,'sample-message.json'),JSON.stringify({subject:input.subject,message:input.message}));
 const {chromium}=require('playwright');const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{for(const [name,width] of [['desktop',800],['mobile',390]]){const page=await browser.newPage({viewport:{width,height:1000}});await page.route('http**',route=>route.abort());await page.setContent(preview.html);await page.locator('img').last().waitFor();await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.equal(await page.locator('img').count(),2);await page.screenshot({path:path.join(out,'correo-'+name+'.png'),fullPage:true});await page.close();}}
 finally{await browser.close();}
 console.log('PASS HTML con logo real, PNG/JPEG inline, WebP convertido, PDF adjunto, texto alternativo, escape de contenido, MIME sin copias y vista móvil/escritorio sin desborde. Sin enviar correos.');
})().catch(e=>{console.error(e);process.exit(1)});

const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),{chromium}=require('playwright');
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:18137',container=process.env.QA_CONTAINER,out=process.env.QA_OUTPUT||'/tmp/payment-proof';assert(container);fs.mkdirSync(out,{recursive:true});
const f=JSON.parse(execFileSync('ssh',['-o','BatchMode=yes','root@2.25.198.241','docker exec '+container+' cat /tmp/rh-payment-qa.json'],{encoding:'utf8'}));
(async()=>{const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});try{
 const context=await browser.newContext({viewport:{width:390,height:844}});await context.addCookies(f.admin.cookies.map(c=>({...c,url:base})));const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 // A test must never deliver mail, even when verifying production's enabled send button.
 await page.route('**/api/finanzas/avisos/*',async route=>{if(route.request().method()==='POST')throw Error('No enviar correos en QA');await route.continue()});
 await page.goto(base+'/finanzas');await page.getByRole('button',{name:'Gastos y equipo',exact:true}).click();const row=page.getByRole('row').filter({hasText:'QA comprobante 0 '+f.staff.id});
 if(!process.argv.includes('--read-only')){
  await row.getByRole('button',{name:'Registrar pago',exact:true}).click();const payment=page.getByRole('dialog').filter({has:page.getByRole('heading',{name:'Registrar pago realizado',exact:true})});
  await payment.getByLabel('Subir comprobante de pago',{exact:true}).setInputFiles({name:'QA-transferencia.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')});
  await payment.getByLabel('Dinero efectivamente recibido o pagado',{exact:true}).fill('1');await payment.getByLabel('Cuenta del movimiento',{exact:true}).selectOption(f.proofAccount);
  await payment.getByRole('region',{name:'Comprobante de transferencia'}).screenshot({path:path.join(out,'adjuntar-mobile.png')});
  await payment.getByRole('button',{name:'Guardar pago y continuar',exact:true}).click();await payment.waitFor({state:'hidden'});
  const dialog=page.getByRole('dialog',{name:'Comprobante y correo',exact:true});await dialog.getByText('Seleccionado: QA-transferencia.png',{exact:true}).waitFor();
  assert.equal(await dialog.getByLabel('Correo del destinatario',{exact:true}).inputValue(),'qa-receipts@example.com');assert.match(await dialog.getByLabel('Mensaje',{exact:true}).inputValue(),/S\/\s*1\.00/);
  assert(await dialog.evaluate(e=>e.scrollWidth<=e.clientWidth));await dialog.getByRole('button',{name:'Revisar antes de enviar',exact:true}).click();await dialog.getByRole('heading',{name:'Por enviar',exact:true}).waitFor();
  const frame=dialog.frameLocator('iframe');await frame.getByRole('heading',{name:'Confirmación de pago'}).waitFor();assert.equal(await frame.locator('img').count(),2);
  await dialog.getByLabel('Revisé el destinatario',{exact:false}).check();assert(await dialog.getByRole('button',{name:'Enviar comprobante',exact:true}).isDisabled());
  await dialog.getByRole('button',{name:'Cerrar comprobante',exact:true}).click();
 }
 await row.getByRole('button',{name:'Comprobante y correo',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Comprobante y correo',exact:true});await dialog.getByRole('button').filter({hasText:'qa-receipts@example.com'}).click();await dialog.getByRole('heading',{name:'Por enviar',exact:true}).waitFor();
 assert(await dialog.evaluate(e=>e.scrollWidth<=e.clientWidth));await dialog.screenshot({path:path.join(out,'revision-mobile.png')});await page.setViewportSize({width:1440,height:1000});await dialog.screenshot({path:path.join(out,'revision-desktop.png')});
 if(base.startsWith('https')){await dialog.getByLabel('Revisé el destinatario',{exact:false}).check();assert(await dialog.getByRole('button',{name:'Enviar comprobante',exact:true}).isEnabled());}
 await dialog.getByRole('button',{name:'Cerrar comprobante',exact:true}).click();
 const data=await(await context.request.get(base+'/api/finanzas')).json();assert.equal(data.movements.filter(m=>m.charge_id===f.proofCharges[0]).length,1);assert.equal(Number(data.charges.find(c=>c.id===f.proofCharges[0]).settled),100);
 assert.deepEqual(errors,[]);console.log('PASS: adjuntar desde Registrar pago, continuar con archivo/correo/importe, preview corporativo, recuperar historial, sin doble abono ni envío.');
}finally{await browser.close()}})().catch(e=>{console.error(e.stack);process.exit(1)});

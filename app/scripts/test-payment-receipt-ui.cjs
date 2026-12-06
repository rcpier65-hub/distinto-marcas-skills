const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),{chromium}=require('playwright');
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:18137',container=process.env.QA_CONTAINER;
assert(container);const f=JSON.parse(execFileSync('ssh',['-o','BatchMode=yes','root@2.25.198.241','docker exec '+container+' cat /tmp/rh-payment-qa.json'],{encoding:'utf8'}));
const out=process.env.QA_OUTPUT||'/tmp/rh-payment-receipt';fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});try{
 const context=await browser.newContext({viewport:{width:390,height:844}});await context.addCookies(f.admin.cookies.map(c=>({...c,url:base})));
 const page=await context.newPage(),errors=[],payments=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().endsWith('/api/finanzas')&&r.method()==='POST'&&r.postDataJSON()?.action==='payment')payments.push(r.url())});
 await page.goto(base+'/finanzas');await page.getByRole('button',{name:'Gastos y equipo',exact:true}).click();
 const dialog=page.getByRole('dialog').filter({has:page.getByRole('heading',{name:'Registrar pago realizado',exact:true})});
 const section=dialog.getByRole('region',{name:'RH del pago'});
 async function open(index){await page.getByRole('row').filter({hasText:'QA RH pago '+index+' '+f.staff.id}).getByRole('button',{name:'Registrar pago',exact:true}).click();await section.getByRole('button',{name:'Actualizar RH',exact:true}).waitFor();await section.getByText('Consultando RH…').waitFor({state:'hidden'});}
 async function close(){await dialog.getByRole('button',{name:'Cerrar formulario',exact:true}).click();await dialog.waitFor({state:'hidden'});}
 await open(0);await section.getByText('RH QA-RH-ADMIN · Recibido',{exact:true}).waitFor();
 assert.equal(await section.getByRole('link',{name:'Ver / descargar RH ↗'}).getAttribute('href'),'/api/finanzas/documentos/'+f.receiptId);
 assert(await dialog.evaluate(e=>e.scrollWidth<=e.clientWidth));await section.screenshot({path:path.join(out,'rh-pago-mobile.png')});await close();
 if(!process.argv.includes('--read-only')){
  await open(2);await section.getByLabel('RH ya subido por el integrante',{exact:true}).selectOption(f.unlinkedReceiptId);await section.getByRole('button',{name:'Vincular RH a este pago',exact:true}).click();await section.getByText('RH QA-SELF · Recibido',{exact:true}).waitFor();await close();
  await open(3);await dialog.getByLabel('Dinero efectivamente recibido o pagado',{exact:true}).fill('0.50');await section.getByRole('button',{name:'Adjuntar RH',exact:true}).click();
  await section.getByRole('button',{name:'Guardar RH',exact:true}).click();await section.getByRole('alert').waitFor();
  await section.getByLabel('Archivo del RH (PDF o imagen, hasta 8 MB)',{exact:true}).setInputFiles({name:'QA-UI.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7\nUI '+f.staff.id)});
  await section.getByLabel('Número del RH',{exact:true}).fill('QA-RH-UI');await section.getByLabel('Número del RH',{exact:true}).press('Enter');assert.deepEqual(payments,[]);
  await section.getByRole('button',{name:'Guardar RH',exact:true}).click();await section.getByText('RH QA-RH-UI · Recibido',{exact:true}).waitFor();assert.equal(await dialog.getByLabel('Dinero efectivamente recibido o pagado',{exact:true}).inputValue(),'0.50');
  await close();await open(3);await section.getByText('RH QA-RH-UI · Recibido',{exact:true}).waitFor();await page.setViewportSize({width:1440,height:1000});await section.screenshot({path:path.join(out,'rh-pago-desktop.png')});await close();
 }
 const data=await(await context.request.get(base+'/api/finanzas')).json();assert(!data.movements.some(m=>f.receiptCharges.includes(m.charge_id)));assert.deepEqual(payments,[]);
 if(base.startsWith('https')){
  const realRow=page.getByRole('row').filter({hasText:'Pago a Ailyn'}).filter({hasText:'2026-12-06'});await realRow.getByRole('button',{name:'Registrar pago',exact:true}).click();
  const link=section.getByRole('link',{name:'Ver / descargar RH ↗'});await link.waitFor();assert.equal(await link.getAttribute('href'),'/api/finanzas/documentos/26dd49fe-17f0-4981-aa37-3ba347b6f119');await close();
  console.log('PASS producción: RH real de Ailyn visible en Registrar pago, solo lectura.');
 }
 assert.deepEqual(errors,[]);console.log('PASS móvil/escritorio: RH automático, vincular y subir sin enviar el formulario de pago, persistencia, importe conservado, sin desborde ni pagos registrados.');
}finally{await browser.close()}})().catch(e=>{console.error(e.stack);process.exit(1)});

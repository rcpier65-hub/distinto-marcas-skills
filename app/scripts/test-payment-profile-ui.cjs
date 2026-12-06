// Navegador real sobre el candidato/producción, exclusivamente con usuarios QA creados por el test live.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{execFileSync}=require('node:child_process');
const {chromium}=require('playwright');
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:8137',container=process.env.QA_CONTAINER||'distinto-rh-pago-qa-60cb7d0';
const fixture=JSON.parse(execFileSync('ssh',['-o','BatchMode=yes','root@2.25.198.241','docker exec '+container+' cat /tmp/rh-payment-qa.json'],{encoding:'utf8'}));
const out=process.env.QA_OUTPUT||'/tmp/rh-payment-ui';fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844}});await context.addCookies(fixture.staff.cookies.map(c=>({...c,url:base})));
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/mis-recibos');await page.waitForLoadState('networkidle');
  const section=page.getByRole('region',{name:'Datos para recibir mi pago'});await section.getByText('900000001',{exact:true}).waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await section.screenshot({path:path.join(out,'datos-pago-mobile.png')});
  await section.getByRole('button',{name:'Editar datos',exact:true}).click();let dialog=page.getByRole('dialog',{name:'Mis datos de pago'});await dialog.waitFor();
  assert.equal(await dialog.getByLabel('Correo para recibir comprobantes',{exact:true}).inputValue(),'qa-receipts@example.com');
  await dialog.getByLabel('Correo para recibir comprobantes',{exact:true}).fill('qa-comprobante-nuevo@example.com');
  await dialog.getByLabel('Celular Yape',{exact:true}).fill('123');await dialog.getByRole('button',{name:'Guardar datos de pago'}).click();await dialog.getByRole('alert').waitFor();assert.equal(await dialog.getByLabel('Celular Yape',{exact:true}).inputValue(),'123');
  await dialog.getByLabel('Celular Yape',{exact:true}).fill('900000002');await dialog.getByLabel('Opción preferida',{exact:false}).selectOption('bcp');
  await dialog.getByRole('button',{name:'Guardar datos de pago'}).click();await dialog.waitFor({state:'hidden'});await section.getByText('900000002',{exact:true}).waitFor();
  await page.reload();await page.waitForLoadState('networkidle');await section.getByText('900000002',{exact:true}).waitFor();await section.getByText('qa-comprobante-nuevo@example.com',{exact:true}).waitFor();assert.equal(await section.locator('article').filter({hasText:'BCP'}).getByText('Preferida',{exact:true}).count(),1);
  await section.getByRole('button',{name:'Editar datos',exact:true}).click();dialog=page.getByRole('dialog',{name:'Mis datos de pago'});await dialog.getByLabel('Registrar Interbank',{exact:true}).uncheck();await dialog.getByRole('button',{name:'Cancelar',exact:true}).click();assert.equal(await section.getByText('Interbank',{exact:true}).count(),1);
  await page.getByRole('button',{name:'＋ Subir RH',exact:true}).click();const receipt=page.getByRole('dialog',{name:'Subir RH',exact:true});
  await receipt.getByLabel('Archivo',{exact:true}).setInputFiles({name:'QA-datos-pago.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7\nQA datos pago '+fixture.staff.id)});
  await receipt.getByLabel('Número del RH').fill('QA-DATOS-PAGO');await receipt.getByLabel('Importe bruto').fill('1');
  await receipt.getByRole('button',{name:'Subir RH',exact:true}).click();await receipt.waitFor({state:'hidden'});await page.getByRole('heading',{name:'RH QA-DATOS-PAGO',exact:true}).waitFor();
  await page.setViewportSize({width:1440,height:1000});await section.screenshot({path:path.join(out,'datos-pago-desktop.png')});
  const admin=await browser.newContext({viewport:{width:1280,height:900}});await admin.addCookies(fixture.admin.cookies.map(c=>({...c,url:base})));
  const adminPage=await admin.newPage();adminPage.on('pageerror',e=>errors.push(e.message));await adminPage.goto(base+'/finanzas?seccion=rh');await adminPage.waitForLoadState('networkidle');
  const card=adminPage.locator('article').filter({has:adminPage.getByRole('heading',{name:'RH QA-DATOS-PAGO',exact:true})});await card.getByRole('button',{name:'Datos para pagar'}).click();
  const view=adminPage.getByRole('dialog',{name:/Datos para pagar a Integrante de prueba equipo/});await view.getByText('900000002',{exact:true}).waitFor();assert.equal(await view.getByRole('textbox').count(),0);assert.equal(await view.getByText('00000000000001',{exact:true}).count(),1);
  await view.getByText('qa-comprobante-nuevo@example.com',{exact:true}).waitFor();
  await view.screenshot({path:path.join(out,'datos-para-pagar-admin.png')});await view.getByRole('button',{name:'Cerrar datos de pago'}).click();
  assert.deepEqual(errors,[]);console.log('PASS Chrome móvil/escritorio: datos persistentes, validación sin pérdida, cancelar, cuenta preferida, subida RH intacta y consulta administrativa solo lectura.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exit(1)});

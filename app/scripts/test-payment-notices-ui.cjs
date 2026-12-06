// Prueba automatizada del candidato con cuentas QA, sin enviar mensajes.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {chromium}=require('playwright');
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:8137',container=process.env.QA_CONTAINER||'distinto-finance-notices-qa';
const out=process.env.QA_OUTPUT||'/tmp/finance-notice-ui';fs.mkdirSync(out,{recursive:true});
const fixture=JSON.parse(execFileSync('ssh',['-o','BatchMode=yes','root@2.25.198.241','docker exec '+container+' cat /tmp/finance-notice-qa.json'],{encoding:'utf8'}));
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844}});
  await context.addCookies(fixture.admin.cookies.map(c=>({...c,url:base})));
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/finanzas?seccion=avisos');
  const panel=page.getByRole('region',{name:'Avisos privados de pago'});
  await panel.getByText('El envío privado está pendiente de activar.',{exact:false}).waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
  await panel.locator('input[type=file]').setInputFiles({name:'captura-prueba.png',mimeType:'image/png',buffer:png});
  await panel.getByLabel('Correo del destinatario',{exact:true}).fill('qa-mobile@example.com');
  await panel.getByLabel('Asunto',{exact:true}).fill('Comprobante de prueba QA móvil');
  await panel.getByLabel('Mensaje',{exact:true}).fill('Prueba visual. Ningún pago real.');
  await panel.screenshot({path:path.join(out,'formulario-mobile.png')});
  await panel.getByRole('button',{name:'Revisar antes de enviar',exact:true}).click();
  await panel.getByRole('heading',{name:'Por enviar',exact:true}).waitFor();
  const email=panel.frameLocator('iframe[title="Vista previa del correo de Finanzas"]');
  await email.getByRole('heading',{name:'Confirmación de pago'}).waitFor();
  assert.equal(await email.locator('img').count(),2);
  await panel.getByLabel('Revisé el destinatario',{exact:false}).check();
  assert(await panel.getByRole('button',{name:'Enviar comprobante',exact:true}).isDisabled());
  await panel.screenshot({path:path.join(out,'revision-mobile.png')});
  const downloadPromise=page.waitForEvent('download');
  await panel.getByRole('link',{name:'Ver / descargar comprobante',exact:false}).click();
  const download=await downloadPromise;assert.equal(download.suggestedFilename(),'comprobante.png');await download.saveAs(path.join(out,'qa-comprobante.png'));assert.deepEqual(fs.readFileSync(path.join(out,'qa-comprobante.png')),png);
  await page.reload();await panel.getByRole('button').filter({hasText:'qa-mobile@example.com'}).click();await panel.getByRole('heading',{name:'Por enviar',exact:true}).waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.setViewportSize({width:1440,height:1000});await panel.screenshot({path:path.join(out,'revision-desktop.png')});
  const staff=await browser.newContext();await staff.addCookies(fixture.staff.cookies.map(c=>({...c,url:base})));const staffPage=await staff.newPage();await staffPage.goto(base+'/finanzas?seccion=avisos');await staffPage.waitForURL('**/inicio');assert.equal(await staffPage.getByRole('region',{name:'Avisos privados de pago'}).count(),0);
  assert.deepEqual(errors,[]);console.log('PASS Chrome móvil/escritorio: preparar captura, revisar destinatario, descargar original, conservar historial, envío bloqueado sin activar y equipo sin acceso.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exit(1)});

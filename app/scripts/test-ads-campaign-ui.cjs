const fs=require('fs'),assert=require('node:assert/strict'),{chromium}=require(process.cwd()+'/node_modules/playwright');
const fixture=JSON.parse(fs.readFileSync('/tmp/ads-design-qa.json')),base=process.env.TEST_BASE_URL||'http://127.0.0.1:8139',out=process.env.ADS_QA_OUTPUT;fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true});try{const context=await browser.newContext();await context.addCookies(fixture.cookies.map(c=>({...c,url:base})));const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const range={since:'2026-12-01',until:'2026-12-08'},query=new URLSearchParams({marca:'little-joe',...range});
 if(process.env.REFRESH==='1'){const r=await context.request.post(base+'/api/ads',{headers:{origin:base},data:{action:'refresh',marca:'little-joe',range},timeout:150000});assert.equal(r.status(),200,await r.text());}
 const r=await context.request.get(base+'/api/ads?'+query);assert.equal(r.status(),200);const w=await r.json();assert.equal(w.snapshot.schemaVersion,2);assert(w.snapshot.campaigns.length>1);assert(w.snapshot.comparison);assert.equal(w.snapshot.commerce?.state,'ready',w.snapshot.commerce?.error);
 const sales=w.snapshot.campaigns.find(c=>c.name.includes('TYPHOUSE - VENTAS')),messages=w.snapshot.campaigns.find(c=>c.name.includes('TYPHOUSE.')&&c.name.includes('INTERACCIÓN'));assert(sales);assert(messages);
 const report={sales:{name:sales.name,objective:sales.objective,metrics:sales.metrics},messages:{name:messages.name,objective:messages.objective,metrics:messages.metrics},shopify:w.snapshot.commerce.campaigns[sales.id],viewports:[]};
 for(const [width,height] of [[1440,900],[1366,768],[1024,768],[390,844]]) {
  await page.setViewportSize({width,height});await page.goto(base+'/ads?marca=little-joe',{waitUntil:'domcontentloaded'});await page.locator('#ads-campaign').waitFor();await page.locator('#ads-campaign').selectOption(sales.id);await page.getByText('Compras atribuidas',{exact:true}).waitFor();
  assert.equal(await page.locator('.ads-metrics article').nth(1).locator('strong').textContent(),new Intl.NumberFormat('es-PE').format(sales.metrics.purchases));
  assert.equal(await page.locator('.ads-live-item').count(),w.snapshot.ads.filter(a=>a.campaignId===sales.id&&a.status==='ACTIVE').length);
  await page.getByLabel('Métrica del gráfico').selectOption('conversations');const hits=page.locator('.ads-chart-hits button');await hits.nth(0).hover();assert((await page.locator('.ads-chart-readout').textContent()).includes('1 dic'));
  await hits.nth(2).click();assert((await page.locator('.ads-chart-readout').textContent()).includes('3 dic'));assert.equal(await hits.nth(2).getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:'Líneas',exact:true}).click();assert(await page.locator('.ads-chart-canvas path').count()>0);
  await page.getByRole('button',{name:'Mes anterior',exact:true}).click();assert((await page.locator('.ads-comparison-note').textContent()).includes('nov'));assert.equal(await page.locator('.ads-chart-canvas path').count(),2);
  await page.getByLabel('Métrica del gráfico').selectOption('shopifyOrders');await page.getByRole('button',{name:'Barras',exact:true}).click();assert(await page.locator('.ads-shopify').isVisible());assert(await page.getByLabel('Mensaje al asistente').isVisible());
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No horizontal overflow '+width);
  await page.evaluate(()=>window.scrollTo(0,0));const chart=await page.locator('.ads-overview-grid').boundingBox(),pill=await page.locator('.ads-assistant').boundingBox(),metrics=await page.locator('.ads-metrics').boundingBox();report.viewports.push({width,metricsY:Math.round(metrics.y),chartBottom:Math.round(chart.y+chart.height),pillY:Math.round(pill.y)});
  await page.screenshot({path:out+'/sales-'+width+'.png'});
  await page.locator('#ads-campaign').selectOption(messages.id);assert((await page.locator('.ads-campaign-selector').textContent()).includes('Interacción'));assert.equal(await page.locator('.ads-metrics article').nth(1).locator('strong').textContent(),new Intl.NumberFormat('es-PE').format(messages.metrics.conversations));
 }
 await page.setViewportSize({width:1366,height:900});await page.locator('#ads-campaign').selectOption(sales.id);await page.getByRole('button',{name:'Automatización',exact:true}).click();await page.getByRole('heading',{name:'Tu ciclo de pruebas'}).waitFor();assert.equal(await page.locator('.ads-file').count(),w.contents.length);await page.screenshot({path:out+'/workflow-1366.png'});
 await page.getByLabel('Mensaje al asistente').fill('Borrador sin enviar');await page.getByRole('button',{name:'Ver conversación',exact:true}).click();await page.locator('.ads-assistant-header button').click();assert.equal(await page.getByLabel('Mensaje al asistente').inputValue(),'Borrador sin enviar');
 assert.deepEqual(errors,[]);fs.writeFileSync(out+'/measurements.json',JSON.stringify(report,null,2));console.log(JSON.stringify({status:'PASS',...report}));
 }finally{await browser.close()}})().catch(e=>{console.error(e.stack);process.exit(1)});

// Componentes reales; datos y respuestas simulados, sin sesiones de miembros.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');const w=require('next/dist/compiled/webpack/webpack');
const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'rh-ui-'));
const put=(n,v)=>{const p=path.join(dir,n);fs.writeFileSync(p,v);return p;};
const ts=put('ts.cjs',`module.exports=s=>require(${JSON.stringify(require.resolve('typescript'))}).transpileModule(s,{compilerOptions:{jsx:4,module:99,target:9}}).outputText`);
const css=put('css.cjs',`module.exports=s=>{const keys=[...s.matchAll(/\\.([a-zA-Z][\\w-]*)/g)].map(m=>m[1]);return 'module.exports='+JSON.stringify(Object.fromEntries(keys.map(k=>[k,k])))}`);
const notice={memberId:'qa-staff',name:'Ailyn',schedule:'El 06 de cada mes',today:'2026-12-04',blocked:true,overdueCount:1,due:'2026-12-06',deadline:'2026-12-04',gross:100000,currency:'PEN',chargeId:null,correction:null};
const navigation=put('navigation.js',`exports.usePathname=()=>location.pathname`);
const entry=put('entry.tsx',`import React from'react';import{createRoot}from'react-dom/client';import{ReceiptGate}from ${JSON.stringify(path.join(root,'components/finance/ReceiptGate.tsx'))};const requirement=${JSON.stringify(notice)};if(location.search.includes('early'))Object.assign(requirement,{blocked:false,today:'2026-12-15',due:'2026-12-17',deadline:'2026-12-16',overdueCount:0,name:'Lorena',schedule:'El 17 de cada mes'});createRoot(document.getElementById('root')).render(<ReceiptGate initial={requirement}><h1>Contenido interno de prueba</h1><a href="/editor">Editor</a></ReceiptGate>);`);
(async()=>{
await new Promise((r,j)=>w.webpack({mode:'development',entry,output:{path:dir,filename:'bundle.js'},resolve:{extensions:['.tsx','.ts','.js'],modules:[path.join(root,'node_modules')],alias:{'@':root,'next/navigation':navigation}},module:{rules:[{test:/\.tsx?$/,use:ts},{test:/\.css$/,use:css}]},devtool:false},(e,s)=>e?j(e):s.hasErrors()?j(Error(s.toString({all:false,errors:true}))):r()));
const styles=['app/finanzas/receipts.module.css','components/finance/receipt-gate.module.css','components/finance/payment-details.module.css'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n');
const server=http.createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/bundle.js'?'text/javascript; charset=utf-8':'text/html; charset=utf-8');res.end(req.url==='/bundle.js'?fs.readFileSync(path.join(dir,'bundle.js')):`<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;font:14px Arial}p{line-height:1.6}h2{font-size:20px}h3{font-size:16px}${styles}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`)});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}}),base=`http://127.0.0.1:${server.address().port}`,errors=[];page.on('pageerror',e=>errors.push(e.message));let current=notice,failed=true,uploads=0;
 await page.route('**/api/finanzas/**',async route=>{
  if(route.request().url().includes('/datos-pago'))return route.fulfill({json:{memberId:'qa-staff',name:'Integrante QA',destinations:[],preferred:null,version:0,updatedAt:null}});
  if(route.request().method()==='POST'){
   uploads++;assert(route.request().postData().includes('2026-12-06'));
   if(failed)return route.fulfill({status:400,json:{error:'Adjunta un RH válido'}});
   current={...notice,blocked:false,overdueCount:0,due:'2027-01-06',deadline:'2027-01-05'};
   return route.fulfill({json:{ok:true,id:'qa-doc'}});
  }
  return route.fulfill({json:route.request().url().includes('rh-requerimiento')?current:[]});
 });
 await page.goto(base+'/editor');await page.getByRole('heading',{name:'Sube tu RH para continuar'}).waitFor();
 assert.equal(await page.getByText('Contenido interno de prueba').count(),0);
 await page.getByRole('button',{name:'Agregar datos de pago'}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Entendido, continuar'}).count(),0);
 await page.keyboard.press('Escape');await page.getByRole('heading',{name:'Sube tu RH para continuar'}).waitFor();
 await page.evaluate(()=>sessionStorage.setItem('rh-notice-v1:qa-staff:2026-12-06:2026-12-04','seen'));await page.reload();await page.getByRole('heading',{name:'Sube tu RH para continuar'}).waitFor();
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 if(process.env.QA_OUTPUT){fs.mkdirSync(process.env.QA_OUTPUT,{recursive:true});await page.screenshot({path:path.join(process.env.QA_OUTPUT,'rh-obligatorio-mobile.png'),fullPage:true});}
 await page.getByRole('button',{name:'＋ Subir RH',exact:true}).click();const dialog=page.getByRole('dialog');
 assert.equal(await dialog.getByLabel('Importe bruto').inputValue(),'1000');assert.equal(await dialog.locator('[name=payroll_due]').inputValue(),'2026-12-06');
 await dialog.getByLabel('Archivo',{exact:true}).setInputFiles({name:'rh.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7\nqa')});await dialog.getByLabel('Número del RH').fill('E001-3');
 await dialog.getByRole('button',{name:'Subir RH',exact:true}).click();await dialog.getByRole('alert').waitFor();assert.equal(await dialog.getByLabel('Número del RH').inputValue(),'E001-3');
 failed=false;await dialog.getByRole('button',{name:'Subir RH',exact:true}).click();await page.getByText('Contenido interno de prueba').waitFor();assert.equal(uploads,2);
 await page.setViewportSize({width:1280,height:900});await page.goto(base+'/?early');await page.getByRole('heading',{name:'Tu recibo, antes de tu pago'}).waitFor();
 if(process.env.QA_OUTPUT)await page.screenshot({path:path.join(process.env.QA_OUTPUT,'rh-aviso-desktop.png'),fullPage:true});
 await page.getByRole('button',{name:'Entendido, continuar'}).click();await page.getByText('Contenido interno de prueba').waitFor();
 current={...notice,blocked:true,due:'2026-12-17',deadline:'2026-12-16',today:'2026-12-16',name:'Lorena',schedule:'El 17 de cada mes'};
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.getByRole('heading',{name:'Sube tu RH para continuar'}).waitFor();
 assert.equal(await page.getByText('Contenido interno de prueba').count(),0);assert.deepEqual(errors,[]);
 console.log('PASS pantalla completa móvil/escritorio, sin acceso por ruta/Escape/aviso visto, recordatorio previo, vencimiento por servidor, subida fallida conserva datos y subida exitosa desbloquea.');
}finally{await browser.close();await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exit(1)});

// Navegador real sobre candidato o producción. Usa exclusivamente la sesión QA
// creada por test-diseno-completados.cjs; no inicia sesión como Ailyn.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process'),{chromium}=require('playwright');
const container=process.env.QA_CONTAINER,base=process.env.TEST_BASE_URL||'http://127.0.0.1:8137';
assert(/^distinto-diseno-qa-[a-f0-9]+$/.test(container||''));
const f=JSON.parse(execFileSync('ssh',['-o','BatchMode=yes','root@2.25.198.241',`docker exec ${container} cat /tmp/diseno-completados-qa.json`],{encoding:'utf8'}));
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.context().addCookies(f.cookies.map(c=>({...c,url:base,sameSite:'Lax'})));
 await page.goto(base+'/diseno');await page.waitForLoadState('networkidle');const search=page.getByPlaceholder('Buscar tarea, marca o descripción…');await search.waitFor();
 for(const name of ['Distribuidora. Post Navidad','Kintu. Post Navidad','Post. Navidad lamparas']){
  await search.fill(name);await page.getByText(name,{exact:true}).waitFor();
 }
 await search.fill('Kintu. Post Navidad');
 if(process.env.QA_OUTPUT){fs.mkdirSync(process.env.QA_OUTPUT,{recursive:true});await page.screenshot({path:path.join(process.env.QA_OUTPUT,'navidad-recuperados.png'),fullPage:true});}
 await search.fill('QA Navidad '+f.id);await page.getByText('QA Navidad '+f.id,{exact:true}).click();await page.waitForURL('**/publicaciones/'+f.id);await page.waitForLoadState('networkidle');
 await page.getByRole('button',{name:'Enlace del diseño terminado',exact:true}).click();
 await page.getByTitle('Editar / cambiar link',{exact:true}).click();
 const field=page.getByPlaceholder('https://drive.google.com/… o Canva');await field.waitFor();assert.match(await field.inputValue(),/^https:\/\/example.com\/diseno-qa(?:-final)?\.pdf$/);
 await field.fill('https://example.com/diseno-qa-final.pdf');await field.press('Enter');await page.getByRole('button',{name:/Guardar.*cambios/}).click();await page.getByText('Cambios guardados ✓',{exact:false}).waitFor();console.log('Guardado confirmado en navegador');
 await page.reload();await page.waitForLoadState('networkidle');await page.getByRole('button',{name:'Enlace del diseño terminado',exact:true}).click();
 if(process.env.QA_OUTPUT)await page.screenshot({path:path.join(process.env.QA_OUTPUT,'enlace-guardado.png'),fullPage:true});
 console.log('Enlaces tras recarga:',await page.getByRole('link').filter({hasText:/Abrir diseño/}).allTextContents());assert.equal(await page.getByRole('link',{name:'↗ Abrir diseño',exact:true}).getAttribute('href'),'https://example.com/diseno-qa-final.pdf');
 await page.goBack();await page.waitForURL('**/diseno');await page.waitForLoadState('networkidle');await search.waitFor();await page.waitForFunction(name=>document.querySelector('input[placeholder="Buscar tarea, marca o descripción…"]')?.value===name,'QA Navidad '+f.id);await page.getByText('QA Navidad '+f.id,{exact:true}).waitFor();
 await page.reload();await page.getByText('QA Navidad '+f.id,{exact:true}).waitFor();
 await page.setViewportSize({width:390,height:844});await search.fill('Kintu. Post Navidad');await page.getByText('Kintu. Post Navidad',{exact:true}).waitFor();
 if(process.env.QA_OUTPUT)await page.screenshot({path:path.join(process.env.QA_OUTPUT,'navidad-mobile.png'),fullPage:true});
 assert.deepEqual(errors,[]);console.log('PASS navegador: tres originales visibles, detalle, guardar enlace final y recargar, volver conserva tarea/filtro, móvil y cero errores de página.');
}finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exit(1)});

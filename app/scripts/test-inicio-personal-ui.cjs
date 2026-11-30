// Componentes reales con proveedores simulados: no usa sesiones, correos ni datos reales.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const http = require('node:http')
const { chromium } = require('playwright')
const w = require('next/dist/compiled/webpack/webpack')
const root = path.resolve(__dirname, '..')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'distinto-inicio-ui-'))
const put=(f,c)=>{const p=path.join(dir,f);fs.writeFileSync(p,c);return p}
const loader=put('loader.cjs',`module.exports=function(src){return require(${JSON.stringify(require.resolve('typescript'))}).transpileModule(src,{compilerOptions:{jsx:4,module:99,target:9}}).outputText}`)
const initial=[{id:'qa-existing',texto:'Preparar reunión de JDH',categoria:'Clientes',estado:'sin_empezar',en_proceso_desde:null,tiempo_seg:0}]
const actions=put('actions.js',`export const rows=()=>JSON.parse(localStorage.getItem('tasks')||${JSON.stringify(JSON.stringify(initial))});
export async function crearTarea(texto,member){window.__calls=(window.__calls||[]).concat({texto,member});await new Promise(r=>setTimeout(r,120));if(window.__fail)return{ok:false,error:'Error simulado: vuelve a intentar'};const tarea={id:'qa-new-'+Date.now(),texto,categoria:'General',estado:'sin_empezar',en_proceso_desde:null,tiempo_seg:0};localStorage.setItem('tasks',JSON.stringify([tarea,...rows()]));return{ok:true,tarea}}
export async function completarTarea(id,completada){window.__completed={id,completada};if(window.__fail)return{ok:false,error:'No se pudo completar'};localStorage.setItem('tasks',JSON.stringify(rows().filter(t=>t.id!==id)));return{ok:true}}
export async function listarTareasFlotantes(){return rows()}`)
const link=put('link.js',`import React from'react';export default function Link({href,children,...props}){return React.createElement('a',{href,...props},children)}`)
const upcoming=[{id:'meet',titulo:'Reunión con Vid Natur',marca:'Vid Natur',cuando:'Hoy',hora:'5:00 PM',enCurso:true,modalidad:'virtual',meetLink:'https://meet.google.com/abc-defg-hij',href:'/grabaciones/calendario?tipo=reunion'}]
const row={color:'#8b5cf6',fecha:'2026-11-30',marca:'JDH Outdoor',tipo:'reunion',href:'/grabaciones/calendario?tipo=reunion',meetLink:null,ubicacion:null,ubicacionHref:null,estado:'proximo',todoElDia:false}
const agenda=[{...row,id:'morning',titulo:'Grabación de JDH',tipo:'grabacion',hora:'10:00 AM',horaFin:'12:00 PM',estado:'pasado'}, {...row,id:'now',titulo:'Reunión con Vid Natur',marca:'Vid Natur',hora:'5:00 PM',horaFin:'5:45 PM',estado:'en_curso',meetLink:upcoming[0].meetLink}, {...row,id:'physical',titulo:'Visita presencial',hora:'6:00 PM',horaFin:'6:45 PM',ubicacion:'Av. QA 123',ubicacionHref:'https://www.google.com/maps/search/?api=1&query=Av'}, {...row,id:'tomorrow',titulo:'Grabación de mañana',tipo:'grabacion',fecha:'2026-12-01',hora:'9:00 AM',horaFin:'1:00 PM'}]
const entry=put('entry.tsx',`import React from'react';import{createRoot}from'react-dom/client';import{InicioPersonal}from ${JSON.stringify(path.join(root,'app/inicio/_components/inicio-personal.tsx'))};import{rows}from'${actions}';createRoot(document.getElementById('root')!).render(<InicioPersonal nombre="Pedro" saludo="Buenas tardes" hoy="2026-11-30" memberId="qa-pedro" reuniones={${JSON.stringify(upcoming)}} agenda={${JSON.stringify(agenda)}} errorAgenda={null} verAgenda tareas={rows()} errorTareas={null} anotaciones={[]}/>);`)
async function main(){
 await new Promise((resolve,reject)=>w.webpack({mode:'development',entry,output:{path:dir,filename:'bundle.js'},resolve:{extensions:['.tsx','.ts','.js'],modules:[path.join(root,'node_modules'),'node_modules'],alias:{'@/app/tareas/_actions':actions,'@/app/tareas/_floating-actions':actions,'next/link':link,'@':root}},module:{rules:[{test:/\.tsx?$/,use:loader}]},devtool:false},(err,stats)=>err?reject(err):stats.hasErrors()?reject(Error(stats.toString({all:false,errors:true}))):resolve()))
 const cssDir=path.join(root,'.next/static/css');const css=fs.existsSync(cssDir)?fs.readdirSync(cssDir).filter(x=>x.endsWith('.css')).map(x=>fs.readFileSync(path.join(cssDir,x))).join('\n'):''
 const server=http.createServer((req,res)=>{if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript; charset=utf-8');res.end(fs.readFileSync(path.join(dir,'bundle.js')))}else if(req.url==='/styles.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"></head><body style="margin:0;background:#faf9fd"><div id="root"></div><script src="/bundle.js"></script></body></html>')}})
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'})
 try{
 const page=await browser.newPage({viewport:{width:390,height:844}});const errors=[];page.on('pageerror',e=>errors.push(e.message))
 const base=`http://127.0.0.1:${server.address().port}`
 await page.route('**/api/inicio/reuniones',r=>r.fulfill({json:{reuniones:upcoming,agenda,hoy:'2026-11-30',error:null}}))
 await page.goto(base);await page.getByRole('heading',{name:'Tu agenda'}).waitFor()
 for(const text of ['Iniciar una reunión','Accesos de clientes','La Ruleta','John Ruskin','Comentarios por responder'])assert.equal(await page.getByText(text,{exact:false}).count(),0)
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
 const titles=await page.getByRole('region',{name:'Reuniones y grabaciones'}).locator('li > div > a').allTextContents();assert.deepEqual(titles,agenda.map(e=>e.titulo))
 assert.equal(await page.getByRole('link',{name:'Entrar a Meet'}).count(),2)
 const regions=await page.locator('section[aria-label]').evaluateAll(es=>es.map(e=>e.getAttribute('aria-label')));assert.deepEqual(regions,['Tus próximas reuniones','Reuniones y grabaciones','Mis tareas pendientes'])
 await page.getByRole('button',{name:'Crear tarea',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Nueva tarea'})
 await dialog.waitFor();assert.equal(await dialog.getByRole('button',{name:'Guardar tarea'}).isDisabled(),true)
 assert.equal(await page.getByLabel('¿Qué tarea necesitas hacer?').evaluate(e=>document.activeElement===e),true)
 await page.getByLabel('¿Qué tarea necesitas hacer?').fill('Enviar propuesta de Manrique')
 if(process.env.QA_OUTPUT){fs.mkdirSync(process.env.QA_OUTPUT,{recursive:true});await page.screenshot({path:path.join(process.env.QA_OUTPUT,'nueva-tarea-mobile.png')})}
 // Dos envíos simultáneos de formulario no duplican la acción.
 await dialog.locator('form').evaluate(f=>{f.requestSubmit();f.requestSubmit()})
 await dialog.waitFor({state:'hidden'});assert.equal((await page.evaluate(()=>window.__calls)).length,1)
 assert.deepEqual(await page.evaluate(()=>window.__calls[0]),{texto:'Enviar propuesta de Manrique',member:'qa-pedro'})
 assert.match(await page.getByRole('link',{name:'Enviar propuesta de Manrique General'}).getAttribute('href'),/^\/tareas\?tarea=qa-new/)
 await page.reload();await page.getByRole('link',{name:'Enviar propuesta de Manrique General'}).waitFor()
 await page.getByRole('button',{name:'Completar Enviar propuesta de Manrique',exact:true}).click();await page.getByRole('link',{name:'Enviar propuesta de Manrique General'}).waitFor({state:'hidden'})
 assert.equal((await page.evaluate(()=>window.__completed)).completada,true)
 await page.getByRole('button',{name:'Crear tarea',exact:true}).click();await page.getByLabel('¿Qué tarea necesitas hacer?').fill('Conservar borrador tras fallo');await page.evaluate(()=>{window.__fail=true})
 await dialog.getByRole('button',{name:'Guardar tarea'}).click();await page.getByRole('alert').filter({hasText:'Error simulado'}).waitFor();assert.equal(await page.getByLabel('¿Qué tarea necesitas hacer?').inputValue(),'Conservar borrador tras fallo')
 await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});assert.notEqual(await page.evaluate(()=>document.body.style.overflow),'hidden')
 await page.evaluate(()=>{window.__fail=false;scrollTo(0,0)})
 if(process.env.QA_OUTPUT)await page.screenshot({path:path.join(process.env.QA_OUTPUT,'inicio-mobile.png'),fullPage:true})
 await page.setViewportSize({width:1280,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
 if(process.env.QA_OUTPUT)await page.screenshot({path:path.join(process.env.QA_OUTPUT,'inicio-desktop.png'),fullPage:true})
 // Error de refresco conserva la agenda; recuperación actualiza la lista y las tarjetas juntas.
 await page.route('**/api/inicio/reuniones',r=>r.fulfill({json:{reuniones:[],agenda:[],hoy:'2026-11-30',error:'Calendario no disponible'}}))
 await page.getByRole('button',{name:'Actualizar reuniones'}).click();await page.getByText('Calendario no disponible',{exact:false}).waitFor();assert.equal(await page.getByText('Grabación de JDH',{exact:true}).count(),1)
 await page.unroute('**/api/inicio/reuniones');await page.route('**/api/inicio/reuniones',r=>r.fulfill({json:{reuniones:[],agenda:[],hoy:'2026-12-01',error:null}}))
 await page.getByRole('button',{name:'Actualizar reuniones'}).click();await page.getByText('No tienes reuniones ni grabaciones para hoy.').waitFor()
 assert.deepEqual(errors,[])
 console.log('PASS Inicio: móvil/escritorio, agenda ordenada, Meet/Maps, + modal, tarea real propia, anti doble envío, persistencia, completar, error/borrador, Escape, refresco con fallos; datos simulados.')
 }finally{await browser.close();await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exit(1)})

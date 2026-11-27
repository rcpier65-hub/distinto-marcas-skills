// Local QA preload only. Never imported by the app. No runtime fake-provider flag.
if(process.env.NODE_ENV==='production')throw new Error('QA provider cannot run in production')
const realFetch=globalThis.fetch
let call=0
const answers=[
 {reply:'Propongo este título.',kind:'proposal',changes:[{field:'headline',value:'Explora nuestra colección'}]},
 {reply:'Propongo esta descripción.',kind:'proposal',changes:[{field:'description',value:'Inspírate y descubre nuevas ideas.'}]},
 {reply:'Podemos cambiar el botón.',kind:'proposal',changes:[{field:'button',value:'Ver catálogo'}]},
 {reply:'Aquí tienes ambos cambios.',kind:'proposal',changes:[{field:'headline',value:'Nuevas ideas'},{field:'button',value:'Descubrir'}]},
 {reply:'¿Qué título prefieres?',kind:'question',changes:[]},
 {reply:'Las imágenes necesitan revisión de la agencia en este piloto.',kind:'agency_review',changes:[]},
 {reply:'Los precios necesitan revisión de la agencia en este piloto.',kind:'agency_review',changes:[]},
 {reply:'Una landing requiere revisar el alcance con la agencia.',kind:'agency_review',changes:[]},
 {reply:'Solo podemos trabajar sobre esta página de prueba.',kind:'agency_review',changes:[]},
 {reply:'Propongo esta descripción.',kind:'proposal',changes:[{field:'description',value:'Encuentra inspiración para tu próximo proyecto.'}]},
]
globalThis.fetch=async(input,init)=>{
 if(String(input)==='https://api.openai.com/v1/responses'){
   const result=answers[call++%answers.length]
   return Response.json({id:`qa-simulated-${call}`,status:'completed',usage:{input_tokens:1500,output_tokens:200,input_tokens_details:{cached_tokens:500}},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(result)}]}]})
 }
 return realFetch(input,init)
}

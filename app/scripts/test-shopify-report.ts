import assert from 'node:assert/strict';
import { resumenMesShopify } from '../lib/integrations/shopify';
process.env.SHOPIFY_TYPHOUSE_SHOP='report-test.myshopify.com';
process.env.SHOPIFY_TYPHOUSE_CLIENT_ID='test';process.env.SHOPIFY_TYPHOUSE_CLIENT_SECRET='test';
const originalFetch=globalThis.fetch, originalNow=Date.now;
Date.now=()=>Date.parse('2026-12-09T12:00:00-05:00');
const item=(name:string,quantity:number,amount:number)=>({name,product:{title:name},quantity,originalTotalSet:{shopMoney:{amount:String(amount)}}});
const order=(id:string,items:unknown[],extra={})=>({id,cancelledAt:null,test:false,displayFinancialStatus:'PAID',currentTotalPriceSet:{shopMoney:{amount:'50.25',currencyCode:'PEN'}},customerJourneySummary:{customerOrderIndex:1},lineItems:{nodes:items,pageInfo:{hasNextPage:false,endCursor:null}},...extra});
let scenario='ok',detailCalls=0;
globalThis.fetch=async(input,init)=>{
 if(String(input).includes('access_token'))return Response.json({access_token:'mock-token',expires_in:3600});
 const {query,variables}=JSON.parse(init?.body as string);
 if(query.includes('accessScopes'))return Response.json({data:{currentAppInstallation:{accessScopes:[]}}});
 if(query.includes('ReportOrderItems')){
  detailCalls++;assert.equal(variables.id,'order-1');assert.equal(variables.after,'items-1');
  if(scenario==='missing')return Response.json({data:{order:null}});
  return Response.json({data:{order:{lineItems:{nodes:[item('Product 1',2,40),item('Product 7',9,180)],pageInfo:{hasNextPage:scenario==='repeat',endCursor:'items-1'}}}}});
 }
 assert(query.includes('2026-11-01T00:00:00-05:00'));assert(query.includes('2026-12-01T00:00:00-05:00'));
 if(query.includes('after: "orders-1"')) return Response.json({data:{orders:{nodes:[order('order-2',[item('Product 1',1,20)],{displayFinancialStatus:'PARTIALLY_REFUNDED',customerJourneySummary:{customerOrderIndex:2}})],pageInfo:{hasNextPage:false,endCursor:null}}}});
 const first=order('order-1',[],{lineItems:{nodes:Array.from({length:6},(_,i)=>item(`Product ${i+1}`,1,20)),pageInfo:{hasNextPage:true,endCursor:'items-1'}}});
 if(scenario==='currency')first.currentTotalPriceSet.shopMoney.currencyCode='USD';
 return Response.json({data:{orders:{nodes:[first,order('cancel',[item('Canceled',90,100)],{cancelledAt:'2026-11-01'}),order('test',[item('Test',90,100)],{test:true}),order('unpaid',[item('Pending',90,100)],{displayFinancialStatus:'PENDING'})],pageInfo:{hasNextPage:true,endCursor:'orders-1'}}}});
};
async function main(){try{
 const r=await resumenMesShopify('2026-11');
 assert.equal(r.pedidos,2);assert.equal(r.ingreso,100.50);assert.equal(r.nuevos,1);assert.equal(r.recurrentes,1);
 assert.equal(detailCalls,1);assert.equal(r.productos.length,7);assert.equal(r.topProductos.length,5);
 assert.equal(r.productos[0].nombre,'Product 7');assert.equal(r.productos[0].unidades,9);assert.equal(r.productos[0].soles,180);
 assert.deepEqual(r.productos.find(p=>p.nombre==='Product 1'),{nombre:'Product 1',unidades:4,soles:80});
 assert(!r.productos.some(p=>['Canceled','Test','Pending'].includes(p.nombre)));
 scenario='currency';await assert.rejects(resumenMesShopify('2026-11'),/moneda/);
 scenario='missing';await assert.rejects(resumenMesShopify('2026-11'),/detalle/);
 scenario='repeat';await assert.rejects(resumenMesShopify('2026-11'),/todos los productos/);
 await assert.rejects(resumenMesShopify('2026-01'),/historial/);
 console.log('OK: paginación de pedidos/productos, ranking completo, estados, moneda y fallos sin cifras parciales');
} finally{globalThis.fetch=originalFetch;Date.now=originalNow;}}
void main();

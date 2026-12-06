import assert from 'node:assert/strict';
import {paymentProfileInput as schema} from '../lib/finanzas/payment-profile-model.ts';
const yape={kind:'yape',holder:' Persona QA ',phone:'+51 987 654 321'};
const bcp={kind:'bcp',holder:'Persona QA',account:'001-23456789012',cci:'002 12345678901234567',currency:'PEN'};
const bank={...bcp,kind:'interbank',account:'0012345678901',cci:'',currency:'USD'};
const profile={version:0,destinations:[yape,bcp,bank],preferred:'yape'};
const parsed=schema.parse(profile);assert.equal(parsed.destinations[0].phone,'987654321');assert.equal(parsed.destinations[0].holder,'Persona QA');assert.equal(parsed.destinations[1].account,'00123456789012');assert.equal(parsed.destinations[1].cci.length,20);
assert.equal(schema.parse({...profile,email:'  Persona@EXAMPLE.com  '}).email,'persona@example.com');
for(const email of ['', 'sin-correo', 'a@example.com,b@example.com', 'a@example.com\r\nBcc: b@example.com'])assert(!schema.safeParse({...profile,email}).success);
assert(schema.safeParse({version:1,destinations:[],preferred:null}).success);
assert(schema.safeParse({...profile,destinations:[{...bank,account:'',cci:'00312345678901234567'}],preferred:'interbank'}).success);
for(const invalid of [
 {...profile,memberId:'otro'}, {...profile,preferred:'no-existe'}, {...profile,preferred:null},
 {...profile,destinations:[yape,yape]}, {...profile,destinations:[{...yape,phone:'123456789'}]},
 {...profile,destinations:[{...yape,phone:'98765432'}]}, {...profile,destinations:[{...yape,phone:'abc987654321'}]},
 {...profile,destinations:[{...yape,holder:' '}]}, {...profile,destinations:[{...yape,pin:'1234'}]},
 {...profile,destinations:[{...bank,account:'',cci:''}],preferred:'interbank'},
 {...profile,destinations:[{...bank,cci:'003123'}],preferred:'interbank'},
 {...profile,destinations:[{...bank,account:'0000x67890'}],preferred:'interbank'},
 {...profile,version:-1}, {...profile,version:1.5},
])assert(!schema.safeParse(invalid).success,'Debe rechazar '+JSON.stringify(invalid));
console.log('PASS datos opcionales, Yape normalizado, ceros conservados, bancos/CCI/moneda, titular, preferencia, duplicados y campos ajenos rechazados.');

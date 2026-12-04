import assert from 'node:assert/strict';
import {receiptPayment} from '../lib/finanzas/model.ts';
assert.equal(receiptPayment(null,null).state,'unlinked');
assert.equal(receiptPayment(180000,'confirmed').state,'pending');
assert.equal(receiptPayment(180000,'review').state,'pending');
const first={id:'a',date:'2026-12-04',amount:90000,credit:0};
assert.equal(receiptPayment(180000,'confirmed',0,[first]).state,'partial');
assert.equal(receiptPayment(180000,'confirmed',0,[first]).remaining,90000);
const second={id:'b',date:'2026-12-04',amount:75600,credit:14400};
assert.equal(receiptPayment(180000,'confirmed',0,[first,second]).state,'paid');
assert.equal(receiptPayment(180000,'confirmed',0,[first]).state,'partial'); // anulación del segundo
assert.equal(receiptPayment(180000,'confirmed',180000).state,'paid');
assert.equal(receiptPayment(180000,'void',180000).state,'void');
console.log('PASS RH: pendiente, parcial, pago con retención, crédito previo y anulación');

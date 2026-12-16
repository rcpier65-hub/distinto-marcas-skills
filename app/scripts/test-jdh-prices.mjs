import assert from 'node:assert/strict'
import { batchPayload, cents, classify, interpret, plan } from '../lib/web-prices/model.ts'

const catalog = ['Chaqueta JDH Misti', 'Chaqueta JDH Andes', 'Pantalón Outdoor JDH Atlas', 'JDH 3 en 1'].map(
  (name, i) => ({ name, id: 32124 + i, sku: '', price: '299', onSale: false }),
)
const parse = (text) => interpret(text, catalog, 'chat').rows[0]
const p = parse('Cambia la chaqueta Misti a S/ 279')
assert.equal(p.product, 32124)
assert.equal(p.amount, '279')
assert.equal(parse('#32124 219').product, 32124)
assert.equal(parse('Chaqueta a S/ 250').product, 0)
assert.equal(parse('Pantalon Atlas oferta 119,90').mode, 'sale')
assert.equal(parse('Quita la oferta de Atlas').mode, 'clear')
assert.equal(parse('JDH 3 en 1').amount, '')
assert.equal(parse('Solo Misti talla S S/ 99').selectVariants, true)
for (const bad of ['-S/ 50', 'S/ 32.909', 'S/ 12 S/ 40', 'USD 25', '20%', 'de 140 a 100', 'S/ 12 y 30', '129 149'])
  assert.equal(parse('Misti ' + bad).amount, '', bad)
for (const bad of ['0.00', '1e5', '-2', '1,000.99', '22.1.1', '9999999', '1.999', ''])
  assert.equal(cents(bad), null)
const pdf = interpret(
  'Lista de precios\nChaqueta JDH Misti S/ 279.90\nPantalón Outdoor JDH Atlas 125,1\nSin coincidencia S/ 10',
  catalog,
  'pdf',
)
assert.deepEqual(
  pdf.rows.map((r) => [r.product, cents(r.amount)]),
  [
    [32124, 27990],
    [32126, 12510],
    [0, 1000],
  ],
)
assert.deepEqual(pdf.skipped, ['Lista de precios'])
const variants = [
  { id: 11, label: 'S', before: { regular: 15000, sale: 11000 } },
  { id: 12, label: 'M', before: { regular: 14000, sale: null } },
]
assert.throws(() => plan(variants, 'sale', 14000))
assert.throws(() => plan(variants, 'regular', 10000))
assert.deepEqual(
  plan(variants, 'regular', 14000).map((v) => v.after),
  [{ regular: 14000, sale: 11000 }],
)
assert.deepEqual(batchPayload(plan(variants, 'clear', null), false), { update: [{ id: 11, sale_price: '' }] })
const changes = plan(variants, 'final', 12000)
assert.deepEqual(batchPayload(changes, false).update, [
  { id: 11, regular_price: '120.00', sale_price: '' },
  { id: 12, regular_price: '120.00' },
])
assert.deepEqual(batchPayload(changes, true).update, [
  { id: 11, regular_price: '150.00', sale_price: '110.00' },
  { id: 12, regular_price: '140.00' },
])
assert.deepEqual(classify(changes, [{ ...variants[0], before: changes[0].after }, variants[1]]), {
  before: [12],
  after: [11],
  conflict: [],
})
assert.deepEqual(classify(changes, [{ ...variants[0], label: 'XXL' }]).conflict, [11, 12])
console.log('OK · Solicitudes, PDF, ambigüedades, importes, ofertas, variantes, verificación y reversión')

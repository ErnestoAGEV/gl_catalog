// Rangos de precio del filtro: sin traslape y con etiquetas en pesos.
import assert from 'node:assert/strict'
import { priceRanges } from '../src/utils/priceRanges.js'

assert.deepEqual(priceRanges([195, 195, 275]), [])
const r = priceRanges([195, 250, 275, 350, 450, 550, 550, 680, 899])
assert.equal(r.length, 3)
assert.equal(r[0].min, null); assert.equal(r[2].max, null)
assert.ok((r[0].max + 1) % 50 === 0 && (r[1].max + 1) % 50 === 0)
assert.ok(r[0].label.startsWith('Menos de $'))
// cada precio cae en un solo rango (el filtro es inclusivo en ambos extremos, catalogFilters.js:43-44)
for (const x of [195, 250, 275, 350, 450, 550, 680, 899]) {
  assert.equal(r.filter(g => (g.min == null || x >= g.min) && (g.max == null || x <= g.max)).length, 1)
}
// cortes iguales se fusionan
const m = priceRanges([100, 120, 150, 150, 150, 150, 150, 150, 150, 150, 200, 250, 300])
assert.equal(m.length, 2)
assert.equal(m[0].max, 149); assert.equal(m[1].min, 150)

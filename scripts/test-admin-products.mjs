// node scripts/test-admin-products.mjs
import assert from 'node:assert/strict'
import { stockState, matchesStockFilter, productCounts } from '../src/pages/admin/adminProductsData.js'

for (const v of [undefined, null, '', '∞']) assert.equal(stockState(v), 'infinite')
assert.equal(stockState(0), 'out')
assert.equal(stockState('0'), 'out')
assert.equal(stockState(1), 'low')
assert.equal(stockState(10), 'low')
assert.equal(stockState(11), 'ok')

assert.equal(matchesStockFilter({ stock: 0 }, 'in-stock'), false)
assert.equal(matchesStockFilter({ stock: '' }, 'in-stock'), true)
assert.equal(matchesStockFilter({ stock: 5 }, 'low'), true)
assert.equal(matchesStockFilter({ stock: '' }, 'out'), false)
assert.equal(matchesStockFilter({ stock: '' }, 'infinite'), true)
assert.equal(matchesStockFilter({ stock: 0 }, 'all'), true)

const c = productCounts([
  { stock: 3 }, { stock: 0, badge: 'Borrador' }, { stock: '' }, { stock: 40, badge: 'Nuevo' },
])
assert.deepEqual(c, { total: 4, low: 1, out: 1, published: 3, draft: 1 })

console.log('ok — admin products')

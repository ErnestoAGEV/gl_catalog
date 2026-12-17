// node scripts/test-metrics.mjs
import assert from 'node:assert/strict'
import { shouldCountView, rankFavorites, funnelSessionId } from '../src/utils/metrics.js'

const seen = new Set()
assert.equal(shouldCountView('a', seen, false, false), true)
assert.equal(shouldCountView('a', seen, false, false), false)
assert.equal(shouldCountView('b', new Set(), true, false), false)
assert.equal(shouldCountView('c', new Set(), false, true), false)

const P = (id, name, extra = {}) => ({ id, name, badge: '', ...extra })
const prods = [P('1', 'Polo WP'), P('2', 'Polo WP'), P('3', 'Jean R'), P('4', 'Draft', { badge: 'Borrador' }), P('5', 'Sin stock')]
const inStock = (p) => p.id !== '5'
assert.deepEqual(rankFavorites(prods, [{ product_id: '3', views: 9 }, { product_id: '5', views: 50 }, { product_id: '4', views: 40 }], 3, inStock).map((p) => p.id), ['3', '1'])
assert.deepEqual(rankFavorites(prods, [], 6, inStock).map((p) => p.id), ['1', '3'])

const mem = {}
const storage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v }, removeItem: (k) => { delete mem[k] } }
const DAY = 86400000
const id1 = funnelSessionId(storage, 0)
assert.equal(funnelSessionId(storage, 29 * DAY), id1)
// ts se renueva en cada uso: 31 días después del último uso caduca
assert.notEqual(funnelSessionId(storage, 29 * DAY + 31 * DAY), id1)

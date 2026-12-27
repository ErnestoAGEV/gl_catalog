// node scripts/test-orders-view.mjs
import assert from 'node:assert/strict'
import { paginate, statusCounts, inDateRange } from '../src/pages/admin/ordersView.js'

// paginate
const list = Array.from({ length: 60 }, (_, i) => i)
assert.deepEqual(paginate(list, 1, 25), { items: list.slice(0, 25), page: 1, pages: 3, from: 1, to: 25, total: 60 })
assert.deepEqual(paginate(list, 3, 25).items, list.slice(50))
assert.equal(paginate(list, 3, 25).to, 60)
assert.equal(paginate(list, 9, 25).page, 3, 'pagina fuera de rango se recorta')
assert.equal(paginate(list, 0, 25).page, 1)
assert.deepEqual(paginate([], 1, 25), { items: [], page: 1, pages: 1, from: 0, to: 0, total: 0 })

// statusCounts
const c = statusCounts([{ status: 'pagado' }, { status: 'Pagado' }, { status: 'cancelado' }, { status: 'raro' }, {}])
assert.deepEqual(c, { all: 5, pendientedepago: 0, pagado: 2, enviado: 0, completado: 0, cancelado: 1 })

// inDateRange (dia LOCAL)
const now = new Date(2026, 11, 27, 15, 0)
const at = (d, h = 12) => ({ created_at: new Date(2026, 11, d, h).toISOString() })
assert.equal(inDateRange(at(1), 'all', now), true)
assert.equal(inDateRange(at(27, 0), 'hoy', now), true, 'medianoche local es hoy')
assert.equal(inDateRange(at(26, 23), 'hoy', now), false)
assert.equal(inDateRange(at(21), '7', now), true)
assert.equal(inDateRange(at(20, 23), '7', now), false)
assert.equal(inDateRange(at(28), '7', now), true, 'futuro cercano no se pierde')
assert.equal(inDateRange(at(1), '30', now), true)
assert.equal(inDateRange(at(27), '30', new Date(2027, 0, 30)), false)
assert.equal(inDateRange({ created_at: 'x' }, 'hoy', now), false)
assert.equal(inDateRange({ created_at: 'x' }, 'all', now), true)
console.log('orders-view: ok')

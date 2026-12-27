// node scripts/test-dashboard.mjs
import assert from 'node:assert/strict'
import {
  parseDashQuery, attentionGroups, attentionTotal, localDayKey, salesOn, monthStats, rangeStats, dailyBuckets,
  topProducts, productImage, shortRef, safeImageUrl,
} from '../src/pages/admin/dashboardData.js'

const HOME = 'Envío a domicilio'
const o = (id, over = {}) => ({ id, status: 'pagado', total: 100, delivery_method: HOME, created_at: new Date(2026, 11, 20, 12).toISOString(), ...over })
const now = new Date(2026, 11, 27, 15, 0) // 27 dic 2026, hora local

// ?f= y ?pedido=
const uuid = '123e4567-e89b-12d3-a456-426614174000'
assert.deepEqual(parseDashQuery('?f=sin-guia'), { f: 'sin-guia', pedido: null })
assert.deepEqual(parseDashQuery('?f=hack'), { f: null, pedido: null })
assert.deepEqual(parseDashQuery(`?pedido=${uuid}`), { f: null, pedido: uuid })
assert.equal(parseDashQuery('?pedido=1;drop').pedido, null)
assert.deepEqual(parseDashQuery(''), { f: null, pedido: null })

// Por atender
const orders = [
  o('a', { status: 'pendientedepago', total: 300 }),
  o('b', { status: 'pendientedepago', total: 200 }),
  o('c'),                                                         // sin guía
  o('d', { label_status: 'generated' }),                          // en camino
  o('e', { label_status: 'generated', label_delivered_at: 'x' }), // generada y entregada: no cuenta
  o('f', { shipping_carrier: 'local' }),                          // por entregar (local)
  o('g', { delivery_method: 'Recoger en tienda' }),               // por entregar (tienda)
  o('h', { status: 'enviado' }),                                  // en camino
  o('i', { status: 'cancelado', label_status: 'generated' }),     // cancelado: fuera
  o('j', { status: 'completado', label_status: 'generated' }),    // completado: fuera
  o('k', { status: 'pagado', label_status: 'review' }),           // guía en revisión: ya no está "vacía"
]
const g = attentionGroups(orders)
assert.deepEqual(g.pendientes.map(x => x.id), ['a', 'b'])
assert.deepEqual(g['sin-guia'].map(x => x.id), ['c'])
assert.deepEqual(g['por-entregar'].map(x => x.id), ['f', 'g'])
assert.deepEqual(g['en-camino'].map(x => x.id), ['d', 'h'])
assert.equal(attentionTotal(g), 2 + 1 + 2 + 2)

// Hoy en día LOCAL (23:30 local no debe caer en otro día por UTC)
const late = o('l', { created_at: new Date(2026, 11, 27, 23, 30).toISOString(), total: 500 })
const early = o('m', { created_at: new Date(2026, 11, 27, 0, 10).toISOString(), total: 50 })
const yest = o('n', { created_at: new Date(2026, 11, 26, 23, 59).toISOString(), total: 999 })
const canc = o('p', { created_at: new Date(2026, 11, 27, 10).toISOString(), total: 777, status: 'cancelado' })
assert.equal(salesOn([late, early, yest, canc], new Date(2026, 11, 27, 23, 45)), 550)
assert.equal(localDayKey(new Date(2026, 11, 27, 23, 30)), '2026-12-27')

// Mes vs mes anterior con recorte (31 dic vs nov de 30 días)
const m = (d, mo, total, status = 'pagado') => o(`x${d}-${mo}`, { created_at: new Date(2026, mo, d, 9).toISOString(), total, status })
const ms = monthStats([m(1, 11, 100), m(27, 11, 300), m(28, 11, 9999), m(5, 10, 100), m(27, 10, 100), m(30, 10, 5000), m(2, 11, 40, 'pendientedepago'), m(3, 11, 1, 'cancelado')], now)
assert.equal(ms.revenue, 400)
assert.equal(ms.count, 3)         // pagado, pagado, pendiente; sin cancelado ni el día 28 (futuro)
assert.equal(ms.ticket, 200)
assert.equal(ms.prevRevenue, 200) // hasta el día 27 de noviembre
assert.equal(ms.prevTicket, 100)
// 31 dic vs noviembre de 30 días: recorta a fin de noviembre
const ms31 = monthStats([m(30, 10, 5000), m(31, 11, 10)], new Date(2026, 11, 31, 12))
assert.equal(ms31.prevRevenue, 5000)
assert.equal(ms31.revenue, 10)

// Rango + buckets
const rs = rangeStats([m(27, 11, 300), m(21, 11, 100), m(20, 11, 10)], 7, now)
assert.equal(rs.revenue, 400)     // 21..27 dic; el 20 queda en el periodo previo
assert.equal(rs.prevRevenue, 10)
const b = dailyBuckets([m(27, 11, 300)], 7, now)
assert.equal(b.length, 7)
assert.equal(b[6].key, '2026-12-27')
assert.equal(b[6].value, 300)

// Más vendidos: sin cancelados, orden por unidades, foto con fallback
const items = (...x) => x
const products = [{ id: 'p1', name: 'Tenis Azul', images: ['https://cdn.x/a.jpg'] }, { id: 'p2', name: 'Bota', images: ['http://insecure/b.jpg'] }]
const sold = [
  o('s1', { cart_items: items({ name: 'Tenis Azul', productId: 'p1', qty: 2, price: 500 }, { name: 'Gorra', qty: 1, price: 100, image: 'https://cdn.x/g.jpg' }) }),
  o('s2', { cart_items: JSON.stringify(items({ name: 'Tenis Azul', productId: 'p1', qty: 1, price: 500 }, { name: 'Bota', qty: 5, price: 10 })) }),
  o('s3', { status: 'cancelado', cart_items: items({ name: 'Bota', qty: 50, price: 10 }) }),
]
const top = topProducts(sold, products, 30, now)
assert.deepEqual(top.map(t => [t.name, t.units, t.revenue]), [['Bota', 5, 50], ['Tenis Azul', 3, 1500], ['Gorra', 1, 100]])
assert.equal(top[0].image, null)                       // http:// no se acepta
assert.equal(top[1].image, 'https://cdn.x/a.jpg')      // por id en products
assert.equal(top[2].image, 'https://cdn.x/g.jpg')      // del cart_item
assert.equal(topProducts(sold, products, 30, now, 1).length, 1)
assert.equal(productImage({ name: 'tenis azul' }, products), 'https://cdn.x/a.jpg') // por nombre
assert.equal(productImage({ name: 'Nada' }, products), null)
assert.equal(safeImageUrl('javascript:alert(1)'), null)
assert.equal(shortRef('123e4567-e89b-12d3'), 'GL-123E4567')
console.log('test-dashboard ok')

// node scripts/test-funnel.mjs
import assert from 'node:assert/strict'
import { funnelRows } from '../src/utils/funnel.js'

const raw = [
  { step: 'cart_view', delivery: null, sessions: 100 },
  { step: 'checkout_step1', delivery: null, sessions: 40 },
  { step: 'checkout_step2', delivery: 'envio', sessions: 22 },
  { step: 'checkout_step2', delivery: 'recoger', sessions: 8 },
  { step: 'checkout_step3', delivery: 'envio', sessions: 20 },
  { step: 'order_sent', delivery: 'envio', sessions: 12 },
  { step: 'order_sent', delivery: 'recoger', sessions: 6 },
]
const f = funnelRows(raw)
assert.deepEqual(f.rows.map((r) => r.label), ['Con bolsa', 'Empezaron checkout', 'Llegaron a cómo recibir', 'Llegaron a dirección (envío)', 'Enviaron pedido'])
assert.equal(f.rows[2].sessions, 30)
assert.equal(f.step3Base, 22)
assert.equal(f.rows[4].sessions, 18)
assert.equal(f.rows[4].pctOfCart, 18)
assert.equal(f.abandoned, 82)
// bigint llega como string; sin datos no truena
assert.equal(funnelRows([{ step: 'cart_view', delivery: null, sessions: '5' }]).abandoned, 5)
assert.deepEqual(funnelRows([]).rows.map((r) => r.sessions), [0, 0, 0, 0, 0])
assert.equal(funnelRows([]).rows[0].pctOfCart, 0)

// sin cart_view y pedidos > bolsas: porcentaje topado en 100 y abandonadas >= 0
const odd = funnelRows([{ step: 'order_sent', delivery: 'envio', sessions: 7 }])
assert.equal(odd.rows[0].sessions, 0)
assert.ok(odd.rows.every((r) => r.pctOfCart <= 100) && odd.abandoned >= 0)
const over = funnelRows([{ step: 'cart_view', delivery: null, sessions: 4 }, { step: 'order_sent', delivery: 'envio', sessions: 9 }])
assert.equal(over.rows[4].pctOfCart, 100)
assert.equal(over.abandoned, 0)

console.log('ok — funnel')

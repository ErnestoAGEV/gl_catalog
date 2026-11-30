// node scripts/test-place-order.mjs — lógica pura de la Edge Function place-order
import assert from 'node:assert/strict'
import { ORDER_KEYS, pickOrder, validToken, turnstileOk, rpcError } from '../supabase/functions/_shared/order.js'

assert.equal(ORDER_KEYS.length, 12)

// pickOrder: whitelist de llaves y rechazo de lo que no es objeto
assert.equal(pickOrder(null), null)
assert.equal(pickOrder('x'), null)
assert.equal(pickOrder([1]), null)
assert.equal(pickOrder(undefined), null)
assert.deepEqual(pickOrder({ p_customer_name: 'Ana', p_items: [], is_admin: true, status: 'pagado' }), { p_customer_name: 'Ana', p_items: [] })
assert.deepEqual(pickOrder({}), {})

// validToken
assert.ok(validToken('abc'))
for (const t of ['', undefined, null, 5, {}, 'x'.repeat(2049)]) assert.ok(!validToken(t))

// turnstileOk: éxito Y hostname propio
assert.ok(turnstileOk({ success: true, hostname: 'glboutique.com.mx' }))
assert.ok(turnstileOk({ success: true, hostname: 'www.glboutique.com.mx' }))
assert.ok(!turnstileOk({ success: true, hostname: 'evil.com' }))
assert.ok(!turnstileOk({ success: false, hostname: 'glboutique.com.mx' }))
assert.ok(!turnstileOk({ success: 'true', hostname: 'glboutique.com.mx' }))
assert.ok(!turnstileOk(null))

// rpcError conserva message/details/hint
assert.deepEqual(rpcError({ message: 'm', details: '1', hint: 'whatsapp', code: 'P0001' }), { error: { message: 'm', details: '1', hint: 'whatsapp' } })
assert.deepEqual(rpcError({ message: 'm' }), { error: { message: 'm', details: null, hint: null } })

console.log('ok')

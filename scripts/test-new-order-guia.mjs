import assert from 'node:assert/strict'
import { quoteDraft, afterSavePath } from '../src/pages/admin/newOrderParts.js'

const place = { zip: '28000', state: 'COL', stateName: 'Colima', city: 'Colima' }
assert.equal(quoteDraft(place).guia, undefined)
assert.equal(quoteDraft(place, true).guia, true)
assert.deepEqual(quoteDraft(place).address, place)
assert.equal(quoteDraft(place).deliveryMethod, 'Envío a domicilio')

assert.equal(afterSavePath({ id: 'abc-1' }, true), '/admin/orders?pedido=abc-1')
assert.equal(afterSavePath({ id: 'abc-1' }, false), '/admin/orders')
assert.equal(afterSavePath({}, true), '/admin/orders')
assert.equal(afterSavePath(undefined, true), '/admin/orders')
assert.equal(afterSavePath({ id: 'a&b' }, true), '/admin/orders?pedido=a%26b')
console.log('ok test-new-order-guia')

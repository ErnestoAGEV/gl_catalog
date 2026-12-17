// node scripts/test-checkout-steps.mjs
import assert from 'node:assert/strict'
import { stepsFor, missingFields, missingSummary, clampStep, readDraft, writeDraft, clearDraft } from '../src/pages/checkout/checkoutSteps.js'

assert.deepEqual(stepsFor('recoger'), [1, 2])
assert.deepEqual(stepsFor('envio'), [1, 2, 3])
assert.deepEqual(missingFields(1, { name: 'Ed', whatsapp: '' }).map(m => m.field), ['name', 'whatsapp'])
assert.equal(missingFields(1, { name: 'Ed', whatsapp: '' })[1].message, 'Ingresa tu número de WhatsApp.')
assert.equal(missingSummary([{ label: 'WhatsApp' }, { label: 'calle' }, { label: 'número' }]), 'Falta: WhatsApp, calle y número')
assert.equal(missingSummary([{ label: 'WhatsApp' }]), 'Falta: WhatsApp')
assert.equal(missingSummary([]), '')

const ok12 = { name: 'Eduardo', whatsapp: '3121234567', payment: 'Transferencia', delivery: 'recoger' }
assert.deepEqual(missingFields(2, { ...ok12, payment: '' }).map(m => m.field), ['payment'])
assert.equal(clampStep(3, ok12), 2) // recoger no tiene paso 3
assert.equal(clampStep(3, { ...ok12, whatsapp: '' }), 1) // adelante no salta validación
assert.equal(clampStep(2, { ...ok12, delivery: 'envio' }), 2)
assert.equal(clampStep(0, ok12), 1)
assert.equal(clampStep(2, { ...ok12, whatsapp: '' }), 1)

const addr = { delivery: 'envio', email: 'a@b.co', street: 'X', numExt: '1', neighborhood: 'C', city: 'Colima', zipCode: '28000', state: 'Colima' }
assert.deepEqual(missingFields(3, { ...addr, email: '' }).map(m => m.field), ['email']) // correo obligatorio con envío
assert.deepEqual(missingFields(3, addr), [])
assert.deepEqual(missingFields(3, { ...addr, delivery: 'recoger', street: '' }), []) // recoger no pide dirección
assert.deepEqual(missingFields(3, { ...addr, zipCode: '12' }).map(m => m.field), ['zipCode'])
assert.deepEqual(missingFields(3, { ...addr, state: 'otro', stateOther: '' }).map(m => m.field), ['stateOther'])
assert.deepEqual(missingFields(3, { ...addr, state: '' }).map(m => m.field), ['state'])

// borrador: solo campos del formulario
const mem = {}
const st = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = v }, removeItem: k => { delete mem[k] } }
assert.equal(readDraft(st), null)
writeDraft(st, { name: 'Ed', whatsapp: '1', token: 'SECRETO', coupon: 'X' })
assert.deepEqual(readDraft(st), { name: 'Ed', whatsapp: '1' })
clearDraft(st)
assert.equal(readDraft(st), null)
const broken = { getItem() { throw new Error('x') }, setItem() { throw new Error('x') }, removeItem() { throw new Error('x') } }
assert.equal(readDraft(broken), null)
writeDraft(broken, { name: 'a' }); clearDraft(broken)
mem.gl_checkout_draft = '{no json'
assert.equal(readDraft(st), null)

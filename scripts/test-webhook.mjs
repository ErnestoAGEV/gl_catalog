// Firma y payload del webhook de rastreo de Envia (lógica pura de _shared/webhook.js).
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { verifySignature, parseTrackingEvent, normStatus, isDelivered, trackColumns } from '../supabase/functions/_shared/webhook.js'

const SECRET = 'a'.repeat(32) + 'b1'.repeat(16)                    // 64 hex, tal cual (sin decodificar)
const NOW = 1_800_000_000_000
const ts = String(NOW), event = 'tracking', raw = '{"data":{"trackingNumber":"T1","status":"Delivered"}}'
const sign = (secret, t, e, body) => 'v1=' + createHmac('sha256', secret).update(`${t}.${e}.${body}`).digest('hex')
const good = sign(SECRET, ts, event, raw)

assert.equal(await verifySignature(SECRET, ts, event, raw, good, NOW), true)
assert.equal(await verifySignature(SECRET, ts, event, raw, good.toUpperCase().replace('V1=', 'v1='), NOW), true)  // hex en mayúsculas
assert.equal(await verifySignature(SECRET, ts, event, raw + ' ', good, NOW), false)                     // cuerpo alterado
assert.equal(await verifySignature(SECRET, ts, 'otro', raw, good, NOW), false)                          // evento alterado
assert.equal(await verifySignature(SECRET, ts, event, raw, sign('x'.repeat(64), ts, event, raw), NOW), false)  // otra llave
assert.equal(await verifySignature(SECRET, ts, event, raw, 'v1=' + '0'.repeat(64), NOW), false)         // firma distinta
assert.equal(await verifySignature(SECRET, ts, event, raw, good.slice(0, -2), NOW), false)              // truncada
assert.equal(await verifySignature(SECRET, ts, event, raw, good.slice(3), NOW), false)                  // sin v1=
assert.equal(await verifySignature(SECRET, ts, event, raw, 'v2=' + good.slice(3), NOW), false)
assert.equal(await verifySignature(SECRET, ts, event, raw, good + 'zz', NOW), false)
assert.equal(await verifySignature(SECRET, ts, event, raw, null, NOW), false)
// reloj: ±10 min
const old = String(NOW - 600_001), future = String(NOW + 600_001), edge = String(NOW - 600_000)
assert.equal(await verifySignature(SECRET, old, event, raw, sign(SECRET, old, event, raw), NOW), false)
assert.equal(await verifySignature(SECRET, future, event, raw, sign(SECRET, future, event, raw), NOW), false)
assert.equal(await verifySignature(SECRET, edge, event, raw, sign(SECRET, edge, event, raw), NOW), true)
// timestamp mal formado (aunque la firma cuadre)
for (const t of ['abc', '1800000000', '18000000000000', '', null]) assert.equal(await verifySignature(SECRET, t, event, raw, sign(SECRET, t, event, raw), NOW), false)
// evento vacío/largo, secreto vacío
assert.equal(await verifySignature(SECRET, ts, '', raw, sign(SECRET, ts, '', raw), NOW), false)
assert.equal(await verifySignature(SECRET, ts, 'e'.repeat(101), raw, sign(SECRET, ts, 'e'.repeat(101), raw), NOW), false)
for (const s of ['', undefined, null]) assert.equal(await verifySignature(s, ts, event, raw, sign('', ts, event, raw), NOW), false)

// payload: envuelto / sin envolver / campos faltantes
assert.deepEqual(parseTrackingEvent({ data: { trackingNumber: 'T1', status: 'Delivered' } }), { tracking: 'T1', status: 'Delivered' })
assert.deepEqual(parseTrackingEvent({ tracking_number: ' T2 ', status: 'Shipped' }), { tracking: 'T2', status: 'Shipped' })
assert.deepEqual(parseTrackingEvent({ trackingNumber: 'T3', status: 'x'.repeat(60) }), { tracking: 'T3', status: 'x'.repeat(40) })
for (const j of [null, 'x', [], {}, { data: {} }, { data: { trackingNumber: 'T' } }, { data: { status: 'S' } }, { trackingNumber: 5, status: 'S' }, { trackingNumber: '', status: 'S' }, { trackingNumber: 'T'.repeat(61), status: 'S' }, { trackingNumber: 'T', status: ' ' }]) assert.equal(parseTrackingEvent(j), null)

assert.equal(normStatus(' Shipped '), 'Shipped'); assert.equal(normStatus(5), null)
assert.equal(isDelivered('delivered'), true); assert.equal(isDelivered('Undelivered'), false); assert.equal(isDelivered(null), false)
assert.deepEqual(trackColumns('Shipped', 'T'), { label_track_status: 'Shipped', label_track_at: 'T' })
assert.deepEqual(trackColumns('DELIVERED', 'T'), { label_track_status: 'DELIVERED', label_track_at: 'T', label_delivered_at: 'T' })
console.log('test-webhook ok')

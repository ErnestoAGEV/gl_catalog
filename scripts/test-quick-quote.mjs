import assert from 'node:assert/strict'
import { quickQuoteHtml } from '../src/pages/admin/quickQuoteView.js'

const XSS = '<script>alert(1)</script>'
const opt = { carrier: 'dhl', service: XSS, price: 135, days: 3 }
const r = {
  place: { city: XSS, stateName: XSS }, local: false, package: { kind: 'box', grams: 900 },
  standard: opt, express: { carrier: 'fedex', service: 'Día siguiente', price: 240, days: 1 },
  options: [{ carrier: 'dhl', service: XSS, cost: 131.5, days: 3 }], freeShippingMin: 1499,
}
const html = quickQuoteHtml(r)
assert.ok(!html.includes('<script>'), 'escapa city/service')
assert.match(html, /&lt;script&gt;/)
assert.match(html, /Caja 900 g/)
assert.match(html, /Express/)
assert.match(html, /\$135/)
assert.match(html, /\$131\.50/)
assert.match(html, /1,?499/)
assert.match(html, /peso por categoría/)

// error
const e = quickQuoteHtml({ error: 'No encontramos ese código postal.' })
assert.match(e, /text-bad/); assert.match(e, /No encontramos/)
assert.ok(!quickQuoteHtml({ error: XSS }).includes('<script>'))

// local, sin place
const l = quickQuoteHtml({ place: null, local: true, standard: { carrier: 'local', service: 'Entrega local', price: 50, days: 1 }, express: null, options: [], freeShippingMin: 1499 })
assert.match(l, /Entrega local/); assert.match(l, /\$50/); assert.ok(!/Express/.test(l)); assert.ok(!/undefined|null/.test(l)); assert.ok(!/peso por categoría/.test(l))

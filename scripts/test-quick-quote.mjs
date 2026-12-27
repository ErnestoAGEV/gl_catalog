import assert from 'node:assert/strict'
import { quickQuoteHtml, quoteWhatsappText } from '../src/pages/admin/quickQuoteView.js'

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

// ── Monto de la compra: lo que paga el cliente ──
const std = { carrier: 'dhl', service: 'Terrestre', price: 150, days: 5 }
const exp = { carrier: 'fedex', service: 'Día siguiente', price: 230, days: 2 }
const base = { place: { city: 'Colima', stateName: 'Colima' }, local: false, package: { kind: 'box', grams: 900 }, standard: std, express: exp, options: [], freeShippingMin: 1499 }
const free = quickQuoteHtml(base, { paid: 2000 })
assert.match(free, /El cliente paga/); assert.match(free, /Gratis/); assert.match(free, /\$80/)        // express: 230 - 150
const short = quickQuoteHtml(base, { paid: 1000 })
assert.match(short, /\$150/); assert.match(short, /\$230/); assert.match(short, /faltan \$499 para envío gratis/)
assert.ok(!/El cliente paga/.test(quickQuoteHtml(base)))
assert.ok(!/El cliente paga/.test(quickQuoteHtml({ error: 'x' }, { paid: 5 })))
assert.match(quickQuoteHtml({ ...base, express: null }, { paid: 2000 }), /Gratis/)

// ── Texto para WhatsApp ──
const wa = (r, o) => quoteWhatsappText(r, { zip: '28000', ...o })
assert.equal(wa(base), 'Envío a Colima, Colima (CP 28000):\n• Estándar: $150 (5 días)\n• Express: $230 (2 días)\nCompras desde $1,499: Estándar gratis.')
assert.equal(wa(base, { paid: 2000 }), 'Envío a Colima, Colima (CP 28000):\n• Estándar: gratis (5 días)\n• Express: $80 (2 días)')
assert.equal(wa(base, { paid: 100 }), 'Envío a Colima, Colima (CP 28000):\n• Estándar: $150 (5 días)\n• Express: $230 (2 días)')
assert.equal(wa({ ...base, express: null, freeShippingMin: 0 }), 'Envío a Colima, Colima (CP 28000):\n• Estándar: $150 (5 días)')
const loc = { place: null, local: true, standard: { carrier: 'local', service: 'Entrega local', price: 60, days: 1 }, express: null, freeShippingMin: 1499 }
assert.equal(wa(loc), 'Envío al CP 28000:\n• Entrega local: $60\nCompras desde $1,499: Estándar gratis.')
assert.match(wa(loc, { paid: 2000 }), /• Entrega local: gratis/)
assert.equal(wa({ ...base, days: 0, standard: { ...std, days: 1 } }).split('\n')[1], '• Estándar: $150 (1 día)')
assert.ok(wa({ ...base, place: { city: '<b>', stateName: 'X' } }).includes('<b>'))   // texto plano: no escapa

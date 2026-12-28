// node scripts/test-checkout-success.mjs — validacion de los datos de "Pedido recibido".
import assert from 'node:assert/strict'
import { parseCheckoutSuccess as parse } from '../src/pages/checkout/checkoutSuccess.js'

assert.equal(parse('no json'), null)
assert.equal(parse('[]'), null)
assert.equal(parse(null), null)

const ok = parse(JSON.stringify({
  name: '  Ana <b>x</b> ', waUrl: 'https://wa.me/1', total: 1200.5, delivery: 'envio', payment: 'Transferencia',
  items: [
    { name: 'Vestido', size: 'M', color: 'Rojo', qty: 2, img: 'https://x/y.jpg' },
    { name: 'Malo', qty: 0 }, { name: 'Malo2', qty: 1.5 }, { name: '', qty: 1 }, 'x',
    { name: 'Img rara', qty: 1, img: 'javascript:alert(1)' },
  ],
}))
assert.equal(ok.name, 'Ana x')
assert.equal(ok.items.length, 2, 'descarta items invalidos')
assert.equal(ok.items[1].img, '', 'img no https/relativa se descarta')
assert.equal(ok.total, 1200.5)
assert.equal(ok.delivery, 'envio')

const bad = parse({ name: 5, total: -1, delivery: 'x', payment: 'x', items: 'x' })
assert.equal(bad.name, 'Cliente')
assert.equal(bad.total, null)
assert.equal(bad.delivery, 'recoger')
assert.equal(bad.payment, '')
assert.deepEqual(bad.items, [])
assert.equal(parse({ items: Array(50).fill({ name: 'a', qty: 1 }) }).items.length, 20)

// Imagenes: solo https o ruta propia; nada de //otro-sitio ni /\otro. WhatsApp solo https.
const img = (u) => parse({ items: [{ name: 'a', qty: 1, img: u }] }).items[0].img
assert.equal(img('/img/a.jpg'), '/img/a.jpg')
assert.equal(img('https://cdn.x/a.jpg'), 'https://cdn.x/a.jpg')
assert.equal(img('//evil.com/a.jpg'), '')
assert.equal(img('/\\evil.com'), '')
assert.equal(img('javascript:alert(1)'), '')
assert.equal(parse({ waUrl: 'javascript:alert(1)' }).waUrl, '')
assert.equal(parse({ waUrl: 'https://wa.me/52' }).waUrl, 'https://wa.me/52')

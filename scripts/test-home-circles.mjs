// node scripts/test-home-circles.mjs
import assert from 'node:assert/strict'
import { categoryCirclesHtml } from '../src/pages/home/homeSections.js'

const html = categoryCirclesHtml([{ name: 'Pantalones', image_url: null }, { name: 'Perfumes Dama', image_url: 'https://x/y.webp' }], () => null)
assert.ok(html.includes('href="/categoria/Pantalones"'))
assert.ok(html.includes('src="/img/cat-circle/pantalones.webp"'))
assert.ok(html.includes('src="https://x/y.webp"'))
assert.ok(html.includes('href="/categoria/Perfumes%20Dama"'))

// Sin foto propia ni local: respaldo del producto; sin nada, inicial.
const fb = categoryCirclesHtml([{ name: 'Gorras' }], () => 'https://x/gorra.jpg')
assert.ok(fb.includes('src="https://x/gorra.jpg"'))
const ini = categoryCirclesHtml([{ name: 'Gorras' }], () => null)
assert.ok(!ini.includes('<img') && ini.includes('bg-fog') && ini.includes('>G<'))

// Escapa nombres.
const xss = categoryCirclesHtml([{ name: '<b>x' }], () => null)
assert.ok(!xss.includes('<b>') && xss.includes('&lt;b&gt;'))
assert.ok(categoryCirclesHtml([{ name: 'Chamarras' }], () => null).includes('/img/cat-circle/chamarras.webp'))
console.log('test-home-circles OK')

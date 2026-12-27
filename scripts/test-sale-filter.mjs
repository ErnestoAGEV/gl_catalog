// Filtro "Ofertas": en oferta = precio actual menor al precio de antes.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { isOnSale } from '../src/utils/sale.js'

// catalogFilters importa el store (import.meta.env de Vite): se empaqueta con env vacio
const out = await build({
  entryPoints: ['src/pages/catalog/catalogFilters.js'], bundle: true, write: false, format: 'esm',
  define: { 'import.meta.env': '{}' }, logLevel: 'silent',
})
const mod = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'))
const { applyFilters } = mod
assert.equal(typeof mod.isOnSale, 'function')

assert.equal(isOnSale({ price: 400, originalPrice: 500 }), true)
assert.equal(isOnSale({ price: 500, originalPrice: 500 }), false)
assert.equal(isOnSale({ price: 600, originalPrice: 500 }), false)
assert.equal(isOnSale({ price: 400, originalPrice: null }), false)
assert.equal(isOnSale({ price: 400 }), false)
assert.equal(isOnSale({ price: 400, originalPrice: '500' }), true)

const ps = [
  { id: 1, type: 'Camisas', price: 400, originalPrice: 500 },
  { id: 2, type: 'Camisas', price: 300, originalPrice: null },
  { id: 3, type: 'Polos', price: 200, originalPrice: 250 },
]
const none = { type: '', size: '', color: '', minPrice: null, maxPrice: null, sort: 'price-asc' }
assert.deepEqual(applyFilters(ps, { ...none, ofertas: true }).map(p => p.id), [3, 1])
assert.equal(applyFilters(ps, none).length, 3)
assert.equal(applyFilters(ps, { ...none, ofertas: false }).length, 3)
assert.deepEqual(applyFilters(ps, { ...none, ofertas: true, type: 'Camisas' }).map(p => p.id), [1])
assert.equal(applyFilters(ps, { ...none, ofertas: true, type: 'Pantalones' }).length, 0)
console.log('ok — sale filter')

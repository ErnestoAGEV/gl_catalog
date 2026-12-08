// Redireccion de urls de producto viejas (middleware.js).
import assert from 'node:assert/strict'
import { resolveProductRedirect as r } from '../middleware.js'

const paths = { a0cab0b2: '/producto/hugo-xy-a0cab0b2', '2afd4dab': '/producto/dolce-gabbana-light-blue-2afd4dab' }

// uuid completo -> slug actual
assert.equal(r('/producto/a0cab0b2-6e7a-4141-9927-e1ba15623851', '', paths), '/producto/hugo-xy-a0cab0b2')
// slug viejo con el mismo shortId -> slug nuevo
assert.equal(r('/producto/armaf-limoni-2afd4dab', '', paths), '/producto/dolce-gabbana-light-blue-2afd4dab')
// ruta actual -> sin redireccion
assert.equal(r('/producto/hugo-xy-a0cab0b2', '', paths), null)
// shortId desconocido -> sin redireccion
assert.equal(r('/producto/algo-ffffffff', '', paths), null)
// query string se conserva
assert.equal(r('/producto/armaf-limoni-2afd4dab', '?utm=wa', paths), '/producto/dolce-gabbana-light-blue-2afd4dab?utm=wa')
// mayusculas y slash final
assert.equal(r('/producto/ARMAF-LIMONI-2AFD4DAB', '', paths), '/producto/dolce-gabbana-light-blue-2afd4dab')
assert.equal(r('/producto/armaf-limoni-2afd4dab/', '', paths), '/producto/dolce-gabbana-light-blue-2afd4dab')
// ruta anidada -> sin redireccion
assert.equal(r('/producto/a/armaf-limoni-2afd4dab', '', paths), null)
// entrada maliciosa: nunca sale a otro host
assert.equal(r('/producto/%2F%2Fevil.com-xxxxxxxx', '', paths), null)
assert.equal(r('/producto/__proto__', '', paths), null)
assert.equal(r('/producto/x-y', '', { y: '//evil.com' }), null)
assert.equal(r('/producto/x-y', '', null), null)

// ── middleware completo, con fetch simulado (modulo nuevo por caso: el mapa se cachea) ──
const realFetch = globalThis.fetch
let n = 0
const run = async (stub) => {
  globalThis.fetch = stub
  const mod = await import(`../middleware.js?caso=${n++}`)
  return mod.default(new Request('https://www.glboutique.com.mx/producto/armaf-limoni-2afd4dab?a=1'))
}
try {
  assert.equal(await run(async () => { throw new Error('red') }), undefined)
  assert.equal(await run(async () => new Response('{}', { status: 500 })), undefined)
  const res = await run(async () => Response.json(paths))
  assert.equal(res.status, 308)
  assert.equal(res.headers.get('Location'), '/producto/dolce-gabbana-light-blue-2afd4dab?a=1')
  assert.equal(res.headers.get('Cache-Control'), 'no-store')
} finally {
  globalThis.fetch = realFetch
}

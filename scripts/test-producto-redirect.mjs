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
// entrada maliciosa: nunca sale a otro host
assert.equal(r('/producto/%2F%2Fevil.com-xxxxxxxx', '', paths), null)
assert.equal(r('/producto/__proto__', '', paths), null)
assert.equal(r('/producto/x-y', '', { y: '//evil.com' }), null)
assert.equal(r('/producto/x-y', '', null), null)

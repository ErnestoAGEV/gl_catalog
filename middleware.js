// Routing Middleware de Vercel: las urls de producto viejas (slug renombrado o
// uuid completo) responden 308 a la ruta actual en vez de caer en el shell de
// la SPA, que sirve noindex. El mapa shortId -> ruta lo emite scripts/prerender.mjs
// en dist/producto-paths.json, asi que cada rebuild lo deja al dia.

export const config = { matcher: '/producto/:path*' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Misma regla que findProductByPath (src/utils/productCopy.js): uuid completo o
// texto despues del ultimo guion.
export function resolveProductRedirect(pathname, search, paths) {
  const segment = pathname.slice('/producto/'.length).replace(/\/$/, '')
  if (segment.includes('/')) return null
  const shortId = (UUID.test(segment) ? segment.replace(/-/g, '').slice(0, 8) : segment.split('-').pop()).toLowerCase()
  const target = Object.hasOwn(paths || {}, shortId) ? paths[shortId] : null
  // Solo rutas internas de producto; nunca un host externo
  if (typeof target !== 'string' || !target.startsWith('/producto/') || target === pathname) return null
  return target + search
}

// Una sola descarga por instancia; si falla se reintenta en la siguiente peticion
let pathsPromise
const loadPaths = (url) =>
  (pathsPromise ??= fetch(new URL('/producto-paths.json', url), { signal: AbortSignal.timeout(1500) })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .catch((e) => {
      pathsPromise = undefined
      throw e
    }))

export default async function middleware(request) {
  const url = new URL(request.url)
  let location
  try {
    location = resolveProductRedirect(url.pathname, url.search, await loadPaths(url))
  } catch {
    return // sin mapa: la peticion sigue su camino normal
  }
  // no-store: si el producto se renombra antes de que termine el rebuild, un 308 cacheado quedaria al reves
  if (location) return new Response(null, { status: 308, headers: { Location: location, 'Cache-Control': 'no-store' } })
}

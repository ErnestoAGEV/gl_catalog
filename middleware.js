// Routing Middleware de Vercel: las urls de producto viejas (slug renombrado o
// uuid completo) responden 308 a la ruta actual en vez de caer en el shell de
// la SPA, que sirve noindex. El mapa shortId -> ruta lo emite scripts/prerender.mjs
// en dist/producto-paths.json, asi que cada rebuild lo deja al dia.

export const config = { matcher: '/producto/:path*' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Misma regla que findProductByPath (src/utils/productCopy.js): uuid completo o
// texto despues del ultimo guion.
export function resolveProductRedirect(pathname, search, paths) {
  const segment = pathname.slice('/producto/'.length)
  const shortId = UUID.test(segment) ? segment.replace(/-/g, '').slice(0, 8) : segment.split('-').pop()
  const target = Object.hasOwn(paths || {}, shortId) ? paths[shortId] : null
  // Solo rutas internas de producto; nunca un host externo
  if (typeof target !== 'string' || !target.startsWith('/producto/') || target === pathname) return null
  return target + search
}

export default async function middleware(request) {
  const url = new URL(request.url)
  try {
    const res = await fetch(new URL('/producto-paths.json', url))
    if (res.ok) {
      const location = resolveProductRedirect(url.pathname, url.search, await res.json())
      if (location) return new Response(null, { status: 308, headers: { Location: location } })
    }
  } catch {
    // sin mapa: la peticion sigue su camino normal
  }
  // Equivale a next() de @vercel/functions
  return new Response(null, { headers: { 'x-middleware-next': '1' } })
}

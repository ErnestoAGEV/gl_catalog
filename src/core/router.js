import { unlockScroll } from '../utils/dom.js'

const listeners = new Set()

// Scroll position memory: key = normalized path, value = scrollY
export const scrollPositions = new Map()

// En popstate location ya apunta a la ruta nueva: hace falta recordar de cual se sale
let lastRoute = null

function currentScrollY() {
  // lockScroll() fija el body y guarda la posicion en top: sin esto se guardaba 0
  if (document.body.style.position === 'fixed') return Math.abs(parseInt(document.body.style.top, 10)) || 0
  return window.scrollY || (document.scrollingElement ? document.scrollingElement.scrollTop : 0) || document.documentElement.scrollTop || document.body.scrollTop || 0
}

export function normalizePath(path) {
  if (!path) return '/'
  const withSlash = path.startsWith('/') ? path : `/${path}`
  return withSlash.length > 1 && withSlash.endsWith('/') ? withSlash.slice(0, -1) : withSlash
}

function getLegacyHashRoute() {
  const hash = window.location.hash || ''
  if (!hash.startsWith('#/')) return null
  const raw = hash.slice(1)
  const [pathPart, queryPart] = raw.split('?')
  const path = normalizePath(pathPart)
  return queryPart ? `${path}?${queryPart}` : path
}

/** Reset mobile pinch-to-zoom back to 1× without permanently disabling zoom */
function resetZoom() {
  const vp = document.querySelector('meta[name="viewport"]')
  if (!vp) return
  const original = vp.getAttribute('content') || ''
  // Temporarily force scale to 1
  vp.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0')
  // Restore original viewport on the next frame so the user can still zoom
  requestAnimationFrame(() => {
    vp.setAttribute('content', original)
  })
}

/** isPop: la navegación viene del botón atrás/adelante del navegador */
function notify(isPop = false) {
  // Always clear body scroll lock left by modals/overlays from the previous route
  unlockScroll(true)

  // Reset any pinch-to-zoom so the new page renders at 1×
  resetZoom()

  lastRoute = getRoute()
  for (const fn of listeners) fn(lastRoute, { isPop })
}

export function getRoute() {
  const path = normalizePath(window.location.pathname || '/')
  const query = window.location.search || ''
  return `${path}${query}`
}

export function navigate(path, { replace = false } = {}) {
  const url = new URL(path, window.location.origin)
  const next = `${normalizePath(url.pathname)}${url.search || ''}`
  const current = getRoute()
  if (next === current) return

  // Save current scroll position before leaving
  scrollPositions.set(current, currentScrollY())

  window.history[replace ? 'replaceState' : 'pushState'](null, '', next)
  notify()
}

export function onRouteChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function startRouter() {
  // Disable browser's automatic scroll restoration
  if ('scrollRestoration' in history) {
    history.scrollRestoration = 'manual'
  }

  const legacyRoute = getLegacyHashRoute()
  if (legacyRoute) {
    window.history.replaceState(null, '', legacyRoute)
  }

  // El catalogo reescribe su URL con replaceState (categoria, ?q=) sin pasar por
  // notify(): sin esto lastRoute queda viejo y Adelante vuelve a caer arriba
  const nativeReplace = history.replaceState.bind(history)
  history.replaceState = (...args) => {
    nativeReplace(...args)
    if (lastRoute !== null) lastRoute = getRoute()
  }

  const onPopState = (event) => {
    // Pasos del checkout en celular: misma ruta, solo cambia el paso (lo atiende checkout.js)
    if (event?.state?.coStep && getRoute() === lastRoute) {
      window.dispatchEvent(new CustomEvent('checkout-step', { detail: event.state.coStep }))
      return
    }
    // Sin esto Adelante caia arriba: solo navigate() guardaba la posicion
    if (lastRoute && lastRoute !== getRoute()) scrollPositions.set(lastRoute, currentScrollY())
    notify(true)
  }

  const onDocumentClick = (event) => {
    if (event.defaultPrevented) return
    if (event.button !== 0) return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return

    const anchor = event.target.closest('a[href]')
    if (!anchor) return
    if (anchor.target === '_blank' || anchor.hasAttribute('download')) return

    const href = anchor.getAttribute('href') || ''
    if (!href) return

    if (href.startsWith('#/')) {
      event.preventDefault()
      navigate(href.slice(1))
      return
    }

    if (href.startsWith('#')) return

    const targetUrl = new URL(href, window.location.origin)
    if (targetUrl.origin !== window.location.origin) return
    
    // Same page with hash — scroll to element ourselves
    if (targetUrl.hash && targetUrl.pathname === window.location.pathname && targetUrl.search === window.location.search) {
      event.preventDefault()
      const el = document.querySelector(targetUrl.hash)
      if (el) {
        // Update URL to show hash without reloading
        window.history.pushState(null, '', targetUrl.href)
        el.scrollIntoView({ behavior: 'smooth' })
      }
      return
    }

    event.preventDefault()
    if (targetUrl.hash) {
      // Block render's scroll-to-top while we navigate + scroll to hash
      window.__glScrollLockUntil = Date.now() + 3000
    }
    
    // Navigate using pathname + search.
    navigate(`${targetUrl.pathname}${targetUrl.search}`)
    
    if (targetUrl.hash) {
      // Update URL to show hash 
      window.history.replaceState(null, '', targetUrl.href)
      
      const hash = targetUrl.hash
      let attempts = 0
      const doScroll = () => {
        const el = document.querySelector(hash)
        if (el && el.offsetParent !== null) {
          el.scrollIntoView({ behavior: 'smooth' })
        } else if (attempts < 20) {
          attempts++
          setTimeout(doScroll, 100)
        }
      }
      setTimeout(doScroll, 50)
    }
  }

  window.addEventListener('popstate', onPopState)
  document.addEventListener('click', onDocumentClick)
  notify()

  return () => {
    window.removeEventListener('popstate', onPopState)
    document.removeEventListener('click', onDocumentClick)
  }
}



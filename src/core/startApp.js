import { getRoute, onRouteChange, startRouter, navigate, scrollPositions } from './router.js'
import { bindHeaderSearch } from '../components/headerSearch.js'
import { closeMiniCart } from '../components/miniCart.js'
import { marqueeHtml, footerBrandsHtml, setNavBadge } from '../components/layout.js'
import { getState, isAdminAuthed, loadProducts, loadTopViewed, loadPromotions, loadCategories, loadSizeGuides, loadSiteContent, subscribe, toggleTheme, getTheme, setSearchQuery, initAdminSession, getAdminOrders } from '../store/index.js'
import { renderRoute, preloadRoute, prefetchPublicPages } from './views.js'
import { mountPromoBar } from '../components/promoBar.js'
import { showToast } from '../utils/toast.js'
import { supabase } from './supabase.js'
import { formatMoney } from '../utils/format.js'
import { applySeo } from './seo.js'
import { addNotification, getNotifications, getUnreadCount, markAllRead, subscribeNotifications } from '../utils/notifications.js'
import { withTimeout, toCleanup } from '../utils/async.js'
import { unlockScroll } from '../utils/dom.js'
import { escapeHtml } from '../utils/sanitize.js'
import { rollNumber } from '../utils/motion.js'

function playOrderAlertSound() {
  if (typeof window === 'undefined') return

  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) return

  try {
    const ctx = new AudioCtx()
    const now = ctx.currentTime

    const beep = (startAt, frequency, duration, gainValue) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(frequency, startAt)
      gain.gain.setValueAtTime(0.0001, startAt)
      gain.gain.exponentialRampToValueAtTime(gainValue, startAt + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(startAt)
      osc.stop(startAt + duration)
    }

    beep(now, 880, 0.16, 0.1)
    beep(now + 0.2, 1046.5, 0.2, 0.08)

    window.setTimeout(() => {
      ctx.close().catch(() => {})
    }, 800)
  } catch (_err) {
    // Silent fail: browser policies may block audio until user interaction.
  }
}

function notifyIncomingOrder(order) {
  const customer = order?.customer_name || 'Cliente'
  const total = Number(order?.total || 0)

  addNotification({
    type: 'order',
    title: 'Nuevo pedido',
    body: `${customer} — ${formatMoney(total)}`,
    orderId: order?.id,
  })

  playOrderAlertSound()
  showToast(`Nuevo pedido de ${customer} (${formatMoney(total)})`, 'success', 6000)

  if (typeof window === 'undefined' || typeof Notification === 'undefined') return
  if (Notification.permission !== 'granted') return

  try {
    const notification = new Notification('Nuevo pedido recibido', {
      body: `${customer} - ${formatMoney(total)}`,
    })
    notification.onclick = () => window.focus()
  } catch (_err) {
    // Ignore browser notification errors.
  }
}

export async function startApp(mountEl) {
  // Restore admin session BEFORE first render only on /admin routes (route guards).
  // On public routes, run it in background so it never blocks the first paint.
  const sessionPromise = initAdminSession()
  sessionPromise.catch(() => {})
  if (window.location.pathname.startsWith('/admin')) {
    // supabase.auth.getSession() coordina el refresco de token entre pestañas
    // con navigator.locks: si otra pestaña tiene el lock, no resuelve nunca y
    // la app no llegaba a arrancar (pantalla en negro). Arrancamos igual; el
    // onAuthStateChange de initAdminSession repinta cuando la sesión llegue.
    await withTimeout(sessionPromise, 8000, 'La restauración de sesión').catch((err) => {
      console.warn('Sesión admin no restaurada a tiempo:', err?.message || err)
    })
  }

  // Listen for Supabase errors dispatched by store.js — show elegant toast instead of alert()
  window.addEventListener('gl:error', (e) => {
    const msg = e.detail?.message || 'Ocurrió un error inesperado.'
    showToast(msg, 'error')
  })

  loadProducts()
  loadTopViewed()
  loadPromotions()
  mountPromoBar({ getState, subscribe, navigate })
  loadCategories()
  loadSizeGuides()
  loadSiteContent()

  // Apply initial theme
  const applyTheme = () => {
    const theme = getTheme()
    document.documentElement.classList.toggle('dark', theme === 'dark')
    document.body.classList.toggle('bg-black', theme === 'dark')
    document.body.classList.toggle('bg-white', theme === 'light')
  }
  applyTheme()

  let stopAdminOrderNotifier = null
  const cachedViews = new Map() // { el, cleanup, seoConfig }
  let currentNonCachedView = null

  const startAdminOrderNotifier = () => {
    if (stopAdminOrderNotifier) return

    let stopped = false
    let pollingTimer = null
    let checking = false
    let channel = null
    const knownOrderIds = new Set()
    const notifiedOrderIds = new Set()
    const asKey = (value) => (value === null || value === undefined ? '' : String(value))

    window.__glGlobalOrderNotifierActive = true

    const notifyOnce = (order) => {
      const key = asKey(order?.id)
      if (!key || notifiedOrderIds.has(key)) return
      notifiedOrderIds.add(key)
      if (order?.channel === 'whatsapp') return // lo capturo el propio admin
      notifyIncomingOrder(order)
    }

    const bootstrap = async () => {
      const orders = await getAdminOrders()
      // El badge conserva su último valor a propósito: getAdminOrders devuelve [] también en errores.
      if (stopped || !orders.length) return
      setNavBadge(orders)
      orders.forEach(order => {
        const key = asKey(order?.id)
        if (key) knownOrderIds.add(key)
      })
    }

    const checkForNewOrders = async () => {
      if (stopped || checking) return
      checking = true
      try {
        const orders = await getAdminOrders()
        // Igual que arriba: [] puede ser un error, no "cero pedidos"; no se toca el badge.
        if (stopped || !orders.length) return
        setNavBadge(orders)

        const unseen = orders.filter(order => !knownOrderIds.has(asKey(order?.id)))
        if (!unseen.length) return

        unseen
          .slice()
          .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
          .forEach(order => {
            const key = asKey(order?.id)
            if (!key) return
            knownOrderIds.add(key)
            notifyOnce(order)
          })
      } catch (_err) {
        // Silent fallback: next polling cycle retries automatically.
      } finally {
        checking = false
      }
    }

    ;(async () => {
      await bootstrap().catch(() => {})
      if (stopped) return

      if (typeof window !== 'undefined' && typeof Notification !== 'undefined' && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {})
      }

      pollingTimer = window.setInterval(() => {
        checkForNewOrders().catch(() => {})
      }, 5000)

      if (supabase) {
        try {
          channel = supabase
            .channel(`global-admin-orders-${Date.now()}`)
            .on('postgres_changes', {
              event: 'INSERT',
              schema: 'public',
              table: 'orders',
            }, async (payload) => {
              if (stopped || !payload) return
              const incoming = payload?.new
              const key = asKey(incoming?.id)
              if (!key || knownOrderIds.has(key)) return
              knownOrderIds.add(key)
              notifyOnce(incoming)
            })
            .subscribe()
        } catch (_err) {
          // Polling keeps notifier alive if realtime cannot subscribe.
        }
      }
    })()

    stopAdminOrderNotifier = () => {
      stopped = true
      window.__glGlobalOrderNotifierActive = false
      if (pollingTimer) {
        window.clearInterval(pollingTimer)
        pollingTimer = null
      }
      if (channel) {
        supabase?.removeChannel(channel)
        channel = null
      }
      stopAdminOrderNotifier = null
    }
  }

  const syncAdminOrderNotifier = (path, authed) => {
    const inAdminArea = authed && path.startsWith('/admin') && path !== '/admin/login'
    if (inAdminArea) {
      startAdminOrderNotifier()
      return
    }

    if (stopAdminOrderNotifier) {
      stopAdminOrderNotifier()
    }
  }

  let renderPromise = Promise.resolve()

  /**
   * Transición nativa entre páginas (View Transitions API). Solo en el lado
   * público y solo en navegación hacia adelante: los re-render internos
   * (forceRebuild) parpadearían, y al volver atrás restauramos el scroll con
   * timers que pelearían con la animación. Donde no exista la API, se renderiza
   * igual, sin animar.
   */
  /**
   * El nombre de transición debe ser único en el documento: si la card y la
   * ficha lo llevan a la vez, el navegador cancela la transición entera.
   */
  const clearHeroName = () => {
    document.querySelectorAll('[data-vt-hero]').forEach(el => {
      el.style.viewTransitionName = ''
      el.removeAttribute('data-vt-hero')
    })
  }

  // Al pulsar una card de producto, su foto se marca para que "vuele" hasta la
  // imagen grande de la ficha. En captura para correr antes que el router.
  document.addEventListener('click', (event) => {
    const anchor = event.target.closest?.('a[href^="/producto/"]')
    if (!anchor) return
    const img = anchor.querySelector('img')
    if (!img) return
    clearHeroName()
    img.style.viewTransitionName = 'gl-product-hero'
    img.dataset.vtHero = '1'
  }, true)

  // Sin un listener de touchstart, Safari de iOS ignora :active y la tarjeta no
  // se "presiona" al tocarla (style.css, .pcard:active).
  document.addEventListener('touchstart', () => {}, { passive: true })

  let firstRender = true

  const withTransition = async (path, options, run) => {
    const wasFirst = firstRender
    firstRender = false
    if (
      wasFirst ||
      options.forceRebuild ||
      options.isPop ||
      path.startsWith('/admin') ||
      !document.startViewTransition ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      await run()
      clearHeroName()
      return
    }
    const transition = document.startViewTransition(run)
    // Limpiar solo cuando la animación acabó: antes, el nuevo fotograma
    // todavía no se ha capturado.
    transition.finished.catch(() => {}).then(clearHeroName)
    await transition.updateCallbackDone
  }

  const render = async (path, options = {}) => {
    // La página se descarga ANTES de tomar turno: con red lenta un import colgado no bloquea
    // volver a una vista ya cacheada (atrás, logo). Si mientras tanto se navegó a otra ruta, este render sobra.
    let preloadError = null
    await preloadRoute(path).catch(err => { preloadError = err })
    if (!options.forceRebuild && getRoute() !== path) return

    const currentPromise = renderPromise
    let resolveNext
    renderPromise = new Promise(r => { resolveNext = r })
    await currentPromise

    try {
      if (preloadError) throw preloadError
      await withTransition(path, options, () => _render(path, options))
      try { sessionStorage.removeItem('gl_stale_chunk_reload') } catch { /* Safari puede bloquear storage */ }
    } catch (err) {
      console.error('Render failed:', err)
      renderFatal(err)
    } finally {
      resolveNext()
    }
  }

  // Un chunk que ya no existe (deploy nuevo con el index.html viejo en caché)
  // rompe el import dinámico. Recargar una vez lo resuelve; el flag evita el bucle.
  const renderFatal = (err) => {
    const msg = String(err?.message || err).slice(0, 300)
    const isStaleChunk = /dynamically imported module|Importing a module script failed|Failed to fetch/i.test(msg)
    let alreadyReloaded = true
    try {
      alreadyReloaded = Boolean(sessionStorage.getItem('gl_stale_chunk_reload'))
      if (isStaleChunk && !alreadyReloaded) sessionStorage.setItem('gl_stale_chunk_reload', '1')
    } catch { /* Safari puede bloquear storage: sin flag, no recargamos */ }
    // Sin conexión no es un chunk viejo: recargar solo llevaría a la pantalla offline del navegador
    if (isStaleChunk && !alreadyReloaded && navigator.onLine !== false) {
      window.location.reload()
      return
    }
    document.getElementById('prerender-shell')?.remove()
    mountEl.innerHTML = `
      <div class="min-h-dvh flex flex-col items-center justify-center text-center px-6 bg-paper text-ink">
        <span class="font-mono text-[11px] tracking-[0.28em] uppercase text-ink/55 mb-4">Algo salió mal</span>
        <h1 class="font-display font-extrabold text-[clamp(28px,5vw,48px)] leading-[0.95] tracking-[-0.035em] mb-6">No pudimos cargar<br/>esta página.</h1>
        <button type="button" data-reload class="inline-flex items-center gap-2 bg-ink text-paper px-7 h-[52px] rounded-full text-[13px] font-semibold hover:bg-brand transition-colors">
          Reintentar
        </button>
        <p class="mt-8 font-mono text-[10px] text-ink/40 max-w-[60ch] break-words">${escapeHtml(String(msg))}</p>
      </div>
    `
  }

  const _render = async (path, options = {}) => {
    const { forceRebuild = false } = options

    // Clear scroll lock on real navigation (not in-page re-renders)
    if (!forceRebuild) {
      window.__glScrollLockUntil = 0
      // Pages that should always start at top on fresh navigation
      if (path === '/cart' || path === '/checkout' || path === '/checkout/success') {
        scrollPositions.delete(path)
      }
    }

    // ── Always reset body scroll lock on navigation ──
    unlockScroll(true)

    // Remove orphaned overlays that live outside #app and could block
    // interaction on the new page.
    document.getElementById('fs-viewer')?.remove()          // fullscreen image viewer
    document.getElementById('order-details-modal')?.remove() // admin order detail modal
    document.getElementById('delete-confirm-modal')?.remove() // admin delete confirm
    document.getElementById('size-guide-modal')?.remove()    // guía de tallas de la ficha
    closeMiniCart()                                          // el aviso de la bolsa no debe seguir sobre la pagina nueva

    const cacheKey = path === '/' ? '/' : (path.startsWith('/catalog') || path.startsWith('/categoria/') ? '/catalog' : null)
    // Un clic a la categoria en la que ya estas no navega: el flag no debe sobrevivir a otra ruta
    if (cacheKey !== '/catalog') delete window.__glForceCatalogRebuild

    // Capture the saved scroll position for this route BEFORE rendering
    let savedScroll = scrollPositions.get(path) ?? null

    const authed = isAdminAuthed()

    // Con sesion, /admin/login es la pantalla de Seguridad (dispositivos del
    // segundo factor) o el paso del codigo: ya no se redirige al panel.

    if (!authed && path.startsWith('/admin') && path !== '/admin/login') {
      navigate('/admin/login')
      return
    }

    syncAdminOrderNotifier(path, authed)

    // ── Save admin sidebar nav scroll before destroying views ──
    const isAdminNav = path.startsWith('/admin') && path !== '/admin/login'
    let sidebarNavScroll = 0
    if (isAdminNav) {
      document.querySelectorAll('aside nav').forEach(nav => {
        if (nav.scrollTop > 0) sidebarNavScroll = nav.scrollTop
      })
    }

    // Hide all cached views
    cachedViews.forEach(v => { v.el.style.display = 'none' })
    if (currentNonCachedView) {
      currentNonCachedView.el.style.display = 'none'
    }

    // Check if the catalog needs to be rebuilt (e.g. navigating from home category cards)
    if (window.__glForceCatalogRebuild && cacheKey === '/catalog') {
      delete window.__glForceCatalogRebuild
      // Filtros y scroll guardados de una visita anterior no aplican a la categoria nueva
      sessionStorage.removeItem('gl_catalog_state')
      // Clear any saved scroll so the page starts at the top
      scrollPositions.delete(path)
      savedScroll = null
      if (cachedViews.has(cacheKey)) {
        const oldView = cachedViews.get(cacheKey)
        oldView.cleanup?.()
        oldView.el.remove()
        cachedViews.delete(cacheKey)
      }
    }

    if (cacheKey && cachedViews.has(cacheKey) && !forceRebuild) {
      // Restore from cache
      const view = cachedViews.get(cacheKey)
      view.el.style.display = ''
      applySeo(view.seoConfig)

      // Skip scroll reset if a data-scroll-to navigation is in progress
      if (window.__glScrollLockUntil && Date.now() < window.__glScrollLockUntil) {
        // noop — router will handle the scroll
      } else if (savedScroll === null) {
        window.scrollTo(0, 0)
        document.documentElement.scrollTop = 0
        document.body.scrollTop = 0
      } else {
        scrollPositions.delete(path)
        const applyScroll = () => {
          window.scrollTo({ top: savedScroll, behavior: 'instant' })
          document.documentElement.scrollTop = savedScroll
          document.body.scrollTop = savedScroll
        }
        requestAnimationFrame(() => {
          applyScroll()
          setTimeout(applyScroll, 50)
          setTimeout(applyScroll, 150)
          setTimeout(applyScroll, 400)
        })
      }

      setupGlobalHandlers()
      return
    }

    const { title, seo, html, onMount } = await renderRoute(path, getState())
    const seoConfig = {
      title: seo?.title || title,
      description: seo?.description,
      canonicalPath: seo?.canonicalPath || path.split('?')[0],
      robots: seo?.robots,
    }
    applySeo(seoConfig)

    if (cacheKey && forceRebuild && cachedViews.has(cacheKey)) {
       // Cleanup old cached version
       const oldView = cachedViews.get(cacheKey)
       oldView.cleanup?.()
       oldView.el.remove()
       cachedViews.delete(cacheKey)
    }

    // Create a container for this page route to prevent innerHTML destroying others
    const pageContainer = document.createElement('div')
    pageContainer.className = 'page-route-container'
    pageContainer.innerHTML = html
    // Swap out the static prerender shell in the same synchronous task as the
    // real mount so there is no blank frame in between.
    document.getElementById('prerender-shell')?.remove()
    mountEl.appendChild(pageContainer)

    // onMount puede ser async: entonces devuelve una promesa, no la funcion de
    // limpieza. Se normaliza aqui, que es el unico sitio donde se captura.
    const cleanup = toCleanup(onMount?.(pageContainer))

    // ── Restore admin sidebar nav scroll ──
    if (isAdminNav && sidebarNavScroll > 0) {
      requestAnimationFrame(() => {
        pageContainer.querySelectorAll('aside nav').forEach(nav => {
          nav.scrollTop = sidebarNavScroll
        })
      })
    }

    if (cacheKey) {
      cachedViews.set(cacheKey, { el: pageContainer, cleanup, seoConfig })
    } else {
      if (currentNonCachedView && !forceRebuild) {
         currentNonCachedView.cleanup?.()
         currentNonCachedView.el.remove()
      }
      if (forceRebuild && currentNonCachedView) {
         currentNonCachedView.cleanup?.()
         currentNonCachedView.el.remove()
      }
      currentNonCachedView = { el: pageContainer, cleanup }
    }

    // Handle pending scroll-to OR default scroll behavior
    // Skip scroll reset if a data-scroll-to navigation is in progress
    if (window.__glScrollLockUntil && Date.now() < window.__glScrollLockUntil) {
      // noop — router will handle the scroll
    } else if (savedScroll === null) {
      // For forward navigation: scroll to top immediately
      window.scrollTo(0, 0)
      document.documentElement.scrollTop = 0
      document.body.scrollTop = 0
    } else {
      // Restoring: remove from in-memory map
      scrollPositions.delete(path)
      // For non-catalog pages apply saved scroll after DOM is painted
      if (!path.startsWith('/catalog') && !path.startsWith('/categoria/')) {
        const applyScroll = () => {
          window.scrollTo({ top: savedScroll, behavior: 'instant' })
          document.documentElement.scrollTop = savedScroll
          document.body.scrollTop = savedScroll
        }
        requestAnimationFrame(() => {
          applyScroll()
          setTimeout(applyScroll, 50)
          setTimeout(applyScroll, 150)
          setTimeout(applyScroll, 400)
        })
      }
    }

    // Setup global event listeners after render
    setupGlobalHandlers()
  }

  bindHeaderSearch()

  const setupGlobalHandlers = () => {
    // La vista que se va queda oculta en cache: su buscador no debe seguir abierto
    document.querySelectorAll('header.hs-open').forEach(h => { if (!h.offsetParent) h.classList.remove('hs-open') })

    // Theme toggle — avoid duplicates via data attribute
    const themeToggle = document.getElementById('theme-toggle')
    if (themeToggle && !themeToggle.dataset.glBound) {
      themeToggle.dataset.glBound = '1'
      themeToggle.addEventListener('click', () => {
        toggleTheme()
        applyTheme()
        render(getRoute())
      })
    }

    // Global search — avoid duplicates via data attribute
    const searchInput = document.getElementById('global-search')
    if (searchInput && !searchInput.dataset.glBound) {
      searchInput.dataset.glBound = '1'
      searchInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
          const query = e.target.value.trim()
          setSearchQuery(query)
          navigate('/catalog')
        }
      })
    }

    // ── Bell notification panel ──
    const bellBtn = document.getElementById('admin-bell')
    const bellPanel = document.getElementById('admin-bell-panel')
    const bellBadge = document.getElementById('admin-bell-badge')
    const bellList = document.getElementById('admin-bell-list')
    const bellReadAll = document.getElementById('admin-bell-read-all')

    if (bellBtn && !bellBtn.dataset.glBound) {
      bellBtn.dataset.glBound = '1'

      const updateBellBadge = () => {
        const count = getUnreadCount()
        if (!bellBadge) return
        if (count > 0) {
          bellBadge.classList.remove('hidden')
          // Upgrade to numbered badge when count > 0
          bellBadge.className = 'absolute -top-1 -right-1 min-w-[18px] h-[18px] flex items-center justify-center rounded-full bg-brand text-[10px] font-bold text-white ring-2 ring-paper'
          bellBadge.textContent = count > 9 ? '9+' : count
        } else {
          bellBadge.classList.add('hidden')
          bellBadge.textContent = ''
        }
      }

      const timeAgo = (date) => {
        const diff = (Date.now() - new Date(date).getTime()) / 1000
        if (diff < 60) return 'Ahora'
        if (diff < 3600) return `${Math.floor(diff / 60)}m`
        if (diff < 86400) return `${Math.floor(diff / 3600)}h`
        return `${Math.floor(diff / 86400)}d`
      }

      const renderBellList = () => {
        if (!bellList) return
        const notifs = getNotifications()
        if (!notifs.length) {
          bellList.innerHTML = `
            <div class="px-5 py-10 text-center">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" class="w-8 h-8 mx-auto mb-2 text-line-strong"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>
              <p class="text-[13px] font-semibold text-body">Sin notificaciones</p>
              <p class="text-[12px] text-faint mt-0.5">Los nuevos pedidos aparecerán aquí</p>
            </div>`
          return
        }

        bellList.innerHTML = notifs.map(n => `
          <div class="flex items-start gap-3 px-4 py-3 border-b border-line last:border-0 hover:bg-canvas transition-colors ${n.read ? 'opacity-60' : ''}" ${n.orderId ? `data-bell-order="${escapeHtml(String(n.orderId))}" style="cursor:pointer"` : ''}>
            <div class="w-8 h-8 rounded-lg shrink-0 flex items-center justify-center mt-0.5 ${n.read ? 'bg-line text-muted' : 'bg-brand-tint text-brand'}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4"><path d="M6 2 4 6v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6l-2-4H6Z"/><path d="M4 6h16"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2">
                <span class="text-[13px] font-semibold text-ink">${escapeHtml(n.title)}</span>
                ${!n.read ? '<span class="w-1.5 h-1.5 rounded-full bg-brand shrink-0"></span>' : ''}
              </div>
              <p class="text-[12.5px] text-muted mt-0.5 truncate">${escapeHtml(n.body)}</p>
            </div>
            <span class="text-[11px] text-faint shrink-0 tnum mt-0.5">${timeAgo(n.time)}</span>
          </div>
        `).join('')

        // Clicking a notification navigates to orders
        bellList.querySelectorAll('[data-bell-order]').forEach(el => {
          el.addEventListener('click', () => {
            bellPanel.classList.add('hidden')
            navigate('/admin/orders')
          })
        })
      }

      // Toggle panel on click
      bellBtn.addEventListener('click', (e) => {
        e.stopPropagation()
        const isOpen = !bellPanel.classList.contains('hidden')
        if (isOpen) {
          bellPanel.classList.add('hidden')
        } else {
          renderBellList()
          bellPanel.classList.remove('hidden')
        }
      })

      // Close panel on outside click
      const closeBellPanel = (e) => {
        if (bellPanel && !bellPanel.classList.contains('hidden') && !bellPanel.contains(e.target) && !bellBtn.contains(e.target)) {
          bellPanel.classList.add('hidden')
        }
      }
      document.addEventListener('click', closeBellPanel)
      // Store reference for cleanup
      bellBtn._glCleanup = () => document.removeEventListener('click', closeBellPanel)

      // Mark all read
      bellReadAll?.addEventListener('click', () => {
        markAllRead()
        renderBellList()
        updateBellBadge()
      })

      // Subscribe to notification changes for badge updates
      subscribeNotifications(() => {
        updateBellBadge()
        // If panel is open, re-render it
        if (bellPanel && !bellPanel.classList.contains('hidden')) {
          renderBellList()
        }
      })

      // Initial badge state
      updateBellBadge()
    }

    // Navigation custom event listener (for coupon apply/remove)
    if (!window.__glNavigationListenerAdded) {
      window.__glNavigationListenerAdded = true
      window.addEventListener('navigate', () => render(getRoute()))
    }
  }

  const stopRouteListener = onRouteChange(render)
  const stopRouter = startRouter()
  // Con la primera página ya pintada, baja en reposo catálogo, producto y bolsa
  prefetchPublicPages()

  // startRouter() already calls notify() which triggers render via onRouteChange.
  // No extra render(getRoute()) needed — avoids double render on startup.

  // ─── Smart re-render: only re-render a page when its relevant state slice changes ───
  // Catalog and Admin products manage their own updates via their own subscribe, so we skip full-page rebuilds here.
  const routeRelevantKeys = {
    '/':              (s) => `${s.products.length}|${s.isLoading}|${s.products.filter(p => p.badge !== 'Borrador').length}|${s.siteContentRev}|${s.promoRev}|${s.topViewedRev}|${s.categories.map(c => `${c.name}:${c.image_url || ''}`).join(',')}`,
    // Las guias de tallas llegan despues de los productos: sin ellas en la firma la ficha no las mostraba
    '/producto':      (s) => `${s.products.length}|${s.isLoading}|${s.sizeGuides.length}|${s.promoRev}`,
    // La página del carrito se repinta sola en cada +/-; incluir el carrito
    // aquí forzaba además un rebuild completo que se veía como una recarga.
    '/cart':          (s) => `${s.products.length}|${s.isLoading}|${s.promoRev}`,
    '/checkout':      (s) => `${JSON.stringify(s.cart)}|${JSON.stringify(s.coupon)}|${s.products.length}`,
  }

  let prevSignatures = {}
  let prevSiteContentRev = getState().siteContentRev
  let prevProductCount = getState().products.length
  let prevAdminAuthed = isAdminAuthed()

  const unsub = subscribe((state) => {
    // 1. Global badge update — always runs, no full re-render
    const count = state.cart.reduce((acc, i) => acc + (Number(i.qty) || 0), 0)
    // Solo los botones de bolsa del header y la nav movil, no cualquier enlace a /cart
    document.querySelectorAll('a[data-cart-link]').forEach(link => {
      const container = link.querySelector('.relative') || link
      if (container === link && !['absolute', 'relative', 'fixed'].some(cls => link.classList.contains(cls))) {
        link.classList.add('relative')
      }
      let badge = container.querySelector('.cart-count-badge')
      if (count > 0) {
        if (!badge) {
          badge = document.createElement('span')
          badge.className = 'cart-count-badge absolute -top-1 -right-1 min-w-4 h-4 flex items-center justify-center rounded-full bg-brand text-[10px] font-bold text-white border-2 border-white dark:border-black'
          if (link.closest('nav.md\\:hidden')) {
            badge.classList.remove('-top-1', '-right-1')
            badge.classList.add('-top-1', '-right-2')
          }
          container.appendChild(badge)
        }
        // Si el badge viene pintado por layout.js (texto plano), se arma el odómetro con el valor viejo para que ruede
        if (!badge.querySelector('.gl-odo-vis')) { rollNumber(badge, Number(badge.textContent) || count); void badge.offsetWidth }
        rollNumber(badge, count)
        badge.classList.remove('animate-pop')
        void badge.offsetWidth
        badge.classList.add('animate-pop')
      } else {
        if (badge) badge.remove()
      }
    })

    // 2. Barra de anuncios: se parchea en sitio en cualquier ruta, sin repintar la pagina.
    if (state.siteContentRev !== prevSiteContentRev) {
      prevSiteContentRev = state.siteContentRev
      const marquee = `${marqueeHtml(state.siteContent).trimEnd()}&nbsp;&nbsp;`
      document.querySelectorAll('[data-marquee]').forEach(el => { if (el.innerHTML !== marquee) el.innerHTML = marquee })
    }

    // Marcas del pie: /catalog, /categoria, /marca e info se pintan antes de que
    // lleguen los productos y no se repintan, asi que la lista se rellena aqui.
    if (state.products.length !== prevProductCount) {
      prevProductCount = state.products.length
      const brands = footerBrandsHtml(state.products)
      document.querySelectorAll('[data-footer-brands]').forEach(el => { if (el.innerHTML !== brands) el.innerHTML = brands })
    }

    // 3. Selective page re-render
    const currentPath = getRoute()

    // La sesión admin puede resolverse después del primer render (ver el
    // withTimeout del arranque); en cuanto llega, repintar la ruta admin.
    if (state.isAdminAuthed !== prevAdminAuthed) {
      prevAdminAuthed = state.isAdminAuthed
      // Al entrar, el login lleva su propio flujo (codigo, alta) y repintarlo lo
      // cortaria a medias; al salir si se repinta.
      if (currentPath.startsWith('/admin') && !(currentPath === '/admin/login' && state.isAdminAuthed)) {
        render(currentPath, { forceRebuild: true })
        return
      }
    }
    // Match dynamic routes like /producto/{id}
    const keyFn = routeRelevantKeys[currentPath] || (currentPath.startsWith('/producto/') ? routeRelevantKeys['/producto'] : null)
    if (!keyFn) return  // catalog and other self-managed pages → skip

    const sig = keyFn(state)
    if (prevSignatures[currentPath] === sig) return  // nothing relevant changed
    prevSignatures[currentPath] = sig
    // Prevent scroll-to-top during in-page re-renders (e.g. cart qty change)
    window.__glScrollLockUntil = Date.now() + 2000
    render(currentPath, { forceRebuild: true })
  })

  // First render is triggered by router, but store subscribe keeps it synced.
  // Cleanup function in case you ever want to unmount.
  return () => {
    if (stopAdminOrderNotifier) stopAdminOrderNotifier()
    stopRouter()
    stopRouteListener()
    unsub()
    cachedViews.forEach(v => v.cleanup?.())
    if (currentNonCachedView) currentNonCachedView.cleanup?.()
  }
}

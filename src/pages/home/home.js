import { BRAND } from '../../utils/config.js'
import { getState, subscribeNewsletter, isSubscribedNewsletter, getMostViewedProducts, getActiveCategories } from '../../store/index.js'
import { on, qs } from '../../utils/dom.js'
import { navigate } from '../../core/router.js'
import { bestSellerRow, homeSkeletonCard } from './homeCards.js'
import { sanitizeEmail } from '../../utils/sanitize.js'
import { stores, reviews } from './homeData.js'
import { resolveHomeContent } from './homeContent.js'
import { region, heroLeftHtml, heroRightHtml, categoriesHtml, categoryCirclesHtml, statsHtml, manifestoHtml, slideCountHtml, reviewsHtml } from './homeSections.js'

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const canAutoplay = () => !prefersReducedMotion() && window.matchMedia('(hover: hover) and (pointer: fine)').matches

export function pageHome() {
  const state = getState()
  const isSubscribed = isSubscribedNewsletter()
  const bestSellers = getMostViewedProducts(6)
  const publicProducts = state.products.filter(p => p.badge !== 'Borrador')
  // Lo editable desde admin → Contenido; sin filas, los defaults de homeData.js.
  const { heroSlides, categoryTiles, stats, manifesto } = resolveHomeContent(state.siteContent, { marqueeDefault: '', optimize: import.meta.env.PROD })

  // Circulos de categoria (celular): sin foto propia, la del producto mas reciente de esa categoria
  const circlesHtml = categoryCirclesHtml(getActiveCategories(), (name) => publicProducts.find(p => p.type === name)?.images?.[0] || null)

  // Count pieces per category
  function countByType(type) {
    return publicProducts.filter(p => p.type === type).length
  }

  // Best sellers list
  const bestSellersHtml = bestSellers.length > 0
    ? bestSellers.map((p, i) => bestSellerRow(p, i)).join('')
    : Array.from({ length: 6 }, (_, i) => `
        <li class="grid grid-cols-12 items-center gap-4 py-6 px-3 border-b border-[#EAE9E4]">
          <span class="hidden md:block col-span-1 h-4 w-6 rounded skeleton-shimmer"></span>
          <span class="md:hidden col-span-3 aspect-[4/5] rounded-md skeleton-shimmer"></span>
          <span class="col-span-5 md:col-span-6 h-8 w-3/4 rounded skeleton-shimmer"></span>
          <span class="hidden md:block col-span-3 h-4 w-1/2 rounded skeleton-shimmer"></span>
          <span class="col-span-4 md:col-span-2 h-4 w-16 rounded skeleton-shimmer ml-auto"></span>
        </li>
      `).join('')

  // Stores HTML
  const waHref = `https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent('Hola, los contacto desde la página de G&L')}`
  const storesHtml = stores.map(s => `
    <div class="group bg-fog hover:bg-ink hover:text-paper p-6 md:p-10 rounded-md md:min-h-[340px] flex flex-col justify-between transition-[background-color,color] duration-[350ms]">
      <div>
        <div class="flex items-center justify-between mb-4">
          <span class="font-mono text-[11px] tracking-[0.22em] uppercase opacity-60">Sucursal — ${s.id}</span>
          <span class="hidden md:inline font-mono text-[10px] tracking-[0.24em] uppercase opacity-50">${s.coords}</span>
        </div>
        <h3 class="font-heading font-[800] text-[44px] md:text-[56px] tracking-[-0.04em] leading-none">${s.name}</h3>
        <p class="font-mono text-[13px] opacity-60 mb-6">${s.fullName}</p>
        <p class="text-[15px] max-w-sm opacity-90 leading-relaxed">${s.address}</p>
      </div>
      <div class="mt-6 flex flex-col gap-5">
        <div class="font-mono text-[11px] tracking-[0.12em] uppercase opacity-70 leading-relaxed">
          ${s.hours.map(h => `<span class="block">${h}</span>`).join('')}
        </div>
        <div class="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center">
          <a href="${s.mapUrl}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center justify-center h-11 px-4 md:px-5 rounded-full bg-ink text-paper group-hover:bg-paper group-hover:text-ink text-[14px] font-semibold transition-colors">Cómo llegar</a>
          <a href="${waHref}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center justify-center gap-2 h-11 px-4 md:px-5 rounded-full border border-current text-[14px] font-semibold"><svg class="w-4 h-4 shrink-0" fill="currentColor" viewBox="0 0 16 16" aria-hidden="true"><path d="M13.601 2.326A7.854 7.854 0 0 0 7.994 0C3.627 0 .068 3.558.064 7.926c0 1.399.366 2.76 1.057 3.965L0 16l4.204-1.102a7.933 7.933 0 0 0 3.79.965h.004c4.368 0 7.926-3.558 7.93-7.93A7.898 7.898 0 0 0 13.6 2.326zM7.994 14.521a6.573 6.573 0 0 1-3.356-.92l-.24-.144-2.494.654.666-2.433-.156-.251a6.56 6.56 0 0 1-1.007-3.505c0-3.626 2.957-6.584 6.591-6.584a6.56 6.56 0 0 1 4.66 1.931 6.557 6.557 0 0 1 1.928 4.66c-.004 3.639-2.961 6.592-6.592 6.592z"/></svg>WhatsApp</a>
          <a href="/sucursales/${s.slug}" class="col-span-2 justify-self-start ul-link inline-flex items-center h-11 px-2 text-[14px] font-medium">Ver tienda →</a>
        </div>
      </div>
    </div>
  `).join('')

  return {
    title: `${BRAND.name} | Tu fit, perfecto`,
    fullWidth: true,
    noPaddingTop: true,
    forceLight: true,
    html: `
      <!-- Celular: buscador y circulos de categoria arriba de todo -->
      <section class="md:hidden px-6 pt-4">
        <button type="button" data-hsearch-open class="w-full h-12 px-4 rounded-full bg-fog flex items-center gap-3 text-left text-[14px] text-ink/60">
          <svg class="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z"/></svg>
          ¿Qué buscas? Jeans, polos, perfume…
        </button>
        <div class="flex gap-3 overflow-x-auto snap-x scroll-px-6 -mx-6 px-6 pt-5 pb-1 [scrollbar-width:none]">${region('circles', circlesHtml)}</div>
      </section>

      <!-- §3 — Hero -->
      <section class="max-w-[1440px] mx-auto px-6 lg:px-10 pt-6 md:pt-10 lg:pt-14 pb-10 md:pb-16 lg:pb-20" id="hero-section">
        <!-- Eyebrow -->
        <div class="max-md:hidden flex items-center gap-4 mb-5 md:mb-8">
          <span class="font-mono text-[11px] tracking-[0.28em] uppercase text-ink/60 whitespace-nowrap"><span class="hidden sm:inline">Boutique para hombre · </span>Desde 1995</span>
          <span class="h-px flex-1 bg-ink/15"></span>
          <span class="font-mono text-[11px] tracking-[0.28em] uppercase text-ink/60 whitespace-nowrap">Envíos a todo México</span>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 md:gap-8 lg:gap-6 max-md:grid-rows-1">
          <!-- Left: headline carousel -->
          <div class="lg:col-span-7 relative min-h-[420px] md:min-h-[540px] max-md:min-h-[240px] max-md:col-start-1 max-md:row-start-1 max-md:z-20">
            ${region('hero-left', heroLeftHtml(heroSlides))}
          </div>

          <!-- Right: image carousel -->
          <div class="lg:col-span-5 max-md:col-start-1 max-md:row-start-1">
            <div class="aspect-square lg:aspect-[4/5] max-md:aspect-auto max-md:h-[240px] bg-fog rounded-md overflow-hidden relative">
              ${region('hero-right', heroRightHtml(heroSlides))}
            </div>
          </div>
        </div>

        <!-- Slide ticker -->
        <div class="flex items-center justify-between mt-4 md:mt-8 gap-4">
          <div class="flex items-center gap-3 shrink-0">
            <span class="font-mono text-[13px] tabular-nums text-ink" id="slide-current">01</span>
            <div class="w-[88px] sm:w-[160px] h-[2px] bg-ink/10 rounded-full overflow-hidden">
              <div class="h-full bg-ink origin-left" id="slide-progress" style="transform: scaleX(0)"></div>
            </div>
            <span class="font-mono text-[13px] tabular-nums text-ink/60">${region('hero-count', slideCountHtml(heroSlides.length))}</span>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button id="hero-prev" aria-label="Slide anterior" class="press w-11 h-11 rounded-full border border-ink/15 flex items-center justify-center text-ink hover:bg-ink hover:text-paper transition-colors">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"/></svg>
            </button>
            <button id="hero-next" aria-label="Slide siguiente" class="press w-11 h-11 rounded-full border border-ink/15 flex items-center justify-center text-ink hover:bg-ink hover:text-paper transition-colors">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/></svg>
            </button>
          </div>
        </div>
      </section>

      <div class="max-md:flex max-md:flex-col">
      <!-- §4 — Stats Band (celular: despues de Los favoritos) -->
      <section class="bg-ink text-paper py-8 md:py-12 reveal max-md:order-last">
        <div class="max-w-[1440px] mx-auto px-6 lg:px-10">
          <div class="grid grid-cols-2 gap-x-6 gap-y-7 md:grid-cols-4 md:gap-8">
            ${region('stats', statsHtml(stats, publicProducts.length))}
          </div>
        </div>
      </section>

      <!-- §5 — Categories (celular: los circulos de arriba la reemplazan) -->
      <section class="py-24 lg:py-32 reveal max-md:hidden">
        <div class="max-w-[1440px] mx-auto px-6 lg:px-10">
          <div class="flex flex-col md:flex-row md:items-end md:justify-between mb-14">
            <div>
              <h2 class="font-heading font-[800] text-[clamp(56px,8vw,128px)] max-md:text-[clamp(44px,14.4vw,56px)] leading-[0.88] tracking-[-0.045em]">Explora<br/>por <span class="text-brand">categoría</span>.</h2>
            </div>
            <a href="/catalog" class="inline-flex self-start md:self-auto ul-link text-[14px] font-medium text-ink/70 hover:text-ink mt-5 md:mt-0">Catálogo completo →</a>
          </div>
          <div class="grid grid-cols-12 gap-4 auto-rows-[200px] md:auto-rows-[280px]">
            ${region('tiles', categoriesHtml(categoryTiles, countByType))}
          </div>
        </div>
      </section>

      <!-- §6 — Best Sellers -->
      <section class="bg-fog py-24 lg:py-32 relative reveal">
        <!-- Ambient bg text -->
        <div class="absolute inset-0 overflow-hidden pointer-events-none select-none" aria-hidden="true">
          <div class="marquee-track whitespace-nowrap opacity-[0.04]">
            <span class="font-heading font-[800] text-[180px] leading-none">FAVORITOS · LO MÁS VISTO · 2026 &nbsp;&nbsp;</span>
            <span class="font-heading font-[800] text-[180px] leading-none">FAVORITOS · LO MÁS VISTO · 2026 &nbsp;&nbsp;</span>
          </div>
          <div class="marquee-track-rev whitespace-nowrap opacity-[0.04] mt-[-40px]">
            <span class="font-heading font-[800] text-[180px] leading-none">FAVORITOS · LO MÁS VISTO · 2026 &nbsp;&nbsp;</span>
            <span class="font-heading font-[800] text-[180px] leading-none">FAVORITOS · LO MÁS VISTO · 2026 &nbsp;&nbsp;</span>
          </div>
        </div>

        <div class="max-w-[1440px] mx-auto px-6 lg:px-10 relative z-10">
          <!-- Header -->
          <div class="grid grid-cols-1 md:grid-cols-12 md:items-end gap-6 mb-12">
            <div class="md:col-span-7">
              <h2 class="font-heading font-[800] text-[clamp(56px,8vw,128px)] max-md:text-[clamp(44px,14.4vw,56px)] leading-[0.88] tracking-[-0.045em]">Los <span class="text-brand italic">favoritos</span>.</h2>
            </div>
            <div class="md:col-span-5 md:text-right">
              <p class="text-[15px] text-ink/60 leading-relaxed">Lo que más están viendo nuestros clientes este mes.<span class="hidden md:inline"> Pasa el cursor sobre cada uno para verlo.</span></p>
            </div>
          </div>

          <!-- List -->
          <ul class="relative">
            ${bestSellersHtml}
          </ul>

          <!-- Bottom -->
          <div class="flex items-center justify-between mt-8">
            <a href="/catalog" class="ul-link text-[14px] font-medium text-ink/70 hover:text-ink">Ver los ${state.products.length > 0 ? state.products.filter(p => p.badge !== 'Borrador').length : '...'} productos →</a>
            <span class="font-mono text-[11px] tracking-[0.2em] uppercase text-ink/70">${bestSellers.length > 0 ? String(bestSellers.length).padStart(2, '0') : '00'} productos · vista lista</span>
          </div>
        </div>
      </section>
      </div>

      <!-- §7 — Manifesto -->
      <section class="bg-brand text-paper py-20 lg:py-40 reveal">
        <div class="max-w-[1440px] mx-auto px-6 lg:px-10">
          <div class="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-12">
            <div class="md:col-span-3">
              <p class="font-mono text-[11px] tracking-[0.32em] uppercase opacity-80 leading-relaxed">Manifiesto</p>
              <p class="font-mono text-[11px] tracking-[0.32em] uppercase opacity-80 mt-1">G&L / 2026</p>
            </div>
            <div class="md:col-span-9">
              ${region('manifesto', manifestoHtml(manifesto))}
            </div>
          </div>
        </div>
      </section>

      <!-- §8 — Newsletter -->
      <section class="bg-ink text-paper py-24 lg:py-32 reveal">
        <div class="max-w-[1440px] mx-auto px-6 lg:px-10">
          <div class="grid grid-cols-1 md:grid-cols-12 md:items-end gap-10">
            <div class="md:col-span-7">
              <h2 class="font-heading font-[800] text-[clamp(56px,8vw,124px)] max-md:text-[clamp(44px,14.4vw,56px)] leading-[0.86] tracking-[-0.045em]">
                Un correo<br/>al mes.<br/><span class="outline-text">10% off</span><br/><span class="text-brand">de bienvenida.</span>
              </h2>
            </div>
            <div class="md:col-span-5">
              <p class="text-[15px] text-paper/70 leading-relaxed mb-6">Recibe las novedades antes que nadie y promociones exclusivas para suscriptores. Sin correos innecesarios; puedes cancelar tu suscripción en cualquier momento.</p>

              ${isSubscribed ? `
                <div class="py-8 text-center">
                  <div class="w-14 h-14 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-4">
                    <svg class="w-7 h-7 text-paper" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"/></svg>
                  </div>
                  <p class="font-heading font-bold text-[18px]">Tu suscripción está activa.</p>
                  <p class="text-paper/60 text-[14px] mt-1">Gracias por unirte al Club G&L.</p>
                </div>
              ` : `
                <form id="newsletter-form" class="border-b border-paper/30 flex items-center focus-within:border-paper transition-colors">
                  <input type="email" name="email" placeholder="tu@correo.com" class="flex-1 min-w-0 bg-transparent text-[17px] text-paper py-5 pr-4 placeholder:text-paper/50 focus:outline-none" required />
                  <button type="submit" class="shrink-0 inline-flex items-center h-11 px-5 rounded-full bg-paper text-ink text-[14px] font-semibold hover:bg-brand hover:text-paper transition-colors">Suscribirme →</button>
                </form>
                <div class="flex items-center justify-between mt-4">
                  <span class="font-mono text-[11px] tracking-[0.2em] uppercase opacity-60">WELCOME10 al instante</span>
                </div>
              `}
            </div>
          </div>
        </div>
      </section>

      <!-- §9 — Opiniones de Google -->
      ${region('reviews', reviewsHtml(reviews))}

      <!-- §10 — Sucursales -->
      <section class="py-24 lg:py-32 reveal scroll-mt-[72px]" id="sucursales">
        <div class="max-w-[1440px] mx-auto px-6 lg:px-10">
          <div class="mb-14">
            <h2 class="font-heading font-[800] text-[clamp(56px,7vw,112px)] max-md:text-[clamp(44px,14.4vw,56px)] leading-[0.88] tracking-[-0.045em]">Visítanos<br/>en <span class="text-brand">Colima</span>.</h2>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            ${storesHtml}
          </div>
        </div>
      </section>

      <div id="home-quick-add-container"></div>
    `,
    onMount(root) {
      // ── Hero Carousel ──
      let currentSlide = 0
      const totalSlides = heroSlides.length
      const leftSlides = root.querySelectorAll('.hero-slide')
      const rightSlides = root.querySelectorAll('.hero-img')
      const slideCurrent = root.querySelector('#slide-current')
      const slideProgress = root.querySelector('#slide-progress')
      let autoTimer = null
      let progressAnim = null

      function goToSlide(idx) {
        currentSlide = ((idx % totalSlides) + totalSlides) % totalSlides
        leftSlides.forEach((el, i) => {
          el.style.opacity = i === currentSlide ? '1' : '0'
          el.style.zIndex = i === currentSlide ? '10' : '0'
        })
        rightSlides.forEach((el, i) => {
          el.style.opacity = i === currentSlide ? '1' : '0'
          el.style.zIndex = i === currentSlide ? '10' : '0'
        })
        if (slideCurrent) slideCurrent.textContent = String(currentSlide + 1).padStart(2, '0')
        resetProgress()
      }

      function resetProgress() {
        if (progressAnim) progressAnim.cancel()
        clearInterval(autoTimer)
        // En pantallas tactiles no rota solo: cambiaba el titulo mientras se leia
        // y no habia como pausarlo con el dedo. Se avanza con flechas o deslizando.
        if (!canAutoplay()) {
          if (slideProgress) slideProgress.style.transform = `scaleX(${(currentSlide + 1) / totalSlides})`
          return
        }
        if (slideProgress) {
          slideProgress.style.transform = 'scaleX(0)'
          progressAnim = slideProgress.animate(
            [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }],
            { duration: 6000, easing: 'linear', fill: 'forwards' }
          )
        }
        autoTimer = setInterval(() => goToSlide(currentSlide + 1), 6000)
      }

      // Hidden slides don't get real src until the visible hero finished loading,
      // so they never compete with the LCP image for bandwidth.
      const hydrateDeferredImages = () => {
        root.querySelectorAll('img[data-defer-src]').forEach(img => {
          if (img.dataset.deferSrcset) {
            img.srcset = img.dataset.deferSrcset
            delete img.dataset.deferSrcset
          }
          img.src = img.dataset.deferSrc
          delete img.dataset.deferSrc
        })
      }
      const firstHeroImg = rightSlides[0]?.querySelector('img')
      if (firstHeroImg && !firstHeroImg.complete) {
        firstHeroImg.addEventListener('load', hydrateDeferredImages, { once: true })
        firstHeroImg.addEventListener('error', hydrateDeferredImages, { once: true })
        // Fallback in case load never fires
        setTimeout(hydrateDeferredImages, 4000)
      } else {
        hydrateDeferredImages()
      }

      // Init
      resetProgress()

      const prevBtn = root.querySelector('#hero-prev')
      const nextBtn = root.querySelector('#hero-next')
      if (prevBtn) prevBtn.addEventListener('click', () => goToSlide(currentSlide - 1))
      if (nextBtn) nextBtn.addEventListener('click', () => goToSlide(currentSlide + 1))

      // Pause on hover
      const heroSection = root.querySelector('#hero-section')
      if (heroSection) {
        const pause = () => {
          clearInterval(autoTimer)
          if (progressAnim) progressAnim.pause()
        }
        heroSection.addEventListener('mouseenter', pause)
        heroSection.addEventListener('focusin', pause)
        heroSection.addEventListener('mouseleave', () => {
          if (!canAutoplay()) return
          if (progressAnim) progressAnim.play()
          clearInterval(autoTimer)
          autoTimer = setInterval(() => goToSlide(currentSlide + 1), 6000)
        })

        // Deslizar sobre la foto o el texto cambia de slide
        let startX = null, startY = 0
        heroSection.addEventListener('touchstart', (e) => {
          startX = e.touches[0].clientX
          startY = e.touches[0].clientY
        }, { passive: true })
        heroSection.addEventListener('touchend', (e) => {
          if (startX === null) return
          const dx = e.changedTouches[0].clientX - startX
          const dy = e.changedTouches[0].clientY - startY
          startX = null
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) goToSlide(currentSlide + (dx < 0 ? 1 : -1))
        }, { passive: true })
      }

      // ── Hero CTA links ──
      root.querySelectorAll('.hero-cta').forEach(link => {
        link.addEventListener('click', (e) => {
          e.preventDefault()
          window.__glForceCatalogRebuild = true
          navigate(link.dataset.href || link.getAttribute('href'))
        })
      })

      // ── Copy coupon (hero slide 3) ──
      const copyBtn = root.querySelector('#hero-copy-coupon')
      if (copyBtn) {
        // Fuera del click: un segundo click durante el aviso guardaria "¡Copiado!" como texto original
        const label = copyBtn.querySelector('.copy-label')
        const arrow = copyBtn.querySelector('.arrow-walk')
        const orig = label.textContent
        copyBtn.addEventListener('click', () => {
          const flash = (text, mark) => {
            label.textContent = text
            arrow.textContent = mark
            setTimeout(() => { label.textContent = orig; arrow.textContent = '→' }, 2400)
          }
          // Sin clipboard (http, webviews viejos) al menos se ve el codigo para escribirlo
          if (!navigator.clipboard) return flash('Tu código: WELCOME10', '·')
          navigator.clipboard.writeText('WELCOME10')
            .then(() => flash('Código copiado', '✓'), () => flash('Tu código: WELCOME10', '·'))
        })
      }

      // ── Best sellers row click ──
      root.querySelectorAll('.ls-row[data-href]').forEach(row => {
        row.addEventListener('click', (e) => {
          e.preventDefault()
          navigate(row.dataset.href)
        })
      })

      // ── Newsletter ──
      const form = root.querySelector('#newsletter-form')
      if (form) {
        form.addEventListener('submit', async (ev) => {
          ev.preventDefault()
          const emailInput = form.querySelector('input[type="email"]')
          const submitBtn = form.querySelector('button[type="submit"]')
          const { value: email, valid: emailValid } = sanitizeEmail(emailInput ? emailInput.value : '')

          if (!email) return
          if (!emailValid) {
            const prevErr = form.parentElement.querySelector('.newsletter-error')
            if (prevErr) prevErr.remove()
            const errEl = document.createElement('p')
            errEl.className = 'newsletter-error text-[12px] text-red-400 mt-2'
            errEl.textContent = 'Ingresa un correo electrónico válido.'
            form.after(errEl)
            return
          }

          const originalHTML = submitBtn.innerHTML
          submitBtn.disabled = true
          submitBtn.textContent = 'Enviando...'

          const prevErr = form.parentElement.querySelector('.newsletter-error')
          if (prevErr) prevErr.remove()

          const result = await subscribeNewsletter(email)

          if (result.ok) {
            const wrapper = form.closest('.md\\:col-span-5')
            if (wrapper) {
              // Remove the stats row below the form too
              const statsRow = wrapper.querySelector('.flex.items-center.justify-between.mt-4')
              if (statsRow) statsRow.remove()
            }
            form.outerHTML = `
              <div class="py-8 text-center animate-fade-in">
                <div class="w-14 h-14 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg class="w-7 h-7 text-paper" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"/></svg>
                </div>
                <p class="font-heading font-bold text-[18px]">Revisa tu correo.</p>
                <p class="text-paper/60 text-[14px] mt-1">Te mandamos un enlace para confirmar tu suscripción al Club G&L.</p>
              </div>
            `
          } else {
            submitBtn.disabled = false
            submitBtn.innerHTML = originalHTML
            const errEl = document.createElement('p')
            errEl.className = 'newsletter-error text-[12px] text-red-400 mt-2'
            errEl.textContent = result.error || 'Ocurrió un error. Por favor, intenta de nuevo.'
            form.after(errEl)
          }
        })
      }

      // ── Scroll Reveal ──
      const reveals = root.querySelectorAll('.reveal')
      if (reveals.length) {
        const observer = new IntersectionObserver((entries) => {
          entries.forEach(entry => {
            if (entry.isIntersecting) {
              entry.target.classList.add('in')
              observer.unobserve(entry.target)
            }
          })
        }, { threshold: 0.1 })
        reveals.forEach(el => observer.observe(el))
      }

      // Return cleanup function for startApp to call on route change
      return () => {
        clearInterval(autoTimer)
        if (progressAnim) progressAnim.cancel()
      }
    },
  }
}

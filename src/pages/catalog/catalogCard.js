import { formatMoney } from '../../utils/format.js'
import { productBrand, productModel, productPath, sortSizes } from '../../utils/productCopy.js'
import { isPerfumeCategory } from '../admin/adminProductsData.js'
import { escapeHtml } from '../../utils/sanitize.js'
import { colorHex } from '../../utils/colors.js'
import { promoStyle } from '../../utils/promotions.js'

// La foto del hover se pedia con la tarjeta aunque en movil nunca se ve, y
// cada foto cuenta contra el cached egress de Supabase. Se pide al pasar el raton.
document.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse') return
  const alt = e.target.closest?.('.pcard')?.querySelector('img.alt[data-src]')
  if (alt) { alt.src = alt.dataset.src; alt.removeAttribute('data-src') }
})

// Las que caen sobre el pliegue: mismas 4 que el prerender (EAGER_GRID_IMAGES),
// asi la foto ya va en camino desde el HTML y aqui sale de la cache.
const EAGER_CARDS = 4

export function skeletonCard() {
  return `
    <div class="block">
      <div class="pimg-wrap animate-pulse"></div>
      <div class="mt-4 space-y-2">
        <div class="h-2.5 w-24 bg-fog rounded"></div>
        <div class="h-4 w-3/4 bg-fog rounded"></div>
        <div class="h-3 w-16 bg-fog rounded"></div>
      </div>
    </div>
  `
}

export function skeletonGrid(count = 8) {
  return Array.from({ length: count }, () => skeletonCard()).join('')
}

export function productCard(p, idx) {
  const images = p.images && p.images.length > 0
    ? p.images
    : ['https://images.unsplash.com/photo-1618354691373-d851c5c3a990?w=400&h=500&fit=crop']
  const img1 = escapeHtml(String(images[0]))
  const img2 = escapeHtml(String(images[1] || images[0]))
  const ord = String(idx + 1).padStart(2, '0')
  const isPerfume = isPerfumeCategory(p.type)
  const imgClass = isPerfume ? 'pimg pimg-contain' : 'pimg'
  const imgAltClass = isPerfume ? 'pimg alt pimg-contain' : 'pimg alt'

  // Badges
  const badges = []
  if (p.originalPrice && p.originalPrice > p.price) {
    const pct = Math.round((1 - p.price / p.originalPrice) * 100)
    const label = p.promo ? `<span class="truncate min-w-0">${escapeHtml(p.promo.name)}</span><span class="shrink-0">\u2212${pct}%</span>` : `\u2212${pct}%`
    badges.push(`<span class="badge-dot ${p.promo ? 'promo-bg' : 'bg-brand'} text-paper"${promoStyle(p.promo)}>${label}</span>`)
  } else if (p.badge === 'Oferta') {
    badges.push(`<span class="badge-dot bg-brand text-paper">Oferta</span>`)
  }
  if (p.badge === 'Nuevo') {
    badges.push(`<span class="badge-dot bg-paper text-ink">Nuevo</span>`)
  }
  if (p.badge === 'Más vendido' || p.badge === 'Popular') {
    badges.push(`<span class="badge-dot bg-ink text-paper">Top</span>`)
  }

  // "Oggi - Leader Negro": la marca arriba y el modelo como nombre. Sin
  // separador no hay marca que sacar y arriba va la categoria, como antes.
  const model = productModel(p.name)
  const hasBrand = model !== String(p.name || '').trim()
  const eyebrow = escapeHtml(hasBrand ? productBrand(p.name) : (p.type || ''))

  // Colors / swatches
  const swatches = (p.colors || []).map(c => {
    const hex = String(c).startsWith('#') ? c : colorNameToHex(c)
    return `<span class="swatch" style="background:${escapeHtml(hex)}"></span>`
  }).join('')

  // Sizes
  const sizeText = escapeHtml(sortSizes(p.sizes || []).slice(0, 5).map(String).join(' · '))

  // Price
  const hasDiscount = p.originalPrice && p.originalPrice > p.price
  const priceClass = p.promo ? 'promo-text' : hasDiscount ? 'text-brand' : ''

  return `
    <a href="${productPath(p)}" class="pcard group block" data-product-id="${escapeHtml(String(p.id))}" style="--i:${idx}">
      <div class="pimg-wrap${isPerfume ? ' bg-white' : ''}">
        <img src="${img1}" alt="${escapeHtml(p.name)}" class="${imgClass}" ${idx < EAGER_CARDS ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" />
        <img data-src="${img2}" alt="" class="${imgAltClass}" loading="lazy" decoding="async" />
        <div class="badge-wrap">${badges.join('')}</div>
        ${p.promo ? '' : `<div class="hidden md:block absolute top-3 right-3 font-mono text-[11px] tracking-[0.2em] uppercase text-ink/70 bg-paper/80 backdrop-blur px-2 py-1 rounded-full" aria-hidden="true">${ord}</div>`}
        <div class="quick-add">
          <button class="qa-btn" data-quickview="${escapeHtml(String(p.id))}" type="button" tabindex="-1">
            <span>Ver producto</span>
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14M13 5l7 7-7 7"/></svg>
          </button>
        </div>
      </div>
      <div class="mt-4">
        <div class="flex items-baseline justify-between gap-2 mb-1.5">
          <div class="min-w-0 font-mono text-[11px] tracking-[0.22em] uppercase text-ink/60">${eyebrow}</div>
          ${hasDiscount ? `<div class="font-mono text-[11px] text-ink/60 line-through whitespace-nowrap flex-shrink-0">${formatMoney(p.originalPrice)}</div>` : ''}
        </div>
        <!-- Nombre y precio en la misma linea: las dos negritas quedan parejas -->
        <div class="flex items-baseline justify-between gap-2">
          <!-- Dos lineas reservadas: las tarjetas no bailan con modelos largos -->
          <h2 class="min-w-0 font-display font-bold text-[15px] md:text-[18px] leading-tight tracking-[-0.02em] line-clamp-2 min-h-[2.5em]">${escapeHtml(hasBrand ? model : p.name)}</h2>
          <div class="font-mono text-[13px] md:text-[14px] font-semibold whitespace-nowrap flex-shrink-0 ${priceClass}"${promoStyle(p.promo)}>${formatMoney(p.price)}</div>
        </div>
      </div>
      <div class="mt-2 flex items-center gap-1.5">
        ${swatches}
        ${sizeText ? `<span class="font-mono text-[11px] text-ink/60 ml-auto">${sizeText}</span>` : ''}
      </div>
    </a>
  `
}

// La muestra de color sale del mapa unico de utils/colors.js
export const colorNameToHex = colorHex

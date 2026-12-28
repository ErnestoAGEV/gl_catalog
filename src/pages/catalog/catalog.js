import { searchProducts, setSearchQuery, getSearchQuery, subscribe, getState } from '../../store/index.js'
import { findProductByPath, productBrand, productPath, sortSizes, sizeGroups } from '../../utils/productCopy.js'
import { brandSlug, brandIntro } from '../../utils/brands.js'
import { formatMoney } from '../../utils/format.js'
import { on, qs, lockScroll, unlockScroll } from '../../utils/dom.js'
import { navigate, normalizePath, onRouteChange } from '../../core/router.js'
import { priceRanges } from '../../utils/priceRanges.js'
import { uniqueSorted, getFilterState, applyFilters, getCategoryOrder, isOnSale } from './catalogFilters.js'
import { skeletonGrid, productCard, colorNameToHex } from './catalogCard.js'
import { handleQuickAdd } from './catalogQuickAdd.js'
import { escapeHtml, safeDecode } from '../../utils/sanitize.js'
import { BRAND } from '../../utils/config.js'
import { applySeo } from '../../core/seo.js'
import { initTilt } from '../../utils/motion.js'
import { getSeoForRoute } from '../../core/routeSeo.js'

// Solo datos que salen del catalogo real (marcas, cortes, tallas). Nada de
// telas o procesos que no podamos sostener: "costura japonesa", "algodon pima"
// y "50 y 100ml" eran inventados.
const TYPE_DESCRIPTIONS = {
  'Camisas': 'Camisas de manga larga y manga corta de Soul&Blues, Wrangler y Oaktree.',
  'Pantalones': 'Jeans y pantalones de mezclilla y gabardina de Oggi, Paddocks, Collor’s y White Peak, en cortes slim, straight y relaxed.',
  'Jeans': 'Jeans de mezclilla en cortes slim, straight y relaxed.',
  'Polos': 'Polos de White Peak, Soul&Blues y Oaktree, en tallas de la S a la XXXXL.',
  'Chamarras': 'Chamarras, cazadoras, hoodies y chalecos de Collor’s, Giovanni Gali, White Peak y Soul&Blues.',
  'Perfumes': 'Fragancias para hombre en varias presentaciones. Si buscas una en particular, pregúntanos por WhatsApp.',
  'Playeras': 'Playeras de Sherman Morgan, en tallas de la S a la XL.',
  'Shorts': 'Shorts y bermudas de American Fly y Collor’s para los días de calor.',
}

const PRODUCTS_PER_PAGE = 20

export function pageCatalog(initialState) {
  let state = initialState
  let publicProducts = state.products.filter(p => p.badge !== 'Borrador')
  const types = uniqueSorted(publicProducts.map(p => p.type))
  const sizes = sortSizes(publicProducts.flatMap(p => p.sizes || []))
  const colors = uniqueSorted(publicProducts.flatMap(p => p.colors || []))

  const options = (items, label) => [`<option value="">${label}</option>`, ...items.map(x => `<option value="${escapeHtml(String(x))}">${escapeHtml(String(x))}</option>`)].join('')

  // Determine initial category from URL
  const basePath = normalizePath(window.location.pathname)
  let initialType = ''
  if (basePath.startsWith('/categoria/')) {
    initialType = safeDecode(basePath.split('/categoria/')[1]) || ''
  }

  // Marca desde la URL. Se guarda el slug y se filtra comparando slugs, no el
  // nombre ya resuelto: resolverlo aqui contra los productos daria vacio en el
  // primer paint, cuando la base todavia no ha respondido — el mismo agujero
  // que dejaba las categorias mostrando el catalogo entero.
  const urlBrand = basePath.startsWith('/marca/')
    ? brandSlug(safeDecode(basePath.split('/marca/')[1] || ''))
    : ''
  let activeBrand = urlBrand
  const isBrandOf = (p, slug) => brandSlug(productBrand(p.name)) === slug
  const brandItems = urlBrand ? publicProducts.filter((p) => isBrandOf(p, urlBrand)) : []
  // Con productos, el nombre real (respeta "Soul&Blues" y "Collor's"); sin
  // ellos, el slug presentable, que se corrige en cuanto llegan.
  const brandName = brandItems.length
    ? productBrand(brandItems[0].name)
    : urlBrand.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')

  // Hero content
  const safeInitialType = escapeHtml(initialType)
  let heroH1 = initialType
    ? `Solo <span class="text-brand">${safeInitialType}</span>.`
    : `Todo el <span class="text-brand">cat\u00E1logo</span>.`
  let heroDesc = initialType
    ? (TYPE_DESCRIPTIONS[initialType] || `Explora nuestra selecci\u00F3n de ${safeInitialType.toLowerCase()}.`)
    : 'Camisas, pantalones, polos, zapatos y perfumes de marca, seleccionados por nuestro equipo. Enviamos a todo M\u00e9xico; rec\u00edbelo en 2 a 6 d\u00edas h\u00e1biles.'

  // La marca manda sobre la categoria: /marca/wrangler no es una categoria.
  const safeBrandName = escapeHtml(brandName)
  if (urlBrand) {
    heroH1 = `Solo <span class="text-brand">${safeBrandName}</span>.`
    heroDesc = brandItems.length
      ? escapeHtml(brandIntro(brandName, brandItems))
      : `Contamos con piezas de ${safeBrandName}. Enviamos a todo México; recíbelo en 2 a 6 días hábiles.`
  }

  // Build category chips from actual data, ordered by the DB category order
  const categoryOrder = getCategoryOrder()
  const orderTypes = (list) => [...list].sort((a, b) => {
    const ai = categoryOrder.indexOf(a)
    const bi = categoryOrder.indexOf(b)
    return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi)
  })

  // !text-[11px]: .chip vive fuera de las capas de Tailwind y gana a la utilidad
  const chipButton = (t, active) =>
    `<button type="button" class="chip flex-shrink-0 !text-[11px]${active ? ' active' : ''}" aria-pressed="${active}" data-cat="${escapeHtml(t)}">${escapeHtml(t)}</button>`

  // aria-pressed pinta la fila activa; setActiveChip la mueve igual que a los chips
  const catRow = (t, label, count, active) =>
    `<button type="button" data-cat="${escapeHtml(t)}" aria-pressed="${active}" class="flex items-center justify-between gap-3 min-h-[36px] text-left text-[14px] text-ink/70 hover:text-ink aria-pressed:text-ink aria-pressed:font-semibold transition-colors"><span class="truncate">${escapeHtml(label)}</span><span class="font-mono text-[11px] tabular-nums text-ink/60">${count}</span></button>`
  const catListFor = (list, all, active) =>
    catRow('', 'Todo', all.length, !active) + orderTypes(list).map(t => catRow(t, t, all.filter(p => p.type === t).length, active === t)).join('')
  const catListHtml = catListFor(types, publicProducts, initialType)

  return {
    title: 'Cat\u00E1logo | G&L',
    noPaddingTop: true,
    fullWidth: true,
    forceLight: true,
    html: `
      <!-- Encabezado compacto: los productos tienen que asomar en la primera pantalla -->
      <section class="pt-4 pb-4 md:pt-8 md:pb-6 lg:pb-8 border-b border-ink/10 lg:border-b-0">
        <div class="max-w-[1440px] mx-auto px-4 md:px-6 lg:px-10">
          <div class="flex items-center gap-2 md:gap-3 mb-3 md:mb-5">
            <a href="/" class="font-mono text-[11px] tracking-[0.28em] uppercase text-ink/60 hover:text-ink">Inicio</a>
            <span class="text-ink/30">/</span>
            <span class="font-mono text-[11px] tracking-[0.28em] uppercase">Catálogo</span>
            <span class="h-px flex-1 bg-ink/15 mx-2 md:mx-3 hidden md:block"></span>
            <span class="font-mono text-[11px] tracking-[0.28em] uppercase text-ink/55 hidden md:inline" id="hero-meta">${publicProducts.length} piezas</span>
          </div>
          <div class="flex flex-col md:flex-row md:items-end md:justify-between gap-1.5 md:gap-10">
            <div class="flex items-baseline justify-between gap-4">
              <h1 id="hero-h1" class="font-display font-extrabold text-[30px] md:text-[44px] lg:text-[56px] leading-none tracking-[-0.035em] text-balance">${heroH1}</h1>
              <span id="resultCountHero" class="md:hidden shrink-0 font-mono text-[11px] tracking-[0.18em] uppercase tabular-nums text-ink/60" aria-live="polite">${publicProducts.length} piezas</span>
            </div>
            <p id="hero-desc" class="text-[13px] md:text-[14px] text-ink/65 max-w-[440px] leading-relaxed md:text-right line-clamp-2">${heroDesc}</p>
          </div>
        </div>
      </section>

      <!-- Escritorio (lg): filtros en columna fija a la izquierda de la parrilla -->
      <div class="max-w-[1440px] mx-auto lg:px-10 lg:grid lg:grid-cols-[232px_minmax(0,1fr)] lg:gap-10 xl:gap-14">
      <!-- Un solo panel de filtros: hoja inferior en movil y tableta, columna en
           escritorio. inert mientras la hoja esta cerrada; en lg el JS lo quita -->
      <div id="filter-controls-mobile" class="bottom-sheet filter-panel" role="dialog" aria-modal="true" aria-labelledby="filters-title" inert>
        <div class="bg-paper rounded-t-2xl lg:rounded-none lg:bg-transparent">
          <div class="sticky top-0 z-10 bg-paper flex items-center justify-between gap-3 px-6 pt-5 pb-3 lg:static lg:bg-transparent lg:px-0 lg:pt-8 lg:pb-4 lg:border-b lg:border-ink/10">
            <h2 id="filters-title" class="font-display font-extrabold text-[24px] tracking-[-0.03em] lg:font-mono lg:font-medium lg:text-[11px] lg:tracking-[0.24em] lg:uppercase">Filtros</h2>
            <button type="button" id="close-filters-x" class="lg:hidden -mr-2 flex items-center justify-center w-11 h-11 rounded-full text-ink hover:bg-fog transition-colors" aria-label="Cerrar filtros">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-width="2" d="M6 6l12 12M18 6L6 18"/></svg>
            </button>
            <button type="button" data-reset-filters class="hidden lg:inline-flex items-center min-h-[32px] font-mono text-[11px] tracking-[0.18em] uppercase text-ink/60 hover:text-brand transition-colors">Limpiar</button>
          </div>
          <div class="px-6 pt-2 pb-6 lg:px-0 lg:pt-6 space-y-7">
            <!-- Celular: sin categoria elegida no hay talla ni precio que tengan sentido -->
            <div id="sheet-cats" class="lg:hidden" hidden>
              <p class="font-mono text-[11px] tracking-[0.24em] uppercase text-ink/60">Categoría</p>
              <p class="mt-2 text-[13px] text-ink/65">Elige una categoría para filtrar por talla y precio.</p>
              <div id="sheet-cat-list" class="mt-3 flex flex-wrap gap-2"></div>
            </div>
            <fieldset id="fs-cat" class="max-lg:hidden min-w-0">
              <legend class="font-mono text-[11px] tracking-[0.24em] uppercase text-ink/60">Categoría</legend>
              <div id="cat-list" class="mt-2 flex flex-col">${catListHtml}</div>
            </fieldset>
            <fieldset id="fs-ofertas" class="min-w-0" hidden>
              <legend class="font-mono text-[11px] tracking-[0.24em] uppercase text-ink/60">Ofertas</legend>
              <label class="mt-2 flex items-center gap-3 min-h-11 cursor-pointer text-[14px] text-ink/70">
                <input type="checkbox" name="ofertas" value="1" class="w-5 h-5 shrink-0 accent-brand cursor-pointer" />
                Solo productos en oferta
              </label>
            </fieldset>
            <fieldset id="fs-size" class="min-w-0">
              <legend class="font-mono text-[11px] tracking-[0.24em] uppercase text-ink/60">Talla</legend>
              <select name="size" class="hidden" tabindex="-1" aria-hidden="true">${options(sizes, 'Talla')}</select>
              <div id="size-picks" class="mt-3 flex flex-wrap gap-2"></div>
            </fieldset>
            <fieldset id="fs-color" class="min-w-0">
              <legend class="font-mono text-[11px] tracking-[0.24em] uppercase text-ink/60">Color</legend>
              <select name="color" class="hidden" tabindex="-1" aria-hidden="true">${options(colors, 'Color')}</select>
              <div id="color-picks" class="mt-3 flex flex-wrap gap-2"></div>
            </fieldset>
            <fieldset id="fs-price" class="min-w-0">
              <legend class="font-mono text-[11px] tracking-[0.24em] uppercase text-ink/60">Precio</legend>
              <div id="price-picks" class="mt-3 flex flex-wrap gap-2"></div>
              <div class="hidden">
                <input name="minPrice" aria-label="Precio mínimo" aria-describedby="price-hint" inputmode="numeric" type="number" min="0" placeholder="Mín. $" class="flex-1 min-w-0 h-11 rounded-full border border-ink/15 bg-white px-4 font-mono text-[16px] lg:text-[13px] focus:outline-none focus:border-ink/60" />
                <input name="maxPrice" aria-label="Precio máximo" aria-describedby="price-hint" inputmode="numeric" type="number" min="0" placeholder="Máx. $" class="flex-1 min-w-0 h-11 rounded-full border border-ink/15 bg-white px-4 font-mono text-[16px] lg:text-[13px] focus:outline-none focus:border-ink/60" />
              </div>
              <p id="price-hint" class="mt-2 text-[13px] font-medium text-ink empty:hidden" aria-live="polite"></p>
            </fieldset>
          </div>
          <!-- Fija abajo: con tallas y colores la hoja crece y el boton quedaba fuera -->
          <div class="sheet-actions sticky bottom-0 bg-paper border-t border-ink/10 px-6 pt-3 pb-[max(16px,env(safe-area-inset-bottom))] gap-3 items-center lg:!hidden">
            <button id="reset-filters-mobile" type="button" class="h-12 px-5 rounded-full border border-ink/15 text-ink/70 hover:text-ink hover:border-ink/40 text-[13px] font-semibold transition-colors cursor-pointer">Limpiar</button>
            <button id="close-filters" type="button" class="flex-1 h-12 rounded-full bg-ink text-paper hover:bg-brand text-[13px] font-semibold transition-colors cursor-pointer"><span id="sheet-result-count">Ver ${publicProducts.length} productos</span></button>
          </div>
        </div>
      </div>
      <div class="min-w-0">
      <!-- STICKY TOOLBAR -->
      <section id="catalog-toolbar" class="tb-empty sticky top-0 md:top-[var(--hdr-h,68px)] z-30 bg-paper border-b border-ink/10 toolbar-shadow">
        <div class="px-4 md:px-6 lg:px-0 py-2.5 md:py-4">
          <!-- Banda unica: categorias + busqueda + talla + orden + filtros -->
          <!-- En movil tres filas: buscar + filtros, categorias, conteo + orden -->
          <div class="flex flex-wrap md:flex-nowrap items-center gap-x-2 gap-y-2 md:gap-3">
            <!-- Sort + filters button -->
            <span id="resultCountMobile" class="hidden lg:block lg:order-none lg:basis-auto order-4 basis-1/2 grow min-w-0 truncate font-mono text-[11px] tracking-[0.18em] uppercase text-ink/60" aria-live="polite">${publicProducts.length} resultados</span>
            <div class="relative flex items-center gap-1.5 flex-shrink-0 order-5 md:order-3 max-md:!hidden">
              <select id="sizeSelect" name="size" class="bare chip !pr-8 !text-[11px] max-md:!hidden lg:!hidden" aria-label="Filtrar por talla" style="background-image:url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 fill=%22none%22 stroke=%22%230A0A0F%22 stroke-width=%221.6%22 viewBox=%220 0 24 24%22><path stroke-linecap=%22round%22 stroke-linejoin=%22round%22 d=%22M6 9l6 6 6-6%22/></svg>'); background-repeat:no-repeat; background-position:right 10px center; background-size:10px;">${options(sizes, 'Talla')}</select>
              <select id="sortSelect" aria-label="Ordenar" class="bare chip !pr-8 min-w-[132px] !text-[11px] max-md:!h-[44px] max-md:!border-transparent max-md:!bg-transparent max-md:-mr-2" style="background-image:url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 fill=%22none%22 stroke=%22%230A0A0F%22 stroke-width=%221.6%22 viewBox=%220 0 24 24%22><path stroke-linecap=%22round%22 stroke-linejoin=%22round%22 d=%22M6 9l6 6 6-6%22/></svg>'); background-repeat:no-repeat; background-position:right 10px center; background-size:10px;">
                <option value="">Recomendados</option>
                <option value="price-asc">Precio: menor a mayor</option>
                <option value="price-desc">Precio: mayor a menor</option>
              </select>
            </div>
            <button id="ofertas-chip" type="button" class="chip flex-shrink-0 order-5 !hidden max-md:!hidden" aria-pressed="false">Ofertas</button>
            <button id="open-filters-btn" type="button" class="chip flex-shrink-0 relative justify-center order-2 md:order-4 lg:!hidden max-md:!hidden" title="Filtros" aria-label="Abrir filtros" aria-haspopup="dialog" aria-controls="filter-controls-mobile">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 4h18M7 12h10m-6 8h2"/></svg>
              <span class="md:hidden">Filtros</span>
              <span id="filters-badge" class="hidden absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] rounded-full bg-brand text-paper text-[11px] font-bold flex items-center justify-center px-1"></span>
            </button>
            <div class="relative order-1 md:order-2 flex-1 min-w-[120px] md:flex-none md:w-[240px] md:shrink-0 max-lg:hidden" id="search-container">
              <div class="flex items-center w-full h-[44px] md:h-10 rounded-full border border-ink/10 focus-within:border-ink/50 bg-fog/50 px-3 md:px-4 gap-2">
                <svg class="w-3.5 h-3.5 md:w-4 md:h-4 text-ink/60 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
                <input type="search" id="catalog-search" class="flex-1 bg-transparent focus:outline-none text-[16px] md:text-[13px] font-mono min-w-0" autocomplete="off" placeholder="Buscar..." value="${escapeHtml(getSearchQuery() || '')}" aria-label="Buscar productos" />
                <span id="resultCount" class="hidden md:block lg:hidden shrink-0 font-mono text-[11px] tabular-nums text-ink/60">${publicProducts.length}</span>
              </div>
            </div>
          </div>
          <!-- Estado: solo aparece cuando hay un filtro o una busqueda puestos -->
          <div id="active-filters" class="hidden mt-1.5 md:mt-3 items-center gap-1.5 overflow-x-auto hide-scrollbar -mx-1 px-1"></div>
        </div>
      </section>

      <!-- Hidden filter controls (desktop + mobile) -->
      <div class="hidden" id="toolbar-controls">
        <select name="type">${options(types, 'Tipo')}</select>
        <select name="size">${options(sizes, 'Talla')}</select>
        <select name="color">${options(colors, 'Color')}</select>
        <input name="minPrice" inputmode="numeric" type="number" min="0" placeholder="Min $" />
        <input name="maxPrice" inputmode="numeric" type="number" min="0" placeholder="Max $" />
        <select name="sort" id="sort-select">
          <option value="">Ordenar</option>
          <option value="price-asc">Precio: menor a mayor</option>
          <option value="price-desc">Precio: mayor a menor</option>
        </select>
      </div>

      <div id="sheet-backdrop" class="sheet-backdrop"></div>

      <!-- Movil: filtrar y ordenar al alcance del pulgar, encima de la navegacion.
           El <select> va transparente sobre su mitad: abre el selector nativo -->
      <div id="shop-bar" class="md:hidden fixed inset-x-4 z-[35] bottom-[calc(var(--mnav-h,64px)+12px)] flex h-12 rounded-full bg-ink text-paper shadow-[0_8px_24px_rgba(10,10,15,.28)]">
        <button id="open-filters-bar" type="button" class="relative flex-1 flex items-center justify-center gap-2 text-[13px] font-semibold" aria-haspopup="dialog" aria-controls="filter-controls-mobile">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 4h18M7 12h10m-6 8h2"/></svg>
          Filtrar
          <span id="filters-badge-bar" class="hidden min-w-[18px] h-[18px] rounded-full bg-brand text-paper text-[11px] font-bold items-center justify-center px-1"></span>
        </button>
        <span class="w-px my-3 bg-paper/20" aria-hidden="true"></span>
        <label class="relative flex-1 flex items-center justify-center gap-2 text-[13px] font-semibold">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M7 4v16m0 0l-3-3m3 3l3-3M17 20V4m0 0l-3 3m3-3l3 3"/></svg>
          <span id="sort-bar-label">Ordenar</span>
          <select id="sortSelectBar" data-sort aria-label="Ordenar" class="absolute inset-0 w-full h-full opacity-0 cursor-pointer">
            <option value="">Recomendados</option>
            <option value="price-asc">Precio: menor a mayor</option>
            <option value="price-desc">Precio: mayor a menor</option>
          </select>
        </label>
      </div>

      <!-- PRODUCT GRID -->
      <section class="pt-5 pb-32 md:pt-8 md:pb-12 lg:pb-16">
        <div class="px-4 md:px-6 lg:px-0">
          <div id="catalog-grid" class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-3 md:gap-x-4 gap-y-7 md:gap-y-10 lg:gap-y-12">${skeletonGrid(PRODUCTS_PER_PAGE)}</div>

          <!-- Empty state -->
          <div id="empty-state" class="hidden py-24 text-center">
            <div class="font-display font-extrabold text-[48px] md:text-[64px] outline-text leading-none">Sin resultados</div>
            <p id="empty-msg" class="mt-4 text-ink/60">Intenta con otra categor\u00EDa.</p>
            <div class="mt-6 flex flex-wrap justify-center gap-3">
              <button id="clear-search-btn" type="button" class="hidden inline-flex items-center gap-2 h-12 px-6 rounded-full bg-ink text-paper text-[14px] font-semibold hover:bg-brand transition-colors">Quitar b\u00FAsqueda</button>
              <button id="see-all-btn" type="button" class="hidden inline-flex items-center gap-2 h-12 px-6 rounded-full border border-ink/15 text-ink text-[14px] font-semibold hover:border-ink transition-colors">Ver todo el cat\u00E1logo</button>
            </div>
            <div id="empty-links" class="hidden mt-8 flex flex-wrap justify-center gap-2"></div>
          </div>

          <!-- Load more -->
          <div id="load-more-container" class="hidden mt-10 md:mt-16">
            <div class="flex flex-col md:flex-row items-center justify-between gap-4 md:gap-6">
              <div class="font-mono text-[11px] tracking-[0.24em] uppercase text-ink/60 order-2 md:order-1" id="page-caption"></div>
              <button id="load-more-btn" class="group inline-flex items-center gap-3 bg-ink text-paper px-6 md:px-8 h-12 md:h-14 rounded-full text-[13px] md:text-[14px] font-semibold hover:bg-brand transition-colors order-1 md:order-2">
                Cargar m\u00E1s
                <span class="arrow-walk inline-block">
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 12H5M11 19l-7-7 7-7" transform="rotate(-90 12 12)"/></svg>
                </span>
              </button>
              <div class="font-mono text-[11px] tracking-[0.24em] uppercase text-ink/60 order-3" id="remaining-caption"></div>
            </div>
          </div>
        </div>
      </section>
      </div>
      </div>

      <!-- EDITORIAL ASESORIA BLOCK -->
      <section class="bg-brand text-paper py-12 md:py-20 lg:py-28">
        <div class="max-w-[1440px] mx-auto px-4 md:px-6 lg:px-10">
          <div class="grid grid-cols-12 gap-3 md:gap-6">
            <div class="col-span-12 md:col-span-3 mb-2 md:mb-0">
              <div class="font-mono text-[11px] tracking-[0.32em] uppercase opacity-80">Asesor\u00EDa</div>
            </div>
            <div class="col-span-12 md:col-span-9">
              <p class="font-display font-medium text-[22px] md:text-[clamp(28px,3.4vw,48px)] leading-[1.2] md:leading-[1.1] tracking-[-0.02em] md:tracking-[-0.03em]">
                \u00BFTienes dudas sobre tu talla? <span class="opacity-70">Env\u00EDanos por WhatsApp tus medidas de pecho y cintura y con gusto te asesoramos.</span>
              </p>
              <a href="https://wa.me/${BRAND.whatsapp}" target="_blank" rel="noopener noreferrer" class="mt-5 md:mt-8 inline-flex items-center gap-3 text-[13px] md:text-[14px] font-semibold ul-link">
                Hablar por WhatsApp
                <span class="arrow-walk inline-block">\u2192</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      <div id="quick-add-container"></div>
    `,
    onMount(root) {
      const grid = qs(root, '#catalog-grid')
      const loadMoreContainer = qs(root, '#load-more-container')
      const loadMoreBtn = qs(root, '#load-more-btn')
      const emptyState = qs(root, '#empty-state')
      const emptyMsg = qs(root, '#empty-msg')
      const clearSearchBtn = qs(root, '#clear-search-btn')
      const seeAllBtn = qs(root, '#see-all-btn')
      const emptyLinks = qs(root, '#empty-links')

      // El estado del chip activo vive en .active y en aria-pressed a la vez
      const setActiveChip = (val) => {
        root.querySelectorAll('#cat-list [data-cat]').forEach(b => {
          const on = (b.dataset.cat || '') === val
          b.classList.toggle('active', on)
          b.setAttribute('aria-pressed', String(on))
        })
      }

      // La busqueda viaja en ?q= para que se pueda compartir y sobreviva al
      // recargar. replaceState: escribir no debe llenar el historial.
      const CATALOG_PATH = /^\/(catalog|categoria\/|marca\/)/
      // Intencion de ?ofertas=1: no se pierde si los productos llegan antes que las
      // promociones; solo un cambio explicito del comprador la apaga.
      let ofertasWanted = new URLSearchParams(window.location.search).get('ofertas') === '1'
      const ofertasOn = () => ofertasWanted || !!root.querySelector('input[name="ofertas"]:checked')
      const withQuery = (path) => {
        const params = new URLSearchParams()
        const q = getSearchQuery()
        if (q) params.set('q', q)
        // "Ver promociones" sigue puesto al cambiar de categoria
        if (new URLSearchParams(window.location.search).get('promo') === '1') params.set('promo', '1')
        if (ofertasOn()) params.set('ofertas', '1')
        const qs = params.toString()
        return qs ? `${path}?${qs}` : path
      }
      const syncQueryToUrl = () => {
        // La vista sigue suscrita aunque este en cache detras de otra pagina
        if (!CATALOG_PATH.test(window.location.pathname)) return
        const url = new URL(window.location.href)
        const q = getSearchQuery()
        if (q) url.searchParams.set('q', q)
        else url.searchParams.delete('q')
        if (ofertasOn()) url.searchParams.set('ofertas', '1')
        else url.searchParams.delete('ofertas')
        const next = url.pathname + url.search
        if (next !== window.location.pathname + window.location.search) window.history.replaceState(null, '', next)
      }
      const urlQuery = new URLSearchParams(window.location.search).get('q')
      if (urlQuery && urlQuery !== getSearchQuery()) {
        setSearchQuery(urlQuery)
        const si = root.querySelector('#catalog-search')
        if (si) si.value = urlQuery
      }

      // ?ofertas=1 marca el filtro antes del primer pintado
      if (ofertasWanted) {
        root.querySelector('input[name="ofertas"]').checked = true
      }

      // Las metas SEO se calculan al pintar la ruta, casi siempre antes de que
      // llegue el catalogo: una categoria inventada quedaba indexable. Al llegar
      // los productos se recalculan una vez con la verdad.
      let seoSettled = false
      const settleSeo = () => {
        if (seoSettled || state.isLoading || !CATALOG_PATH.test(window.location.pathname)) return
        seoSettled = true
        const basePath = normalizePath(window.location.pathname)
        const seo = getSeoForRoute(basePath, basePath, state)
        applySeo({ title: seo.title, description: seo.description, canonicalPath: seo.canonicalPath || basePath, robots: seo.robots })
      }

      // El header mide 68px solo con cierto ancho (el boton Bolsa lo engorda):
      // la barra y la columna de filtros se pegan a su altura real
      const headerEl = root.querySelector('header')
      // Igual la navegacion inferior del movil: mide 4rem mas la zona segura del
      // iPhone, y la barra de Filtrar/Ordenar se le encimaba
      const mnavEl = root.querySelector('[data-mnav] nav')
      const headerObserver = new ResizeObserver(() => {
        if (headerEl?.offsetHeight) root.style.setProperty('--hdr-h', `${headerEl.offsetHeight}px`)
        if (mnavEl?.offsetHeight) root.style.setProperty('--mnav-h', `${mnavEl.offsetHeight}px`)
      })
      if (headerEl) headerObserver.observe(headerEl)
      if (mnavEl) headerObserver.observe(mnavEl)

      // -- Toolbar: se retira al bajar, vuelve al subir (solo movil) --
      const toolbar = root.querySelector('#catalog-toolbar')
      let lastScrollY = window.scrollY
      const onToolbarScroll = () => {
        const y = window.scrollY
        if (Math.abs(y - lastScrollY) < 8) return   // ignora el temblor del scroll
        toolbar?.classList.toggle('tb-hidden', y > lastScrollY && y > 260)
        lastScrollY = y
      }
      window.addEventListener('scroll', onToolbarScroll, { passive: true })

      // ── Reveal on scroll ──
      const io = new IntersectionObserver((entries) => {
        entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } })
      }, { threshold: 0.1 })
      root.querySelectorAll('.reveal').forEach(el => io.observe(el))

      // ── Catalog state persistence ──
      const CATALOG_STATE_KEY = 'gl_catalog_state'
      let savedCatalogState = null
      try {
        const raw = sessionStorage.getItem(CATALOG_STATE_KEY)
        if (raw) {
          sessionStorage.removeItem(CATALOG_STATE_KEY)
          savedCatalogState = JSON.parse(raw)
        }
      } catch { /* ignore */ }

      const saveCatalogStateWithScroll = () => {
        try {
          const scroll = window.scrollY || document.documentElement.scrollTop || 0
          const filters = {
            type: root.querySelector('#toolbar-controls select[name="type"]')?.value || '',
            size: root.querySelector('#toolbar-controls select[name="size"]')?.value || '',
            color: root.querySelector('#toolbar-controls select[name="color"]')?.value || '',
            minPrice: root.querySelector('#toolbar-controls input[name="minPrice"]')?.value || '',
            maxPrice: root.querySelector('#toolbar-controls input[name="maxPrice"]')?.value || '',
            sort: root.querySelector('#sort-select')?.value || '',
          }
          sessionStorage.setItem(CATALOG_STATE_KEY, JSON.stringify({ scroll, filters, currentPage }))
        } catch { /* ignore */ }
      }

      // Restore filters to hidden controls
      const restoreFilters = (filters) => {
        if (!filters) return
        if (filters.type) root.querySelectorAll('select[name="type"]').forEach(s => { s.value = filters.type })
        if (filters.size) root.querySelectorAll('select[name="size"]').forEach(s => { s.value = filters.size })
        if (filters.color) root.querySelectorAll('select[name="color"]').forEach(s => { s.value = filters.color })
        if (filters.minPrice) root.querySelectorAll('input[name="minPrice"]').forEach(i => { i.value = filters.minPrice })
        if (filters.maxPrice) root.querySelectorAll('input[name="maxPrice"]').forEach(i => { i.value = filters.maxPrice })
        if (filters.sort) {
          // Tambien los visibles: al volver de un producto decian "Recomendados" con otro orden puesto
          root.querySelectorAll('#sort-select, #sortSelect, #sortSelectBar').forEach(s => { s.value = filters.sort })
          syncSortLabel()
        }
      }

      // ── Pagination ──
      let currentPage = 1
      let allFilteredProducts = []

      // ── Render ──
      /**
       * Cascada de entrada al cambiar de categoría. Solo ahí: en búsqueda en
       * vivo se dispararía en cada tecla y en "cargar más" volvería a animar
       * las tarjetas que ya estaban en pantalla.
       */
      let cascadeTimer = null
      const animateCategoryChange = () => {
        const targets = [
          [grid, 'cat-enter-grid'],
          [root.querySelector('#hero-h1'), 'cat-enter'],
          [root.querySelector('#hero-desc'), 'cat-enter'],
        ]
        targets.forEach(([el, cls]) => {
          if (!el) return
          el.classList.remove(cls)
          void el.offsetWidth   // reinicia la animación si se cambia rápido de categoría
          el.classList.add(cls)
        })
        // Terminada la cascada se quita la clase para que las tarjetas vuelvan
        // a la entrada con el scroll (.pcard en style.css), que la cascada
        // tapa mientras está puesta.
        clearTimeout(cascadeTimer)
        cascadeTimer = setTimeout(() => grid?.classList.remove('cat-enter-grid'), 900)
      }

      // Al cambiar de filtro la lista se rehace desde la pagina 1, pero el
      // scroll se quedaba donde estaba: el comprador aterrizaba a media lista
      // del filtro anterior, viendo la fila 40 de unos resultados que empiezan
      // de nuevo. Volvemos al inicio de los resultados.
      //
      // Nunca hacia abajo: si ya estas arriba —o escribiendo en el buscador—
      // esto no hace nada. Y no corre durante la restauracion de estado, que
      // devuelve al comprador justo donde dejo el catalogo al abrir un producto.
      const scrollToResults = () => {
        // La seccion que envuelve al grid, no el grid: cuando no hay resultados
        // el grid se oculta, y un elemento sin display mide cero.
        const anchor = grid?.closest('section')
        if (!toolbar || !anchor || restoringState) return
        // Con el panel de filtros abierto el body esta fijo (lockScroll) y
        // window.scrollY vale 0: scrollTo no hace nada y al cerrar se volvia a
        // la posicion vieja. Se deja pendiente y se hace al cerrar el panel.
        if (document.body.style.position === 'fixed') { scrollAfterSheet = true; return }
        // El toolbar es sticky: su rect miente en cuanto se pega. La referencia
        // fiable es la seccion de resultados, que no lo es.
        const stickyOffset = window.matchMedia('(min-width: 768px)').matches ? (headerEl?.offsetHeight || 68) : 0
        const top = anchor.getBoundingClientRect().top + window.scrollY - toolbar.offsetHeight - stickyOffset
        if (window.scrollY <= top) return
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        window.scrollTo({ top: Math.max(0, top), behavior: reduced ? 'instant' : 'smooth' })
      }

      // Declarado aqui, arriba de renderGrid, porque scrollToResults lo lee.
      let restoringState = Boolean(savedCatalogState)
      let scrollAfterSheet = false

      const pickerInner = {
        size: (v) => escapeHtml(v),
        color: (v) => `<span class="swatch-chip" style="background:${escapeHtml(colorNameToHex(v))}"></span><span class="name">${escapeHtml(v)}</span>`,
      }
      const pickButton = (name, v) => `<button type="button" class="${name === 'size' ? 'size-pill' : 'swatch-btn min-h-11'}" data-pick="${name}" data-val="${escapeHtml(v)}" aria-pressed="false">${pickerInner[name](v)}</button>`
      const syncPickers = (lists, groups = {}) => {
        for (const [name, items] of Object.entries(lists)) {
          const wrap = root.querySelector(`#${name}-picks`)
          const sel = root.querySelector(`#filter-controls-mobile select[name="${name}"]`)
          if (!wrap || !sel) continue
          // Perfumes no tiene colores: sin opciones la seccion entera sobra
          wrap.closest('fieldset').hidden = !items.length
          // Tallas de varios tipos (Ropa, Cintura, Calzado, Perfume): cada grupo con su etiqueta
          const grouped = groups[name] && groups[name].length > 1 ? groups[name] : null
          const key = grouped ? grouped.map(g => `${g.label}:${g.sizes.join(',')}`).join('|') : items.join('|')
          if (wrap.dataset.items !== key) {
            wrap.dataset.items = key
            wrap.innerHTML = grouped
              ? grouped.map(g => `<div class="w-full"><p class="font-mono text-[11px] tracking-[0.18em] uppercase text-ink/55 mb-2">${escapeHtml(g.label)}</p><div class="flex flex-wrap gap-2">${g.sizes.map(v => pickButton(name, v)).join('')}</div></div>`).join('')
              : items.map(v => pickButton(name, v)).join('')
          }
          wrap.querySelectorAll('[data-pick]').forEach(b => {
            const on = b.dataset.val === sel.value
            b.classList.toggle('active', on)
            b.setAttribute('aria-pressed', String(on))
          })
        }
      }

      // ?promo de la ultima pintada: si la ruta cambia a otro valor, se repinta
      let lastPromoParam = null
      const renderPromoChip = (show) => {
        let chip = root.querySelector('#promo-chip')
        if (!show) { chip?.remove(); return }
        if (chip) return
        chip = document.createElement('div')
        chip.id = 'promo-chip'
        chip.className = 'mb-4'
        chip.innerHTML = `<button type="button" class="chip !text-[11px] !bg-brand !text-paper !border-brand" aria-label="Quitar filtro: en promoción">En promoción <span aria-hidden="true">&times;</span></button>`
        chip.querySelector('button').addEventListener('click', () => {
          const url = new URL(window.location.href)
          url.searchParams.delete('promo')
          window.history.replaceState(null, '', url.pathname + url.search)
          renderGrid({ resetPage: true })
        })
        grid.parentElement.insertBefore(chip, grid)
      }

      // Precio por rangos y "categoria primero". Los inputs de precio siguen
      // siendo la fuente de verdad (URL, Limpiar, pildoras); los chips solo los escriben.
      let priceKey = ''
      let priceList = []
      const syncPriceAndScope = (baseProducts, filters, currentTypes) => {
        const noPrice = { ...filters, minPrice: null, maxPrice: null, type: grid.dataset.multiTypeFilter ? '' : filters.type }
        priceList = priceRanges(applyFilters(baseProducts, noPrice).map(p => p.price))
        const fsPrice = root.querySelector('#fs-price')
        const wrap = root.querySelector('#price-picks')
        if (fsPrice && wrap) {
          fsPrice.hidden = !priceList.length
          const key = priceList.map(r => r.label).join('|')
          if (priceKey !== key) {
            priceKey = key
            wrap.innerHTML = priceList.map((r, i) => `<button type="button" class="chip !text-[11px]" data-price="${i}" aria-pressed="false">${escapeHtml(r.label)}</button>`).join('')
          }
          wrap.querySelectorAll('[data-price]').forEach(b => {
            const r = priceList[Number(b.dataset.price)]
            const on = r.min === filters.minPrice && r.max === filters.maxPrice
            b.classList.toggle('active', on)
            b.setAttribute('aria-pressed', String(on))
          })
        }
        // Una sola categoria activa: la de la URL (/categoria/A) o la del select
        const urlTypes = (grid.dataset.multiTypeFilter || '').split(',').filter(Boolean)
        // Paginas de marca fuera: elegir categoria ahi sacaria de la marca. Y una
        // vista con un solo tipo de prenda no tiene categoria que elegir.
        const noCat = !activeBrand && (urlTypes.length ? urlTypes.length !== 1 : !filters.type) && new Set(baseProducts.map(p => p.type)).size > 1
        const cats = root.querySelector('#sheet-cats')
        if (cats) {
          cats.hidden = !noCat
          const wanted = orderTypes(currentTypes)
          if (cats.dataset.types !== wanted.join('|')) {
            cats.dataset.types = wanted.join('|')
            root.querySelector('#sheet-cat-list').innerHTML = wanted.map(t => chipButton(t, false)).join('')
          }
        }
        // Celular: con una categoria ya elegida se cambia de categoria desde esta lista
        root.querySelector('#fs-cat')?.classList.toggle('max-lg:hidden', noCat || !!activeBrand)
        // Celular: Talla, Color y Precio esperan a la categoria. Escritorio: solo Talla.
        // Clases y no el atributo hidden: syncPickers ya lo usa para "sin opciones".
        root.querySelector('#fs-size')?.classList.toggle('hidden', noCat && !filters.size)
        root.querySelector('#fs-color')?.classList.toggle('max-lg:hidden', noCat)
        fsPrice?.classList.toggle('max-lg:hidden', noCat)
      }

      const renderGrid = (options = {}) => {
        const searchQuery = getSearchQuery()

        if (state.isLoading) {
          grid.innerHTML = skeletonGrid(PRODUCTS_PER_PAGE)
          loadMoreContainer.classList.add('hidden')
          emptyState.classList.add('hidden')
          return
        }

        // Antes de leer los filtros: sin nada en oferta el control no existe. Lo
        // pedido por la URL (ofertasWanted) sobrevive hasta que lleguen las promos.
        // Con "En promoción" puesto, Ofertas es un subconjunto: se oculta.
        const ofertasBox = root.querySelector('input[name="ofertas"]')
        const anySale = publicProducts.some(isOnSale)
        const promoOnlyNow = new URLSearchParams(window.location.search).get('promo') === '1' && publicProducts.some(p => p.promo)
        ofertasBox.checked = anySale && !promoOnlyNow && (ofertasBox.checked || ofertasWanted)
        root.querySelector('#fs-ofertas').hidden = !anySale || promoOnlyNow
        const ofertasChip = root.querySelector('#ofertas-chip')
        ofertasChip.classList.toggle('!hidden', !anySale || promoOnlyNow)
        ofertasChip.classList.toggle('active', ofertasBox.checked)
        ofertasChip.setAttribute('aria-pressed', String(ofertasBox.checked))

        const filters = getFilterState(root)

        // Update filter options dynamically
        const currentTypes = uniqueSorted(publicProducts.map(p => p.type))
        const currentSizes = sortSizes(publicProducts.flatMap(p => p.sizes || []))
        const currentColors = uniqueSorted(publicProducts.flatMap(p => p.colors || []))
        root.querySelectorAll('select[name="type"]').forEach(sel => {
          const curr = sel.value
          sel.innerHTML = `<option value="">Tipo</option>${currentTypes.map(x => `<option value="${escapeHtml(String(x))}">${escapeHtml(String(x))}</option>`).join('')}`
          if (curr && currentTypes.includes(curr)) sel.value = curr
        })
        root.querySelectorAll('select[name="size"]').forEach(sel => {
          const curr = sel.value
          sel.innerHTML = `<option value="">Talla</option>${currentSizes.map(x => `<option value="${escapeHtml(String(x))}">${escapeHtml(String(x))}</option>`).join('')}`
          if (curr && currentSizes.includes(curr)) sel.value = curr
        })
        root.querySelectorAll('select[name="color"]').forEach(sel => {
          const curr = sel.value
          sel.innerHTML = `<option value="">Color</option>${currentColors.map(x => `<option value="${escapeHtml(String(x))}">${escapeHtml(String(x))}</option>`).join('')}`
          if (curr && currentColors.includes(curr)) sel.value = curr
        })
        // Solo las tallas y colores que existen donde estas: en Pantalones no
        // tiene sentido ofrecer M o 100 ml. Lo ya elegido se queda a la vista.
        const scopeTypes = grid.dataset.multiTypeFilter ? grid.dataset.multiTypeFilter.split(',') : (filters.type ? [filters.type] : null)
        const scoped = publicProducts.filter(p => (!scopeTypes || scopeTypes.includes(p.type)) && (!activeBrand || isBrandOf(p, activeBrand)))
        const withChosen = (list, value) => (value && !list.includes(value) ? [...list, value] : list)
        const groupsOfSizes = sizeGroups(scoped)
        // Una talla ya elegida que no esta en esta vista se queda a la vista
        if (filters.size && !groupsOfSizes.some(g => g.sizes.includes(filters.size))) groupsOfSizes.push({ label: 'Elegida', sizes: [filters.size] })
        syncPickers({
          size: withChosen(sortSizes(scoped.flatMap(p => p.sizes || [])), filters.size),
          color: withChosen(uniqueSorted(scoped.flatMap(p => p.colors || [])), filters.color),
        }, { size: groupsOfSizes })

        {
          const wanted = orderTypes(currentTypes)
          const catList = root.querySelector('#cat-list')
          const listKey = `${wanted.join('|')}#${publicProducts.length}`
          if (catList && catList.dataset.key !== listKey) {
            catList.dataset.key = listKey
            catList.innerHTML = catListFor(currentTypes, publicProducts, '')
          }
          setActiveChip(grid.dataset.multiTypeFilter || filters.type || '')
        }

        settleSeo()
        syncQueryToUrl()

        // /categoria/Nada o /marca/nada: con el catalogo ya cargado se sabe que no
        // existe. Antes decia "Solo Nada." y una parrilla vacia.
        const urlTypesMissing = (grid.dataset.multiTypeFilter || '').split(',').filter(Boolean)
        // Sin productos (Supabase caido) no se sabe si existe: no se acusa a una categoria real
        const missingLabel = !publicProducts.length ? '' : urlTypesMissing.length && !urlTypesMissing.some(t => currentTypes.includes(t))
          ? urlTypesMissing.join(', ')
          : activeBrand && !publicProducts.some(p => isBrandOf(p, activeBrand)) ? brandName : ''
        if (missingLabel) {
          const h1 = root.querySelector('#hero-h1')
          const desc = root.querySelector('#hero-desc')
          if (h1) h1.innerHTML = `No encontramos <span class="text-brand">«${escapeHtml(missingLabel)}»</span>`
          if (desc) desc.textContent = activeBrand ? 'Por ahora esa marca no está disponible en el catálogo.' : 'Por ahora esa categoría no está disponible en el catálogo.'
          grid.innerHTML = ''
          grid.classList.add('hidden')
          loadMoreContainer.classList.add('hidden')
          emptyState.classList.remove('hidden')
          emptyMsg.textContent = 'Te invitamos a explorar estas categorías:'
          clearSearchBtn.classList.add('hidden')
          seeAllBtn.classList.remove('hidden')
          emptyLinks.innerHTML = orderTypes(currentTypes)
            // Botones con data-cat y no enlaces: la vista del catalogo esta en
            // cache y navegar a otra /categoria/ la restauraria tal cual
            .map(t => `<button type="button" class="chip !text-[11px]" data-cat="${escapeHtml(t)}">${escapeHtml(t)}</button>`).join('')
          emptyLinks.classList.remove('hidden')
          return
        }
        emptyLinks.classList.add('hidden')

        // El nombre real de la marca solo se sabe con productos en mano: en el
        // primer paint el H1 sale del slug, y "collor-s" se lee "Collor S". En
        // cuanto llega la base se corrige, una sola vez.
        if (activeBrand && grid.dataset.brandHero !== activeBrand) {
          const suyos = publicProducts.filter((p) => isBrandOf(p, activeBrand))
          if (suyos.length) {
            grid.dataset.brandHero = activeBrand
            const nombre = productBrand(suyos[0].name)
            const h1 = root.querySelector('#hero-h1')
            const desc = root.querySelector('#hero-desc')
            if (h1) h1.innerHTML = `Solo <span class="text-brand">${escapeHtml(nombre)}</span>.`
            if (desc) desc.textContent = brandIntro(nombre, suyos)
          }
        }

        // El filtro que viene de la URL vive en grid.dataset.multiTypeFilter, no en
        // el <select>. En cuanto las <option> existen se refleja tambien ahi, para
        // que el panel de filtros muestre la categoria activa.
        const urlTypes = (grid.dataset.multiTypeFilter || '').split(',').filter(Boolean)
        if (urlTypes.length === 1 && currentTypes.includes(urlTypes[0])) {
          root.querySelectorAll('select[name="type"]').forEach(sel => { sel.value = urlTypes[0] })
        }

        if (options.resetPage) {
          currentPage = 1
          scrollToResults()
        }

        // Filter products
        let baseProducts = searchQuery ? searchProducts(searchQuery) : publicProducts
        // La marca acota antes que nada: /marca/wrangler es el universo de la
        // pagina, y dentro de el siguen valiendo categoria, talla y color.
        if (activeBrand) baseProducts = baseProducts.filter((p) => isBrandOf(p, activeBrand))
        // ?promo=1 (boton de la franja): solo lo que esta en promocion. Sin promo en
        // curso se ignora y se ve todo, en vez de una parrilla vacia.
        lastPromoParam = new URLSearchParams(window.location.search).get('promo')
        const promoOnly = lastPromoParam === '1' && publicProducts.some(p => p.promo)
        if (promoOnly) baseProducts = baseProducts.filter(p => p.promo)
        renderPromoChip(promoOnly)
        const multiTypeFilter = grid.dataset.multiTypeFilter
        if (multiTypeFilter) {
          const allowedTypes = multiTypeFilter.split(',')
          baseProducts = baseProducts.filter(p => allowedTypes.includes(p.type))
          allFilteredProducts = applyFilters(baseProducts, { ...filters, type: '' })
        } else {
          allFilteredProducts = applyFilters(baseProducts, filters)
        }
        syncPriceAndScope(baseProducts, filters, currentTypes)

        // "Recomendados" agrupa por categoria y deshacia el orden de relevancia de
        // la busqueda: con una busqueda puesta manda la relevancia
        if (searchQuery && !filters.sort) {
          const rank = new Map(baseProducts.map((p, i) => [p.id, i]))
          allFilteredProducts.sort((a, b) => rank.get(a.id) - rank.get(b.id))
        }

        // Update UI meta
        updateMeta()

        if (allFilteredProducts.length === 0) {
          grid.innerHTML = ''
          grid.classList.add('hidden')
          emptyState.classList.remove('hidden')
          loadMoreContainer.classList.add('hidden')
          const f = getFilterState(root)
          // Donde se busco: la categoria (o marca) acota igual que la busqueda,
          // y el mensaje tiene que nombrar las dos para que se entienda el cero
          const scope = activeBrand ? brandName : (grid.dataset.multiTypeFilter || f.type || '').replace(/,/g, ', ')
          const hasActiveFilters = !!(scope || f.size || f.color || f.minPrice || f.maxPrice || f.ofertas)
          if (searchQuery) {
            emptyMsg.textContent = scope
              ? `No hay \u00AB${searchQuery}\u00BB en ${scope}.`
              : `No hay resultados para \u00AB${searchQuery}\u00BB.`
          } else if (hasActiveFilters) {
            emptyMsg.textContent = 'No hay productos con estos filtros.'
          } else {
            emptyMsg.textContent = 'Intenta con otra categor\u00EDa.'
          }
          clearSearchBtn.classList.toggle('hidden', !searchQuery)
          seeAllBtn.classList.toggle('hidden', !hasActiveFilters)
          return
        }

        grid.classList.remove('hidden')
        emptyState.classList.add('hidden')

        const productsToShow = currentPage * PRODUCTS_PER_PAGE
        const visible = allFilteredProducts.slice(0, productsToShow)
        const hasMore = productsToShow < allFilteredProducts.length

        grid.innerHTML = visible.map((p, idx) => productCard(p, idx)).join('')

        if (hasMore) {
          loadMoreContainer.classList.remove('hidden')
          const remaining = allFilteredProducts.length - visible.length
          const pageCaption = root.querySelector('#page-caption')
          const remainingCaption = root.querySelector('#remaining-caption')
          if (pageCaption) pageCaption.textContent = `P\u00E1gina ${currentPage} \u00B7 ${visible.length} de ${allFilteredProducts.length}`
          if (remainingCaption) remainingCaption.textContent = `${remaining} piezas m\u00E1s`
        } else {
          loadMoreContainer.classList.add('hidden')
        }

      }

      // Update toolbar meta info
      function updateMeta() {
        const activeType = root.querySelector('#toolbar-controls select[name="type"]')?.value || ''
        const count = allFilteredProducts.length
        const searchQuery = getSearchQuery()

        // Result count
        const resultEl = root.querySelector('#resultCount')
        const resultElMobile = root.querySelector('#resultCountMobile')
        // Dentro del campo de busqueda solo cabe el numero; el contexto ya esta a la vista
        if (resultEl) {
          resultEl.textContent = count
          resultEl.title = `${count} ${count === 1 ? 'resultado' : 'resultados'}${searchQuery ? ` para «${searchQuery}»` : ''}`
        }
        const heroCount = root.querySelector('#resultCountHero')
        if (heroCount) heroCount.textContent = `${count} ${count === 1 ? 'pieza' : 'piezas'}`
        if (resultElMobile) {
          let mtext = `${count} resultado${count !== 1 ? 's' : ''}`
          if (searchQuery) mtext += ` \u00B7 \u00AB${searchQuery}\u00BB`
          if (activeType) mtext += ` \u00B7 ${activeType}`
          resultElMobile.textContent = mtext
        }
        // Primary CTA in filter sheet: reflect live result count
        const sheetCountEl = root.querySelector('#sheet-result-count')
        if (sheetCountEl) sheetCountEl.textContent = `Ver ${count} ${count === 1 ? 'producto' : 'productos'}`

        // Hero meta
        const heroMeta = root.querySelector('#hero-meta')
        if (heroMeta) heroMeta.textContent = `${publicProducts.length} piezas`

        // Advanced filter badges (size, color, minPrice, maxPrice)
        const f = getFilterState(root)
        const advancedCount = [f.size, f.color, f.minPrice, f.maxPrice, f.ofertas].filter(Boolean).length

        // Minimo mayor que maximo da cero resultados: se dice por que
        const priceHint = root.querySelector('#price-hint')
        if (priceHint) {
          priceHint.textContent = f.minPrice != null && f.maxPrice != null && f.minPrice > f.maxPrice
            ? 'El mínimo es mayor que el máximo.'
            : ''
        }

        root.querySelectorAll('#filters-badge, #filters-badge-bar').forEach(badge => {
          badge.textContent = advancedCount
          badge.classList.toggle('hidden', !advancedCount)
          if (badge.id === 'filters-badge-bar') badge.classList.toggle('inline-flex', advancedCount > 0)
        })

        // Filtros activos visibles y removibles sin abrir el panel (movil)
        const activeWrap = root.querySelector('#active-filters')
        if (activeWrap) {
          const pills = []
          if (searchQuery) pills.push(['search', `Búsqueda: ${searchQuery}`])
          if (f.size) pills.push(['size', `Talla ${f.size}`])
          if (f.color) pills.push(['color', f.color])
          if (f.minPrice) pills.push(['minPrice', `Desde ${formatMoney(f.minPrice)}`])
          if (f.maxPrice) pills.push(['maxPrice', `Hasta ${formatMoney(f.maxPrice)}`])
          if (f.ofertas) pills.push(['ofertas', 'Ofertas'])
          activeWrap.innerHTML = pills
            .map(([name, label]) => `<button type="button" class="chip flex-shrink-0 !text-[11px] max-w-full" data-clear-filter="${name}" aria-label="Quitar ${name === 'search' ? 'búsqueda' : 'filtro'} ${escapeHtml(label)}"><span class="truncate">${escapeHtml(label)}</span> ✕</button>`)
            .join('')
          activeWrap.classList.toggle('hidden', pills.length === 0)
          activeWrap.classList.toggle('flex', pills.length > 0)
          // En celular la barra solo muestra estas pastillas: sin filtros quedaba una franja vacia
          root.querySelector('#catalog-toolbar')?.classList.toggle('tb-empty', pills.length === 0)
        }
      }

      // ── Chip filters ──
      on(root, 'click', '[data-cat]', (ev, btn) => {
        ev.preventDefault()
        ev.stopPropagation()
        const val = btn.dataset.cat || ''
        setActiveChip(val)

        // Sync to hidden select
        root.querySelectorAll('select[name="type"]').forEach(s => { s.value = val })
        // Clear multi-type
        delete grid.dataset.multiTypeFilter
        activeBrand = ''

        // URL sync
        const path = val ? `/categoria/${encodeURIComponent(val)}` : '/catalog'
        window.history.replaceState(null, '', withQuery(path))
        seoSettled = false   // title y canonical siguen a la url nueva

        // Update hero
        const h1 = root.querySelector('#hero-h1')
        const desc = root.querySelector('#hero-desc')
        const safeVal = escapeHtml(val)
        if (h1) h1.innerHTML = val ? `Solo <span class="text-brand">${safeVal}</span>.` : `Todo el <span class="text-brand">cat\u00E1logo</span>.`
        if (desc) desc.textContent = val ? (TYPE_DESCRIPTIONS[val] || `Explora nuestra selecci\u00F3n de ${val.toLowerCase()}.`) : 'Camisas, pantalones, polos, zapatos y perfumes de marca, seleccionados por nuestro equipo. Enviamos a todo M\u00e9xico; rec\u00edbelo en 2 a 6 d\u00edas h\u00e1biles.'

        renderGrid({ resetPage: true })
        animateCategoryChange()
        // "Todo" no deja nada que afinar en la hoja: se cierra y muestra el catalogo
        if (!val && mobilePanel?.contains(btn)) closeSheet()
      })

      // ── Sort ──
      const syncSortLabel = () => {
        const bar = root.querySelector('#sortSelectBar')
        const label = root.querySelector('#sort-bar-label')
        // Orden por defecto: "Ordenar" (el boton); si no, el nombre corto de la opcion elegida
        if (bar && label) label.textContent = bar.value ? ({ 'price-asc': 'Menor precio', 'price-desc': 'Mayor precio' }[bar.value] || 'Ordenar') : 'Ordenar'
      }
      on(root, 'change', '#sortSelect, #sortSelectBar', (ev, el) => {
        root.querySelectorAll('#sortSelect, #sortSelectBar, #sort-select').forEach(s => { if (s !== el) s.value = el.value })
        syncSortLabel()
        renderGrid({ resetPage: true })
      })

      // ── Filter sheet (works on all breakpoints) ──
      // Dialogo de verdad: foco dentro al abrir, Tab no se escapa, Esc y el
      // fondo cierran, y al cerrar el foco vuelve al boton que lo abrio.
      const mobilePanel = root.querySelector('#filter-controls-mobile')
      const sheetBackdrop = root.querySelector('#sheet-backdrop')
      let sheetTrigger = null
      const sheetFocusables = () => [...mobilePanel.querySelectorAll('select, input, button')].filter(el => !el.disabled && el.getClientRects().length)
      const openSheet = () => {
        if (!mobilePanel || mobilePanel.classList.contains('open')) return
        sheetTrigger = document.activeElement
        toolbar?.classList.remove('tb-hidden')
        mobilePanel.inert = false
        mobilePanel.classList.add('open', 'force-show')
        if (sheetBackdrop) { sheetBackdrop.classList.add('open', 'force-show') }
        lockScroll()
        sheetFocusables()[0]?.focus({ preventScroll: true })
      }
      const closeSheet = () => {
        if (!mobilePanel?.classList.contains('open')) return
        mobilePanel.classList.remove('open', 'force-show')
        mobilePanel.inert = true
        if (sheetBackdrop) { sheetBackdrop.classList.remove('open', 'force-show') }
        unlockScroll()
        if (sheetTrigger?.isConnected) sheetTrigger.focus({ preventScroll: true })
        sheetTrigger = null
        if (scrollAfterSheet) { scrollAfterSheet = false; scrollToResults() }
      }
      // Al salir de la ruta con el panel abierto, la vista queda en cache: se
      // cierra sin desbloquear (el router ya lo hizo) ni mover el foco a algo oculto
      const offRoute = onRouteChange(() => {
        if (!mobilePanel?.classList.contains('open')) return
        mobilePanel.classList.remove('open', 'force-show')
        mobilePanel.inert = true
        sheetBackdrop?.classList.remove('open', 'force-show')
        sheetTrigger = null
        scrollAfterSheet = false
      })
      // La vista vive en cache: /catalog -> /catalog?promo=1 (boton de la franja)
      // no la vuelve a montar, asi que el cambio de ?promo se repinta aqui.
      const offPromoRoute = onRouteChange(() => {
        if (!CATALOG_PATH.test(window.location.pathname)) return
        const params = new URLSearchParams(window.location.search)
        const ofertasUrl = params.get('ofertas') === '1'
        const ofertasChanged = ofertasUrl !== ofertasOn()
        if (params.get('promo') === lastPromoParam && !ofertasChanged) return
        if (ofertasChanged) {
          ofertasWanted = ofertasUrl
          root.querySelector('input[name="ofertas"]').checked = ofertasUrl
        }
        renderGrid({ resetPage: true })
      })
      mobilePanel?.addEventListener('keydown', (e) => {
        // En escritorio el panel es una columna mas: Tab tiene que poder salir
        if (!mobilePanel.classList.contains('open')) return
        if (e.key === 'Escape') { e.preventDefault(); closeSheet(); return }
        if (e.key !== 'Tab') return
        const items = sheetFocusables()
        const first = items[0]
        const last = items[items.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      })

      root.querySelector('#open-filters-btn')?.addEventListener('click', () => openSheet())
      root.querySelector('#open-filters-bar')?.addEventListener('click', () => openSheet())
      root.querySelector('#close-filters')?.addEventListener('click', closeSheet)
      root.querySelector('#close-filters-x')?.addEventListener('click', closeSheet)

      // En escritorio el mismo panel es la columna fija: ni dialogo ni inert
      const lgMq = window.matchMedia('(min-width: 64rem)')
      const syncPanelMode = () => {
        if (!mobilePanel) return
        if (lgMq.matches) {
          closeSheet()
          mobilePanel.inert = false
          mobilePanel.setAttribute('role', 'region')
          mobilePanel.removeAttribute('aria-modal')
        } else {
          mobilePanel.setAttribute('role', 'dialog')
          mobilePanel.setAttribute('aria-modal', 'true')
          if (!mobilePanel.classList.contains('open')) mobilePanel.inert = true
        }
      }
      syncPanelMode()
      lgMq.addEventListener('change', syncPanelMode)
      sheetBackdrop?.addEventListener('click', closeSheet)

      const clearSearch = () => {
        setSearchQuery('')
        const si = root.querySelector('#catalog-search')
        if (si) si.value = ''
      }

      // Reset unico: lo usan el panel, el boton de escritorio y el estado vacio.
      // No cierra el panel: "Limpiar" ahi es para volver a elegir, no para salir.
      const resetAllFilters = ({ keepSearch = false } = {}) => {
        root.querySelectorAll('select[name="type"], select[name="size"], select[name="color"], #sort-select, #sortSelect, #sortSelectBar').forEach(sel => sel.selectedIndex = 0)
        syncSortLabel()
        root.querySelectorAll('input[name="minPrice"], input[name="maxPrice"]').forEach(inp => { inp.value = '' })
        root.querySelector('input[name="ofertas"]').checked = false
        ofertasWanted = false
        if (!keepSearch) clearSearch()
        delete grid.dataset.multiTypeFilter
        activeBrand = ''
        setActiveChip('')
        const h1 = root.querySelector('#hero-h1')
        const desc = root.querySelector('#hero-desc')
        if (h1) h1.innerHTML = `Todo el <span class="text-brand">catálogo</span>.`
        if (desc) desc.textContent = 'Camisas, pantalones, polos, zapatos y perfumes de marca, seleccionados por nuestro equipo. Enviamos a todo México; recíbelo en 2 a 6 días hábiles.'
        window.history.replaceState(null, '', withQuery('/catalog'))
        seoSettled = false   // title y canonical siguen a la url nueva
        renderGrid({ resetPage: true })
      }

      // La busqueda tiene su propia pildora: limpiar filtros no la borra
      root.querySelector('#reset-filters-mobile')?.addEventListener('click', () => resetAllFilters({ keepSearch: true }))
      root.querySelector('[data-reset-filters]')?.addEventListener('click', () => resetAllFilters({ keepSearch: true }))

      // Rango de precio: escribe los mismos inputs que antes llenaba el comprador
      on(root, 'click', '[data-price]', (ev, btn) => {
        const r = priceList[Number(btn.dataset.price)]
        if (!r) return
        const f = getFilterState(root)
        const same = r.min === f.minPrice && r.max === f.maxPrice
        const set = (name, v) => root.querySelectorAll(`input[name="${name}"]`).forEach(i => { i.value = same || v == null ? '' : v })
        set('minPrice', r.min)
        set('maxPrice', r.max)
        applyControl(root.querySelector('#filter-controls-mobile input[name="maxPrice"]'))
      })

      // Tocar la talla o el color activo lo quita
      on(root, 'click', '[data-pick]', (ev, btn) => {
        const sel = root.querySelector(`#filter-controls-mobile select[name="${btn.dataset.pick}"]`)
        if (!sel) return
        sel.value = sel.value === btn.dataset.val ? '' : btn.dataset.val
        applyControl(sel)
      })
      seeAllBtn.addEventListener('click', () => resetAllFilters())
      clearSearchBtn.addEventListener('click', () => {
        clearSearch()
        renderGrid({ resetPage: true })
      })

      // Quitar un filtro suelto desde su pildora
      on(root, 'click', '[data-clear-filter]', (ev, btn) => {
        ev.preventDefault()
        if (btn.dataset.clearFilter === 'search') clearSearch()
        else if (btn.dataset.clearFilter === 'ofertas') { root.querySelector('input[name="ofertas"]').checked = false; ofertasWanted = false }
        else root.querySelectorAll(`[name="${btn.dataset.clearFilter}"]`).forEach(el => { el.value = '' })
        renderGrid({ resetPage: true })
      })

      // ── Filter change (from mobile sheet selects) ──
      const applyControl = (el) => {
        const name = el.getAttribute('name')
        const val = el.value
        if (name === 'ofertas') { ofertasWanted = false; renderGrid({ resetPage: true }); return }
        // Sync across all panels
        root.querySelectorAll(`[name="${name}"]`).forEach(s => { if (s !== el) s.value = val })

        if (name === 'type') {
          // Solo cambiar de categoria saca de /marca/x: elegir talla en Wrangler
          // mostraba tallas de todo el catalogo con el titulo "Solo Wrangler"
          delete grid.dataset.multiTypeFilter
          activeBrand = ''
          const path = val ? `/categoria/${encodeURIComponent(val)}` : '/catalog'
          window.history.replaceState(null, '', withQuery(path))
          seoSettled = false   // title y canonical siguen a la url nueva
          setActiveChip(val)
        }

        renderGrid({ resetPage: true })
        if (name === 'type') animateCategoryChange()
      }
      on(root, 'change', '#filter-controls-mobile select, #filter-controls-mobile input, #catalog-toolbar select[name="size"]', (ev, el) => applyControl(el))
      // El precio cuenta mientras se escribe, no solo al salir del campo
      let priceTimer
      on(root, 'input', '#filter-controls-mobile input', (ev, el) => {
        if (el.type === 'checkbox') return
        clearTimeout(priceTimer)
        priceTimer = setTimeout(() => applyControl(el), 250)
      })

      // Chip de la barra: mueve la misma casilla del panel, asi las dos vistas no se separan
      root.querySelector('#ofertas-chip').addEventListener('click', () => {
        const box = root.querySelector('input[name="ofertas"]')
        box.checked = !box.checked
        applyControl(box)
      })

      // ── Search (live filter) ──
      const searchInput = root.querySelector('#catalog-search')

      if (searchInput) {
        let searchTimeout
        searchInput.addEventListener('input', (e) => {
          clearTimeout(searchTimeout)
          searchTimeout = setTimeout(() => {
            setSearchQuery(e.target.value.trim())
            renderGrid({ resetPage: true })
          }, 200)
        })
        searchInput.addEventListener('keypress', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            clearTimeout(searchTimeout)
            setSearchQuery(e.target.value.trim())
            renderGrid({ resetPage: true })
            searchInput.blur()
          }
        })
        searchInput.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') searchInput.blur()
        })
      }

      // ── Load more ──
      loadMoreBtn.addEventListener('click', () => {
        currentPage++
        const productsToShow = currentPage * PRODUCTS_PER_PAGE
        const visible = allFilteredProducts.slice(0, productsToShow)
        const hasMore = productsToShow < allFilteredProducts.length
        const newProducts = allFilteredProducts.slice((currentPage - 1) * PRODUCTS_PER_PAGE, productsToShow)
        grid.insertAdjacentHTML('beforeend', newProducts.map((p, idx) => productCard(p, (currentPage - 1) * PRODUCTS_PER_PAGE + idx)).join(''))
        if (hasMore) {
          const remaining = allFilteredProducts.length - visible.length
          const pageCaption = root.querySelector('#page-caption')
          const remainingCaption = root.querySelector('#remaining-caption')
          if (pageCaption) pageCaption.textContent = `P\u00E1gina ${currentPage} \u00B7 ${visible.length} de ${allFilteredProducts.length}`
          if (remainingCaption) remainingCaption.textContent = `${remaining} piezas m\u00E1s`
        } else {
          loadMoreContainer.classList.add('hidden')
        }
      })

      // ── Store subscribe ──
      const unsubscribe = subscribe((newState) => {
        state = newState
        publicProducts = state.products.filter(p => p.badge !== 'Borrador')
        if (!restoringState) renderGrid()
      })

      // ── Initial render + state restore ──
      setTimeout(() => {
        if (savedCatalogState?.filters) restoreFilters(savedCatalogState.filters)
        if (savedCatalogState?.currentPage) currentPage = savedCatalogState.currentPage

        renderGrid()

        // Sync chip to restored/initial type filter
        const activeType = root.querySelector('#toolbar-controls select[name="type"]')?.value || ''
        if (activeType) setActiveChip(activeType)

        if (savedCatalogState?.scroll != null && savedCatalogState.scroll > 10) {
          const targetY = savedCatalogState.scroll
          requestAnimationFrame(() => {
            window.scrollTo({ top: targetY, behavior: 'instant' })
            document.documentElement.scrollTop = targetY
            document.body.scrollTop = targetY
            setTimeout(() => {
              window.scrollTo({ top: targetY, behavior: 'instant' })
              document.documentElement.scrollTop = targetY
              document.body.scrollTop = targetY
              restoringState = false
            }, 350)
          })
        } else {
          restoringState = false
        }
      }, 100)

      // ── Pending quickview from home ──
      const pendingQv = sessionStorage.getItem('gl_pending_quickview')
      if (pendingQv) {
        sessionStorage.removeItem('gl_pending_quickview')
        setTimeout(() => {
          const btn = root.querySelector(`[data-quickview="${pendingQv}"]`)
          if (btn) btn.click()
        }, 200)
      }

      // ── Deep link backward compat ──
      const params = new URLSearchParams(window.location.search)
      const pId = params.get('p')
      if (pId) {
        // El link viejo trae el uuid; se navega al slug para no dejar al
        // usuario en una url que no es la canonica.
        const target = findProductByPath(getState().products, pId)
        navigate(target ? productPath(target) : `/producto/${pId}`)
        return
      }

      // ── Type filter from sessionStorage or URL ──
      const pendingTypeFilter = sessionStorage.getItem('gl_pending_type_filter')
      let urlTypeFilter = null
      if (basePath.startsWith('/categoria/')) {
        urlTypeFilter = safeDecode(basePath.split('/categoria/')[1]) || null
      }
      const filterToApply = pendingTypeFilter || urlTypeFilter
      if (filterToApply) {
        if (pendingTypeFilter) sessionStorage.removeItem('gl_pending_type_filter')
        // No se puede aplicar escribiendo en el <select>: sus <option> se construyen
        // con los productos, que en el primer paint aun no han llegado de Supabase, y
        // asignar un valor que no existe como opcion lo deja en cadena vacia sin dar
        // error — el filtro se perdia y la categoria acababa mostrando todo el
        // catalogo. grid.dataset.multiTypeFilter filtra por p.type directamente, sin
        // depender del DOM; renderGrid sincroniza el <select> y el chip cuando puede.
        grid.dataset.multiTypeFilter = filterToApply.split(',').map(t => t.trim()).filter(Boolean).join(',')
        renderGrid({ resetPage: true })
      }

      // ── Card/quickview clicks ──
      on(root, 'click', 'a[href^="/producto/"]', () => saveCatalogStateWithScroll())

      on(root, 'click', '[data-quickview]', (ev, btn) => {
        ev.preventDefault()
        ev.stopPropagation()
        const product = publicProducts.find(p => p.id === btn.dataset.quickview)
        if (!product) return
        saveCatalogStateWithScroll()
        navigate(productPath(product))
      })

      on(root, 'click', '[data-quick-add]', (ev, btn) => {
        const quickAddContainer = root.querySelector('#quick-add-container')
        handleQuickAdd(ev, btn, quickAddContainer)
      })

      const offTilt = initTilt(grid, '.pcard')

      // ── Cleanup ──
      return () => {
        offTilt()
        window.removeEventListener('scroll', onToolbarScroll)
        lgMq.removeEventListener('change', syncPanelMode)
        headerObserver.disconnect()
        unsubscribe()
        offRoute()
        offPromoRoute()
        clearTimeout(priceTimer)
      }
    },
  }
}

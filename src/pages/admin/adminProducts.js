import { adminLogout, addProduct, updateProduct, deleteProduct, uploadProductImage, getCategoryNames, subscribe, getSizeGuides } from '../../store/index.js'
import { findSizeGuide, guideLabel } from '../../utils/sizeGuides.js'
import { navigate } from '../../core/router.js'
import { rankProducts } from '../../store/searchRank.js'
import { on, qs, lockScroll, unlockScroll } from '../../utils/dom.js'
import { showToast } from '../../utils/toast.js'
import { parseList, isPerfumeCategory, isShoeCategory, matchesStockFilter, productCounts } from './adminProductsData.js'
import { productCard, productCardMobile } from './adminProductCard.js'
import { productFormHTML, colorBadgesHTML } from './adminProductForm.js'
import { productBrand, productModel } from '../../utils/productCopy.js'
import { confirmDelete } from './adminConfirm.js'
import { escapeHtml as esc } from '../../utils/sanitize.js'
import { ICON } from './adminIcons.js'
import { glideSeg, glideTabs } from './adminGlide.js'

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const MAX_IMAGE_SIZE_MB   = 5
const MAX_IMAGE_SIZE_BYTES = MAX_IMAGE_SIZE_MB * 1024 * 1024

const TOGGLE_PUBLISH_HANDLER_KEY = '__glAdminTogglePublishHandler'
const ADMIN_PRODUCTS_STATE_KEY = 'gl_admin_products_state'

function readAdminProductsState(allTypes) {
  try {
    const raw = sessionStorage.getItem(ADMIN_PRODUCTS_STATE_KEY)
    if (!raw) return null

    const parsed = JSON.parse(raw)
    const allowedStatus = new Set(['all', 'published', 'draft'])
    const allowedStock = new Set(['all', 'in-stock', 'low', 'out', 'infinite'])
    const savedFilters = parsed?.filters || {}

    return {
      searchTerm: typeof parsed?.searchTerm === 'string' ? parsed.searchTerm : '',
      currentPage: Number.isFinite(parsed?.currentPage) && parsed.currentPage > 0 ? parsed.currentPage : 1,
      filters: {
        type: typeof savedFilters.type === 'string' && (savedFilters.type === 'all' || allTypes.includes(savedFilters.type)) ? savedFilters.type : 'all',
        status: typeof savedFilters.status === 'string' && allowedStatus.has(savedFilters.status) ? savedFilters.status : 'all',
        stock: typeof savedFilters.stock === 'string' && allowedStock.has(savedFilters.stock) ? savedFilters.stock : 'all',
      },
    }
  } catch {
    return null
  }
}

function saveAdminProductsState(state) {
  try {
    sessionStorage.setItem(ADMIN_PRODUCTS_STATE_KEY, JSON.stringify(state))
  } catch {
    // ignore storage errors
  }
}

export function pageAdminProducts(state) {
  const productCount = state.products.length
  const allTypes = [...new Set(state.products.map(p => (p.type || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'))
  
  // Extract unique colors from all products (passed to form for quick-select badges)
  const collectColors = () => [...new Set(state.products.flatMap(p => p.colors || []).map(c => c.trim()))].sort()
  let allColors = collectColors()
  const allBrands = [...new Set(state.products.map(p => productBrand(p.name)))].filter(b => b !== 'G&L').sort()

  // Get dynamic categories from DB (falls back to hardcoded in the form)
  const dynamicCategories = getCategoryNames()

  const counts = productCounts(state.products)

  return {
    title: 'Productos | Admin G&L',
    html: `
      <div class="admin-view-in space-y-5">
        <!-- Resumen clicable + Agregar -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div id="stock-summary" role="group" aria-label="Resumen de existencias" class="bg-paper rounded-3xl border border-line shadow-card grid grid-cols-3 divide-x divide-line overflow-hidden flex-1 max-w-2xl">
            <button type="button" data-seg="all" aria-pressed="false" class="px-5 py-3 text-left transition-colors hover:bg-canvas">
              <span class="block text-[12px] font-medium text-muted">Productos</span>
              <span id="kpi-total" class="block font-display font-bold text-ink text-[22px] tnum">${counts.total}</span>
            </button>
            <button type="button" data-seg="low" aria-pressed="false" class="px-5 py-3 text-left transition-colors hover:bg-canvas">
              <span class="block text-[12px] font-medium text-muted">Stock bajo</span>
              <span id="kpi-low" class="block font-display font-bold ${counts.low > 0 ? 'text-warn' : 'text-ink'} text-[22px] tnum">${counts.low}</span>
            </button>
            <button type="button" data-seg="out" aria-pressed="false" class="px-5 py-3 text-left transition-colors hover:bg-canvas">
              <span class="block text-[12px] font-medium text-muted">Agotados</span>
              <span id="kpi-out" class="block font-display font-bold ${counts.out > 0 ? 'text-bad' : 'text-ink'} text-[22px] tnum">${counts.out}</span>
            </button>
          </div>
          <button type="button" id="toggle-form-btn" class="adm-btn adm-btn-primary shrink-0">
            ${ICON.plus('w-[18px] h-[18px]')}
            <span id="toggle-form-text">Agregar producto</span>
          </button>
        </div>

        <!-- Table card -->
        <section class="bg-paper rounded-3xl border border-line shadow-card">
          <!-- Pestañas de estado -->
          <div id="status-tabs" role="tablist" aria-label="Estado del producto" class="flex items-end gap-5 overflow-x-auto overflow-y-hidden adm-scroll-thin px-5 no-scrollbar border-b border-line">
            ${[['all', 'Todos', counts.total], ['published', 'Publicados', counts.published], ['draft', 'Borradores', counts.draft]].map(([v, label, n]) => `
            <button type="button" role="tab" data-status="${v}" aria-selected="false" class="shrink-0 inline-flex items-center gap-1.5 h-11 border-b-2 border-transparent text-[13px] font-semibold text-muted hover:text-ink transition-colors aria-selected:text-ink">${label}<span data-tab-count="${v}" class="tnum text-muted font-medium">${n}</span></button>`).join('')}
          </div>

          <!-- Toolbar -->
          <div class="p-4 flex flex-col lg:flex-row lg:items-center gap-3 border-b border-line">
            <div class="relative flex-1 min-w-0">
              <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none">${ICON.search('w-[18px] h-[18px]')}</span>
              <input id="search-products" type="text" class="adm-fld pl-10" placeholder="Buscar producto..." aria-label="Buscar producto" />
            </div>
            <div class="flex flex-wrap items-center gap-2 shrink-0">
              <select id="filter-type" aria-label="Categoría" class="adm-fld w-auto min-w-[120px]">
                <option value="all">Categoría</option>
                ${allTypes.map(type => `<option value="${esc(type)}">${esc(type)}</option>`).join('')}
              </select>
              <select id="filter-stock" aria-label="Stock" class="adm-fld w-auto min-w-[110px]">
                <option value="all">Stock</option>
                <option value="in-stock">Con stock</option>
                <option value="low">Bajo stock</option>
                <option value="out">Agotados</option>
                <option value="infinite">Infinito</option>
              </select>
              <button type="button" id="clear-filters" class="hidden adm-btn adm-btn-ghost h-9 px-3 text-[13px]">
                ${ICON.close('w-4 h-4')} Limpiar
              </button>
            </div>
          </div>

          <!-- Desktop Table -->
          <div class="hidden lg:block">
            <table class="w-full">
              <thead>
                <tr class="text-left">
                  <th scope="col" class="text-[12px] text-muted font-medium px-4 py-3">Producto</th>
                  <th scope="col" class="hidden min-[1440px]:table-cell text-[12px] text-muted font-medium px-4 py-3">Categoría</th>
                  <th scope="col" class="text-[12px] text-muted font-medium px-4 py-3 text-right">Precio</th>
                  <th scope="col" class="text-[12px] text-muted font-medium px-4 py-3">Stock</th>
                  <th scope="col" class="text-[12px] text-muted font-medium px-4 py-3">Visible</th>
                  <th scope="col" class="px-4 py-3"><span class="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody id="products-list"></tbody>
            </table>
          </div>

          <!-- Mobile Cards -->
          <div id="products-mobile" class="lg:hidden divide-y divide-line"></div>

          <!-- Pagination -->
          <div class="px-5 py-3 border-t border-line flex items-center justify-between text-[12.5px] text-muted min-h-[48px]">
            <span id="products-count" class="tnum">${productCount} en total</span>
            <div id="pagination-controls" class="flex gap-2"></div>
          </div>
        </section>
      </div>

      ${productFormHTML(allColors, dynamicCategories, allBrands)}
    `,
    onMount(root) {
      glideTabs(qs(root, '#status-tabs'))
      glideSeg(qs(root, '#stock-summary'), { bg: 'var(--color-canvas)', radius: '0', shadow: 'none' })
      const list = qs(root, '#products-list')
      const mobileContainer = qs(root, '#products-mobile')
      const form = qs(root, '#product-form')
      const formSection = qs(root, '#product-form-section')
      const toggleFormBtn = qs(root, '#toggle-form-btn')
      const formTitle = qs(root, '#form-title')
      const submitText = qs(root, '#submit-text')
      const errorBox = qs(root, '#product-error')
      const errorText = qs(root, '#error-text')
      const typeSelect = qs(root, 'select[name="type"]')
      const colorsInput = qs(root, '#colors-input')
      const colorsHelp = root.querySelector('#colors-help')
      const clothingSizesSection = qs(root, '#sizes-clothing')
      const perfumeSizesSection = qs(root, '#sizes-perfume')
      const shoeSizesSection = qs(root, '#sizes-shoes')
      const cancelBtn = qs(root, '#product-cancel')
      const fileInput = qs(root, '#file-input')
      const imageUrlsTextarea = qs(root, 'textarea[name="imageUrls"]')
      const imagePreviewsContainer = qs(root, '#image-previews')
      const dropzone = qs(root, '#dropzone')
      const clearImagesBtn = qs(root, '#clear-images')
      const existingColorsContainer = qs(root, '#existing-colors-container')

      let isDeleteModalOpen = false
      let selectedColorBadges = new Set()
      let isEditing = false
      let isDirty = false
      let selectedFiles = []
      let savedScrollPos = 0
      let opener = null

      const savedState = readAdminProductsState(allTypes)

      let currentPage = savedState?.currentPage || 1
      const itemsPerPage = 50
      let currentSearchTerm = savedState?.searchTerm || ''
      let currentFilters = savedState?.filters || {
        type: 'all',
        status: 'all',
        stock: 'all',
      }

      const searchInput = qs(root, '#search-products')
      const filterTypeEl = qs(root, '#filter-type')
      const filterStockEl = qs(root, '#filter-stock')
      const clearFiltersBtn = qs(root, '#clear-filters')

      const persistViewState = () => {
        saveAdminProductsState({
          searchTerm: currentSearchTerm,
          currentPage,
          filters: currentFilters,
        })
      }

      const stockAsNumber = (stock) => {
        const n = Number(stock)
        return Number.isFinite(n) ? n : 0
      }

      // ── Image Previews ──
      const renderPreviews = () => {
        const urlsStr = imageUrlsTextarea?.value.trim()
        const urls = urlsStr ? urlsStr.split(',').map(u => u.trim()).filter(Boolean) : []
        const urlItems = urls.map((url, i) => ({ kind: 'url', idx: i, src: url, label: `URL ${i + 1}` }))
        const fileItems = (selectedFiles || []).map((file, i) => ({ kind: 'file', idx: i, src: URL.createObjectURL(file), label: file.name || `Archivo ${i + 1}` }))
        const items = [...urlItems, ...fileItems].slice(0, 5)

        if (imagePreviewsContainer) {
          imagePreviewsContainer.innerHTML = items.map((item, i) => `
            <div class="relative aspect-square rounded-[10px] overflow-hidden bg-canvas border border-line group">
              <img src="${esc(String(item.src))}" alt="Preview ${i + 1}" class="w-full h-full object-cover"/>
              <div class="absolute top-1 right-1 z-10">
                <button type="button" class="w-6 h-6 rounded-full bg-bad text-white flex items-center justify-center hover:bg-bad/80 transition-colors shadow-sm" data-remove-kind="${item.kind}" data-remove-idx="${item.idx}" title="Eliminar">
                  <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
                </button>
              </div>
              ${item.kind === 'file' ? '<div class="absolute top-1 left-1 bg-brand text-white text-[9px] font-semibold px-1.5 py-0.5 rounded" title="Se sube al guardar">Nueva</div>' : ''}
              <div class="absolute bottom-0 left-0 right-0 bg-ink/60 text-white text-[10px] px-1.5 py-1 text-center backdrop-blur-sm">
                ${i === 0 ? '<span class="font-bold">Portada</span>' : `<button type="button" class="underline hover:text-brand-tint w-full whitespace-nowrap" aria-label="Marcar como portada" data-cover-kind="${item.kind}" data-cover-idx="${item.idx}">Elegir</button>`}
              </div>
            </div>
          `).join('')
        }
        const count = qs(root, '#image-count')
        if (count) count.textContent = items.length ? `${items.length} de 5` : ''
        if (dropzone) dropzone.classList.toggle('hidden', items.length >= 5)
      }

      if (imageUrlsTextarea) imageUrlsTextarea.addEventListener('input', renderPreviews)

      if (imagePreviewsContainer) {
        on(imagePreviewsContainer, 'click', '[data-remove-kind]', (e, btn) => {
          e.preventDefault()
          const kind = btn.dataset.removeKind
          const idx = Number(btn.dataset.removeIdx)
          if (kind === 'url') {
            const urls = imageUrlsTextarea.value.trim().split(',').map(u => u.trim()).filter(Boolean)
            if (idx >= 0 && idx < urls.length) { urls.splice(idx, 1); imageUrlsTextarea.value = urls.join(', ') }
          } else if (kind === 'file') {
            selectedFiles = selectedFiles.filter((_f, i) => i !== idx)
            fileInput.value = ''
          }
          isDirty = true
          renderPreviews()
        })

        on(imagePreviewsContainer, 'click', '[data-cover-kind]', (e, btn) => {
          e.preventDefault()
          const kind = btn.dataset.coverKind
          const idx = Number(btn.dataset.coverIdx)
          if (kind === 'url') {
            const urls = imageUrlsTextarea.value.trim().split(',').map(u => u.trim()).filter(Boolean)
            if (idx >= 0 && idx < urls.length) { const [item] = urls.splice(idx, 1); urls.unshift(item); imageUrlsTextarea.value = urls.join(', ') }
          } else if (kind === 'file') {
            if (idx >= 0 && idx < selectedFiles.length) {
              const item = selectedFiles[idx]
              selectedFiles = [item, ...selectedFiles.filter((_f, i) => i !== idx)]
            }
          }
          isDirty = true
          renderPreviews()
        })
      }

      // ── Color Badges ──
      const updateColorBadges = () => {
        if (!existingColorsContainer) return
        existingColorsContainer.querySelectorAll('[data-color-badge]').forEach(badge => {
          const color = badge.dataset.colorBadge
          badge.classList.toggle('bg-brand', selectedColorBadges.has(color))
          badge.classList.toggle('text-white', selectedColorBadges.has(color))
          badge.classList.toggle('border-brand', selectedColorBadges.has(color))
          badge.classList.toggle('bg-canvas', !selectedColorBadges.has(color))
          badge.classList.toggle('text-body', !selectedColorBadges.has(color))
          badge.classList.toggle('border-line', !selectedColorBadges.has(color))
        })
      }

      if (existingColorsContainer) {
        on(existingColorsContainer, 'click', '[data-color-badge]', (e, btn) => {
          e.preventDefault()
          const color = btn.dataset.colorBadge
          selectedColorBadges.has(color) ? selectedColorBadges.delete(color) : selectedColorBadges.add(color)
          isDirty = true
          updateColorBadges()
        })
      }

      // ── Guia de tallas detectada ──
      // Mismo nombre que se guarda (marca + " - " + modelo), asi el dueño ve
      // que guia le toca a un producto nuevo antes de guardarlo.
      const paintDetectedGuide = () => {
        const el = root.querySelector('#detected-size-guide')
        if (!el) return
        const type = typeSelect?.value
        el.hidden = isPerfumeCategory(type)
        if (el.hidden) return
        const brand = qs(root, 'input[name="brand"]').value.trim()
        const model = qs(root, 'input[name="name"]').value.trim()
        const name = brand && model ? `${brand} - ${model}` : model || brand
        const guide = findSizeGuide({ name, type }, getSizeGuides())
        el.textContent = guide ? `Guía de tallas: ${guideLabel(guide)}` : 'Sin guía de tallas'
      }
      qs(root, 'input[name="brand"]').addEventListener('input', paintDetectedGuide)
      qs(root, 'input[name="name"]').addEventListener('input', paintDetectedGuide)

      // ── Type Change Handler ──
      const handleTypeChange = () => {
        const isPerfume = isPerfumeCategory(typeSelect?.value)
        const isShoe = !isPerfume && isShoeCategory(typeSelect?.value)
        const activeGroup = isPerfume ? 'perfume' : isShoe ? 'shoes' : 'clothing'

        if (clothingSizesSection) clothingSizesSection.classList.toggle('hidden', activeGroup !== 'clothing')
        if (perfumeSizesSection) perfumeSizesSection.classList.toggle('hidden', activeGroup !== 'perfume')
        if (shoeSizesSection) shoeSizesSection.classList.toggle('hidden', activeGroup !== 'shoes')

        // Limpia las tallas de los grupos que quedaron ocultos
        root.querySelectorAll('input[name="sizes"]').forEach(cb => {
          if (cb.dataset.sizeGroup !== activeGroup) cb.checked = false
        })

        if (colorsInput) {
          colorsInput.disabled = isPerfume
          colorsInput.placeholder = isPerfume ? 'No requerido para perfumes' : 'Otros colores... (separar por comas)'
          if (isPerfume) { colorsInput.value = ''; selectedColorBadges.clear(); updateColorBadges() }
        }
        if (colorsHelp) {
          colorsHelp.textContent = isPerfume ? 'Para perfumes el color no aplica.' : 'Puedes seleccionar de arriba o escribir nuevos.'
        }
        paintDetectedGuide()
      }

      // ── Image Compression Helper ──
      const compressImage = (file, maxWidth = 1000, maxHeight = 1000, quality = 0.8) => {
        return new Promise((resolve, reject) => {
          const img = new Image()
          const url = URL.createObjectURL(file)
          img.onload = () => {
            URL.revokeObjectURL(url)
            let { width, height } = img

            // Scale down if larger than max dimensions
            if (width > maxWidth || height > maxHeight) {
              const ratio = Math.min(maxWidth / width, maxHeight / height)
              width = Math.round(width * ratio)
              height = Math.round(height * ratio)
            }

            const canvas = document.createElement('canvas')
            canvas.width = width
            canvas.height = height
            const ctx = canvas.getContext('2d')
            // JPEG no tiene transparencia: sin fondo, un PNG transparente sale negro.
            ctx.fillStyle = '#ffffff'
            ctx.fillRect(0, 0, width, height)
            ctx.drawImage(img, 0, 0, width, height)

            canvas.toBlob(
              (blob) => {
                if (!blob) return reject(new Error('Compression failed'))
                // Create a new File from the blob, preserving a clean name
                const ext = '.jpg'
                const baseName = file.name.replace(/\.[^.]+$/, '')
                const compressedFile = new File([blob], baseName + ext, { type: 'image/jpeg' })
                resolve(compressedFile)
              },
              'image/jpeg',
              quality
            )
          }
          img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not load image')) }
          img.src = url
        })
      }

      // ── File Handling ──
      const handleFiles = async (fileList) => {
        const urlsStr = imageUrlsTextarea?.value.trim()
        const urls = urlsStr ? urlsStr.split(',').map(u => u.trim()).filter(Boolean) : []

        const validFiles = []
        const invalid = []
        const toCompress = []

        Array.from(fileList || []).forEach(file => {
          if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
            invalid.push(`${file.name}: tipo no permitido`)
          } else if (file.size > MAX_IMAGE_SIZE_BYTES) {
            toCompress.push(file) // Will auto-compress instead of rejecting
          } else {
            validFiles.push(file)
          }
        })

        if (invalid.length) {
          showToast(invalid.join(' | '), 'error')
        }

        // Auto-compress oversized images
        if (toCompress.length) {
          showToast(`Comprimiendo ${toCompress.length} imagen(es) grande(s)...`, 'info')
          for (const file of toCompress) {
            try {
              const compressed = await compressImage(file)
              if (compressed.size > MAX_IMAGE_SIZE_BYTES) {
                // Try again with lower quality
                const recompressed = await compressImage(file, 800, 800, 0.6)
                if (recompressed.size > MAX_IMAGE_SIZE_BYTES) {
                  invalid.push(`${file.name}: sigue siendo muy grande después de comprimir`)
                  continue
                }
                validFiles.push(recompressed)
              } else {
                validFiles.push(compressed)
              }
            } catch (err) {
              invalid.push(`${file.name}: error al comprimir`)
            }
          }
          if (invalid.length) showToast(invalid.join(' | '), 'error')
        }

        const remaining = Math.max(0, 5 - (urls.length + selectedFiles.length))
        selectedFiles = [...selectedFiles, ...validFiles.slice(0, remaining)]
        fileInput.value = ''
        renderPreviews()
      }

      // ── Error Handling ──
      const setError = (msg) => {
        if (!msg) { errorBox.classList.add('hidden'); errorText.textContent = ''; return }
        errorText.textContent = msg
        errorBox.classList.remove('hidden')
      }

      // Pestañas, segmentos del resumen y botón Limpiar reflejan el filtro activo.
      const paintFilterState = (hasActiveFilters) => {
        root.querySelectorAll('[data-status]').forEach(t => t.setAttribute('aria-selected', String(t.dataset.status === currentFilters.status)))
        root.querySelectorAll('[data-seg]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.seg === currentFilters.stock)))
        clearFiltersBtn?.classList.toggle('hidden', !hasActiveFilters)
      }

      // ── Product List ──
      const renderList = (searchTerm = null, page = null) => {
        if (searchTerm !== null) currentSearchTerm = searchTerm
        if (page !== null) currentPage = page
        
        const c = productCounts(state.products)
        const setText = (sel, v) => { const el = qs(root, sel); if (el) el.textContent = v }
        setText('#kpi-total', c.total)
        setText('#kpi-low', c.low)
        setText('#kpi-out', c.out)
        qs(root, '#kpi-low')?.classList.toggle('text-warn', c.low > 0); qs(root, '#kpi-low')?.classList.toggle('text-ink', c.low === 0)
        qs(root, '#kpi-out')?.classList.toggle('text-bad', c.out > 0); qs(root, '#kpi-out')?.classList.toggle('text-ink', c.out === 0)
        setText('[data-tab-count="all"]', c.total)
        setText('[data-tab-count="published"]', c.published)
        setText('[data-tab-count="draft"]', c.draft)

        const term = currentSearchTerm.toLowerCase()
        // El mismo buscador de la tienda (sinonimos, plurales, errores de dedo),
        // con borradores; con texto puesto, en orden de relevancia.
        // Al final, lo que trae el texto a media palabra: el admin busca por clave ("zwk" -> WZWK).
        const ranked = term ? rankProducts(state.products, term, { includeDrafts: true }) : state.products
        const pool = term ? [...new Set([...ranked, ...state.products.filter(p => p.name.toLowerCase().includes(term))])] : ranked
        const filtered = pool.filter(p => {
          const matchesType = currentFilters.type === 'all' || p.type === currentFilters.type

          const isPublished = p.badge !== 'Borrador'
          const matchesStatus = currentFilters.status === 'all'
            || (currentFilters.status === 'published' && isPublished)
            || (currentFilters.status === 'draft' && !isPublished)

          const matchesStock = matchesStockFilter(p, currentFilters.stock)

          return matchesType && matchesStatus && matchesStock
        })

        const hasActiveFilters = Boolean(term)
          || currentFilters.type !== 'all'
          || currentFilters.status !== 'all'
          || currentFilters.stock !== 'all'

        paintFilterState(hasActiveFilters)

        const paginationContainer = qs(root, '#pagination-controls')
        const countEl = qs(root, '#products-count')

        if (!filtered.length) {
          if (countEl) countEl.textContent = '0 resultados'

          const emptyState = `
            <div class="py-16 text-center">
              ${ICON.products('w-12 h-12 mx-auto mb-4 text-line-strong')}
              <p class="font-semibold text-body">${hasActiveFilters ? 'Sin resultados' : 'No hay productos'}</p>
              <p class="text-[13px] text-muted mt-1">${hasActiveFilters ? 'Ajusta los filtros o la búsqueda' : 'Agrega tu primer producto con el botón de arriba'}</p>
            </div>
          `
          list.innerHTML = `<tr><td colspan="6" class="px-0 py-0">${emptyState}</td></tr>`
          mobileContainer.innerHTML = emptyState
          if (paginationContainer) paginationContainer.innerHTML = ''
          persistViewState()
          return
        }

        const totalPages = Math.ceil(filtered.length / itemsPerPage)
        if (currentPage > totalPages) currentPage = totalPages
        if (currentPage < 1) currentPage = 1

        if (countEl) {
          countEl.textContent = `${hasActiveFilters ? `${filtered.length} de ${state.products.length}` : `${state.products.length} en total`} · Página ${currentPage} de ${totalPages}`
        }

        const startIdx = (currentPage - 1) * itemsPerPage
        const paginated = filtered.slice(startIdx, startIdx + itemsPerPage)

        list.innerHTML = paginated.map(productCard).join('')
        mobileContainer.innerHTML = paginated.map(productCardMobile).join('')

        if (paginationContainer) {
          if (totalPages > 1) {
            paginationContainer.innerHTML = `
              <button type="button" id="btn-prev-page" class="adm-btn adm-btn-ghost py-1.5 px-3 text-[12px] disabled:opacity-40 disabled:cursor-not-allowed" ${currentPage === 1 ? 'disabled' : ''}>
                Anterior
              </button>
              <button type="button" id="btn-next-page" class="adm-btn adm-btn-ghost py-1.5 px-3 text-[12px] disabled:opacity-40 disabled:cursor-not-allowed" ${currentPage === totalPages ? 'disabled' : ''}>
                Siguiente
              </button>
            `
          } else {
            paginationContainer.innerHTML = ''
          }
        }

        persistViewState()
      }

      // ── Form Show/Hide ──
      const showForm = (editing = false, productName = '') => {
        opener = document.activeElement
        savedScrollPos = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0
        isEditing = editing
        // La pagina se pinta una sola vez; si los productos llegaron despues, la paleta salia vacia.
        allColors = collectColors()
        qs(root, '#color-badges').innerHTML = colorBadgesHTML(allColors)
        updateColorBadges()
        // form.reset() no vacia un input hidden: el id del ultimo producto editado
        // se quedaba y "Nuevo producto" terminaba sobreescribiendolo. Editar lo vuelve a poner.
        form.elements.id.value = ''
        isDirty = false
        formSection.classList.remove('hidden')
        formSection.classList.add('flex')
        lockScroll()
        formTitle.textContent = editing ? `Editar ${productName}`.trim() : 'Nuevo producto'
        const freshSubmitText = qs(root, '#submit-text')
        if (freshSubmitText) freshSubmitText.textContent = editing ? 'Guardar cambios' : 'Guardar'
        setError('')
        paintDetectedGuide()
        qs(root, 'input[name="brand"]').focus()
      }

      const hideForm = (resetPage = false) => {
        isEditing = false
        isDirty = false
        formSection.classList.add('hidden')
        formSection.classList.remove('flex')
        unlockScroll()
        form.reset()
        selectedFiles = []
        fileInput.value = ''
        selectedColorBadges.clear()
        handleTypeChange()
        updateColorBadges()
        renderPreviews()
        renderList(null, resetPage === true ? 1 : null)
        if (opener?.isConnected) opener.focus({ preventScroll: true })
        
        // Restore scroll position
        const restore = () => {
          window.scrollTo({ top: savedScrollPos, behavior: 'instant' })
          document.documentElement.scrollTop = savedScrollPos
          document.body.scrollTop = savedScrollPos
        }
        requestAnimationFrame(restore)
        setTimeout(restore, 10)
        setTimeout(restore, 50)
        setTimeout(restore, 150)
      }

      // ── Init ──
      if (searchInput) searchInput.value = currentSearchTerm
      if (filterTypeEl) filterTypeEl.value = currentFilters.type
      if (filterStockEl) filterStockEl.value = currentFilters.stock

      renderList()

      if (typeSelect) { typeSelect.addEventListener('change', handleTypeChange); handleTypeChange() }

      searchInput.addEventListener('input', (e) => renderList(e.target.value.trim(), 1))

      const applyFilters = () => {
        currentFilters = {
          type: filterTypeEl?.value || 'all',
          status: currentFilters.status,
          stock: filterStockEl?.value || 'all',
        }
        renderList(null, 1)
      }

      filterTypeEl?.addEventListener('change', applyFilters)
      on(root, 'click', '[data-status]', (_e, tab) => { currentFilters.status = tab.dataset.status; applyFilters() })
      on(root, 'click', '[data-seg]', (_e, seg) => {
        const v = seg.dataset.seg
        if (filterStockEl) filterStockEl.value = v
        applyFilters()
      })
      filterStockEl?.addEventListener('change', applyFilters)

      clearFiltersBtn?.addEventListener('click', () => {
        currentFilters = { type: 'all', status: 'all', stock: 'all' }
        if (filterTypeEl) filterTypeEl.value = 'all'
        if (filterStockEl) filterStockEl.value = 'all'

        const searchInput = qs(root, '#search-products')
        if (searchInput) searchInput.value = ''

        renderList('', 1)
      })

      const paginationContainerObj = qs(root, '#pagination-controls')
      if (paginationContainerObj) {
        paginationContainerObj.addEventListener('click', (e) => {
          const btnPrev = e.target.closest('#btn-prev-page')
          const btnNext = e.target.closest('#btn-next-page')
          if (btnPrev && !btnPrev.disabled) {
            renderList(null, currentPage - 1)
          } else if (btnNext && !btnNext.disabled) {
            renderList(null, currentPage + 1)
          }
        })
      }

      fileInput.addEventListener('change', (e) => handleFiles(e.target.files))

      if (dropzone) {
        const setDropActive = (active) => {
          dropzone.classList.toggle('border-brand', active)
          dropzone.classList.toggle('bg-brand-tint-2', active)
          dropzone.classList.toggle('border-line-strong', !active)
        }
        ;['dragenter', 'dragover'].forEach(ev => dropzone.addEventListener(ev, (e) => { e.preventDefault(); setDropActive(true) }))
        ;['dragleave', 'drop'].forEach(ev => dropzone.addEventListener(ev, (e) => { e.preventDefault(); setDropActive(false) }))
        dropzone.addEventListener('drop', (ev) => { const dt = ev.dataTransfer; if (dt?.files?.length) handleFiles(dt.files) })
      }

      if (clearImagesBtn) {
        clearImagesBtn.addEventListener('click', (ev) => {
          ev.preventDefault()
          imageUrlsTextarea.value = ''
          selectedFiles = []
          fileInput.value = ''
          if (imagePreviewsContainer) imagePreviewsContainer.innerHTML = ''
          renderPreviews()
        })
      }

      // Un clic fuera del panel o Escape no deben tirar un producto a medio capturar.
      const requestClose = async () => {
        if (form.querySelector('button[type="submit"]').disabled) return // guardando: cerrar dejaria la subida a medias
        if ((isDirty || selectedFiles.length) && !await confirmDelete({
          title: '¿Descartar cambios?',
          message: 'Lo que capturaste en este producto no se ha guardado y se va a perder.',
          confirmLabel: 'Descartar',
        })) return
        hideForm()
      }
      toggleFormBtn.addEventListener('click', () => showForm(false))
      // Atajo del Dashboard: /admin/products?nuevo=1 abre el formulario vacío.
      if (new URLSearchParams(location.search).get('nuevo') === '1') {
        history.replaceState(history.state, '', location.pathname)
        showForm(false)
      }
      cancelBtn.addEventListener('click', requestClose)

      const modalCloseTop = root.querySelector('#modal-close-top')
      if (modalCloseTop) modalCloseTop.addEventListener('click', requestClose)

      form.addEventListener('input', () => { isDirty = true })
      form.addEventListener('change', () => { isDirty = true })

      formSection.addEventListener('click', (e) => {
        if (e.target === formSection) requestClose()
      })
      const onEscape = (e) => {
        if (e.key !== 'Escape' || formSection.classList.contains('hidden') || document.getElementById('adm-confirm-modal')) return
        requestClose()
      }
      document.addEventListener('keydown', onEscape)

      // Logout está ahora manejado globalmente por layout.js

      // ── Form Submit ──
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault()
        setError('')

        // Se lee una sola vez, antes de las subidas: si el panel se reabre a medio guardar, el input ya apunta a otro producto.
        const editingId = qs(root, 'input[name="id"]').value
        // La marca no tiene columna propia: vive al principio del nombre. El
        // formulario la separa para que se escoja de una lista y deje de haber
        // dos grafias de la misma marca, pero se guarda unida como siempre.
        const brand = qs(root, 'input[name="brand"]').value.trim()
        const model = qs(root, 'input[name="name"]').value.trim()
        const name = brand && model ? `${brand} - ${model}` : model || brand
        const type = qs(root, 'select[name="type"]').value
        const isPerfume = isPerfumeCategory(type)
        const price = Number(qs(root, 'input[name="price"]').value || 0)
        const originalPrice = Number(qs(root, 'input[name="originalPrice"]').value || 0) || null
        const stock = Number(qs(root, 'input[name="stock"]').value || 0) || null
        const badge = qs(root, 'select[name="badge"]').value || null
        // Vacio se guarda como null, no como cadena vacia: fitNote() distingue
        // "sin descripcion propia" de "descripcion en blanco" para caer en la
        // plantilla de la familia.
        const description = qs(root, 'textarea[name="description"]').value.trim() || null
        // Solo el grupo visible: ropa y calzado comparten "28" y "30", y al editar se marcaban tambien los ocultos.
        const sizes = Array.from(root.querySelectorAll('input[name="sizes"]:checked')).filter(cb => !cb.closest('.hidden')).map(cb => cb.value)
        const customColorsParts = parseList(qs(root, 'input[name="customColors"]').value)
        const colors = isPerfume ? [] : Array.from(new Set([...selectedColorBadges, ...customColorsParts]))
        const imageUrlsRaw = qs(root, 'textarea[name="imageUrls"]').value.trim()
        let imageUrls = imageUrlsRaw ? imageUrlsRaw.split(',').map(u => u.trim()).filter(Boolean) : []

        if (!name) return setError('Ingresa el nombre del producto.')
        if (!type) return setError('Selecciona la categoría del producto.')
        if (!Number.isFinite(price) || price <= 0) return setError('Ingresa un precio válido mayor a 0.')
        if (!sizes.length) return setError(isPerfume ? 'Selecciona una capacidad para el perfume.' : 'Selecciona al menos una talla.')
        if (!isPerfume && !colors.length) return setError('Ingresa al menos un color.')

        const submitBtn = qs(root, 'button[type="submit"]')
        const originalBtnText = submitBtn.innerHTML
        submitBtn.disabled = true
        submitBtn.setAttribute('aria-busy', 'true')
        // Mismo spinner que el resto del admin (dashboard, banners, clientes),
        // en border-current para que herede el blanco del boton primario.
        submitBtn.innerHTML = `
          <span class="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0" aria-hidden="true"></span>
          <span>${editingId ? 'Guardando cambios' : 'Guardando'}</span>
        `

        try {
          if (selectedFiles && selectedFiles.length > 0) {
            const existingUrls = imageUrlsTextarea?.value.trim().split(',').map(u => u.trim()).filter(Boolean) || []
            const filesToUpload = selectedFiles.slice(0, Math.max(0, 5 - existingUrls.length))
            for (const file of filesToUpload) {
              const { publicUrl, error: uploadError } = await uploadProductImage(file)
              if (uploadError) throw new Error('Error al subir imagen: ' + uploadError.message)
              imageUrls.push(publicUrl)
              // Ya subida: si el guardado falla y reintentan, no se vuelve a subir (cada copia gasta Storage).
              selectedFiles = selectedFiles.filter(f => f !== file)
              imageUrlsTextarea.value = imageUrls.join(', ')
              renderPreviews()
            }
          }

          const images = imageUrls.slice(0, 5)
          if (editingId) {
            const { error } = await updateProduct(editingId, { name, description, type, price, originalPrice, stock, badge, sizes, colors, images })
            if (error) throw new Error('Error al actualizar: ' + error.message)
            hideForm(false) // Do not reset pagination for updates
          } else {
            // Clear persisted filters/search BEFORE addProduct, because addProduct
            // calls emit() which re-renders the page. The re-render reads
            // sessionStorage to restore filters — if stale filters are present,
            // the new product may be filtered out and appear "not created".
            sessionStorage.removeItem(ADMIN_PRODUCTS_STATE_KEY)
            currentSearchTerm = ''
            currentFilters = { type: 'all', status: 'all', stock: 'all' }
            currentPage = 1

            const { error } = await addProduct({ name, description, type, price, originalPrice, stock, badge, sizes, colors, images })
            if (error) throw new Error('Error al crear: ' + error.message)
            hideForm(true) // Reset pagination to view the newly added product
          }

        } catch (err) {
          console.error(err)
          const isAbort = err?.name === 'AbortError' || err?.message?.includes('aborted')
          const isTimeout = err?.name === 'TimeoutError'
          setError(
            isTimeout ? `${err.message} Recarga la página para verificar si alcanzó a guardarse antes de volver a intentar.`
            : isAbort ? 'La conexión se interrumpió brevemente. Intenta hacer clic en Guardar de nuevo.'
            : (err?.message || 'Error al guardar. Revisa la consola.')
          )
        } finally {
          submitBtn.disabled = false
          submitBtn.removeAttribute('aria-busy')
          submitBtn.innerHTML = originalBtnText
        }
      })

      // ── Edit Product ──
      on(root, 'click', '[data-edit]', (_ev, btn) => {
        const id = btn.closest('[data-product]')?.getAttribute('data-id')
        if (!id) return
        const product = state.products.find(p => p.id === id)
        if (!product) return

        showForm(true, product.name)
        qs(root, 'input[name="id"]').value = product.id
        qs(root, 'input[name="brand"]').value = productBrand(product.name)
        qs(root, 'input[name="name"]').value = productModel(product.name)
        qs(root, 'textarea[name="description"]').value = product.description || ''
        qs(root, 'select[name="type"]').value = product.type
        handleTypeChange()
        // Precios base: con una promo en curso price/originalPrice son los de la promo
        // y guardarlos convertiria el descuento temporal en precio permanente
        qs(root, 'input[name="price"]').value = product.basePrice ?? product.price
        const baseOriginal = product.baseOriginalPrice !== undefined ? product.baseOriginalPrice : product.originalPrice
        if (baseOriginal) qs(root, 'input[name="originalPrice"]').value = baseOriginal
        if (product.stock) qs(root, 'input[name="stock"]').value = product.stock
        if (product.badge) qs(root, 'select[name="badge"]').value = product.badge

        imageUrlsTextarea.value = product.images?.length ? product.images.join(', ') : ''
        selectedFiles = []
        renderPreviews()

        root.querySelectorAll('input[name="sizes"]').forEach(cb => {
          cb.checked = (product.sizes || []).includes(cb.value)
        })

        selectedColorBadges.clear()
        const customParts = []
        ;(product.colors || []).forEach(c => {
          if (allColors.includes(c)) { selectedColorBadges.add(c) } else { customParts.push(c) }
        })
        updateColorBadges()
        qs(root, 'input[name="customColors"]').value = customParts.join(', ')
      })

      // ── Delete Product ──
      on(root, 'click', '[data-delete]', async (_ev, btn) => {
        const id = btn.closest('[data-product]')?.getAttribute('data-id')
        if (!id || isDeleteModalOpen) return
        isDeleteModalOpen = true
        const ok = await confirmDelete({ title: '¿Eliminar producto?', message: 'Esta acción no se puede deshacer.' })
        isDeleteModalOpen = false
        if (!ok) return
        const { error } = await deleteProduct(id)
        showToast(error ? (error.message || 'No se pudo eliminar el producto') : 'Producto eliminado', error ? 'error' : 'success')
      })

      // ── Toggle Status (single listener, avoids duplicate toasts) ──
      const prevToggleHandler = root[TOGGLE_PUBLISH_HANDLER_KEY]
      if (typeof prevToggleHandler === 'function') {
        root.removeEventListener('change', prevToggleHandler)
      }

      const togglePublishHandler = async (e) => {
        const target = e.target
        if (!(target instanceof Element)) return
        const input = target.closest('input[data-toggle-publish]')
        if (!input) return

        const container = input.closest('[data-product]')
        const id = container?.getAttribute('data-id')
        if (!id) return

        const isPublished = input.checked
        const badge = isPublished ? '' : 'Borrador'

        // Update visual immediately
        const toggleEl = container?.querySelector('.gl-toggle')
        const statusLabel = container?.querySelector('[data-status-label]')
        if (toggleEl) toggleEl.classList.toggle('on', isPublished)
        if (statusLabel) {
          statusLabel.textContent = isPublished ? 'Publicado' : 'Borrador'
          statusLabel.className = `text-[12.5px] font-medium ${isPublished ? 'text-ink' : 'text-muted'}`
        }

        try {
          const { error } = await updateProduct(id, { badge })
          if (error) throw new Error(error.message)
          showToast('Estado actualizado', 'success')
        } catch (_err) {
          // Revert on error
          input.checked = !isPublished
          if (toggleEl) toggleEl.classList.toggle('on', !isPublished)
          if (statusLabel) {
            statusLabel.textContent = !isPublished ? 'Publicado' : 'Borrador'
            statusLabel.className = `text-[12.5px] font-medium ${!isPublished ? 'text-ink' : 'text-muted'}`
          }
          showToast('Error al actualizar estado', 'error')
        }
      }

      root[TOGGLE_PUBLISH_HANDLER_KEY] = togglePublishHandler
      root.addEventListener('change', togglePublishHandler)

      // El store reasigna state.products (delete, refresco en segundo plano), asi que
      // el snapshot recibido en onMount se queda viejo. Re-render con cada emit().
      const unsubscribe = subscribe((newState) => {
        state = newState
        renderList()
      })

      return () => {
        unsubscribe()
        document.removeEventListener('keydown', onEscape)
        document.getElementById('delete-confirm-modal')?.remove()
      }
    },
  }
}

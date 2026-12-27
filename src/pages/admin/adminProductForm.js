import {
  BADGE_OPTIONS,
  CATEGORY_OPTIONS,
  SIZE_OPTIONS,
  PANTS_SIZE_OPTIONS,
  PERFUME_SIZE_OPTIONS,
  SHOE_SIZE_OPTIONS,
} from './adminProductsData.js'
import { escapeHtml as esc } from '../../utils/sanitize.js'
import { ICON } from './adminIcons.js'

/**
 * Returns the full HTML for the product form section (right-side drawer).
 * @param {string[]} allColors - All existing colors across products (for quick-select badges)
 * @param {string[]} [allBrands] - Existing brands, for the datalist
 * @param {string[]} [dynamicCategories] - Categories loaded from DB (falls back to CATEGORY_OPTIONS)
 */
export function colorBadgesHTML(allColors) {
  return allColors.length > 0 ? allColors.map(color => `
    <button type="button" class="px-2.5 py-1 rounded-lg border border-line bg-canvas text-[12px] font-medium text-body hover:border-line-strong transition-colors" data-color-badge="${esc(String(color))}">
      ${esc(String(color))}
    </button>
  `).join('') : '<span class="text-[12px] text-muted italic">No hay colores registrados</span>'
}

export function productFormHTML(allColors, dynamicCategories, allBrands = []) {
  const brandOptions = allBrands.map(b => `<option value="${esc(String(b))}"></option>`).join('')
  const badgeOptions = BADGE_OPTIONS.map(b =>
    `<option value="${esc(String(b.value))}">${esc(String(b.label))}</option>`
  ).join('')
  const categories = dynamicCategories && dynamicCategories.length > 0 ? dynamicCategories : CATEGORY_OPTIONS
  const categoryOptions = categories.map(c =>
    `<option value="${esc(String(c))}">${esc(String(c))}</option>`
  ).join('')

  return `
    <section id="product-form-section" role="dialog" aria-modal="true" aria-labelledby="form-title" class="hidden fixed inset-0 layer-modal bg-ink/50 backdrop-blur-sm adm-anim-fade">
      <!-- Right-side drawer -->
      <div class="absolute top-0 right-0 bottom-0 w-full max-w-[520px] bg-canvas flex flex-col adm-anim-drawer shadow-pop">

        <!-- Sticky header -->
        <div class="bg-paper border-b border-line px-5 py-4 flex items-center justify-between shrink-0">
          <h2 id="form-title" class="font-display font-bold text-ink text-[18px] truncate">Nuevo producto</h2>
          <button type="button" id="modal-close-top" aria-label="Cerrar" class="w-9 h-9 rounded-[10px] border border-line bg-paper flex items-center justify-center text-muted hover:text-ink hover:bg-canvas transition-colors">
            ${ICON.close('w-[18px] h-[18px]')}
          </button>
        </div>

        <!-- Scrollable form -->
        <form id="product-form" class="flex-1 flex flex-col overflow-hidden" novalidate>
          <input type="hidden" name="id" />

          <div class="flex-1 overflow-y-auto adm-scroll-thin p-5 space-y-5">

            <!-- ── Información ── -->
            <section class="space-y-4" aria-labelledby="sec-info">
              <h3 id="sec-info" class="text-[13px] font-semibold text-ink">Información</h3>
            <!-- ── Brand + Name ── -->
            <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] gap-3">
              <div>
                <label class="adm-lbl">Marca</label>
                <input name="brand" class="adm-fld" list="brand-list" autocomplete="off" placeholder="Ej: Oggi" />
                <datalist id="brand-list">${brandOptions}</datalist>
              </div>
              <div>
                <label class="adm-lbl">Nombre del producto *</label>
                <input name="name" class="adm-fld" placeholder="Ej: Camisa Oxford Slim" />
              </div>
            </div>
            <p class="text-[11.5px] text-muted -mt-1">Se guardan juntos como <span class="font-mono">Marca - Nombre</span>. Escoge la marca de la lista para no crear dos versiones de la misma.</p>

            <!-- ── Description ── -->
            <div>
              <label class="adm-lbl">Descripción</label>
              <textarea name="description" rows="5" class="adm-fld resize-y" placeholder="Cómo cae, de qué tela es, para quién es. Ej: corte recto slim, tiro largo, cintura media. Mezclilla con stretch."></textarea>
              <p class="text-[11.5px] text-muted mt-1.5">Opcional. Si lo dejas vacío la tienda usa el texto de la familia (Vaxter, Wrangler Slim, etc.). Lo que escribas aquí manda sobre ese texto.</p>
            </div>

            <!-- ── Category + Badge ── -->
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="adm-lbl">Categoría *</label>
                <select name="type" class="adm-fld">${'<option value="">Selecciona...</option>' + categoryOptions}</select>
              </div>
              <div>
                <label class="adm-lbl">Etiqueta</label>
                <select name="badge" class="adm-fld">${badgeOptions}</select>
              </div>
            </div>

            </section>

            <!-- ── Pricing ── -->
            <section class="bg-paper rounded-xl2 border border-line p-4" aria-labelledby="sec-price">
              <h3 id="sec-price" class="text-[13px] font-semibold text-ink mb-3">Precio y stock</h3>
              <div class="grid grid-cols-3 gap-3">
                <div>
                  <label class="adm-lbl">Precio *</label>
                  <div class="relative">
                    <span class="absolute left-3 top-1/2 -translate-y-1/2 text-muted text-[14px] pointer-events-none">$</span>
                    <input name="price" type="number" min="0" inputmode="numeric" class="adm-fld pl-7 tnum" placeholder="0" />
                  </div>
                </div>
                <div>
                  <label class="adm-lbl">Precio antes</label>
                  <div class="relative">
                    <span class="absolute left-3 top-1/2 -translate-y-1/2 text-muted text-[14px] pointer-events-none">$</span>
                    <input name="originalPrice" type="number" min="0" inputmode="numeric" class="adm-fld pl-7 tnum" placeholder="—" />
                  </div>
                </div>
                <div>
                  <label class="adm-lbl">Stock</label>
                  <input name="stock" type="number" min="0" inputmode="numeric" class="adm-fld tnum" placeholder="∞" aria-describedby="stock-help" />
                  <p id="stock-help" class="text-[12px] text-muted mt-1">Vacío = sin límite</p>
                </div>
              </div>
            </section>

            <!-- ── Sizes ── -->
            <section aria-labelledby="sec-sizes">
              <h3 id="sec-sizes" class="text-[13px] font-semibold text-ink mb-2">Tallas *</h3>
              <div id="sizes-clothing">
                <p class="text-[12px] text-muted mb-2">Ropa superior</p>
                <div class="flex flex-wrap gap-1.5" id="sizes-container">
                  ${SIZE_OPTIONS.map(size => `
                    <label class="inline-flex items-center">
                      <input type="checkbox" name="sizes" value="${size}" class="sr-only peer" data-size-group="clothing" />
                      <span class="px-3.5 h-9 rounded-[10px] border border-line bg-paper text-[13px] font-semibold text-body cursor-pointer peer-checked:bg-ink peer-checked:text-white peer-checked:border-ink hover:border-line-strong transition-all inline-flex items-center tnum">${size}</span>
                    </label>
                  `).join('')}
                </div>
                <div class="h-px bg-line w-full my-3"></div>
                <p class="text-[12px] text-muted mb-2">Pantalones</p>
                <div class="flex flex-wrap gap-1.5">
                  ${PANTS_SIZE_OPTIONS.map(size => `
                    <label class="inline-flex items-center">
                      <input type="checkbox" name="sizes" value="${size}" class="sr-only peer" data-size-group="clothing" />
                      <span class="px-3.5 h-9 rounded-[10px] border border-line bg-paper text-[13px] font-semibold text-body cursor-pointer peer-checked:bg-ink peer-checked:text-white peer-checked:border-ink hover:border-line-strong transition-all inline-flex items-center tnum">${size}</span>
                    </label>
                  `).join('')}
                </div>
              </div>

              <div id="sizes-shoes" class="hidden">
                <p class="text-[12px] text-muted mb-2">Calzado (MX)</p>
                <div class="flex flex-wrap gap-1.5">
                  ${SHOE_SIZE_OPTIONS.map(size => `
                    <label class="inline-flex items-center">
                      <input type="checkbox" name="sizes" value="${size}" class="sr-only peer" data-size-group="shoes" />
                      <span class="px-3.5 h-9 rounded-[10px] border border-line bg-paper text-[13px] font-semibold text-body cursor-pointer peer-checked:bg-ink peer-checked:text-white peer-checked:border-ink hover:border-line-strong transition-all inline-flex items-center tnum">${size}</span>
                    </label>
                  `).join('')}
                </div>
              </div>

              <div id="sizes-perfume" class="hidden">
                <p class="text-[12px] text-muted mb-2">Perfumes</p>
                <div class="flex flex-wrap gap-1.5">
                  ${PERFUME_SIZE_OPTIONS.map(size => `
                    <label class="inline-flex items-center">
                      <input type="checkbox" name="sizes" value="${size}" class="sr-only peer" data-size-group="perfume" />
                      <span class="px-3.5 h-9 rounded-[10px] border border-line bg-paper text-[13px] font-semibold text-body cursor-pointer peer-checked:bg-ink peer-checked:text-white peer-checked:border-ink hover:border-line-strong transition-all inline-flex items-center tnum">${size}</span>
                    </label>
                  `).join('')}
                </div>
              </div>
              <p id="detected-size-guide" class="text-[12px] text-muted mt-2" aria-live="polite"></p>
            </section>

            <!-- ── Colors ── -->
            <section aria-labelledby="sec-colors">
              <h3 id="sec-colors" class="text-[13px] font-semibold text-ink mb-2">Colores *</h3>

              <div id="existing-colors-container" class="mb-3">
                <p class="text-[12px] text-muted mb-1.5">Paleta guardada</p>
                <div id="color-badges" class="flex flex-wrap gap-1.5">
                  ${colorBadgesHTML(allColors)}
                </div>
              </div>

              <input name="customColors" id="colors-input" class="adm-fld" placeholder="Nuevos colores (separar por comas)" />
              <p id="colors-help" class="text-[12px] text-muted mt-1">Puedes seleccionar de arriba o escribir nuevos.</p>
            </section>

            <!-- ── Images ── -->
            <section aria-labelledby="sec-img">
              <div class="flex items-baseline justify-between mb-2">
                <h3 id="sec-img" class="text-[13px] font-semibold text-ink">Imágenes</h3>
                <span id="image-count" class="text-[12px] text-muted tnum"></span>
              </div>
              <div id="image-previews" class="grid grid-cols-5 gap-2 mb-2"></div>

              <div id="dropzone" class="relative rounded-xl2 border-2 border-dashed border-line-strong bg-paper hover:bg-canvas flex flex-col items-center justify-center p-5 transition-colors cursor-pointer group">
                <div class="w-10 h-10 rounded-full bg-brand-tint-2 text-brand flex items-center justify-center group-hover:scale-110 transition-transform mb-2">
                  ${ICON.plus('w-5 h-5')}
                </div>
                <span class="text-[12px] font-semibold text-ink text-center">Sube imágenes aquí</span>
                <span class="text-[12px] text-muted mt-0.5 text-center">PNG, JPG o WEBP · máx. 5 · la primera es portada</span>
                <input type="file" id="file-input" accept="image/*" multiple class="absolute inset-0 opacity-0 cursor-pointer" aria-label="Seleccionar imágenes" />
              </div>

              <!-- Las fotos ya subidas viven en este textarea; casi nadie pega enlaces a mano, asi que va plegado -->
              <details class="mt-2 group/urls">
                <summary class="text-[12px] font-medium text-muted hover:text-ink cursor-pointer select-none">Pegar enlaces de imágenes</summary>
                <div class="flex items-start gap-2 mt-2">
                  <textarea name="imageUrls" rows="3" class="adm-fld text-[12px] resize-y flex-1" placeholder="Enlaces separados por comas"></textarea>
                  <button type="button" id="clear-images" class="mt-2 text-[11px] font-semibold text-muted hover:text-bad transition-colors shrink-0 whitespace-nowrap">Quitar todas</button>
                </div>
              </details>
            </section>

          </div>

          <!-- Sticky footer -->
          <div class="bg-paper border-t border-line px-5 py-3.5 shrink-0 space-y-2.5">
            <div id="product-error" class="hidden rounded-xl2 bg-bad-tint border border-bad/20 p-3 text-[12px] text-bad flex items-center gap-2">
              ${ICON.info('w-4 h-4 shrink-0')}
              <span id="error-text" class="font-medium"></span>
            </div>
            <div class="flex items-center gap-3">
              <button type="button" id="product-cancel" class="adm-btn adm-btn-ghost flex-1">Cancelar</button>
              <button type="submit" class="adm-btn adm-btn-primary flex-1 disabled:opacity-70 disabled:cursor-not-allowed">
                <span id="submit-text">Guardar</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </section>
  `
}

import { getAdminPromotions, createPromotion, updatePromotion, deletePromotion, getState } from '../../store/index.js'
import { showToast } from '../../utils/toast.js'
import { escapeHtml, sanitizeText } from '../../utils/sanitize.js'
import { confirmDelete } from './adminConfirm.js'
import { ICON } from './adminIcons.js'
import { glideTabs } from './adminGlide.js'
import { contrastOnWhite, localInputToIso, isoToLocalInput, isRunning, inScope } from '../../utils/promotions.js'
import { formatMoney } from '../../utils/format.js'

const RED = '#D7262B'
// Colores oscuros listos (todos con contraste >= 4.5 con texto blanco): no dependen del selector nativo
const PRESETS = ['#0F7A3D', '#0E6B6B', '#1A3E9E', '#5B2A86', '#7A1F3D', '#A1285A', '#9A4A0B', '#15171C']
const PRESET_NAMES = { '#0F7A3D': 'Verde', '#0E6B6B': 'Verde azulado', '#1A3E9E': 'Azul', '#5B2A86': 'Morado', '#7A1F3D': 'Vino', '#A1285A': 'Rosa oscuro', '#9A4A0B': 'Café', '#15171C': 'Negro' }
const DATE = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Mexico_City' })
const DAY_FMT = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'America/Mexico_City' })
const toggle = (name, checked) => `
  <label class="relative inline-flex items-center cursor-pointer">
    <input type="checkbox" name="${name}" class="sr-only peer" ${checked ? 'checked' : ''}>
    <div class="w-10 h-6 bg-line-strong rounded-full peer peer-checked:bg-brand after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:shadow-sm after:transition-all peer-checked:after:translate-x-4"></div>
  </label>`

export function promoStatus(p, now = Date.now()) {
  if (!p.active) return { label: 'Pausada', cls: 'bg-canvas text-muted' }
  if (isRunning(p, now)) return { label: 'En curso', cls: 'bg-ok-tint text-ok' }
  if (Date.parse(p.starts_at) > now) return { label: 'Programada', cls: 'bg-brand-tint text-brand' }
  return { label: 'Terminada', cls: 'bg-canvas text-muted' }
}

/** Cuántos productos publicados toca y cuántos rebajados quedan fuera. `scope` = { categories, product_ids }. */
function reach(products, scope, includeOnSale) {
  const pool = products.filter(p => p.badge !== 'Borrador').filter(p => inScope(scope, p))
  const onSale = (p) => {
    const orig = p.baseOriginalPrice !== undefined ? p.baseOriginalPrice : p.originalPrice
    const price = p.basePrice ?? p.price
    return orig != null && Number(orig) > price
  }
  const excluded = includeOnSale ? 0 : pool.filter(onSale).length
  return { count: pool.length - excluded, excluded }
}

const isAll = (s) => !s.categories?.length && !s.product_ids?.length
/** ¿Comparten algún producto? (toda la tienda toca todo) */
const overlap = (a, b, products) => isAll(a) || isAll(b) || products.some(p => inScope(a, p) && inScope(b, p))

/** Texto de la columna "Aplica a": "Toda la tienda", "Playeras, Polos" o "Verde Tabaco + 2 más". */
function scopeText(p, products) {
  if (p.product_ids?.length) {
    const names = p.product_ids.map(id => products.find(x => x.id === id)?.name).filter(Boolean)
    if (!names.length) return `${p.product_ids.length} producto${p.product_ids.length === 1 ? '' : 's'}`
    return escapeHtml(names[0]) + (p.product_ids.length > 1 ? ` + ${p.product_ids.length - 1} más` : '')
  }
  return p.categories?.length ? p.categories.map(escapeHtml).join(', ') : 'Toda la tienda'
}

function span(ms) {
  const h = Math.ceil(ms / 3600e3)
  if (h < 24) return h <= 1 ? 'menos de 1 hora' : `${h} horas`
  const d = Math.ceil(ms / 86400e3)
  return `${d} día${d === 1 ? '' : 's'}`
}

/** Fechas cortas y, debajo, cuánto falta (solo si no ha terminado ni está pausada). */
function vigencia(p, now = Date.now()) {
  const dates = `${DAY_FMT.format(new Date(p.starts_at))} – ${DAY_FMT.format(new Date(p.ends_at))}`
  let hint = ''
  if (p.active && Date.parse(p.starts_at) > now) hint = `empieza en ${span(Date.parse(p.starts_at) - now)}`
  else if (isRunning(p, now)) hint = `termina en ${span(Date.parse(p.ends_at) - now)}`
  return { dates, hint, title: `${DATE.format(new Date(p.starts_at))} – ${DATE.format(new Date(p.ends_at))}` }
}

const dot = (p) => /^#[0-9a-fA-F]{6}$/.test(p.accent_color || '') ? `<span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${p.accent_color}" aria-hidden="true"></span>` : ''
const pill = (st) => `<span class="inline-flex items-center px-2 h-[22px] rounded-md text-[11.5px] font-semibold whitespace-nowrap ${st.cls}">${st.label}</span>`

const actions = (p) => `
  <button type="button" data-toggle="${p.id}" class="gl-toggle ${p.active ? 'on' : ''}" title="${p.active ? 'Pausar' : 'Activar'}" aria-label="${p.active ? 'Pausar' : 'Activar'} ${escapeHtml(p.name)}"></button>
  <button type="button" data-edit="${p.id}" class="w-9 h-9 rounded-lg flex items-center justify-center text-muted hover:text-brand hover:bg-brand-tint transition-colors" aria-label="Editar ${escapeHtml(p.name)}">${ICON.edit('w-[17px] h-[17px]')}</button>
  <button type="button" data-delete="${p.id}" class="w-9 h-9 rounded-lg flex items-center justify-center text-muted hover:text-bad hover:bg-bad-tint transition-colors" aria-label="Eliminar ${escapeHtml(p.name)}">${ICON.trash('w-[17px] h-[17px]')}</button>`

function promoRow(p, products) {
  const st = promoStatus(p), v = vigencia(p)
  return `
    <tr class="border-t border-line hover:bg-canvas transition-colors ${!p.active ? 'opacity-70' : ''}" data-promo="${p.id}">
      <td class="px-4 py-3">
        <div class="flex items-center gap-2 min-w-0">${dot(p)}<p class="text-[13.5px] font-semibold text-ink">${escapeHtml(p.name)}</p></div>
        ${p.include_on_sale ? '<p class="text-[12px] text-muted mt-0.5">Incluye rebajados</p>' : ''}
      </td>
      <td class="px-4 py-3">${pill(st)}</td>
      <td class="px-4 py-3 text-[13px] text-body"><p class="max-w-[220px] truncate">${scopeText(p, products)}</p></td>
      <td class="px-4 py-3 text-[14px] font-bold text-brand tnum whitespace-nowrap">−${p.discount_pct}%</td>
      <td class="px-4 py-3 whitespace-nowrap" title="${v.title}">
        <p class="text-[13px] text-body tnum">${v.dates}</p>
        ${v.hint ? `<p class="text-[12px] text-muted">${v.hint}</p>` : ''}
      </td>
      <td class="px-4 py-3"><div class="flex items-center justify-end gap-1.5">${actions(p)}</div></td>
    </tr>`
}

function promoMobile(p, products) {
  const st = promoStatus(p), v = vigencia(p)
  return `
    <div class="p-4 space-y-2 ${!p.active ? 'opacity-70' : ''}" data-promo="${p.id}">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2">${dot(p)}<p class="text-[13.5px] font-semibold text-ink">${escapeHtml(p.name)}</p></div>
          <p class="text-[12.5px] text-muted mt-0.5">${scopeText(p, products)}${p.include_on_sale ? ' · incluye rebajados' : ''}</p>
        </div>
        <span class="text-[14px] font-bold text-brand tnum whitespace-nowrap">−${p.discount_pct}%</span>
      </div>
      <div class="flex items-center justify-between gap-3">
        <div>${pill(st)}<p class="text-[12.5px] text-body tnum mt-1">${v.dates}${v.hint ? ` · <span class="text-muted">${v.hint}</span>` : ''}</p></div>
        <div class="flex items-center gap-1">${actions(p)}</div>
      </div>
    </div>`
}

const TABS = [['all', 'Todas'], ['En curso', 'Activas'], ['Programada', 'Programadas'], ['Terminada', 'Terminadas']]
const tabHtml = (v, label, on, n) => `<button type="button" role="tab" data-tab="${v}" aria-selected="${on}" class="shrink-0 inline-flex items-center gap-1.5 h-11 border-b-2 text-[13px] font-semibold transition-colors border-transparent ${on ? 'text-ink' : 'text-muted hover:text-ink'}">${label}<span class="tnum text-muted font-medium">${n}</span></button>`

export function pageAdminPromotions() {
  return {
    title: 'Promociones | G&L Admin',
    html: `
      <div class="admin-view-in space-y-6">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 class="max-lg:hidden font-display font-extrabold text-ink text-[24px] tracking-tight">Promociones</h1>
            <p class="text-[13px] text-muted mt-1">Descuentos automáticos por fecha, sin cupón. Los cupones no se suman a un producto en promoción.</p>
          </div>
          <button id="open-create-modal" class="adm-btn adm-btn-primary">${ICON.plus('w-[18px] h-[18px]')} Crear promoción</button>
        </div>
        <section class="bg-paper rounded-3xl border border-line shadow-card">
          <div id="promo-tabs" role="tablist" aria-label="Estado de la promoción" class="flex items-end gap-5 overflow-x-auto overflow-y-hidden adm-scroll-thin px-5 no-scrollbar border-b border-line"></div>
          <div id="promos-list">
            <p class="py-12 text-center text-[13px] text-muted animate-pulse">Cargando promociones...</p>
          </div>
        </section>
      </div>
    `,

    async onMount(root) {
      const listEl = root.querySelector('#promos-list')
      const tabsEl = root.querySelector('#promo-tabs')
      glideTabs(tabsEl)
      let promos = []
      let filter = 'all'

      const renderList = () => {
        const products = getState().products
        const stOf = (p) => promoStatus(p).label
        tabsEl.innerHTML = TABS.map(([v, label]) =>
          tabHtml(v, label, v === filter, v === 'all' ? promos.length : promos.filter(p => stOf(p) === v).length)).join('')
        const rows = filter === 'all' ? promos : promos.filter(p => stOf(p) === filter)
        if (!rows.length) {
          listEl.innerHTML = `
            <div class="py-16 text-center">
              ${ICON.coupon('w-12 h-12 mx-auto mb-4 text-line-strong')}
              <p class="font-semibold text-body">${promos.length ? 'No hay promociones en esta pestaña' : 'No hay promociones'}</p>
              ${promos.length ? '' : '<p class="text-[13px] text-muted mt-1">Crea la primera, por ejemplo el Buen Fin</p>'}
            </div>`
          return
        }
        listEl.innerHTML = `
          <div class="hidden min-[1280px]:block">
            <table class="w-full">
              <thead>
                <tr class="text-left">
                  <th scope="col" class="text-[12px] text-muted font-medium px-4 py-3">Nombre</th>
                  <th scope="col" class="text-[12px] text-muted font-medium px-4 py-3">Estado</th>
                  <th scope="col" class="text-[12px] text-muted font-medium px-4 py-3">Aplica a</th>
                  <th scope="col" class="text-[12px] text-muted font-medium px-4 py-3">Descuento</th>
                  <th scope="col" class="text-[12px] text-muted font-medium px-4 py-3">Vigencia</th>
                  <th scope="col" class="px-4 py-3"><span class="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>${rows.map(p => promoRow(p, products)).join('')}</tbody>
            </table>
          </div>
          <div class="min-[1280px]:hidden divide-y divide-line">${rows.map(p => promoMobile(p, products)).join('')}</div>`
      }
      tabsEl.addEventListener('click', (e) => {
        const t = e.target.closest('[data-tab]')
        if (!t) return
        filter = t.dataset.tab
        renderList()
        tabsEl.querySelector('[aria-selected="true"]')?.focus()
      })
      const reload = async () => { promos = await getAdminPromotions(); renderList() }
      await reload()

      const openModal = (promo = null) => {
        const isEdit = !!promo
        root.querySelector('#promo-modal')?.remove()
        const types = [...new Set(getState().products.map(p => p.type).filter(Boolean))].sort()
        const cats = promo?.categories || []
        const allProducts = getState().products
        // Solo los que aún existen: al guardar se limpian los borrados
        const selected = new Set((promo?.product_ids || []).filter(id => allProducts.some(p => p.id === id)))
        const startScope = promo?.product_ids?.length ? 'prods' : cats.length ? 'cats' : 'all'
        const color = /^#[0-9a-f]{6}$/i.test(promo?.accent_color || '') ? promo.accent_color : ''
        const customColor = color && color.toUpperCase() !== RED ? color.toUpperCase() : ''
        // Por defecto: mañana 00:00 a 4 días después, en hora de Colima
        const mxDay = (days) => {
          const d = new Date(`${isoToLocalInput(new Date().toISOString()).slice(0, 10)}T12:00:00Z`)
          d.setUTCDate(d.getUTCDate() + days)
          return localInputToIso(`${d.toISOString().slice(0, 10)}T00:00`)
        }
        const defStart = mxDay(1)
        const defEnd = mxDay(5)

        const wrap = document.createElement('div')
        wrap.innerHTML = `
          <div id="promo-modal" class="fixed inset-0 layer-modal flex items-center justify-center bg-ink/50 backdrop-blur-sm p-4 adm-anim-fade" role="dialog" aria-modal="true" aria-labelledby="promo-modal-title">
            <div class="w-full max-w-lg bg-paper rounded-3xl border border-line shadow-pop adm-anim-pop overflow-hidden max-h-[92vh] flex flex-col">
              <div class="flex items-center justify-between px-5 pt-5 pb-3 shrink-0">
                <h2 id="promo-modal-title" class="font-display font-bold text-ink text-[17px]">${isEdit ? 'Editar promoción' : 'Nueva promoción'}</h2>
                <button type="button" data-close class="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-ink hover:bg-canvas transition-colors" aria-label="Cerrar">${ICON.close('w-[18px] h-[18px]')}</button>
              </div>
              <form data-form class="px-5 pb-5 space-y-4 overflow-y-auto adm-scroll-thin flex-1" novalidate>
                <div class="grid grid-cols-3 gap-3">
                  <div class="col-span-2">
                    <label class="adm-lbl" for="pr-name">Nombre *</label>
                    <input id="pr-name" name="name" type="text" required maxlength="60" value="${escapeHtml(promo?.name || '')}" class="adm-fld" placeholder="Buen Fin 2026" />
                  </div>
                  <div>
                    <label class="adm-lbl" for="pr-pct">Descuento %</label>
                    <input id="pr-pct" name="pct" type="number" min="1" max="90" step="1" required value="${promo?.discount_pct ?? ''}" class="adm-fld tnum" placeholder="20" />
                  </div>
                </div>

                <fieldset class="min-w-0">
                  <legend class="adm-lbl">Aplica a</legend>
                  <div class="flex flex-wrap gap-2 mb-2">
                    ${[['all', 'Toda la tienda'], ['cats', 'Categorías'], ['prods', 'Productos']].map(([v, l]) => `
                    <label class="chip cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand"><input type="radio" name="scope" value="${v}" class="sr-only" ${startScope === v ? 'checked' : ''}> ${l}</label>`).join('')}
                  </div>
                  <div data-cats class="${startScope === 'cats' ? '' : 'hidden'} grid grid-cols-2 gap-2 bg-canvas p-3 rounded-xl2 border border-line max-h-36 overflow-y-auto adm-scroll-thin">
                    ${types.map(t => `
                      <label class="flex items-center gap-2 text-[13px] cursor-pointer hover:bg-line/50 p-1.5 rounded-lg text-body">
                        <input type="checkbox" name="categories" value="${escapeHtml(t)}" class="w-4 h-4 accent-brand" ${cats.includes(t) ? 'checked' : ''}> ${escapeHtml(t)}
                      </label>`).join('')}
                  </div>
                  <div data-prods class="${startScope === 'prods' ? '' : 'hidden'} bg-canvas rounded-xl2 border border-line p-3 space-y-2">
                    <input type="search" data-psearch class="adm-fld" placeholder="Buscar producto por nombre..." aria-label="Buscar producto" autocomplete="off" />
                    <div class="flex items-center justify-between text-[12.5px] text-muted">
                      <span><span data-pcount class="tnum">0</span> seleccionados</span>
                      <button type="button" data-pclear class="font-semibold text-brand hover:underline">Quitar todos</button>
                    </div>
                    <div data-plist class="max-h-[320px] overflow-y-auto adm-scroll-thin divide-y divide-line bg-paper rounded-xl2 border border-line"></div>
                  </div>
                </fieldset>

                <div class="flex items-center justify-between bg-canvas rounded-xl2 px-4 py-3">
                  <div><p class="text-[13.5px] font-semibold text-ink">Incluir productos ya rebajados</p><p class="text-[11.5px] text-muted">Si está apagado, los que ya tienen precio tachado se quedan como están</p></div>
                  ${toggle('include_on_sale', promo?.include_on_sale)}
                </div>

                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="adm-lbl" for="pr-start">Inicio *</label>
                    <input id="pr-start" name="starts_at" type="datetime-local" required value="${isoToLocalInput(promo?.starts_at || defStart)}" class="adm-fld tnum" />
                  </div>
                  <div>
                    <label class="adm-lbl" for="pr-end">Fin *</label>
                    <input id="pr-end" name="ends_at" type="datetime-local" required value="${isoToLocalInput(promo?.ends_at || defEnd)}" class="adm-fld tnum" />
                  </div>
                </div>
                <p class="text-[10.5px] text-muted -mt-2">Hora de Colima (centro de México), aunque este equipo tenga otra zona. El fin es exclusivo: "00:00 del martes" termina al acabar el lunes.</p>

                <fieldset class="min-w-0">
                  <legend class="adm-lbl">Color de la promoción</legend>
                  <div class="flex flex-wrap items-center gap-2">
                    <label class="chip cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand"><input type="radio" name="color_mode" value="" class="sr-only" ${!color ? 'checked' : ''}> Sin cambio</label>
                    <label class="chip cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand"><input type="radio" name="color_mode" value="red" class="sr-only" ${color.toUpperCase() === RED ? 'checked' : ''}> <span class="inline-block w-3 h-3 rounded-full" style="background:${RED}"></span> Rojo Buen Fin</label>
                    <label class="chip cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand"><input type="radio" name="color_mode" value="custom" class="sr-only" ${customColor ? 'checked' : ''}> Otro
                      <span data-swatch class="inline-block w-4 h-4 rounded-full border border-white" style="background:${customColor || PRESETS[0]}"></span></label>
                  </div>
                  <div data-custom class="${customColor ? '' : 'hidden'} mt-2 flex flex-wrap items-center gap-2">
                    ${PRESETS.map(c => `<button type="button" data-preset="${c}" class="w-10 h-10 rounded-full border border-white" style="background:${c}" aria-label="${PRESET_NAMES[c]}"></button>`).join('')}
                    <input type="text" name="custom_color" value="${customColor || PRESETS[0]}" maxlength="7" autocomplete="off" spellcheck="false" class="adm-fld font-mono tnum !w-28" aria-label="Código del color, por ejemplo #0F7A3D" />
                  </div>
                  <p class="text-[10.5px] text-muted mt-1">Pinta la franja, las etiquetas y los precios con descuento; el resto de la tienda no cambia. Debe ser oscuro para que el texto blanco se lea.</p>
                </fieldset>

                <div class="flex items-center justify-between bg-canvas rounded-xl2 px-4 py-3 gap-3">
                  <div><p class="text-[13.5px] font-semibold text-ink">Cuenta regresiva</p><p class="text-[11.5px] text-muted">Franja arriba de la tienda: "empieza en…" y "termina en…"</p></div>
                  <div class="flex items-center gap-2">
                    <label class="text-[11.5px] text-muted whitespace-nowrap" for="pr-lead">Aviso (días)</label>
                    <input id="pr-lead" name="lead" type="number" min="0" max="30" value="${promo?.countdown_lead_days ?? 3}" class="adm-fld tnum !w-16" />
                    ${toggle('show_countdown', promo ? promo.show_countdown : true)}
                  </div>
                </div>

                <div class="flex items-center justify-between bg-canvas rounded-xl2 px-4 py-3">
                  <div><p class="text-[13.5px] font-semibold text-ink">Activa</p><p class="text-[11.5px] text-muted">Apágala para pausarla sin borrarla</p></div>
                  ${toggle('active', promo ? promo.active : true)}
                </div>

                <p data-preview class="text-[12.5px] text-body bg-brand-tint rounded-xl2 px-4 py-2"></p>
                <p data-warn class="hidden text-[12.5px] text-warn bg-warn-tint rounded-xl2 px-4 py-2"></p>
                <p data-error role="alert" class="hidden text-[13px] text-bad bg-bad-tint rounded-xl2 px-4 py-2"></p>

                <div class="flex gap-2.5 pt-1">
                  <button type="button" data-cancel class="adm-btn adm-btn-ghost flex-1">Cancelar</button>
                  <button type="submit" data-submit class="adm-btn adm-btn-primary flex-1">${isEdit ? 'Guardar cambios' : 'Crear promoción'}</button>
                </div>
              </form>
            </div>
          </div>`
        root.appendChild(wrap.firstElementChild)

        const modal = root.querySelector('#promo-modal')
        const form = modal.querySelector('[data-form]')
        const $ = (sel) => form.querySelector(sel)
        const errorEl = modal.querySelector('[data-error]')
        const close = () => modal.remove()
        modal.querySelector('[data-close]').addEventListener('click', close)
        modal.querySelector('[data-cancel]').addEventListener('click', close)
        modal.addEventListener('click', (e) => { if (e.target === modal) close() })
        modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') close() })
        $('#pr-name').focus()

        const read = () => {
          const scope = $('input[name="scope"]:checked').value
          const scopeCats = scope === 'cats'
          const scopeProds = scope === 'prods'
          const categories = scopeCats ? [...form.querySelectorAll('input[name="categories"]:checked')].map(i => i.value) : []
          const mode = $('input[name="color_mode"]:checked').value
          const startV = $('input[name="starts_at"]').value
          const endV = $('input[name="ends_at"]').value
          return {
            scopeCats, scopeProds,
            payload: {
              name: sanitizeText($('input[name="name"]').value).trim(),
              discount_pct: Math.round(Number($('input[name="pct"]').value)),
              categories,
              product_ids: scopeProds ? [...selected] : [],
              include_on_sale: $('input[name="include_on_sale"]').checked,
              starts_at: startV ? localInputToIso(startV) : null,
              ends_at: endV ? localInputToIso(endV) : null,
              accent_color: mode === 'red' ? RED : mode === 'custom' ? $('input[name="custom_color"]').value.trim().toUpperCase() : null,
              show_countdown: $('input[name="show_countdown"]').checked,
              countdown_lead_days: Math.max(0, Math.min(30, Math.round(Number($('input[name="lead"]').value) || 0))),
              active: $('input[name="active"]').checked,
            },
          }
        }

        const refresh = () => {
          const { scopeCats, scopeProds, payload: p } = read()
          modal.querySelector('[data-cats]').classList.toggle('hidden', !scopeCats)
          modal.querySelector('[data-prods]').classList.toggle('hidden', !scopeProds)
          const r = reach(allProducts, p, p.include_on_sale)
          modal.querySelector('[data-preview]').textContent = scopeCats && !p.categories.length
            ? 'Elige al menos una categoría.'
            : scopeProds && !p.product_ids.length ? 'Elige al menos un producto.'
            : `Aplica a ${r.count} producto${r.count === 1 ? '' : 's'}${r.excluded ? ` (${r.excluded} ya rebajado${r.excluded === 1 ? '' : 's'} se quedan fuera)` : ''}.`
          // Aviso, no bloqueo: si se enciman gana la de mayor descuento
          const s = Date.parse(p.starts_at), e = Date.parse(p.ends_at)
          const clash = promos.find(o => o.active && o.id !== promo?.id
            && Date.parse(o.starts_at) < e && s < Date.parse(o.ends_at)
            && overlap(o, p, allProducts))
          const warn = modal.querySelector('[data-warn]')
          warn.classList.toggle('hidden', !clash || !p.active)
          if (clash) warn.textContent = `Se encima con «${clash.name}». En los productos que comparten, gana la de mayor descuento; no se suman.`
        }
        // Selector de productos: los seleccionados primero (al abrir y al buscar, no al marcar, para que la lista no salte)
        const plist = $('[data-plist]')
        const pcount = $('[data-pcount]')
        const renderPicker = () => {
          const q = $('[data-psearch]').value.trim().toLowerCase()
          const rows = allProducts.filter(p => !q || String(p.name).toLowerCase().includes(q))
            .sort((a, b) => (selected.has(b.id) - selected.has(a.id)) || String(a.name).localeCompare(String(b.name), 'es'))
          plist.innerHTML = rows.length ? rows.map(p => {
            const img = p.images?.[0]
            return `
              <label class="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-canvas">
                <input type="checkbox" data-pid="${escapeHtml(String(p.id))}" class="w-4 h-4 accent-brand shrink-0" ${selected.has(p.id) ? 'checked' : ''}>
                ${img ? `<img src="${escapeHtml(String(img))}" alt="" class="w-10 h-10 rounded-lg object-cover bg-canvas border border-line shrink-0" loading="lazy">` : '<span class="w-10 h-10 rounded-lg bg-canvas border border-line shrink-0"></span>'}
                <span class="min-w-0 flex-1">
                  <span class="block text-[13px] font-semibold text-ink truncate">${escapeHtml(p.name)}</span>
                  <span class="block text-[12px] text-muted truncate">${escapeHtml(p.type || 'Sin categoría')}${p.badge === 'Borrador' ? ' · Borrador' : ''}</span>
                </span>
                <span class="text-[13px] text-body tnum shrink-0">${formatMoney(p.basePrice ?? p.price)}</span>
              </label>`
          }).join('') : '<p class="px-3 py-6 text-center text-[13px] text-muted">Ningún producto coincide.</p>'
          pcount.textContent = selected.size
        }
        plist.addEventListener('change', (e) => {
          const id = allProducts.find(p => String(p.id) === e.target.dataset.pid)?.id
          if (id === undefined) return
          e.target.checked ? selected.add(id) : selected.delete(id)
          pcount.textContent = selected.size
        })
        $('[data-psearch]').addEventListener('input', renderPicker)
        $('[data-psearch]').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault() })
        $('[data-pclear]').addEventListener('click', () => { selected.clear(); renderPicker(); refresh() })
        renderPicker()

        // Elegir un color listo o escribir uno elige "Otro"; si no, el color se ignoraria al guardar
        const hexIn = form.querySelector('input[name="custom_color"]')
        const pickCustom = () => { form.querySelector('input[name="color_mode"][value="custom"]').checked = true }
        hexIn.addEventListener('input', pickCustom)
        form.querySelector('[data-custom]').addEventListener('click', (e) => {
          const b = e.target.closest('[data-preset]')
          if (!b) return
          hexIn.value = b.dataset.preset
          pickCustom()
          hexIn.dispatchEvent(new Event('input', { bubbles: true }))
        })
        // Opcion elegida marcada con clase (no con :has(), que algunos navegadores no aplican)
        const markChips = () => {
          form.querySelectorAll('input[name="scope"], input[name="color_mode"]').forEach(r => r.closest('label').classList.toggle('active', r.checked))
          const custom = form.querySelector('input[name="color_mode"][value="custom"]').checked
          form.querySelector('[data-custom]').classList.toggle('hidden', !custom)
          const hex = hexIn.value.trim().toUpperCase()
          if (/^#[0-9A-F]{6}$/.test(hex)) form.querySelector('[data-swatch]').style.background = hex
          form.querySelectorAll('[data-preset]').forEach(b => {
            const on = custom && b.dataset.preset === hex
            b.style.outline = on ? '2px solid #15171C' : ''
            b.style.outlineOffset = on ? '2px' : ''
            b.setAttribute('aria-pressed', String(on))
          })
        }
        form.addEventListener('input', () => { markChips(); refresh() })
        form.addEventListener('change', () => { markChips(); refresh() })
        markChips()
        refresh()

        form.addEventListener('submit', async (e) => {
          e.preventDefault()
          const { scopeCats, scopeProds, payload } = read()
          const fail = (msg) => { errorEl.textContent = msg; errorEl.classList.remove('hidden') }
          errorEl.classList.add('hidden')
          if (!payload.name) return fail('Ponle un nombre (se muestra en la etiqueta del producto).')
          if (!(payload.discount_pct >= 1 && payload.discount_pct <= 90)) return fail('El descuento va de 1% a 90%.')
          if (scopeCats && !payload.categories.length) return fail('Elige al menos una categoría o cambia a "Toda la tienda".')
          if (scopeProds && !payload.product_ids.length) return fail('Elige al menos un producto o cambia a "Toda la tienda".')
          if (!payload.starts_at || !payload.ends_at) return fail('Pon la fecha y hora de inicio y de fin.')
          if (Date.parse(payload.ends_at) <= Date.parse(payload.starts_at)) return fail('El fin debe ser después del inicio.')
          if (payload.accent_color && !/^#[0-9A-F]{6}$/.test(payload.accent_color)) return fail('Escribe el color como # y 6 letras o números, por ejemplo #0F7A3D, o toca uno de los colores.')
          if (payload.accent_color && contrastOnWhite(payload.accent_color) < 4.5) {
            return fail('Ese color es muy claro: el texto blanco encima no se leería. Elige uno más oscuro.')
          }

          const btn = modal.querySelector('[data-submit]')
          btn.disabled = true
          btn.textContent = 'Guardando...'
          const result = isEdit ? await updatePromotion(promo.id, payload) : await createPromotion(payload)
          if (result.error) {
            fail('No se pudo guardar la promoción. Intenta de nuevo.')
            btn.disabled = false
            btn.textContent = isEdit ? 'Guardar cambios' : 'Crear promoción'
            return
          }
          showToast(isEdit ? 'Promoción actualizada' : 'Promoción creada', 'success')
          close()
          await reload()
        })
      }

      listEl.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-edit],[data-delete],[data-toggle]')
        if (!btn) return
        const id = btn.dataset.edit || btn.dataset.delete || btn.dataset.toggle
        const promo = promos.find(p => p.id === id)
        if (!promo) return
        if (btn.dataset.edit) return openModal(promo)
        if (btn.dataset.delete) {
          if (!await confirmDelete({ title: '¿Eliminar promoción?', highlight: promo.name, message: 'No se puede deshacer. Los pedidos ya hechos conservan su precio.' })) return
          const { error } = await deletePromotion(id)
          if (error) return showToast('Error al eliminar', 'error')
          showToast('Promoción eliminada', 'success')
          return reload()
        }
        const { error } = await updatePromotion(id, { active: !promo.active })
        if (error) return showToast('Error al actualizar', 'error')
        showToast(promo.active ? 'Promoción pausada' : 'Promoción activada', 'success')
        reload()
      })
      root.querySelector('#open-create-modal').addEventListener('click', () => openModal())
    },
  }
}

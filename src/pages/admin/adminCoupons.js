import { getAdminCoupons, createCoupon, updateCoupon, deleteCoupon, getState } from '../../store/index.js'
import { showToast } from '../../utils/toast.js'
import { sanitizeCouponCode, sanitizeText, sanitizeNumber, escapeHtml } from '../../utils/sanitize.js'
import { couponExpiryIso, couponExpiryDate } from '../../utils/coupons.js'
import { confirmDelete } from './adminConfirm.js'
import { ICON } from './adminIcons.js'
import { glideTabs } from './adminGlide.js'

// ── Helpers ──

const esc = (v) => escapeHtml(String(v ?? ''))

export function couponStatus(c, now = Date.now()) {
  if (!c.active) return { key: 'off', label: 'Inactivo', cls: 'bg-canvas text-muted' }
  if (c.expires_at && Date.parse(c.expires_at) < now) return { key: 'off', label: 'Vencido', cls: 'bg-bad-tint text-bad' }
  return { key: 'on', label: 'Activo', cls: 'bg-ok-tint text-ok' }
}

const pill = (st) => `<span class="inline-flex items-center px-2 h-[22px] rounded-md text-[11.5px] font-semibold whitespace-nowrap ${st.cls}">${st.label}</span>`
const scopeText = (c) => c.categories?.length ? c.categories.map(esc).join(', ') : 'Toda la tienda'
const amountText = (c) => {
  const pct = c.discount ? Math.round(c.discount * 100) : 0
  return [pct ? `−${pct}%` : '', c.free_shipping ? 'Envío gratis' : ''].filter(Boolean).join(' + ') || '—'
}
const limitText = (c) => {
  const d = couponExpiryDate(c.expires_at).split('-').reverse().join('/')
  return [d && `Vence ${d}`, c.max_uses && `Máx. ${c.max_uses} usos`].filter(Boolean)
}

const actions = (c) => `
  <button type="button" data-toggle="${esc(c.code)}" class="gl-toggle ${c.active ? 'on' : ''}" title="${c.active ? 'Desactivar' : 'Activar'}" aria-label="${c.active ? 'Desactivar' : 'Activar'} ${esc(c.code)}"></button>
  <button type="button" data-copy="${esc(c.code)}" class="w-11 h-11 min-[1280px]:w-9 min-[1280px]:h-9 rounded-lg flex items-center justify-center text-muted hover:text-brand hover:bg-brand-tint transition-colors" aria-label="Copiar código ${esc(c.code)}">${ICON.copy('w-[17px] h-[17px]')}</button>
  <button type="button" data-edit="${esc(c.code)}" class="w-11 h-11 min-[1280px]:w-9 min-[1280px]:h-9 rounded-lg flex items-center justify-center text-muted hover:text-brand hover:bg-brand-tint transition-colors" aria-label="Editar ${esc(c.code)}">${ICON.edit('w-[17px] h-[17px]')}</button>
  <button type="button" data-delete="${esc(c.code)}" class="w-11 h-11 min-[1280px]:w-9 min-[1280px]:h-9 rounded-lg flex items-center justify-center text-muted hover:text-bad hover:bg-bad-tint transition-colors" aria-label="Eliminar ${esc(c.code)}">${ICON.trash('w-[17px] h-[17px]')}</button>`

function couponRow(c) {
  const lim = limitText(c)
  return `
    <tr class="border-t border-line hover:bg-canvas transition-colors ${!c.active ? 'opacity-70' : ''}" data-coupon-code="${esc(c.code)}">
      <td class="px-4 py-3"><p class="text-[13.5px] font-semibold text-ink">${esc(c.label || '—')}</p></td>
      <td class="px-4 py-3"><span class="font-mono text-[12.5px] font-semibold tracking-wider text-ink bg-canvas border border-line rounded-md px-2 py-0.5">${esc(c.code)}</span></td>
      <td class="px-4 py-3">${pill(couponStatus(c))}</td>
      <td class="px-4 py-3 text-[13px] text-body"><p class="max-w-[200px] truncate">${scopeText(c)}</p></td>
      <td class="px-4 py-3 text-[14px] font-bold text-brand tnum whitespace-nowrap">${amountText(c)}</td>
      <td class="px-4 py-3 text-[13px] text-body tnum whitespace-nowrap">${lim.length ? lim.map(esc).join('<br>') : '<span class="text-muted">Sin límite</span>'}</td>
      <td class="px-4 py-3"><div class="flex items-center justify-end gap-1.5">${actions(c)}</div></td>
    </tr>`
}

function couponMobile(c) {
  const lim = limitText(c)
  return `
    <div class="p-4 space-y-2 ${!c.active ? 'opacity-70' : ''}" data-coupon-code="${esc(c.code)}">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <span class="font-mono text-[13px] font-semibold tracking-wider text-ink bg-canvas border border-line rounded-md px-2 py-0.5">${esc(c.code)}</span>
          <p class="text-[13px] text-body mt-1.5">${esc(c.label || '—')}</p>
          <p class="text-[12.5px] text-muted mt-0.5">${scopeText(c)}${lim.length ? ' · ' + lim.map(esc).join(' · ') : ''}</p>
        </div>
        <span class="text-[14px] font-bold text-brand tnum text-right">${amountText(c)}</span>
      </div>
      <div class="flex items-center justify-between gap-3">
        ${pill(couponStatus(c))}
        <div class="flex items-center gap-1">${actions(c)}</div>
      </div>
    </div>`
}

const TABS = [['all', 'Todos'], ['on', 'Activos'], ['off', 'Vencidos / inactivos']]
const tabHtml = (v, label, on, n) => `<button type="button" role="tab" data-tab="${v}" aria-selected="${on}" class="shrink-0 inline-flex items-center gap-1.5 h-11 border-b-2 text-[13px] font-semibold transition-colors border-transparent ${on ? 'text-ink' : 'text-muted hover:text-ink'}">${label}<span class="tnum text-muted font-medium">${n}</span></button>`
const TH = 'text-[12px] text-muted font-medium px-4 py-3'

// ── Page ──

export function pageAdminCoupons() {
  return {
    title: 'Cupones | G&L Admin',
    html: `
      <div class="admin-view-in space-y-6">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p class="text-[13px] text-muted">Códigos de descuento que el cliente escribe al pagar. No se suman a un producto en promoción.</p>
          <button id="open-create-modal" class="adm-btn adm-btn-primary">${ICON.plus('w-[18px] h-[18px]')} Crear cupón</button>
        </div>
        <section class="bg-paper rounded-3xl border border-line shadow-card">
          <div id="coupon-tabs" role="tablist" aria-label="Estado del cupón" class="flex items-end gap-5 overflow-x-auto overflow-y-hidden adm-scroll-thin px-5 no-scrollbar border-b border-line"></div>
          <div id="coupons-list">
            <p class="py-12 text-center text-[13px] text-muted animate-pulse">Cargando cupones...</p>
          </div>
        </section>
      </div>
    `,

    async onMount(root) {
      const listEl = root.querySelector('#coupons-list')
      const tabsEl = root.querySelector('#coupon-tabs')
      glideTabs(tabsEl)
      let coupons = []
      let filter = 'all'

      const renderList = () => {
        tabsEl.innerHTML = TABS.map(([v, label]) =>
          tabHtml(v, label, v === filter, v === 'all' ? coupons.length : coupons.filter(c => couponStatus(c).key === v).length)).join('')
        const rows = filter === 'all' ? coupons : coupons.filter(c => couponStatus(c).key === filter)
        if (!rows.length) {
          listEl.innerHTML = `
            <div class="py-16 text-center">
              ${ICON.coupon('w-12 h-12 mx-auto mb-4 text-line-strong')}
              <p class="font-semibold text-body">${coupons.length ? 'No hay cupones en esta pestaña' : 'No hay cupones'}</p>
              ${coupons.length ? '' : '<p class="text-[13px] text-muted mt-1">Crea el primero con el botón de arriba</p>'}
            </div>`
          return
        }
        listEl.innerHTML = `
          <div class="hidden min-[1280px]:block">
            <table class="w-full">
              <thead>
                <tr class="text-left">
                  <th scope="col" class="${TH}">Nombre</th>
                  <th scope="col" class="${TH}">Código</th>
                  <th scope="col" class="${TH}">Estado</th>
                  <th scope="col" class="${TH}">Aplica a</th>
                  <th scope="col" class="${TH}">Descuento</th>
                  <th scope="col" class="${TH}">Límites</th>
                  <th scope="col" class="px-4 py-3"><span class="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>${rows.map(couponRow).join('')}</tbody>
            </table>
          </div>
          <div class="min-[1280px]:hidden divide-y divide-line">${rows.map(couponMobile).join('')}</div>`
      }
      tabsEl.addEventListener('click', (e) => {
        const t = e.target.closest('[data-tab]')
        if (!t) return
        filter = t.dataset.tab
        renderList()
        tabsEl.querySelector('[aria-selected="true"]')?.focus()
      })

      coupons = await getAdminCoupons()
      renderList()

      // ── Modal ──
      const openModal = (coupon = null) => {
        const isEdit = !!coupon
        root.querySelector('#coupon-modal')?.remove()

        const availableTypes = [...new Set(getState().products.map(p => p.type).filter(Boolean))].sort()
        const selectedTypes = isEdit && coupon.categories ? coupon.categories : []

        const wrap = document.createElement('div')
        wrap.innerHTML = `
          <div id="coupon-modal" class="fixed inset-0 layer-modal flex items-center justify-center bg-ink/50 backdrop-blur-sm p-4 adm-anim-fade" role="dialog" aria-modal="true" aria-labelledby="coupon-modal-title">
            <div class="w-full max-w-md bg-paper rounded-3xl border border-line shadow-pop adm-anim-pop overflow-hidden max-h-[90vh] flex flex-col">
              <div class="flex items-center justify-between px-5 pt-5 pb-3 shrink-0">
                <h2 id="coupon-modal-title" class="font-display font-bold text-ink text-[17px]">${isEdit ? 'Editar cupón' : 'Crear nuevo cupón'}</h2>
                <button type="button" data-close aria-label="Cerrar" class="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-ink hover:bg-canvas transition-colors">${ICON.close('w-[18px] h-[18px]')}</button>
              </div>
              <form data-form class="px-5 pb-5 space-y-4 overflow-y-auto adm-scroll-thin flex-1">
                ${isEdit ? `<input type="hidden" name="id" value="${esc(coupon.code)}">` : ''}
                <div>
                  <label class="adm-lbl">Código *</label>
                  <input name="code" type="text" required maxlength="20" value="${isEdit ? esc(coupon.code) : ''}" class="adm-fld font-mono uppercase" placeholder="VERANO25" ${isEdit ? 'readonly style="background:#F5F6F8;cursor:not-allowed"' : ''} />
                  <p class="text-[10.5px] text-muted mt-1">Solo letras y números, máx. 20 caracteres</p>
                </div>
                <div>
                  <label class="adm-lbl">Descripción</label>
                  <input name="label" type="text" maxlength="100" value="${isEdit ? esc(coupon.label) : ''}" class="adm-fld" placeholder="Descuento de verano 25%" />
                </div>
                <div>
                  <label class="adm-lbl">Descuento (%)</label>
                  <input name="discount" type="number" min="0" max="100" step="1" value="${isEdit ? Math.round((coupon.discount || 0) * 100) : ''}" class="adm-fld tnum" placeholder="25" />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="adm-lbl" for="coupon-expires">Vence (opcional)</label>
                    <input id="coupon-expires" name="expires_at" type="date" value="${isEdit ? esc(couponExpiryDate(coupon.expires_at)) : ''}" class="adm-fld tnum" />
                    <p class="text-[10.5px] text-muted mt-1">Vacío = sin vencimiento</p>
                  </div>
                  <div>
                    <label class="adm-lbl" for="coupon-max-uses">Máx. usos (opcional)</label>
                    <input id="coupon-max-uses" name="max_uses" type="number" min="1" step="1" value="${isEdit && coupon.max_uses ? esc(coupon.max_uses) : ''}" class="adm-fld tnum" placeholder="Sin límite" />
                    <p class="text-[10.5px] text-muted mt-1">Vacío = sin límite</p>
                  </div>
                </div>

                <!-- Categories -->
                <div>
                  <label class="adm-lbl">Aplicar solo a categorías (opcional)</label>
                  <p class="text-[10.5px] text-muted mb-2">Si no seleccionas ninguna, aplica a toda la tienda.</p>
                  <div class="grid grid-cols-2 gap-2 bg-canvas p-3 rounded-xl2 border border-line max-h-36 overflow-y-auto adm-scroll-thin">
                    ${availableTypes.map(type => `
                      <label class="flex items-center gap-2 text-[13px] cursor-pointer hover:bg-line/50 p-1.5 rounded-lg transition-colors text-body">
                        <input type="checkbox" name="categories" value="${esc(type)}" class="rounded text-brand focus:ring-brand w-4 h-4 accent-brand" ${selectedTypes.includes(type) ? 'checked' : ''}>
                        ${esc(type)}
                      </label>
                    `).join('')}
                  </div>
                </div>

                <!-- Toggles -->
                <div class="flex items-center justify-between bg-canvas rounded-xl2 px-4 py-3">
                  <div><p class="text-[13.5px] font-semibold text-ink">Envío gratis</p><p class="text-[11.5px] text-muted">Incluye envío gratuito</p></div>
                  <label class="relative inline-flex items-center cursor-pointer">
                    <input type="checkbox" name="free_shipping" class="sr-only peer" ${isEdit && coupon.free_shipping ? 'checked' : ''}>
                    <div class="w-10 h-6 bg-line-strong rounded-full peer peer-checked:bg-brand after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:shadow-sm after:transition-all peer-checked:after:translate-x-4"></div>
                  </label>
                </div>
                <div class="flex items-center justify-between bg-canvas rounded-xl2 px-4 py-3">
                  <div><p class="text-[13.5px] font-semibold text-ink">Cupón activo</p><p class="text-[11.5px] text-muted">Los clientes pueden usarlo</p></div>
                  <label class="relative inline-flex items-center cursor-pointer">
                    <input type="checkbox" name="active" class="sr-only peer" ${!isEdit || coupon.active ? 'checked' : ''}>
                    <div class="w-10 h-6 bg-line-strong rounded-full peer peer-checked:bg-brand after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:shadow-sm after:transition-all peer-checked:after:translate-x-4"></div>
                  </label>
                </div>

                <p data-error class="hidden text-[13px] text-bad bg-bad-tint rounded-xl2 px-4 py-2"></p>

                <div class="flex gap-2.5 pt-2">
                  <button type="button" data-cancel class="adm-btn adm-btn-ghost flex-1">Cancelar</button>
                  <button type="submit" data-submit class="adm-btn adm-btn-primary flex-1">${isEdit ? 'Guardar cambios' : 'Crear cupón'}</button>
                </div>
              </form>
            </div>
          </div>`
        root.appendChild(wrap.firstElementChild)

        const modal = root.querySelector('#coupon-modal')
        const form = modal.querySelector('[data-form]')
        const errorEl = modal.querySelector('[data-error]')
        const submitBtn = modal.querySelector('[data-submit]')
        const close = () => modal.remove()

        const codeInput = form.querySelector('input[name="code"]')
        const codeFocus = () => (isEdit ? form.querySelector('input[name="label"]') : codeInput).focus()
        modal.querySelector('[data-close]').addEventListener('click', close)
        modal.querySelector('[data-cancel]').addEventListener('click', close)
        modal.addEventListener('click', (e) => { if (e.target === modal) close() })
        modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') close() })
        codeFocus()

        if (!isEdit) codeInput.addEventListener('input', () => { codeInput.value = codeInput.value.toUpperCase() })

        form.addEventListener('submit', async (e) => {
          e.preventDefault()
          errorEl.classList.add('hidden')

          const code = sanitizeCouponCode(codeInput.value)
          const label = sanitizeText(form.querySelector('input[name="label"]').value)
          const discountPct = sanitizeNumber(form.querySelector('input[name="discount"]').value, 0)
          const discount = Math.round(discountPct) / 100
          const freeShipping = form.querySelector('input[name="free_shipping"]').checked
          const active = form.querySelector('input[name="active"]').checked
          const categories = Array.from(form.querySelectorAll('input[name="categories"]:checked')).map(i => i.value)
          const expiresAt = couponExpiryIso(form.querySelector('input[name="expires_at"]').value)
          const maxUsesRaw = form.querySelector('input[name="max_uses"]').value.trim()
          const maxUses = maxUsesRaw ? Number(maxUsesRaw) : null

          if (!code) { errorEl.textContent = 'El código es requerido y solo puede tener letras y números.'; errorEl.classList.remove('hidden'); return }
          if (maxUses !== null && !(Number.isInteger(maxUses) && maxUses >= 1)) { errorEl.textContent = 'Máx. usos debe ser un número entero de 1 en adelante.'; errorEl.classList.remove('hidden'); return }

          submitBtn.disabled = true
          submitBtn.textContent = 'Guardando...'

          const originalCode = form.querySelector('input[name="id"]')?.value
          const payload = { label, discount, free_shipping: freeShipping, active, categories, expires_at: expiresAt, max_uses: maxUses }
          if (!originalCode) payload.code = code

          let result
          if (originalCode) {
            result = await updateCoupon(originalCode, payload)
          } else {
            result = await createCoupon({ ...payload, code })
          }

          if (result.error) {
            const errMsg = result.error?.message || JSON.stringify(result.error)
            errorEl.textContent = errMsg.includes('duplicate') || errMsg.includes('unique') ? 'Ya existe un cupón con ese código.' : 'Error al guardar el cupón.'
            errorEl.classList.remove('hidden')
            submitBtn.disabled = false
            submitBtn.textContent = originalCode ? 'Guardar cambios' : 'Crear cupón'
            return
          }

          showToast(originalCode ? 'Cupón actualizado' : 'Cupón creado', 'success')
          coupons = await getAdminCoupons()
          renderList()
          close()
        })
      }

      // ── List events (delegados: sobreviven a cada renderList) ──
      listEl.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-edit],[data-delete],[data-toggle],[data-copy]')
        if (!btn) return
        const code = btn.dataset.edit || btn.dataset.delete || btn.dataset.toggle || btn.dataset.copy
        const coupon = coupons.find(c => c.code === code)
        if (!coupon) return
        if (btn.dataset.edit) return openModal(coupon)
        if (btn.dataset.delete) return openDeleteConfirm(coupon)
        if (btn.dataset.copy) {
          try { await navigator.clipboard.writeText(code); showToast('Código copiado', 'success') } catch { showToast('No se pudo copiar', 'error') }
          return
        }
        const newActive = !coupon.active
        const { error } = await updateCoupon(code, { active: newActive })
        if (error) { showToast('Error al actualizar', 'error'); return }
        coupon.active = newActive
        showToast(newActive ? 'Cupón activado' : 'Cupón desactivado', 'success')
        renderList()
      })

      const openDeleteConfirm = async (coupon) => {
        if (!await confirmDelete({ title: '¿Eliminar cupón?', highlight: coupon.code, message: 'No se puede deshacer.' })) return
        const { error } = await deleteCoupon(coupon.code)
        if (error) { showToast('Error al eliminar', 'error'); return }
        showToast('Cupón eliminado', 'success')
        coupons = coupons.filter(c => c.code !== coupon.code)
        renderList()
      }

      root.querySelector('#open-create-modal').addEventListener('click', () => openModal())
    }
  }
}

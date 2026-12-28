import { getCategories, addCategory, updateCategory, deleteCategory, reorderCategories, uploadCategoryImage, getState } from '../../store/index.js'
import { escapeHtml as esc } from '../../utils/sanitize.js'
import { showToast } from '../../utils/toast.js'
import { confirmDelete } from './adminConfirm.js'
import { ICON } from './adminIcons.js'
import { CIRCLE_IMAGES } from '../home/homeData.js'
import { circleSlug } from '../home/homeSections.js'
import { makeSortable, dragHandle } from './adminSortable.js'

export function pageAdminCategories(state) {
  return {
    title: 'Categorías | Admin G&L',
    html: `
      <div class="admin-view-in max-w-3xl mx-auto space-y-5">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p class="text-[13px] text-muted leading-relaxed sm:max-w-md">El orden de esta lista es el del catálogo público. Arrastra el agarre de una categoría para cambiar su lugar.</p>
          <button id="open-add-category" class="adm-btn adm-btn-primary justify-center min-h-[44px] sm:min-h-0 shrink-0">${ICON.plus('w-[18px] h-[18px]')} Nueva categoría</button>
        </div>

        <div id="categories-summary" role="group" aria-label="Resumen de categorías" class="bg-paper rounded-3xl border border-line shadow-card grid grid-cols-3 divide-x divide-line overflow-hidden"></div>

        <div id="categories-list" class="space-y-2 admin-stagger">
          <div class="py-12 text-center text-muted animate-pulse">
            ${ICON.tag('w-8 h-8 mx-auto mb-2 text-line-strong')}
            <span class="text-[13px] block">Cargando categorías...</span>
          </div>
        </div>
      </div>
    `,

    async onMount(root) {
      const listEl = root.querySelector('#categories-list')
      const summaryEl = root.querySelector('#categories-summary')
      let categories = getCategories()

      const getProductCounts = () => {
        const counts = {}
        ;(getState().products || []).forEach(p => {
          const type = p.type || ''
          if (type) counts[type] = (counts[type] || 0) + 1
        })
        return counts
      }

      const renderList = () => {
        categories = getCategories()
        const productCounts = getProductCounts()
        const stat = (label, n) => `<div class="px-4 sm:px-5 py-3"><span class="block text-[12px] font-medium text-muted">${label}</span><span class="block font-display font-bold text-ink text-[22px] tnum">${n}</span></div>`
        const visibles = categories.filter(c => c.active).length
        summaryEl.innerHTML = stat('Categorías', categories.length) + stat('Visibles', visibles) + stat('Ocultas', categories.length - visibles)

        if (!categories.length) {
          listEl.innerHTML = `
            <div class="py-16 text-center">
              ${ICON.tag('w-12 h-12 mx-auto mb-4 text-line-strong')}
              <p class="font-semibold text-body">No hay categorías</p>
              <p class="text-[13px] text-muted mt-1">Crea la primera con el botón de arriba</p>
            </div>`
          return
        }

        listEl.innerHTML = categories.map((cat, i) => {
          const count = productCounts[cat.name] || 0
          const slug = circleSlug(cat.name)
          const photo = cat.image_url || (CIRCLE_IMAGES.has(slug) ? `/img/cat-circle/${slug}.webp` : '')
          return `
          <div class="flex flex-wrap items-center gap-x-3 gap-y-2 bg-paper rounded-xl2 border border-line hover:border-line-strong hover:shadow-card px-3.5 py-3 transition-[border-color,box-shadow] select-none sm:cursor-grab" data-sort-id="${cat.id}" data-category-id="${cat.id}" data-category-name="${esc(cat.name)}">
            ${dragHandle(cat.name).replace('w-8 h-10','w-11 h-12 sm:w-8 sm:h-10')}
            <button type="button" data-photo-cat="${cat.id}" class="w-12 h-12 rounded-full overflow-hidden bg-canvas border border-line flex items-center justify-center text-[15px] font-semibold text-muted shrink-0 hover:border-brand transition-colors" title="Cambiar foto" aria-label="Cambiar foto de ${esc(cat.name)}">${photo ? `<img src="${esc(photo)}" alt="" class="w-full h-full object-cover" loading="lazy">` : esc(cat.name.charAt(0).toUpperCase())}</button>
            <input type="file" accept="image/jpeg,image/png,image/webp" data-photo-input="${cat.id}" class="sr-only" tabindex="-1" aria-hidden="true">
            <div class="flex-1 min-w-[8rem]">
              <div class="flex items-center gap-2">
                <span class="text-[14px] font-semibold text-ink truncate">${esc(cat.name)}</span>
                ${!cat.active ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-line text-muted font-medium">Oculta</span>' : ''}
              </div>
              <span class="text-[12px] text-muted tnum">${count} producto${count !== 1 ? 's' : ''}</span>
            </div>
            <div class="flex items-center gap-1 shrink-0 basis-full justify-end sm:basis-auto border-t border-line pt-2 sm:border-0 sm:pt-0">
              ${cat.image_url ? `<button type="button" data-clear-photo="${cat.id}" class="h-11 sm:h-9 px-2.5 rounded-lg text-[12px] text-muted hover:text-bad hover:bg-bad-tint transition-colors">Quitar foto</button>` : ''}
              <span class="w-11 h-11 sm:w-9 sm:h-9 flex items-center justify-center"><button type="button" data-toggle-cat="${cat.id}" role="switch" aria-checked="${cat.active ? 'true' : 'false'}" aria-label="Mostrar ${esc(cat.name)} en el catálogo" class="gl-toggle relative before:absolute before:-inset-2 before:content-[''] ${cat.active ? 'on' : ''}" title="${cat.active ? 'Ocultar' : 'Mostrar'}"></button></span>
              <button type="button" data-edit-cat="${cat.id}" class="w-11 h-11 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center text-muted hover:text-brand hover:bg-brand-tint transition-colors" title="Editar" aria-label="Editar ${esc(cat.name)}">${ICON.edit('w-[17px] h-[17px]')}</button>
              <button type="button" data-delete-cat="${cat.id}" class="w-11 h-11 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center text-muted hover:text-bad hover:bg-bad-tint transition-colors" title="Eliminar" aria-label="Eliminar ${esc(cat.name)}">${ICON.trash('w-[17px] h-[17px]')}</button>
            </div>
          </div>`
        }).join('')

        bindEvents()
      }

      const bindEvents = () => {
        makeSortable(listEl, async (ids) => {
          const { error } = await reorderCategories(ids)
          showToast(error ? 'No se pudo guardar el orden. Inténtalo de nuevo.' : 'Orden guardado', error ? 'error' : 'success')
          renderList()
        })

        // Toggle Active (gl-toggle click)
        listEl.querySelectorAll('[data-toggle-cat]').forEach(toggle => {
          toggle.addEventListener('click', async () => {
            const id = toggle.dataset.toggleCat
            const cat = categories.find(c => c.id === id)
            if (!cat) return
            const newActive = !cat.active
            const { error } = await updateCategory(id, { active: newActive })
            if (error) {
              showToast('Error al actualizar', 'error')
              return
            }
            showToast(newActive ? 'Categoría visible' : 'Categoría oculta', 'success')
            renderList()
          })
        })

        // Foto del circulo
        listEl.querySelectorAll('[data-photo-cat]').forEach(btn => {
          const input = listEl.querySelector(`[data-photo-input="${btn.dataset.photoCat}"]`)
          btn.addEventListener('click', () => input.click())
          input.addEventListener('change', async () => {
            const file = input.files?.[0]
            input.value = '' // permite volver a elegir el mismo archivo tras un error
            if (!file) return
            btn.disabled = true
            const { url, error } = await uploadCategoryImage(file)
            const res = error ? { error } : await updateCategory(btn.dataset.photoCat, { image_url: url })
            if (res.error) {
              btn.disabled = false
              showToast(typeof res.error === 'string' ? res.error : 'No se pudo subir la foto', 'error')
              return
            }
            showToast('Foto actualizada', 'success')
            renderList()
          })
        })

        listEl.querySelectorAll('[data-clear-photo]').forEach(btn => {
          btn.addEventListener('click', async () => {
            const { error } = await updateCategory(btn.dataset.clearPhoto, { image_url: null })
            if (error) { showToast('No se pudo quitar la foto', 'error'); return }
            showToast('Foto quitada', 'success')
            renderList()
          })
        })

        // Edit
        listEl.querySelectorAll('[data-edit-cat]').forEach(btn => {
          btn.addEventListener('click', () => {
            const id = btn.dataset.editCat
            const cat = categories.find(c => c.id === id)
            if (cat) openNameModal(cat)
          })
        })

        // Delete
        listEl.querySelectorAll('[data-delete-cat]').forEach(btn => {
          btn.addEventListener('click', async () => {
            const id = btn.dataset.deleteCat
            const cat = categories.find(c => c.id === id)
            if (!cat) return
            const count = (getProductCounts()[cat.name]) || 0
            if (count > 0) {
              // not-html: showToast pinta con textContent
              showToast(`No se puede eliminar "${cat.name}" porque tiene ${count} producto${count !== 1 ? 's' : ''}. Reasigna primero.`, 'error', 5000)
              return
            }
            openDeleteConfirm(cat)
          })
        })
      }

      // ── Delete Confirm Modal ──
      const openDeleteConfirm = async (cat) => {
        if (!await confirmDelete({ title: '¿Eliminar categoría?', highlight: cat.name, message: 'Esta acción no se puede deshacer.' })) return
        const { error } = await deleteCategory(cat.id)
        if (error) { showToast('Error al eliminar', 'error'); return }
        showToast('Categoría eliminada', 'success')
        renderList()
      }

      // ── Name Modal (add/edit) ──
      const openNameModal = (cat = null) => {
        const isEdit = !!cat
        const modalId = isEdit ? 'cat-edit-modal' : 'cat-add-modal'
        root.querySelector(`#${modalId}`)?.remove()

        const wrap = document.createElement('div')
        wrap.innerHTML = `
          <div id="${modalId}" class="fixed inset-0 layer-modal flex items-center justify-center bg-ink/50 backdrop-blur-sm p-4 adm-anim-fade">
            <div class="w-full max-w-sm bg-paper rounded-3xl border border-line shadow-pop adm-anim-pop overflow-hidden" role="dialog" aria-modal="true" aria-labelledby="${modalId}-title">
              <div class="flex items-center justify-between px-5 pt-5 pb-3">
                <h2 id="${modalId}-title" class="font-display font-bold text-ink text-[17px]">${isEdit ? 'Editar categoría' : 'Nueva categoría'}</h2>
                <button type="button" data-close aria-label="Cerrar" class="w-11 h-11 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-muted hover:text-ink hover:bg-canvas transition-colors">${ICON.close('w-[18px] h-[18px]')}</button>
              </div>
              <form data-form class="px-5 pb-5 space-y-4">
                <div>
                  <label class="adm-lbl">Nombre *</label>
                  <input name="name" type="text" required maxlength="50" value="${isEdit ? esc(cat.name) : ''}" class="adm-fld" placeholder="Ej: Camisas" autofocus />
                </div>
                <p data-error class="hidden text-[13px] text-bad bg-bad-tint rounded-xl2 px-4 py-2"></p>
                <div class="flex gap-2.5 pt-1">
                  <button type="button" data-cancel class="adm-btn adm-btn-ghost flex-1">Cancelar</button>
                  <button type="submit" data-submit class="adm-btn adm-btn-primary flex-1">${isEdit ? 'Guardar' : 'Crear'}</button>
                </div>
              </form>
            </div>
          </div>`
        root.appendChild(wrap.firstElementChild)

        const modal = root.querySelector(`#${modalId}`)
        const form = modal.querySelector('[data-form]')
        const errorEl = modal.querySelector('[data-error]')
        const submitBtn = modal.querySelector('[data-submit]')
        const close = () => modal.remove()

        modal.querySelector('[data-close]').addEventListener('click', close)
        modal.querySelector('[data-cancel]').addEventListener('click', close)
        modal.addEventListener('click', (e) => { if (e.target === modal) close() })
        modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') close() })

        form.addEventListener('submit', async (e) => {
          e.preventDefault()
          errorEl.classList.add('hidden')
          const name = form.querySelector('input[name="name"]').value.trim()

          if (!name) { errorEl.textContent = 'El nombre es requerido.'; errorEl.classList.remove('hidden'); return }
          if (isEdit && name === cat.name) { close(); return }
          if (categories.some(c => c.name.toLowerCase() === name.toLowerCase() && (!isEdit || c.id !== cat.id))) {
            errorEl.textContent = 'Ya existe una categoría con ese nombre.'
            errorEl.classList.remove('hidden')
            return
          }

          submitBtn.disabled = true
          submitBtn.textContent = isEdit ? 'Guardando...' : 'Creando...'

          let result
          if (isEdit) {
            result = await updateCategory(cat.id, { name })
          } else {
            result = await addCategory(name)
          }

          if (result.error) {
            const msg = (result.error?.message || '').includes('duplicate') ? 'Ya existe una categoría con ese nombre.' : 'Error. Inténtalo de nuevo.'
            errorEl.textContent = msg
            errorEl.classList.remove('hidden')
            submitBtn.disabled = false
            submitBtn.textContent = isEdit ? 'Guardar' : 'Crear'
            return
          }

          showToast(isEdit ? 'Categoría actualizada' : `Categoría "${name}" creada`, 'success')
          close()
          renderList()
        })
      }

      root.querySelector('#open-add-category').addEventListener('click', () => openNameModal())

      renderList()
    },
  }
}

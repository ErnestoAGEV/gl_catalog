import { formatMoney } from '../../utils/format.js'
import { stockState } from './adminProductsData.js'
import { ICON } from './adminIcons.js'
import { escapeHtml as esc } from '../../utils/sanitize.js'

// El admin muestra el precio de la base; el de promo va aparte (src/utils/promotions.js)
const basePrice = (p) => p.basePrice ?? p.price
const baseOriginal = (p) => (p.baseOriginalPrice !== undefined ? p.baseOriginalPrice : p.originalPrice)

function stockBadge(p) {
  const pill = (cls, txt) => `<span class="inline-flex items-center px-2 h-[22px] rounded-md text-[11.5px] font-semibold whitespace-nowrap tnum ${cls}">${txt}</span>`
  const state = stockState(p.stock)
  if (state === 'infinite') return '<span class="text-[13px] text-muted whitespace-nowrap">∞ Ilimitado</span>'
  if (state === 'out') return pill('bg-bad-tint text-bad', 'Agotado')
  const n = Number(p.stock)
  return state === 'low' ? pill('bg-warn-tint text-warn', `${n} · bajo`) : pill('bg-canvas text-ink', `${n} en stock`)
}

function badgePill(badge) {
  if (!badge) return ''
  const map = {
    Nuevo: 'bg-ok-tint text-ok',
    Oferta: 'bg-bad-tint text-bad',
    Popular: 'bg-warn-tint text-warn',
    Premium: 'bg-ink text-white',
    Borrador: 'bg-line text-muted',
  }
  return `<span class="inline-flex items-center px-1.5 h-[18px] rounded text-[10px] font-bold ${map[badge] || 'bg-line text-muted'}">${esc(badge)}</span>`
}

const thumb = (p, size) => {
  const img = p.images?.[0]
  return img
    ? `<div class="${size} rounded-[10px] overflow-hidden bg-canvas border border-line shrink-0"><img src="${esc(String(img))}" alt="" class="w-full h-full object-cover" loading="lazy"/></div>`
    : `<div class="${size} rounded-[10px] bg-canvas border border-line flex items-center justify-center shrink-0 text-muted">${ICON.products('w-5 h-5')}</div>`
}

const actions = (p, icon) => `
  <button type="button" data-edit aria-label="Editar ${esc(p.name)}" class="w-9 h-9 rounded-lg flex items-center justify-center text-muted hover:text-brand hover:bg-brand-tint transition-colors">${ICON.edit(icon)}</button>
  <button type="button" data-delete aria-label="Borrar ${esc(p.name)}" class="w-9 h-9 rounded-lg flex items-center justify-center text-muted hover:text-bad hover:bg-bad-tint transition-colors">${ICON.trash(icon)}</button>`

const toggle = (p, isPublished, extra = '') => `
  <label class="inline-flex items-center cursor-pointer">
    <input type="checkbox" class="sr-only peer" data-toggle-publish aria-label="Visible en la tienda: ${esc(p.name)}" ${isPublished ? 'checked' : ''}>
    <span class="gl-toggle peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand ${isPublished ? 'on' : ''}" ${extra}></span>
  </label>`

export function productCard(p) {
  const isPublished = p.badge !== 'Borrador'
  const details = `${(p.sizes || []).map(String).join(', ')}${p.colors?.length ? ' · ' + p.colors.slice(0, 3).map(String).join(', ') : ''}`

  return `
    <tr class="border-t border-line hover:bg-canvas transition-colors" data-product data-id="${esc(String(p.id))}">
      <td class="px-4 py-3">
        <div class="flex items-center gap-3">
          ${thumb(p, 'w-12 h-12')}
          <div class="min-w-0 max-w-[260px]">
            <div class="flex items-center gap-1.5">
              <p class="text-[13.5px] font-semibold text-ink truncate">${esc(p.name)}</p>
              ${badgePill(p.badge)}
            </div>
            <p class="text-[12px] text-muted mt-0.5 truncate"><span class="min-[1440px]:hidden">${esc(p.type || 'Sin categoría')}${details ? ' · ' : ''}</span>${esc(details)}</p>
          </div>
        </div>
      </td>
      <td class="px-4 py-3 hidden min-[1440px]:table-cell">
        <span class="inline-flex items-center px-2 h-[24px] rounded-md bg-canvas border border-line text-[12px] font-medium text-body whitespace-nowrap">${esc(p.type || 'Sin categoría')}</span>
      </td>
      <td class="px-4 py-3 text-right whitespace-nowrap">
        <p class="text-[14px] font-bold text-ink tnum">${formatMoney(basePrice(p))}</p>
        ${baseOriginal(p) ? `<p class="text-[12px] text-muted line-through tnum">${formatMoney(baseOriginal(p))}</p>` : ''}
        ${p.promo ? `<p class="text-[12px] text-brand font-semibold tnum">Promo ${formatMoney(p.price)}</p>` : ''}
      </td>
      <td class="px-4 py-3 whitespace-nowrap">${stockBadge(p)}</td>
      <td class="px-4 py-3">${toggle(p, isPublished)}</td>
      <td class="px-4 py-3">
        <div class="flex items-center justify-end gap-0.5">${actions(p, 'w-[17px] h-[17px]')}</div>
      </td>
    </tr>`
}

export function productCardMobile(p) {
  const isPublished = p.badge !== 'Borrador'

  return `
    <div class="p-4 hover:bg-canvas transition-colors" data-product data-id="${esc(String(p.id))}">
      <div class="space-y-3">
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-3 flex-1 min-w-0">
            ${thumb(p, 'w-12 h-12')}
            <div class="min-w-0">
              <div class="flex items-center gap-1.5"><p class="font-semibold text-ink text-[13.5px] line-clamp-2">${esc(p.name)}</p>${badgePill(p.badge)}</div>
              <p class="text-[12px] text-muted mt-0.5">${esc(p.type || 'Sin categoría')}</p>
            </div>
          </div>
          <div class="flex gap-0.5 shrink-0">${actions(p, 'w-4 h-4')}</div>
        </div>
        <div class="flex items-center justify-between gap-3">
          <p class="font-bold text-ink tnum">${formatMoney(basePrice(p))}${p.promo ? ` <span class="text-brand text-[12px]">promo ${formatMoney(p.price)}</span>` : ''}</p>
          ${stockBadge(p)}
          <div class="flex items-center gap-2 text-[12px] text-muted">Visible ${toggle(p, isPublished, 'style="width:32px;height:18px"')}</div>
        </div>
      </div>
    </div>`
}

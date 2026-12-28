// Fragmentos HTML puros de "Nuevo pedido" (sin red ni DOM, para poder probarlos).
import { escapeHtml } from '../../utils/sanitize.js'
import { formatMoney } from '../../utils/format.js'

const esc = (v) => escapeHtml(String(v ?? ''))
export const MAX_QTY = 50

// Miniatura de la primera foto; sin foto, un cuadro neutro del mismo tamaño. alt vacío: el nombre va al lado.
const thumb = (p) => p?.images?.[0]
  ? `<img src="${esc(p.images[0])}" alt="" loading="lazy" class="w-10 h-10 rounded-lg object-cover bg-line shrink-0" />`
  : '<span class="w-10 h-10 rounded-lg bg-line shrink-0" aria-hidden="true"></span>'

export function resultsHtml(list, hasTerm) {
  if (!hasTerm) return ''
  if (!list.length) return '<li class="text-[13px] text-muted">Sin resultados.</li>'
  return list.map(p => `<li><button type="button" data-add="${esc(p.id)}" class="w-full flex items-center gap-3 text-left px-3 py-1 min-h-12 rounded-xl2 bg-canvas hover:bg-line/60 text-[13.5px]">${thumb(p)}<span class="truncate text-ink flex-1">${esc(p.name)}${p.brand ? ` <span class="text-muted">· ${esc(p.brand)}</span>` : ''}</span><span class="tnum text-muted shrink-0">${formatMoney(p.price)}</span></button></li>`).join('')
}

const selectHtml = (label, key, idx, opts, value) => opts?.length
  ? `<label class="text-[11px] text-muted block">${label}<select data-key="${key}" data-idx="${idx}" class="adm-fld mt-0.5 py-2">${opts.map(o => `<option value="${esc(o)}" ${o === value ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>` : ''

export function itemsHtml(items, lookup) {
  if (!items.length) return '<p class="text-[13px] text-muted">Todavía no agregas productos.</p>'
  return items.map((it, i) => {
    const p = lookup(it.productId)
    return `<div class="flex flex-wrap items-end gap-3 py-3 border-t border-line first:border-t-0">
      <div class="flex-1 min-w-[160px] flex items-center gap-3">${thumb(p)}<div><p class="text-[13.5px] font-semibold text-ink">${esc(p?.name || 'Producto')}</p><p class="text-[12px] text-muted tnum">${formatMoney(p?.price || 0)} c/u · precio de la tienda</p></div></div>
      ${selectHtml('Talla', 'size', i, p?.sizes, it.size)}
      ${selectHtml('Color', 'color', i, p?.colors, it.color)}
      <label class="text-[11px] text-muted block">Cant.<input data-key="qty" data-idx="${i}" type="number" min="1" max="${MAX_QTY}" step="1" value="${esc(it.qty)}" class="adm-fld tnum mt-0.5 py-2 w-20" /></label>
      <button type="button" data-remove="${i}" class="w-11 h-11 rounded-lg flex items-center justify-center text-muted hover:text-bad hover:bg-bad-tint" aria-label="Quitar ${esc(p?.name || 'producto')}">×</button>
    </div>`
  }).join('')
}

export function summaryLinesHtml(items, lookup) {
  return items.map(it => {
    const p = lookup(it.productId)
    const v = [it.size, it.color].filter(Boolean).join(' · ')
    return `<div class="flex justify-between gap-3 text-[12.5px] text-body"><span class="truncate">${esc(p?.name || 'Producto')}${v ? ` <span class="text-muted">(${esc(v)})</span>` : ''}</span><span class="tnum shrink-0">${esc(it.qty)} × ${formatMoney(p?.price || 0)}</span></div>`
  }).join('')
}

// Borrador que deja el cotizador de Envíos; guia = abrir el pedido para generar la guía al guardar
export function quoteDraft({ zip, state, stateName, city }, guia = false) {
  return { deliveryMethod: 'Envío a domicilio', items: [], address: { zip, state, stateName, city }, ...(guia && { guia: true }) }
}

// A dónde se va tras guardar: con guia y el id devuelto por la base, al pedido; si no, a la lista
export function afterSavePath(order, guia) {
  const id = order?.id
  return guia && id != null && id !== '' ? `/admin/orders?pedido=${encodeURIComponent(id)}` : '/admin/orders'
}

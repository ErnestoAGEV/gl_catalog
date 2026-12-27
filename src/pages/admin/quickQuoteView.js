// HTML puro del resultado del cotizador por CP (Admin → Envíos). Sin store ni DOM: lo prueba Node.
import { formatMoney } from '../../utils/format.js'
import { escapeHtml } from '../../utils/sanitize.js'
import { carrierName, TIER_NAMES } from '../checkout/shippingBlock.js'

// escapeHtml regresa '' con no-strings
const esc = (v) => escapeHtml(String(v ?? ''))
const KINDS = { envelope: 'Sobre', box: 'Caja' }
const cents = (n) => Number(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' }) // costo real de Envia, con centavos
const days = (d) => (Number(d) > 0 ? ` · ${Number(d)} día${Number(d) === 1 ? '' : 's'}` : '')

export function quickQuoteHtml(r) {
  if (r.error) return `<p class="text-[13px] text-bad bg-bad-tint rounded-xl2 px-4 py-2">${esc(r.error)}</p>`
  const where = [r.place?.city, r.place?.stateName].filter(Boolean).join(', ')
  const pkg = r.package ? `${KINDS[r.package.kind] ?? ''} ${Number(r.package.grams)} g`.trim() : ''
  const head = [where, pkg].filter(Boolean).join(' · ')
  const tier = (key) => {
    const t = r[key]
    if (!t) return ''
    const name = t.carrier === 'local' ? 'Entrega local' : `${TIER_NAMES[key]} · ${carrierName(t.carrier)}`
    return `<li class="flex items-baseline justify-between gap-3"><span>${esc(name)}<span class="text-faint">${days(t.days)}</span></span><span class="font-semibold text-ink tnum">${formatMoney(t.price)}</span></li>`
  }
  const options = (r.options ?? []).map((o) => `<li class="flex items-baseline justify-between gap-3"><span>${esc(carrierName(o.carrier))} · ${esc(o.service)}<span class="text-faint">${days(o.days)}</span></span><span class="tnum">${cents(o.cost)}</span></li>`).join('')
  return `<div class="space-y-3">
    ${head ? `<p class="text-[13px] text-muted">${esc(head)}</p>` : ''}
    <div><p class="adm-lbl">Precio al cliente</p><ul class="text-[13.5px] text-body space-y-1">${tier('standard')}${tier('express')}</ul></div>
    ${r.package ? '<p class="text-[12px] text-faint">Peso estimado con el peso por categoría de esta página.</p>' : ''}
    ${Number(r.freeShippingMin) > 0 ? `<p class="text-[12px] text-faint">Compras desde ${formatMoney(r.freeShippingMin)} tienen Estándar gratis.</p>` : ''}
    ${options ? `<details class="text-[13px]"><summary class="cursor-pointer text-brand">Costo real en Envia</summary><ul class="text-body space-y-1 mt-2">${options}</ul></details>` : ''}
  </div>`
}

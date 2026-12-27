// HTML puro del resultado del cotizador por CP (Admin → Envíos). Sin store ni DOM: lo prueba Node.
import { formatMoney } from '../../utils/format.js'
import { escapeHtml } from '../../utils/sanitize.js'
import { carrierName, TIER_NAMES } from '../checkout/shippingBlock.js'
import { isFreeShipping, chargeFor } from '../../../supabase/functions/_shared/shipping.js'

// escapeHtml regresa '' con no-strings
const esc = (v) => escapeHtml(String(v ?? ''))
const KINDS = { envelope: 'Sobre', box: 'Caja' }
const cents = (n) => Number(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' }) // costo real de Envia, con centavos
const days = (d) => (Number(d) > 0 ? ` · ${Number(d)} día${Number(d) === 1 ? '' : 's'}` : '')

// Lo que paga el cliente con ese monto de compra (misma regla del checkout); null sin monto. chargeFor solo con tarifa existente.
function charges(r, paid) {
  if (paid == null || !r.standard) return null
  const free = isFreeShipping(paid, null, r.freeShippingMin)
  const tiers = { standard: r.standard, express: r.express }
  return { free, standard: chargeFor(tiers, 'standard', free), express: r.express ? chargeFor(tiers, 'express', free) : null }
}

export function quickQuoteHtml(r, { paid } = {}) {
  if (r.error) return `<p class="text-[13px] text-bad bg-bad-tint rounded-xl2 px-4 py-2">${esc(r.error)}</p>`
  const where = [r.place?.city, r.place?.stateName].filter(Boolean).join(', ')
  const pkg = r.package ? `${KINDS[r.package.kind] ?? ''} ${Number(r.package.grams)} g`.trim() : ''
  const head = [where, pkg].filter(Boolean).join(' · ')
  const tier = (key) => {
    const t = r[key]
    if (!t) return ''
    const name = t.carrier === 'local' ? 'Entrega local' : `${TIER_NAMES[key]} · ${carrierName(t.carrier)}`
    return `<li class="flex items-baseline justify-between gap-3"><span>${esc(name)}<span class="text-muted">${days(t.days)}</span></span><span class="font-semibold text-ink tnum">${formatMoney(t.price)}</span></li>`
  }
  const c = r.error ? null : charges(r, paid)
  const row = (name, amount) => `<li class="flex items-baseline justify-between gap-3"><span>${name}</span><span class="font-semibold text-ink tnum">${amount === 0 ? 'Gratis' : formatMoney(amount)}</span></li>`
  const missing = c && !c.free && Number(r.freeShippingMin) > paid ? `<p class="text-[12px] text-muted">Le faltan ${formatMoney(r.freeShippingMin - paid)} para envío gratis.</p>` : ''
  const pays = c ? `<div><p class="adm-lbl">El cliente paga (compra de ${formatMoney(paid)})</p><ul class="text-[13.5px] text-body space-y-1">${row(r.standard.carrier === 'local' ? 'Entrega local' : TIER_NAMES.standard, c.standard)}${c.express == null ? '' : row(TIER_NAMES.express, c.express)}</ul>${missing}</div>` : ''
  const options = (r.options ?? []).map((o) => `<li class="flex items-baseline justify-between gap-3"><span>${esc(carrierName(o.carrier))} · ${esc(o.service)}<span class="text-muted">${days(o.days)}</span></span><span class="tnum">${cents(o.cost)}</span></li>`).join('')
  return `<div class="space-y-3">
    ${head ? `<p class="text-[13px] text-muted">${esc(head)}</p>` : ''}
    <div><p class="adm-lbl">Precio al cliente</p><ul class="text-[13.5px] text-body space-y-1">${tier('standard')}${tier('express')}</ul></div>
    ${pays}
    ${r.package ? '<p class="text-[12px] text-muted">Peso estimado con el peso por categoría de esta página.</p>' : ''}
    ${Number(r.freeShippingMin) > 0 ? `<p class="text-[12px] text-muted">Compras desde ${formatMoney(r.freeShippingMin)} tienen Estándar gratis.</p>` : ''}
    ${options ? `<details class="text-[13px]"><summary class="cursor-pointer text-brand">Costo real en Envia</summary><ul class="text-body space-y-1 mt-2">${options}</ul></details>` : ''}
  </div>`
}

// Texto plano para pegar en WhatsApp. Con monto de compra, las líneas son lo que paga el cliente.
export function quoteWhatsappText(r, { zip, paid } = {}) {
  const where = [r.place?.city, r.place?.stateName].filter(Boolean).join(', ')
  const c = charges(r, paid)
  const line = (key, name) => {
    const t = r[key]
    if (!t) return null
    const amount = c ? c[key] : t.price
    const d = Number(t.days) > 0 && t.carrier !== 'local' ? ` (${Number(t.days)} día${Number(t.days) === 1 ? '' : 's'})` : ''
    return `• ${t.carrier === 'local' ? 'Entrega local' : name}: ${amount === 0 && c ? 'gratis' : formatMoney(amount)}${d}`
  }
  return [
    where ? `Envío a ${where} (CP ${zip}):` : `Envío al CP ${zip}:`,
    line('standard', TIER_NAMES.standard), line('express', TIER_NAMES.express),
    !c && Number(r.freeShippingMin) > 0 ? `Compras desde ${formatMoney(r.freeShippingMin)}: Estándar gratis.` : null,
  ].filter(Boolean).join('\n')
}

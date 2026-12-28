import { getAdminOrders, updateAdminOrderStatus, updateAdminOrderShipping, updateAdminOrderNote, sendOrderConfirmation, getOrderNotifyEmails, addOrderNotifyEmail, removeOrderNotifyEmail, sendOrderStaffTest, getProductById, getState } from '../../store/index.js'
import { orderConfirmationEmail } from './orderEmail.js'
import { BRAND } from '../../utils/config.js'
import { splitGalleryImages } from '../../utils/productImages.js'
import { isPerfumeCategory } from './adminProductsData.js'
import { formatMoney } from '../../utils/format.js'
import { glideSeg, glideTabs } from './adminGlide.js'
import { lockScroll, unlockScroll } from '../../utils/dom.js'
import { supabase } from '../../core/supabase.js'
import { showToast } from '../../utils/toast.js'
import { escapeHtml as esc, sanitizeEmail } from '../../utils/sanitize.js'
import { ICON, statusPill } from './adminIcons.js'
import { carrierName, TIER_NAMES } from '../checkout/shippingBlock.js'
import { shouldSendConfirmation } from '../../utils/manualOrder.js'
import { labelBlockHtml, mountLabelBlock } from './orderLabel.js'
import { trackPill } from './orderLabelView.js'
import { ATTENTION, parseDashQuery, shortRef, parseItems } from './dashboardData.js'
import { paginate, statusCounts, inDateRange } from './ordersView.js'

function getPaymentMeta(paymentMethod) {
  const raw = (paymentMethod || '').toString().trim()
  const normalized = raw.toLowerCase()
  if (!normalized) return { label: 'Sin definir', cls: 'bg-line text-muted', icon: 'card' }
  if (normalized.includes('transfer')) return { label: raw, cls: 'bg-brand-tint text-brand', icon: 'cash' }
  if (normalized.includes('efectivo') || normalized.includes('recoger')) return { label: raw, cls: 'bg-ok-tint text-ok', icon: 'cash' }
  if (normalized === 'whatsapp') return { label: 'WhatsApp', cls: 'bg-ok-tint text-ok', icon: 'whatsapp' }
  return { label: raw, cls: 'bg-brand-tint text-brand-ink', icon: 'card' }
}

const STATUS_META = {
  pagado: { label: 'Pagado', cls: 'text-brand bg-brand-tint', dot: '#214FC7' },
  enviado: { label: 'Enviado', cls: 'text-ink bg-line', dot: '#15171C' },
  completado: { label: 'Completado', cls: 'text-ok bg-ok-tint', dot: '#1E9E6A' },
  pendientedepago: { label: 'Pendiente', cls: 'text-warn bg-warn-tint', dot: '#C9821A' },
  cancelado: { label: 'Cancelado', cls: 'text-bad bg-bad-tint', dot: '#D6453E' },
}
const STATUS_OPTS = [
  { v: 'pendientedepago', label: 'Pendiente de pago' },
  { v: 'pagado', label: 'Pagado' },
  { v: 'enviado', label: 'Enviado' },
  { v: 'completado', label: 'Completado' },
  { v: 'cancelado', label: 'Cancelado' },
]

// Pedidos capturados por el admin desde WhatsApp
const channelPill = (order) => order.channel === 'whatsapp'
  ? '<span class="inline-flex items-center h-[18px] px-1.5 rounded-md bg-ok-tint text-ok text-[10.5px] font-semibold align-middle">WhatsApp</span>'
  : ''

const noteMark = (order) => order.admin_note
  ? `<span class="inline-flex align-middle text-muted ml-1" role="img" aria-label="Tiene nota interna" title="Tiene nota interna">${ICON.edit('w-3.5 h-3.5')}</span>`
  : ''

function statusDropdownHtml(order) {
  const s = (order.status || '').toLowerCase()
  const m = STATUS_META[s] || { label: order.status || '—', cls: 'text-muted bg-line', dot: '#A4A8B2' }
  return `
    <div class="relative inline-block" data-status-wrap data-id="${order.id}">
      <button type="button" data-status-btn class="inline-flex items-center gap-1.5 pl-2.5 pr-2 h-[30px] rounded-full text-[12px] font-semibold ${m.cls} hover:brightness-95 transition-colors cursor-pointer">
        <span class="w-1.5 h-1.5 rounded-full" style="background:${m.dot}"></span>${esc(m.label)}
        ${ICON.chevDown('w-3.5 h-3.5 opacity-60')}
      </button>
      <div data-status-menu class="hidden absolute right-0 top-[34px] z-30 w-[180px] bg-paper rounded-xl2 border border-line shadow-pop p-1 adm-anim-pop">
        ${STATUS_OPTS.map(opt => `<button type="button" data-set="${opt.v}" class="w-full flex items-center gap-2 px-2.5 h-9 rounded-lg text-[13px] font-medium text-body hover:bg-canvas transition-colors ${opt.v === s ? 'bg-canvas' : ''}">
          <span class="w-1.5 h-1.5 rounded-full" style="background:${(STATUS_META[opt.v] || {}).dot || '#A4A8B2'}"></span>${opt.label}
          ${opt.v === s ? `<span class="ml-auto text-brand">${ICON.check('w-4 h-4')}</span>` : ''}
        </button>`).join('')}
      </div>
    </div>`
}

/**
 * Foto del producto pedido. El pedido guarda productId nulo cuando el stock es
 * ilimitado, asi que ahi se busca por nombre. splitGalleryImages aparta la
 * tabla de tallas para no enseñarla como si fuera el producto.
 */
function itemThumb(item) {
  const byId = item?.productId ? getProductById(item.productId) : null
  const product = byId || getState().products.find(p => p.name === item?.name) || null
  const { gallery } = splitGalleryImages(product?.images || [])
  if (!gallery.length) return ''
  const fit = isPerfumeCategory(product?.type) ? 'object-contain bg-white p-0.5' : 'object-cover'
  return `<img src="${esc(gallery[0])}" alt="" loading="lazy" class="w-full h-full ${fit}" />`
}

// Hoja de pedido para imprimir. Se abre en una ventana aparte, asi que todo va
// en linea (estilos y la URL absoluta del logo) y se imprime al cargar el logo.
// "Estándar · Estafeta"; vacio si el pedido no se cotizo
const shippingService = (o) => o.shipping_carrier === 'local' ? carrierName('local') : o.shipping_tier ? `${TIER_NAMES[o.shipping_tier] || o.shipping_tier} · ${carrierName(o.shipping_carrier)}`.replace(/ · $/, '') : ''

function printOrderHtml(d) {
  const shipping = d.shipping == null ? null : Number(d.shipping) || 0
  const toPay = (Number(d.total) || 0) + (shipping || 0)
  const rows = (d.items || []).map(i => {
    const variant = [i.size ? `Talla ${esc(i.size)}` : '', i.color ? esc(i.color) : ''].filter(Boolean).join(' · ') || 'Única'
    const qty = Number(i.qty) || 0
    return `<tr><td class="q">${qty}</td><td><b>${esc(i.name) || 'Producto'}</b><span>${variant}</span></td><td class="n">${formatMoney(i.price || 0)}</td><td class="n">${formatMoney((Number(i.price) || 0) * qty)}</td></tr>`
  }).join('')
  const row = (label, value, cls = '') => `<div class="t ${cls}"><span>${label}</span><span>${value}</span></div>`
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Orden ${esc(d.shortId)}</title><style>
    @page{size:letter;margin:14mm}
    *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    body{margin:0;font-family:"Helvetica Neue",Arial,sans-serif;color:#15171C;font-size:13px;line-height:1.45}
    .sheet{max-width:760px;margin:0 auto;padding:8px}
    header{display:flex;justify-content:space-between;align-items:flex-end;padding-bottom:16px;border-bottom:3px solid #214FC7}
    header img{height:54px;display:block}
    header .shop{font-size:11px;color:#767B86;margin-top:6px}
    header .id{text-align:right}
    header .id small{display:block;font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:#767B86}
    header .id strong{display:block;font-size:24px;letter-spacing:-.02em}
    header .id em{font-style:normal;font-size:12px;color:#2B2E36}
    .cards{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:20px 0}
    .card{border:1px solid #E9EAEE;border-radius:12px;padding:12px 14px}
    .card h3{margin:0 0 6px;font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:#214FC7}
    .card p{margin:2px 0}
    .card .big{font-size:15px;font-weight:700}
    .pill{display:inline-block;margin-top:6px;background:#EAEFFB;color:#1A3E9E;border-radius:99px;padding:2px 10px;font-size:11px;font-weight:700}
    table{width:100%;border-collapse:collapse}
    thead th{font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#767B86;text-align:left;padding:8px 10px;border-bottom:1px solid #DCDEE4}
    tbody td{padding:10px;border-bottom:1px solid #E9EAEE;vertical-align:top}
    tbody td span{display:block;font-size:11.5px;color:#767B86}
    .q{width:42px;font-weight:700;text-align:center}
    .n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
    thead th.n{text-align:right}
    .totals{margin:16px 0 0 auto;width:280px}
    .t{display:flex;justify-content:space-between;padding:5px 0;font-variant-numeric:tabular-nums}
    .t.muted{color:#767B86}
    .t.disc{color:#1E9E6A}
    .t.grand{margin-top:6px;padding:10px 14px;background:#214FC7;color:#fff;border-radius:10px;font-size:16px;font-weight:800}
    footer{margin-top:28px;padding-top:12px;border-top:1px solid #E9EAEE;text-align:center;font-size:11px;color:#767B86}
  </style></head><body><div class="sheet">
    <header>
      <div><img src="${location.origin}/email-logo.png" alt="G&amp;L"><div class="shop">glboutique.com.mx</div></div>
      <div class="id"><small>Pedido</small><strong>${esc(d.shortId)}</strong><em>${esc(d.when) || 'Sin fecha'}</em></div>
    </header>
    <div class="cards">
      <div class="card"><h3>Cliente</h3>
        <p class="big">${esc(d.customerName) || 'Sin nombre'}</p>
        <p>WhatsApp: ${esc(d.customerWhatsapp) || 'Sin teléfono'}</p>
        ${d.customerEmail ? `<p>Correo: ${esc(d.customerEmail)}</p>` : ''}
        <span class="pill">${esc(d.paymentLabel) || 'Pago sin definir'}</span>
      </div>
      <div class="card"><h3>Entrega</h3>
        <p class="big">${esc(d.deliveryMethod) || 'Sin método'}</p>
        <p>${esc(d.address) || 'Recoge en tienda'}</p>
      </div>
    </div>
    <table><thead><tr><th class="q">Cant.</th><th>Producto</th><th class="n">Precio</th><th class="n">Importe</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="4">Sin productos</td></tr>'}</tbody></table>
    <div class="totals">
      ${row('Subtotal', formatMoney(d.subtotal || 0), 'muted')}
      ${Number(d.discount) > 0 ? row(`Descuento${d.couponCode ? ` (${esc(d.couponCode)})` : ''}`, `−${formatMoney(d.discount)}`, 'disc') : ''}
      ${shipping != null ? row(d.shippingService ? `Envío · ${esc(d.shippingService)}` : 'Envío', shipping > 0 ? formatMoney(shipping) : 'Gratis', 'muted') : ''}
      ${row('Total', formatMoney(toPay), 'grand')}
    </div>
    <footer>Gracias por tu compra en G&amp;L · Dudas o cambios por WhatsApp</footer>
  </div></body></html>`
}

function initials(name) {
  return (name || '?').split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
}

function notifyNewOrder(order) {
  const customer = order?.customer_name || 'Cliente'
  const total = Number(order?.total || 0)
  playNewOrderSound()
  showToast(`Nuevo pedido de ${customer} (${formatMoney(total)})`, 'success', 6000)
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return
  if (Notification.permission !== 'granted') return
  try {
    const notification = new Notification('Nuevo pedido recibido', { body: `${customer} - ${formatMoney(total)}` })
    notification.onclick = () => { window.focus() }
  } catch (err) { if (import.meta.env.DEV) console.warn('Browser notification failed', err) }
}

function playNewOrderSound() {
  if (typeof window === 'undefined') return
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) return
  try {
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    const createBeep = (startAt, frequency, duration, gainValue) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(frequency, startAt)
      gain.gain.setValueAtTime(0.0001, startAt)
      gain.gain.exponentialRampToValueAtTime(gainValue, startAt + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(startAt)
      osc.stop(startAt + duration)
    }
    createBeep(now, 880, 0.16, 0.12)
    createBeep(now + 0.2, 1046.5, 0.2, 0.1)
    window.setTimeout(() => { ctx.close().catch(() => {}) }, 800)
  } catch (err) { if (import.meta.env.DEV) console.warn('Audio notification failed', err) }
}

function relTime(dateStr) {
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return 'Sin fecha'
  return `${d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' })} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
}

function avatarColor(name) {
  const colors = ['#214FC7', '#1E9E6A', '#C9821A', '#D6453E', '#7C3AED', '#0891B2']
  let hash = 0
  for (let i = 0; i < (name || '').length; i++) hash = ((hash << 5) - hash + name.charCodeAt(i)) | 0
  return colors[Math.abs(hash) % colors.length]
}

const FILTER_LABELS = { all: 'Todos', pendientedepago: 'Pendientes', pagado: 'Pagados', enviado: 'Enviados', completado: 'Completados', cancelado: 'Cancelados' }
const PAGE_SIZE = 25
// La pastilla blanca (glideSeg) hace de fondo del activo: el botón no pinta el suyo
const SEG_ON = 'bg-transparent text-ink border-transparent'
const SEG_LOOK = { radius: '10px', shadow: '0 0 0 1px var(--color-line-strong), 0 1px 3px 0 rgb(0 0 0 / .1)' }
const SEG_OFF = 'bg-transparent text-muted border-transparent hover:text-ink'
const segBtn = (attr, v, label, on) => `<button type="button" data-${attr}="${v}" aria-pressed="${on}" class="shrink-0 max-lg:flex-1 inline-flex items-center justify-center px-3 h-8 max-lg:h-10 rounded-[10px] text-[13px] font-semibold border transition-colors ${on ? SEG_ON : SEG_OFF}">${label}</button>`
const tabHtml = (v, label, on, count) => `<button type="button" role="tab" data-filter="${v}" aria-selected="${on}" class="shrink-0 inline-flex items-center gap-1.5 h-11 border-b-2 text-[13px] font-semibold transition-colors border-transparent ${on ? 'text-ink' : 'text-muted hover:text-ink'}">${label}<span class="tnum text-muted font-medium">${count}</span></button>`

export function pageAdminOrders(state) {
  return {
    title: 'Órdenes | G&L Admin',
    html: `
      <div class="admin-view-in space-y-6">
        <div id="orders-preset" class="empty:hidden"></div>

        <div class="bg-paper rounded-3xl border border-line shadow-card">
          <!-- Pestañas por estado -->
          <div id="orders-filters" role="tablist" aria-label="Estado del pedido" class="flex items-end gap-5 overflow-x-auto overflow-y-hidden adm-scroll-thin px-5 no-scrollbar border-b border-line">
            ${Object.entries(FILTER_LABELS).map(([v, l]) => tabHtml(v, l, v === 'all', '')).join('')}
          </div>

          <!-- Herramientas -->
          <div class="p-4 flex flex-wrap lg:flex-nowrap lg:items-center gap-3 border-b border-line">
            <div class="relative flex-1 min-w-0">
              <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted">${ICON.search('w-[18px] h-[18px]')}</span>
              <input id="orders-search" placeholder="Buscar por cliente, pedido o nota..." class="adm-fld pl-10" />
            </div>
            <select id="orders-channel-sel" aria-label="Canal" class="lg:hidden adm-fld w-auto shrink-0">
              <option value="all">Todos</option><option value="web">Web</option><option value="whatsapp">WhatsApp</option>
            </select>
            <div class="max-lg:w-full lg:contents">
            <div id="orders-range" role="group" aria-label="Fecha" class="flex lg:inline-flex gap-0.5 p-0.5 rounded-xl border border-line bg-canvas overflow-x-auto adm-scroll-thin">
              ${[['all', 'Todo'], ['hoy', 'Hoy'], ['7', '7 días'], ['30', '30 días']].map(([v, l]) => segBtn('range', v, l, v === 'all')).join('')}
            </div>
            <div id="orders-channels" role="group" aria-label="Canal" class="max-lg:hidden inline-flex gap-0.5 p-0.5 rounded-xl border border-line bg-canvas overflow-x-auto adm-scroll-thin">
              ${[['all', 'Todos los canales'], ['web', 'Web'], ['whatsapp', 'WhatsApp']].map(([v, l]) => segBtn('channel', v, l, v === 'all')).join('')}
            </div>
            </div>
            <a href="/admin/orders/new" class="adm-btn adm-btn-primary shrink-0 max-lg:w-full">${ICON.plus('w-4 h-4')} Nuevo pedido</a>
          </div>

          <!-- Desktop table -->
          <div class="hidden lg:block">
            <table class="w-full">
              <thead>
                <tr class="text-left">
                  <th class="eyebrow text-muted font-medium px-4 py-3">Pedido</th>
                  <th class="eyebrow text-muted font-medium px-4 py-3">Cliente</th>
                  <th class="eyebrow text-muted font-medium px-4 py-3 hidden min-[1440px]:table-cell">Productos</th>
                  <th class="eyebrow text-muted font-medium px-4 py-3 text-right">Total</th>
                  <th class="eyebrow text-muted font-medium px-4 py-3">Estado</th>
                  <th class="px-4 py-3"><span class="sr-only">Ver detalle</span></th>
                </tr>
              </thead>
              <tbody id="orders-tbody"></tbody>
            </table>
          </div>

          <!-- Mobile cards -->
          <div id="orders-mobile" class="lg:hidden divide-y divide-line"></div>

          <!-- Footer + paginación -->
          <div id="orders-footer" class="px-5 py-3 border-t border-line flex items-center justify-between gap-3 text-[12.5px] text-muted tnum"></div>
        </div>

        <!-- Avisos al equipo -->
        <details id="staff-notify" class="bg-paper rounded-3xl border border-line shadow-card p-5">
          <summary class="cursor-pointer font-display font-bold text-ink text-[16px] rounded-lg">Avisos por correo al equipo <span data-notify-count class="text-muted font-semibold tnum"></span></summary>
          <p class="text-[13px] text-muted mt-3">Estos correos reciben la hoja para despachar cada pedido nuevo, y un aviso si se cancela.</p>
          <ul data-list class="mt-4 flex flex-wrap gap-2"></ul>
          <form data-add class="mt-4 flex flex-col sm:flex-row gap-2">
            <input name="email" type="email" required placeholder="correo@ejemplo.com" aria-label="Correo que recibe los avisos" class="adm-fld sm:w-72" />
            <button type="submit" class="adm-btn adm-btn-primary">${ICON.plus('w-4 h-4')} Agregar</button>
            <button type="button" data-test class="adm-btn adm-btn-ghost">Mandar prueba</button>
          </form>
        </details>
      </div>
    `,

    onMount(root) {
      const tbody = root.querySelector('#orders-tbody')
      const mobileContainer = root.querySelector('#orders-mobile')
      const footerEl = root.querySelector('#orders-footer')
      const searchInput = root.querySelector('#orders-search')
      const filtersContainer = root.querySelector('#orders-filters')

      if (!tbody || !mobileContainer) return
      glideTabs(filtersContainer)
      root.querySelectorAll('#orders-range, #orders-channels').forEach(g => glideSeg(g, SEG_LOOK))

      const globalNotifierActive = typeof window !== 'undefined' && window.__glGlobalOrderNotifierActive === true
      let knownOrderIds = new Set()
      const notifiedOrderIds = new Set()
      let ordersById = new Map()
      let allOrders = []
      let pollingTimer = null
      let channel = null
      let isUnmounted = false
      let isCheckingOrders = false
      let searchTerm = ''
      let statusFilter = 'all'
      let channelFilter = 'all'
      let rangeFilter = 'all'
      let page = 1
      // ?f= desde el dashboard: mismas reglas que sus tarjetas; ?pedido= abre ese pedido
      const query = parseDashQuery(window.location.search)
      let presetFilter = query.f
      let pendingOpen = query.pedido
      const presetEl = root.querySelector('#orders-preset')

      // ── Detail Drawer ──
      const ensureDetailDrawer = () => {
        let drawer = document.getElementById('order-detail-drawer')
        if (drawer) return drawer
        drawer = document.createElement('div')
        drawer.id = 'order-detail-drawer'
        drawer.className = 'fixed inset-0 layer-modal hidden'
        drawer.innerHTML = `
          <div data-backdrop class="absolute inset-0 bg-ink/50 backdrop-blur-sm adm-anim-fade"></div>
          <aside role="dialog" aria-modal="true" aria-labelledby="order-drawer-title" class="absolute top-0 right-0 h-full w-full max-w-lg bg-paper border-l border-line shadow-pop overflow-y-auto adm-scroll-thin adm-anim-drawer">
            <div class="sticky top-0 bg-paper border-b border-line px-5 py-4 flex items-center justify-between z-10">
              <h3 id="order-drawer-title" data-drawer-title class="font-display font-bold text-ink text-[17px] tnum">Detalle de orden</h3>
              <button data-close aria-label="Cerrar" class="w-9 h-9 rounded-[10px] border border-line bg-paper flex items-center justify-center text-muted hover:text-ink transition-colors">${ICON.close('w-[18px] h-[18px]')}</button>
            </div>
            <div id="order-detail-content" class="p-5"></div>
          </aside>`
        document.body.appendChild(drawer)

        const close = () => { drawer.classList.add('hidden'); unlockScroll() }
        drawer.querySelector('[data-close]').addEventListener('click', close)
        drawer.querySelector('[data-backdrop]').addEventListener('click', close)
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !drawer.classList.contains('hidden')) close() })

        const normalizePhone = (v) => (v || '').toString().replace(/\D+/g, '')
        const copyToClipboard = async (text) => {
          const value = (text || '').toString().trim()
          if (!value) return false
          try { if (navigator?.clipboard?.writeText) { await navigator.clipboard.writeText(value); return true } } catch {}
          try { const ta = document.createElement('textarea'); ta.value = value; ta.setAttribute('readonly',''); ta.style.position='absolute'; ta.style.left='-9999px'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); document.body.removeChild(ta); return ok } catch { return false }
        }

        drawer.addEventListener('click', async (e) => {
          const btn = e.target?.closest?.('[data-order-action]')
          if (!btn) return
          const action = btn.getAttribute('data-order-action')
          if (action === 'copy-address') { const ok = await copyToClipboard(decodeURIComponent(btn.getAttribute('data-address') || '')); showToast(ok ? 'Dirección copiada' : 'No se pudo copiar', ok ? 'success' : 'error') }
          if (action === 'copy-summary') { const ok = await copyToClipboard(decodeURIComponent(btn.getAttribute('data-summary') || '')); showToast(ok ? 'Resumen copiado' : 'No se pudo copiar', ok ? 'success' : 'error') }
          if (action === 'open-whatsapp') { const phone = normalizePhone(decodeURIComponent(btn.getAttribute('data-phone') || '')); if (!phone) { showToast('Sin teléfono válido', 'error'); return }; window.open(`https://wa.me/${phone}`, '_blank', 'noopener,noreferrer') }
          if (action === 'print-order') {
            let data; try { data = JSON.parse(decodeURIComponent(btn.getAttribute('data-print') || '')) } catch { showToast('Error al preparar impresión', 'error'); return }
            const pw = window.open('', '_blank', 'width=900,height=700')
            if (!pw) { showToast('Ventana bloqueada', 'error'); return }
            pw.document.write(printOrderHtml(data))
            pw.document.close()
            // Sin <script> en la ventana (hereda la CSP): se imprime desde aquí cuando cargó el logo
            const go = () => { pw.focus(); pw.print() }
            const img = pw.document.images[0]
            if (!img || img.complete) go(); else { img.onload = go; img.onerror = go }
          }
        })
        return drawer
      }

      const openOrderDetails = (orderId) => {
        const drawer = ensureDetailDrawer()
        const content = drawer.querySelector('#order-detail-content')
        const order = ordersById.get(String(orderId))
        if (!content || !order) return
        // Si se repinta el mismo pedido (guardar envío, guía), no se pierde una nota sin guardar
        const prevNote = content.dataset.orderId === String(order.id) ? content.querySelector('#order-note') : null
        const noteDraft = prevNote && prevNote.value !== (order.admin_note ?? '') ? prevNote.value : null
        let items = []
        try { items = typeof order.cart_items === 'string' ? JSON.parse(order.cart_items) : (order.cart_items || []) } catch { items = [] }
        const payment = getPaymentMeta(order.payment_method)
        const createdAt = new Date(order.created_at)
        const when = Number.isNaN(createdAt.getTime()) ? 'Sin fecha' : `${createdAt.toLocaleDateString()} ${createdAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
        const itemsTotal = items.reduce((a, it) => a + (Number(it?.price) || 0) * (Number(it?.qty) || 0), 0)
        const subtotal = order.subtotal != null ? Number(order.subtotal) : itemsTotal
        const discount = Number(order.discount) || 0
        const shipping = order.shipping_cost == null ? null : Number(order.shipping_cost)
        const toPay = (Number(order.total) || 0) + (shipping || 0)
        const printPayload = encodeURIComponent(JSON.stringify({ shortId: shortRef(order.id), customerName: order.customer_name, customerWhatsapp: order.customer_whatsapp, customerEmail: order.customer_email, when, deliveryMethod: order.delivery_method, address: order.address, paymentLabel: payment.label, subtotal, discount, couponCode: order.coupon_code, shipping, shippingService: shippingService(order), total: Number(order.total) || 0, items }))
        // not-html: se copia al portapapeles como texto plano
        const summaryLines = [`Pedido ${shortRef(order.id)}`, `Cliente: ${order.customer_name||'Sin nombre'}`, `WhatsApp: ${order.customer_whatsapp||'Sin teléfono'}`, ...(order.customer_email ? [`Correo: ${order.customer_email}`] : []), `Fecha: ${when}`, `Entrega: ${order.delivery_method||'Sin método'}`, `Dirección: ${order.address||'Sin dirección'}`, `Pago: ${payment.label}`, 'Productos:', ...(items.length ? items.map(i => `- ${i?.qty||0}x ${i?.name||'Producto'} (${i?.size||'Única'}) · ${formatMoney(i?.price||0)}`) : ['- Sin productos']), ...(shipping != null ? [`Envío: ${formatMoney(shipping)}`] : []), ...(order.shipping_tier ? [`Servicio de envío: ${shippingService(order)}`] : []), `Total: ${formatMoney(toPay)}`]

        const deliveryIcon = (order.delivery_method || '').includes('domicilio') ? 'truck' : 'store'
        const deliveryLabel = (order.delivery_method || '').includes('domicilio') ? 'Domicilio' : 'En tienda'

        const card = 'bg-paper rounded-xl2 border border-line'
        content.innerHTML = `
          <div class="space-y-4">
            <!-- Encabezado -->
            <div>
              <p class="text-[13px] text-muted tnum">${Number.isNaN(createdAt.getTime()) ? when : `${createdAt.toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' })} · ${createdAt.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}`}</p>
              <div class="flex flex-wrap items-center gap-2 mt-2.5">
                ${statusPill(order.status)} ${channelPill(order)}
                <span class="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">${ICON[payment.icon]('w-4 h-4 text-muted')}${esc(payment.label)}</span>
              </div>
            </div>

            <!-- Actions -->
            <div class="grid grid-cols-2 gap-2">
              <button data-order-action="open-whatsapp" data-phone="${encodeURIComponent(order.customer_whatsapp||'')}" class="adm-btn adm-btn-ink h-10 text-[13px]">${ICON.whatsapp('w-[17px] h-[17px]')} WhatsApp</button>
              <button data-order-action="print-order" data-print="${printPayload}" class="adm-btn adm-btn-ghost h-10 text-[13px]">${ICON.print('w-[17px] h-[17px]')} Imprimir</button>
              ${order.address ? `<button data-order-action="copy-address" data-address="${encodeURIComponent(order.address)}" class="adm-btn adm-btn-ghost h-10 text-[13px]">${ICON.copy('w-[16px] h-[16px]')} Copiar dirección</button>` : ''}
              <button data-order-action="copy-summary" data-summary="${encodeURIComponent(summaryLines.join('\n'))}" class="adm-btn adm-btn-ghost h-10 text-[13px]${order.address ? '' : ' col-span-2'}">${ICON.list('w-[16px] h-[16px]')} Copiar resumen</button>
            </div>

            <!-- Customer -->
            <div class="${card} p-4">
              <div class="flex items-center gap-3">
                <div class="w-11 h-11 rounded-full bg-brand-tint text-brand flex items-center justify-center text-[14px] font-bold">${esc(initials(order.customer_name))}</div>
                <div class="min-w-0">
                  <p class="font-semibold text-ink text-[15px] truncate">${esc(order.customer_name)||'Sin nombre'}</p>
                  <p class="text-[13px] text-brand tnum">${esc(order.customer_whatsapp)||'Sin teléfono'}</p>
                  ${order.customer_email ? `<p class="text-[12.5px] text-muted truncate">${esc(order.customer_email)}</p>` : ''}
                  ${order.confirmation_sent_at ? `<p class="text-[11.5px] text-ok">Correo de confirmación enviado</p>` : ''}
                </div>
              </div>
            </div>

            <!-- Products -->
            <div class="${card} overflow-hidden">
              <div class="px-4 py-3 border-b border-line flex items-center justify-between">
                <p class="font-semibold text-ink text-[14px]">Productos</p>
                <span class="text-[12px] text-muted tnum">${items.length} artículo${items.length !== 1 ? 's' : ''}</span>
              </div>
              <div class="divide-y divide-line">
                ${items.length ? items.map(item => `<div class="flex items-center gap-3 px-4 py-3">
                  <div class="relative w-12 h-12 shrink-0">
                    <div class="w-full h-full rounded-lg bg-canvas border border-line overflow-hidden">
                      ${itemThumb(item) || `<span class="w-full h-full flex items-center justify-center text-muted">${ICON.image('w-4 h-4')}</span>`}
                    </div>
                    <span class="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-ink text-white text-[10px] font-bold flex items-center justify-center tnum">${Number(item?.qty)||0}</span>
                  </div>
                  <div class="min-w-0 flex-1"><p class="text-[13.5px] font-medium text-ink truncate">${esc(item?.name)||'Producto'}</p><p class="text-[11.5px] text-muted">Talla ${esc(item?.size)||'Única'}</p></div>
                  <p class="text-[13px] font-semibold text-ink tnum shrink-0">${formatMoney((item?.price||0) * (item?.qty||0))}</p>
                </div>`).join('') : '<div class="px-4 py-6 text-center text-[13px] text-muted">Sin productos registrados.</div>'}
              </div>
            </div>

            <!-- Total -->
            <div class="${card} px-4 py-3">
              <div class="flex items-center justify-between text-[13px] text-muted mb-1"><span>Subtotal</span><span class="tnum">${formatMoney(subtotal)}</span></div>
              ${discount > 0 ? `<div class="flex items-center justify-between text-[13px] text-ok mb-1"><span>Descuento${order.coupon_code ? ` (${esc(order.coupon_code)})` : ''}</span><span class="tnum">−${formatMoney(discount)}</span></div>` : ''}
              ${shipping != null ? `<div class="flex items-center justify-between text-[13px] text-muted mb-1"><span>Envío</span><span class="tnum">${shipping > 0 ? formatMoney(shipping) : 'Gratis'}</span></div>` : ''}
              <div class="flex items-center justify-between"><span class="font-display font-bold text-ink text-[16px]">Total</span><span class="font-display font-extrabold text-ink text-[20px] tnum">${formatMoney(toPay)}</span></div>
            </div>

            <!-- Entrega: método, dirección, costo de envío y guía -->
            <div class="${card} divide-y divide-line">
              <div class="p-4 flex items-start gap-3">
                <span class="text-muted mt-0.5">${ICON[deliveryIcon]('w-[18px] h-[18px]')}</span>
                <div class="min-w-0">
                  <p class="text-[12.5px] font-semibold text-ink mb-1">Entrega</p>
                  <p class="text-[13.5px] font-semibold text-ink">${deliveryLabel} ${trackPill(order)}</p>
                  ${order.address ? `<p class="text-[13.5px] text-body leading-relaxed mt-1">${esc(order.address)}</p>` : ''}
                </div>
              </div>
              <!-- Envío: lo captura el admin cuando ya sabe cuánto costó -->
              ${order.status === 'cancelado' ? '' : `<form data-shipping-form class="p-4">
                <label for="order-shipping" class="text-[12.5px] font-semibold text-ink mb-1.5 block">Costo de envío</label>
                <div class="flex gap-2">
                  <div class="relative flex-1">
                    <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted text-[14px]">$</span>
                    <input id="order-shipping" name="shipping" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00" value="${shipping != null ? shipping : ''}" class="adm-fld pl-7 tnum" />
                  </div>
                  <button type="submit" class="adm-btn adm-btn-ghost h-10 px-4 text-[13px]">Guardar</button>
                </div>
                <p class="text-[11.5px] text-muted mt-1.5">Vacío = sin envío. Se suma al total de la hoja impresa.</p>
                ${order.shipping_tier ? `<p class="text-[13px] font-semibold text-ink mt-2">${esc(shippingService(order))}</p>` : ''}
              </form>`}
              ${labelBlockHtml(order)}
            </div>

            <!-- Nota interna: solo admin; no va en la hoja impresa, correos ni resumen -->
            <form data-note-form class="${card} p-4">
              <label for="order-note" class="text-[12.5px] font-semibold text-ink mb-1.5 block">Notas internas (solo tú las ves)</label>
              <textarea id="order-note" name="note" rows="2" maxlength="2000" placeholder="Ej. pidió envolver para regalo" class="adm-fld">${esc(noteDraft ?? order.admin_note ?? '')}</textarea>
              <button type="submit" class="adm-btn adm-btn-ghost h-10 px-4 text-[13px] mt-2">Guardar nota</button>
            </form>
          </div>`

        content.dataset.orderId = String(order.id)
        drawer.querySelector('[data-drawer-title]').textContent = shortRef(order.id)
        // Guía: repinta solo si este pedido sigue abierto (la llamada pudo terminar con el detalle cerrado)
        mountLabelBlock(content.querySelector('[data-label-block]'), order, (o) => {
          // En el mismo objeto: allOrders y el menú de estado lo comparten
          const cur = ordersById.get(String(o.id))
          if (cur) Object.assign(cur, o)
          else ordersById.set(String(o.id), o)
          if (!drawer.classList.contains('hidden') && content.dataset.orderId === String(o.id)) openOrderDetails(o.id)
        })

        content.querySelector('[data-shipping-form]')?.addEventListener('submit', async (e) => {
          e.preventDefault()
          const form = e.currentTarget
          const raw = form.shipping.value.trim()
          const value = raw === '' ? null : Math.round(Number(raw) * 100) / 100
          if (value != null && !(value >= 0 && value < 100000)) { showToast('Escribe un costo de envío válido', 'error'); return }
          const btn = form.querySelector('button[type="submit"]')
          btn.disabled = true
          const { error } = await updateAdminOrderShipping(order.id, value)
          btn.disabled = false
          if (error) { showToast('No se pudo guardar el envío', 'error'); return }
          order.shipping_cost = value
          showToast('Envío guardado', 'success')
          openOrderDetails(order.id)   // repinta totales y la hoja de impresión
        })

        content.querySelector('[data-note-form]')?.addEventListener('submit', async (e) => {
          e.preventDefault()
          const form = e.currentTarget
          const note = form.note.value.trim()
          if (note.length > 2000) { showToast('La nota es muy larga (máximo 2000 caracteres)', 'error'); return }
          const btn = form.querySelector('button[type="submit"]')
          btn.disabled = true
          const { error } = await updateAdminOrderNote(order.id, note || null)
          btn.disabled = false
          if (error) { showToast('No se pudo guardar la nota', 'error'); return }
          order.admin_note = note || null
          form.note.value = note
          showToast('Nota guardada', 'success')
          renderFiltered()   // actualiza el ícono de nota en la lista
        })

        // Al repintar (guardar envío) el drawer ya está abierto: no se bloquea dos veces
        if (drawer.classList.contains('hidden')) {
          drawer.classList.remove('hidden')
          lockScroll()
        }
      }

      // ── Render ──
      // Los conteos de las pestañas ignoran el estado; la lista lo aplica encima
      const getFiltered = (withStatus = true) => {
        const term = searchTerm.toLowerCase()
        const now = new Date()
        return allOrders.filter(o => {
          const matchStatus = !withStatus || statusFilter === 'all' || (o.status || '').toLowerCase() === statusFilter
          const matchSearch = !term || (o.customer_name || '').toLowerCase().includes(term) || String(o.id).toLowerCase().includes(term) || shortRef(o.id).toLowerCase().includes(term) || (o.admin_note || '').toLowerCase().includes(term)
          const matchChannel = channelFilter === 'all' || (channelFilter === 'whatsapp') === (o.channel === 'whatsapp')
          const matchPreset = !presetFilter || ATTENTION[presetFilter].test(o)
          return matchStatus && matchSearch && matchChannel && matchPreset && inDateRange(o, rangeFilter, now)
        })
      }

      const renderOrders = (orders) => {
        allOrders = orders
        ordersById = new Map(orders.map(o => [String(o.id), o]))
        renderFiltered()
      }

      const thumbBox = (item, size) => `<div class="${size} shrink-0 rounded-lg bg-canvas border border-line overflow-hidden">${(item && itemThumb(item)) || `<span class="w-full h-full flex items-center justify-center text-muted">${ICON.image('w-4 h-4')}</span>`}</div>`
      const productSummary = (order) => {
        const items = parseItems(order.cart_items)
        const more = items.length > 1 ? ` <span class="text-muted whitespace-nowrap shrink-0">+${items.length - 1} más</span>` : ''
        return { first: items[0], text: items.length ? `<span class="truncate">${esc(items[0]?.name) || 'Producto'}</span>${more}` : '<span class="text-muted">Sin productos</span>' }
      }

      const renderFiltered = () => {
        const filtered = getFiltered()
        const view = paginate(filtered, page, PAGE_SIZE)
        page = view.page

        presetEl.innerHTML = presetFilter
          ? `<button type="button" data-clear-preset class="inline-flex items-center gap-1.5 pl-3 pr-2 h-9 rounded-full bg-brand-tint text-brand text-[13px] font-semibold" aria-label="Quitar filtro ${esc(ATTENTION[presetFilter].label)}">Filtro: ${esc(ATTENTION[presetFilter].label)} ${ICON.close('w-3.5 h-3.5')}</button>`
          : ''

        if (!filtered.length) {
          const msg = allOrders.length ? 'Sin resultados' : 'No hay pedidos'
          tbody.innerHTML = `<tr><td colspan="6" class="px-5 py-16 text-center"><div>${ICON.orders('w-10 h-10 mx-auto mb-3 text-line-strong')}<p class="text-[14px] font-semibold text-body">${msg}</p></div></td></tr>`
          mobileContainer.innerHTML = `<div class="px-5 py-16 text-center">${ICON.orders('w-10 h-10 mx-auto mb-3 text-line-strong')}<p class="text-[14px] font-semibold text-body">${msg}</p></div>`
        } else {
          tbody.innerHTML = view.items.map(order => {
            const payment = getPaymentMeta(order.payment_method)
            const prod = productSummary(order)
            return `
          <tr class="border-t border-line hover:bg-canvas transition-colors cursor-pointer group" data-row data-id="${order.id}">
            <td class="px-4 py-3.5">
              <p class="text-[13.5px] font-semibold text-ink tnum whitespace-nowrap">${shortRef(order.id)} ${channelPill(order)}</p>
              <p class="text-[11.5px] text-muted tnum whitespace-nowrap mt-0.5">${relTime(order.created_at)}</p>
              ${trackPill(order)}${noteMark(order)}
            </td>
            <td class="px-4 py-3.5">
              <div class="flex items-center gap-2.5 max-w-[220px]">
                <div class="w-8 h-8 rounded-full bg-brand-tint text-brand flex items-center justify-center text-[11px] font-bold shrink-0">${esc(initials(order.customer_name))}</div>
                <div class="min-w-0"><p class="text-[13.5px] font-semibold text-ink truncate">${esc(order.customer_name)}</p><p class="text-[11.5px] text-muted tnum">${esc(order.customer_whatsapp)}</p></div>
              </div>
            </td>
            <td class="px-4 py-3.5 hidden min-[1440px]:table-cell">
              <div class="flex items-center gap-2.5 max-w-[240px]">
                ${thumbBox(prod.first, 'w-9 h-9')}
                <p class="min-w-0 flex items-baseline gap-1 text-[13px] text-body">${prod.text}</p>
              </div>
            </td>
            <td class="px-4 py-3.5 text-right"><p class="font-bold text-ink text-[14px] tnum">${formatMoney(order.total||0)}</p><p class="text-[11.5px] text-muted whitespace-nowrap">${esc(payment.label)}</p></td>
            <td class="px-4 py-3.5" data-stop>${statusDropdownHtml(order)}</td>
            <td class="px-4 py-3.5 text-right" title="Ver pedido"><span class="inline-flex text-muted group-hover:text-brand transition-colors" aria-hidden="true">${ICON.chevRight('w-4 h-4')}</span></td>
          </tr>`
          }).join('')

          mobileContainer.innerHTML = view.items.map(order => {
            const payment = getPaymentMeta(order.payment_method)
            const deliveryLabel = (order.delivery_method || '').includes('domicilio') ? 'Envío' : 'Tienda'
            const prod = productSummary(order)
            return `
          <div class="p-4 active:bg-canvas transition-colors cursor-pointer" data-row data-id="${order.id}">
            <div class="flex items-start justify-between gap-3">
              <div class="flex items-center gap-2.5 min-w-0">
                ${thumbBox(prod.first, 'w-10 h-10')}
                <div class="min-w-0"><p class="text-[14px] font-semibold text-ink truncate">${esc(order.customer_name)}</p><p class="text-[11.5px] text-muted tnum">${shortRef(order.id)} · ${relTime(order.created_at)} ${channelPill(order)}</p></div>
              </div>
              <p class="font-bold text-ink text-[15px] tnum shrink-0">${formatMoney(order.total||0)}</p>
            </div>
            <p class="mt-2 flex items-baseline gap-1 text-[12.5px] text-body">${prod.text}</p>
            <div class="flex items-center justify-between gap-2 mt-3">
              <span class="inline-flex items-center gap-1.5 text-[12px] text-muted">${ICON[payment.icon]('w-4 h-4')}${esc(payment.label)} · ${deliveryLabel}${noteMark(order)}</span>
              ${trackPill(order)}
              ${statusPill(order.status)}
            </div>
          </div>`
          }).join('')
        }

        const pageBtn = (dir, label, icon, off) => `<button type="button" data-page="${dir}" aria-label="${label}" ${off ? 'disabled' : ''} class="adm-btn adm-btn-ghost h-9 px-3 text-[13px] disabled:opacity-40 disabled:pointer-events-none">${icon}</button>`
        footerEl.innerHTML = filtered.length
          ? `<span>Mostrando ${view.from}–${view.to} de ${view.total}${view.total !== allOrders.length ? ` (${allOrders.length} en total)` : ''}</span>
             ${view.pages > 1 ? `<nav aria-label="Paginación" class="flex items-center gap-2">${pageBtn(-1, 'Página anterior', `${ICON.chevRight('w-4 h-4 rotate-180')} Anterior`, view.page <= 1)}<span aria-live="polite">${view.page} / ${view.pages}</span>${pageBtn(1, 'Página siguiente', `Siguiente ${ICON.chevRight('w-4 h-4')}`, view.page >= view.pages)}</nav>` : ''}`
          : '<span>0 pedidos</span>'

        // Pestañas: el conteo ignora el estado elegido pero respeta búsqueda, canal, fecha y preset
        const counts = statusCounts(getFiltered(false))
        const refocus = filtersContainer.contains(document.activeElement) ? document.activeElement.dataset.filter : null
        filtersContainer.innerHTML = Object.entries(FILTER_LABELS).map(([v, l]) => tabHtml(v, l, v === statusFilter, counts[v] ?? 0)).join('')

        if (refocus) filtersContainer.querySelector(`[data-filter="${refocus}"]`)?.focus()

        for (const [attr, cur] of [['channel', channelFilter], ['range', rangeFilter]]) {
          root.querySelectorAll(`[data-${attr}]`).forEach(btn => {
            const on = btn.dataset[attr] === cur
            btn.setAttribute('aria-pressed', String(on))
            btn.className = btn.className.replace(on ? SEG_OFF : SEG_ON, on ? SEG_ON : SEG_OFF)
          })
        }
        const sel = root.querySelector('#orders-channel-sel'); if (sel) sel.value = channelFilter

        attachRowHandlers()
        attachDropdownHandlers()
      }

      const attachRowHandlers = () => {
        root.querySelectorAll('[data-row]').forEach(row => {
          row.addEventListener('click', (e) => {
            if (e.target.closest('[data-stop]')) return
            const id = row.dataset.id
            if (id) openOrderDetails(id)
          })
        })
      }

      const attachDropdownHandlers = () => {
        root.querySelectorAll('[data-status-wrap]').forEach(wrap => {
          const btn = wrap.querySelector('[data-status-btn]')
          const menu = wrap.querySelector('[data-status-menu]')
          if (!btn || !menu) return

          btn.addEventListener('click', (e) => {
            e.stopPropagation()
            root.querySelectorAll('[data-status-menu]').forEach(m => { if (m !== menu) m.classList.add('hidden') })
            menu.classList.toggle('hidden')
          })

          menu.querySelectorAll('[data-set]').forEach(opt => {
            opt.addEventListener('click', async (e) => {
              e.stopPropagation()
              menu.classList.add('hidden')
              const orderId = wrap.dataset.id
              const newStatus = opt.dataset.set
              const order = ordersById.get(String(orderId))
              if (!order || order.status === newStatus) return
              const oldStatus = order.status
              order.status = newStatus
              renderFiltered()
              const { error } = await updateAdminOrderStatus(orderId, newStatus)
              if (error) {
                order.status = oldStatus
                  renderFiltered()
                showToast('Error al actualizar estado', 'error')
                return
              }
              showToast(`Estado actualizado a "${(STATUS_META[newStatus] || {}).label || newStatus}"`, 'success')
              if (shouldSendConfirmation(order, newStatus)) {
                const { result, error: mailError } = await sendOrderConfirmation(order.id, orderConfirmationEmail(order, BRAND.whatsapp))
                if (result === 'sent') {
                  order.confirmation_sent_at = new Date().toISOString()
                  showToast(`Correo de confirmación enviado a ${order.customer_email}`, 'success')
                } else if (mailError || result === 'no_key') {
                  showToast('El pedido se actualizó, pero no se pudo enviar el correo al cliente', 'error')
                }
              }
            })
          })
        })

      }

      const notifyOnce = (order) => {
        const id = order?.id
        if (!id || notifiedOrderIds.has(id)) return
        notifiedOrderIds.add(id)
        if (order.channel === 'whatsapp') return // lo capturo el propio admin
        notifyNewOrder(order)
      }

      // ── Close status dropdowns on outside click ──
      const closeStatusMenus = () => root.querySelectorAll('[data-status-menu]').forEach(m => m.classList.add('hidden'))
      document.addEventListener('click', closeStatusMenus)

      // ── Search + Filters ──
      searchInput?.addEventListener('input', (e) => { searchTerm = e.target.value.trim(); page = 1; renderFiltered() })
      root.querySelector('#orders-channels')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-channel]')
        if (!btn) return
        channelFilter = btn.dataset.channel
        page = 1
        renderFiltered()
      })
      root.querySelector('#orders-channel-sel')?.addEventListener('change', (e) => {
        channelFilter = e.target.value
        page = 1
        renderFiltered()
      })
      root.querySelector('#orders-range')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-range]')
        if (!btn) return
        rangeFilter = btn.dataset.range
        page = 1
        renderFiltered()
      })
      footerEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-page]')
        if (!btn || btn.disabled) return
        page += Number(btn.dataset.page)
        renderFiltered()
        root.querySelector('#orders-filters')?.scrollIntoView({ block: 'nearest' })
      })
      presetEl.addEventListener('click', (e) => {
        if (!e.target.closest('[data-clear-preset]')) return
        presetFilter = null
        page = 1
        window.history.replaceState(null, '', '/admin/orders')
        renderFiltered()
      })
      filtersContainer?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-filter]')
        if (!btn) return
        statusFilter = btn.dataset.filter
        page = 1
        renderFiltered()
      })

      // ── Data loading ──
      const loadAndRender = async () => {
        const orders = await getAdminOrders()
        if (isUnmounted) return
        knownOrderIds = new Set(orders.map(o => o.id))
        renderOrders(orders)
        if (pendingOpen) {
          const id = pendingOpen
          pendingOpen = null
          if (ordersById.has(id)) {
            openOrderDetails(id)
            // Viene de "Generar guía": solo se enfoca el botón; la guía la confirma el dueño (cuesta saldo)
            let mark = null
            try { mark = sessionStorage.getItem('gl:openLabel'); sessionStorage.removeItem('gl:openLabel') } catch (_e) { /* sin storage */ }
            if (mark === String(id)) {
              const btn = document.querySelector('#order-detail-content [data-label="start"]')
              btn?.scrollIntoView({ block: 'center' })
              btn?.focus({ preventScroll: true })
            }
          }
          window.history.replaceState(null, '', presetFilter ? `/admin/orders?f=${presetFilter}` : '/admin/orders')
        }
      }

      const checkForNewOrders = async () => {
        if (isUnmounted || isCheckingOrders) return
        isCheckingOrders = true
        try {
          const orders = await getAdminOrders()
          if (isUnmounted || !orders.length) return
          const unseen = orders.filter(o => !knownOrderIds.has(o.id))
          if (!unseen.length) return
          unseen.slice().sort((a, b) => new Date(a.created_at) - new Date(b.created_at)).forEach(order => { knownOrderIds.add(order.id); notifyOnce(order) })
          renderOrders(orders)
        } catch (err) { if (import.meta.env.DEV) console.warn('checkForNewOrders failed', err) }
        finally { isCheckingOrders = false }
      }

      // ── Avisos al equipo ──
      const notifyBox = root.querySelector('#staff-notify')
      const notifyList = notifyBox.querySelector('[data-list]')
      const renderNotifyEmails = async () => {
        const { emails, error } = await getOrderNotifyEmails()
        if (isUnmounted) return
        if (error) { notifyList.innerHTML = '<li class="text-[13px] text-bad">No se pudo cargar la lista.</li>'; return }
        notifyBox.querySelector('[data-notify-count]').textContent = `(${emails.length} ${emails.length === 1 ? 'correo' : 'correos'})`
        notifyList.innerHTML = emails.length
          ? emails.map(e => `<li class="inline-flex items-center gap-1 pl-3 pr-1 h-8 rounded-full bg-line/60 text-[13px] text-ink">${esc(e)}<button type="button" data-remove="${esc(e)}" aria-label="Quitar ${esc(e)}" class="w-6 h-6 rounded-full flex items-center justify-center text-muted hover:text-bad">${ICON.close('w-3.5 h-3.5')}</button></li>`).join('')
          : '<li class="text-[13px] text-muted">Todavía no hay correos: nadie recibe los avisos.</li>'
      }
      notifyBox.querySelector('[data-add]').addEventListener('submit', async (e) => {
        e.preventDefault()
        const input = e.target.elements.email
        const { value, valid } = sanitizeEmail(input.value)
        if (!valid) { showToast('Ese correo no parece válido', 'error'); return }
        const { error } = await addOrderNotifyEmail(value)
        if (error) { showToast(error.code === '23505' ? 'Ese correo ya está en la lista' : 'No se pudo agregar', 'error'); return }
        input.value = ''
        showToast('Correo agregado', 'success')
        renderNotifyEmails()
      })
      notifyList.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-remove]')
        if (!btn) return
        const { error } = await removeOrderNotifyEmail(btn.dataset.remove)
        if (error) { showToast('No se pudo quitar', 'error'); return }
        showToast('Correo quitado', 'success')
        renderNotifyEmails()
      })
      notifyBox.querySelector('[data-test]').addEventListener('click', async (e) => {
        const btn = e.currentTarget
        btn.disabled = true
        const { result, error } = await sendOrderStaffTest()
        btn.disabled = false
        const msg = { sent: ['Prueba enviada con el último pedido', 'success'], no_emails: ['Agrega al menos un correo', 'error'], no_orders: ['Aún no hay pedidos para la prueba', 'error'] }[result]
        showToast(...(error || !msg ? ['No se pudo mandar la prueba', 'error'] : msg))
      })
      renderNotifyEmails()

      ;(async () => {
        await loadAndRender()
        if (isUnmounted) return
        if (typeof window !== 'undefined' && typeof Notification !== 'undefined' && Notification.permission === 'default') { Notification.requestPermission().catch(() => {}) }
        if (globalNotifierActive) return

        pollingTimer = window.setInterval(() => { checkForNewOrders().catch(() => {}) }, 5000)

        if (supabase) {
          try {
            channel = supabase
              .channel(`admin-orders-new-${Date.now()}`)
              .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, async (payload) => {
                const incoming = payload?.new
                if (!payload || !incoming?.id || isUnmounted) return
                if (knownOrderIds.has(incoming.id)) return
                knownOrderIds.add(incoming.id)
                notifyOnce(incoming)
                await checkForNewOrders()
              })
              .subscribe()
          } catch (err) { if (import.meta.env.DEV) console.warn('Realtime subscription failed', err) }
        }
      })()

      return () => {
        isUnmounted = true
        document.removeEventListener('click', closeStatusMenus)
        if (pollingTimer) { window.clearInterval(pollingTimer); pollingTimer = null }
        if (channel) { supabase?.removeChannel(channel); channel = null }
      }
    }
  }
}

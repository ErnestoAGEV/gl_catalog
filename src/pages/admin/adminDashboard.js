import { getAdminOrders } from '../../store/index.js'
import { labelAction } from '../../store/shipping.js'
import { formatMoney } from '../../utils/format.js'
import { escapeHtml as esc } from '../../utils/sanitize.js'
import { channelBreakdown } from '../../utils/manualOrder.js'
import { ICON, statCard, statusPill } from './adminIcons.js'
import {
  ATTENTION, attentionGroups, attentionTotal, salesOn, monthStats, rangeStats, dailyBuckets, topProducts, shortRef,
} from './dashboardData.js'
import { glideSeg, rollAll } from './adminGlide.js'

const LOW_BALANCE = 300

function getTrendMeta(current, previous) {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return { text: 'Sin referencia', dir: 'flat' }
  if (previous === 0 && current === 0) return { text: '', dir: 'flat' }
  if (previous === 0) return { text: 'Nuevo', dir: 'up' }
  const delta = ((current - previous) / previous) * 100
  if (Math.abs(delta) < 0.1) return { text: '', dir: 'flat' }
  return { text: `${delta > 0 ? '+' : ''}${delta.toFixed(1)}%`, dir: delta > 0 ? 'up' : 'down' }
}

function relTime(iso) {
  const d = new Date(iso)
  const diff = Math.floor((Date.now() - d) / 1000)
  if (!Number.isFinite(diff)) return ''
  if (diff < 60) return 'ahora'
  if (diff < 3600) return `hace ${Math.floor(diff / 60)} min`
  if (diff < 86400) return `hace ${Math.floor(diff / 3600)} h`
  const days = Math.floor(diff / 86400)
  if (days === 1) return 'ayer'
  if (days < 7) return `hace ${days} días`
  return d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' })
}

const initials = (name) => (name || '?').split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
const CARD = 'bg-paper rounded-3xl border border-line shadow-card p-5 md:p-6'
const sk = (h) => `<div class="animate-pulse bg-line rounded-xl2 ${h}"></div>`

const SKELETON = `
  <div class="space-y-6" aria-busy="true" aria-label="Cargando dashboard">
    ${sk('h-10 w-72')}
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">${[0, 1, 2, 3].map(() => sk('h-[104px]')).join('')}</div>
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">${[0, 1, 2, 3].map(() => sk('h-[130px]')).join('')}</div>
    <div class="grid grid-cols-1 min-[1280px]:grid-cols-3 gap-5"><div class="min-[1280px]:col-span-2">${sk('h-[360px]')}</div>${sk('h-[360px]')}</div>
  </div>`

function renderBarChart(buckets, days) {
  const max = Math.max(...buckets.map(b => b.value), 1)
  const bestIdx = buckets.reduce((bi, b, i, arr) => b.value > arr[bi].value ? i : bi, 0)
  const showEvery = days <= 7 ? 1 : days <= 30 ? 5 : 12
  const gridLines = [1, 0.66, 0.33, 0].map(f =>
    `<div class="flex items-center gap-2"><span class="eyebrow text-muted w-12 text-right tnum">${f === 0 ? '0' : max < 10000 ? formatMoney(Math.round(max * f)) : '$' + Math.round((max * f) / 1000) + 'k'}</span><div class="flex-1 border-t border-dashed border-line"></div></div>`
  ).join('')
  return `
    <div class="relative">
      <div class="absolute inset-0 flex flex-col justify-between pointer-events-none pt-1 pb-7">${gridLines}</div>
      <div class="relative flex items-end ${days > 30 ? 'gap-px' : 'gap-[3px]'} h-[200px] pl-16 pr-1">
        ${buckets.map((b, i) => {
          const h = Math.max(2, (b.value / max) * 100)
          const best = i === bestIdx && b.value > 0
          return `<div class="group relative flex-1 flex flex-col justify-end h-full" data-bar>
            <div class="adm-bar w-full rounded-t-[4px]" style="height:${h}%;background:${best ? 'var(--color-brand)' : 'rgba(33,79,199,0.24)'}"></div>
            <div class="adm-bar-tip absolute -top-1 left-1/2 -translate-x-1/2 -translate-y-full pointer-events-none z-10 whitespace-nowrap">
              <div class="bg-ink text-white text-[11px] font-semibold px-2 py-1 rounded-lg shadow-float tnum">${formatMoney(b.value)}</div>
              <div class="w-2 h-2 bg-ink rotate-45 mx-auto -mt-1"></div>
            </div>
          </div>`
        }).join('')}
      </div>
      <div class="flex ${days > 30 ? 'gap-px' : 'gap-[3px]'} pl-16 pr-1 mt-2">
        ${buckets.map((b, i) => `<div class="flex-1 text-center">${i % showEvery === 0 ? `<span class="eyebrow text-muted tnum">${b.label.toLocaleDateString('es-MX', { day: '2-digit', month: days > 7 ? 'short' : undefined }).replace('.', '')}</span>` : ''}</div>`).join('')}
      </div>
    </div>`
}

const SEG_LOOK = { radius: '8px', shadow: '0 1px 2px rgba(0,0,0,.06)' }

function thumb(url, name, cls) {
  return url
    ? `<img src="${esc(url)}" alt="${esc(name)}" loading="lazy" class="${cls} object-cover bg-canvas" />`
    : `<span class="${cls} bg-canvas border border-line flex items-center justify-center text-muted" role="img" aria-label="${esc(name)}, sin foto">${ICON.image('w-5 h-5')}</span>`
}

function attentionCard(key, list) {
  const n = list.length
  const { label } = ATTENTION[key]
  const sub = key === 'pendientes' && n ? formatMoney(list.reduce((a, o) => a + (Number(o.total) || 0), 0)) : ''
  return `<a href="/admin/orders?f=${key}" aria-label="${n} ${esc(label.toLowerCase())}${sub ? ' por ' + sub : ''}, ver pedidos" class="group flex items-center gap-3 px-5 py-4 min-h-[64px] hover:bg-canvas transition-colors">
    <span class="inline-flex items-center justify-center min-w-[28px] h-[24px] px-2 rounded-full text-[12.5px] font-bold tnum ${n ? 'bg-brand text-white' : 'bg-canvas text-muted'}">${n}</span>
    <span class="min-w-0 flex-1">
      <span class="block text-[13.5px] font-semibold leading-snug ${n ? 'text-ink' : 'text-muted'}">${label}</span>
      ${sub ? `<span class="block text-[12px] text-muted tnum">${sub}</span>` : ''}
    </span>
    <span class="text-muted group-hover:text-ink transition-colors">${ICON.chevRight('w-4 h-4')}</span>
  </a>`
}

export function pageAdminDashboard(state) {
  return {
    title: 'Dashboard | G&L Admin',
    html: `<div id="adm-dash-root" class="admin-view-in space-y-6">${SKELETON}</div>`,
    async onMount(root) {
      const dashRoot = root.querySelector('#adm-dash-root')
      if (!dashRoot) return

      const orders = await getAdminOrders()
      if (!dashRoot.isConnected) return
      const products = state.products || []
      const now = new Date()
      const outStockCount = products.filter(p => {
        const s = p?.stock
        if (s === null || s === undefined || s === '' || s === '∞') return false
        const n = Number(s)
        return Number.isFinite(n) && n <= 0
      }).length

      let currentDays = 7
      let balance = null // null = no se pudo leer: no se muestra nada

      function alertsHtml() {
        const items = []
        if (Number.isFinite(balance) && balance < LOW_BALANCE) items.push(`<a href="/admin/envios" class="text-bad font-semibold">Saldo de Envia ${esc(formatMoney(balance))} · recarga antes de generar guías</a>`)
        if (outStockCount > 0) items.push(`<a href="/admin/products" class="text-warn font-semibold">${outStockCount} ${outStockCount === 1 ? 'agotado' : 'agotados'}</a>`)
        return items.length ? `<div class="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px]" role="status">${items.join('')}</div>` : ''
      }

      function rangeHtml() {
        const r = rangeStats(orders, currentDays, now)
        const buckets = dailyBuckets(r.paid, currentDays, now)
        const trend = getTrendMeta(r.revenue, r.prevRevenue)
        const best = Math.max(...buckets.map(b => b.value), 0)
        const avgDay = r.revenue / buckets.length
        const ch = channelBreakdown(r.inRange)
        const chTotal = ch.web.revenue + ch.whatsapp.revenue
        const top = topProducts(orders, products, currentDays, now)
        const trendCls = trend.dir === 'down' ? 'text-bad' : trend.dir === 'flat' ? 'text-muted' : 'text-ok'

        const channelRow = (label, c) => {
          const pct = chTotal ? Math.round((c.revenue / chTotal) * 100) : 0
          return `<div>
            <div class="flex items-baseline justify-between mb-1.5"><span class="text-[13.5px] font-semibold text-ink">${label}</span><span class="text-[13px] font-semibold text-ink tnum">${formatMoney(c.revenue)}</span></div>
            <div class="h-2 rounded-full bg-canvas overflow-hidden"><div class="h-full rounded-full bg-brand" style="width:${pct}%"></div></div>
            <p class="text-[12px] text-muted mt-1.5 tnum">${pct}% de ingresos · ${c.count} ${c.count === 1 ? 'pedido' : 'pedidos'}</p>
          </div>`
        }

        const [first, ...rest] = top
        const topHtml = top.length ? `
          <div class="rounded-xl2 border border-line overflow-hidden mb-4">
            ${thumb(first.image, first.name, 'w-full aspect-[4/3]')}
            <div class="p-4">
              <p class="eyebrow text-brand">Más vendido</p>
              <p class="font-display font-bold text-ink text-[16px] mt-1 truncate">${esc(first.name)}</p>
              <p class="text-[13px] text-muted mt-0.5 tnum">${first.units} uds · ${formatMoney(first.revenue)}</p>
            </div>
          </div>
          <div class="space-y-3">
            ${rest.map(t => `<div class="flex items-center gap-3">
              ${thumb(t.image, t.name, 'w-11 h-11 rounded-lg shrink-0')}
              <div class="min-w-0 flex-1"><p class="text-[13.5px] font-medium text-ink truncate">${esc(t.name)}</p><p class="text-[12px] text-muted tnum">${t.units} uds · ${formatMoney(t.revenue)}</p></div>
            </div>`).join('')}
          </div>` : '<p class="text-[13px] text-muted">Sin ventas en este periodo.</p>'

        const recent = orders.slice(0, 6)
        return `
          <div class="grid grid-cols-1 min-[1280px]:grid-cols-3 gap-5">
            <div class="${chTotal > 0 ? 'min-[1280px]:col-span-2' : 'min-[1280px]:col-span-3'} ${CARD}">
              <div class="flex flex-wrap items-start justify-between gap-3 mb-5">
                <div>
                  <p class="text-[13px] text-muted">Ventas · últimos ${currentDays} días</p>
                  <p class="font-display font-extrabold text-ink text-[30px] leading-none tracking-tight mt-2 tnum" data-roll="${r.revenue}" data-roll-fmt="money">${formatMoney(r.revenue)}</p>
                  ${trend.text ? `<p class="text-[12.5px] mt-2 tnum"><span class="font-semibold ${trendCls}">${trend.text}</span> <span class="text-muted">vs periodo previo</span></p>` : ''}
                </div>
                <div class="adm-seg [&_button.active]:bg-transparent! [&_button.active]:shadow-none!" id="adm-dash-range" role="group" aria-label="Rango de días">
                  ${[7, 30, 90].map(n => `<button type="button" data-d="${n}" aria-pressed="${n === currentDays}" class="${n === currentDays ? 'active' : ''}">${n} días</button>`).join('')}
                </div>
              </div>
              ${r.paid.length ? renderBarChart(buckets, currentDays) : '<p class="text-[13px] text-muted py-6 text-center">Sin ventas en este periodo.</p>'}
              ${r.paid.length ? `<div class="grid grid-cols-3 gap-3 mt-6 pt-5 border-t border-line">
                <div><p class="eyebrow text-muted mb-1">Promedio diario</p><p class="font-display font-bold text-ink text-[16px] tnum">${formatMoney(avgDay)}</p></div>
                <div><p class="eyebrow text-muted mb-1">Mejor día</p><p class="font-display font-bold text-ink text-[16px] tnum">${formatMoney(best)}</p></div>
                <div><p class="eyebrow text-muted mb-1">Pedidos pagados</p><p class="font-display font-bold text-ink text-[16px] tnum">${r.paid.length}</p></div>
              </div>` : ''}
            </div>
            ${chTotal > 0 ? `<div class="${CARD}">
              <h3 class="font-display font-bold text-ink text-[16px]">Por canal</h3>
              <p class="text-[12.5px] text-muted mt-0.5 mb-5">Últimos ${currentDays} días</p>
              <div class="space-y-5">${channelRow('Web', ch.web)}${channelRow('WhatsApp', ch.whatsapp)}</div>
            </div>` : ''}
          </div>

          <div class="grid grid-cols-1 min-[1280px]:grid-cols-3 gap-5">
            <div class="${top.length ? 'min-[1280px]:col-span-2' : 'min-[1280px]:col-span-3'} ${CARD}">
              <div class="flex items-center justify-between mb-3">
                <h3 class="font-display font-bold text-ink text-[16px]">Pedidos recientes</h3>
                <a href="/admin/orders" class="inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:text-brand-ink">Ver todos ${ICON.chevRight('w-4 h-4')}</a>
              </div>
              <div class="divide-y divide-line">
                ${recent.length ? recent.map(o => `
                  <a href="/admin/orders?pedido=${esc(o.id)}" class="flex items-center gap-3 px-2 -mx-2 min-h-[56px] py-1.5 rounded-xl2 hover:bg-canvas transition-colors">
                    <div class="w-9 h-9 rounded-full bg-brand-tint text-brand flex items-center justify-center text-[12px] font-bold shrink-0">${esc(initials(o.customer_name))}</div>
                    <div class="min-w-0 flex-1">
                      <p class="text-[13.5px] font-semibold text-ink truncate">${esc(o.customer_name)}</p>
                      <p class="text-[11.5px] text-muted tnum truncate">${esc(shortRef(o.id))} · ${relTime(o.created_at)}</p>
                      <div class="sm:hidden mt-1">${statusPill(o.status)}</div>
                    </div>
                    <span class="hidden sm:inline-flex items-center h-[22px] px-2 rounded-md text-[11px] font-semibold text-muted bg-canvas shrink-0">${o.channel === 'whatsapp' ? 'WhatsApp' : 'Web'}</span>
                    <p class="text-[13.5px] font-bold text-ink tnum shrink-0">${formatMoney(o.total || 0)}</p>
                    <div class="shrink-0 hidden sm:flex w-[108px] justify-end">${statusPill(o.status)}</div>
                  </a>`).join('')
                  : `<div class="text-center py-12"><div class="w-14 h-14 mx-auto rounded-2xl bg-canvas border border-line flex items-center justify-center text-muted mb-4">${ICON.orders('w-7 h-7')}</div><p class="font-display font-bold text-ink text-[15px]">Sin pedidos</p><p class="text-[13.5px] text-muted mt-1">Aún no hay pedidos registrados.</p></div>`}
              </div>
            </div>
            ${top.length ? `<div class="${CARD}">
              <h3 class="font-display font-bold text-ink text-[16px] mb-4">Más vendidos</h3>
              ${topHtml}
            </div>` : ''}
          </div>`
      }

      const g = attentionGroups(orders)
      const month = monthStats(orders, now)
      const today = salesOn(orders, now)
      const sales = getTrendMeta(month.revenue, month.prevRevenue)
      const cnt = getTrendMeta(month.count, month.prevCount)
      const tick = getTrendMeta(month.ticket, month.prevTicket)

      const dayLong = now.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')

      dashRoot.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <h2 class="font-display font-extrabold text-ink text-[26px] md:text-[30px] leading-tight tracking-tight">Hoy · ${esc(dayLong)}</h2>
            <div class="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <a href="/admin/orders/new" class="adm-btn adm-btn-primary max-sm:px-2 max-sm:text-[13px]">${ICON.plus('w-4 h-4 max-sm:hidden')} Nuevo pedido</a>
              <a href="/admin/envios" class="adm-btn adm-btn-ghost max-sm:px-2">${ICON.truck('w-4 h-4')} <span>Cotizar<span class="max-sm:sr-only"> envío</span></span></a>
              <a href="/admin/products?nuevo=1" class="adm-btn adm-btn-ghost max-sm:px-2">${ICON.plus('w-4 h-4')} Producto</a>
            </div>
          </div>

          <section aria-labelledby="dash-attn" class="bg-paper rounded-3xl border border-line shadow-card overflow-hidden">
            <div class="flex items-center justify-between gap-3 px-5 pt-4 pb-3 ${attentionTotal(g) ? 'border-b border-line' : ''}">
              <h3 id="dash-attn" class="font-display font-bold text-ink text-[15px]">Por atender</h3>
              <p class="text-[12.5px] text-muted">${attentionTotal(g) === 0 ? 'Todo al día' : attentionTotal(g) + ' pendientes'}</p>
            </div>
            ${attentionTotal(g) ? `<div class="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 divide-line">
              ${Object.keys(ATTENTION).map(k => attentionCard(k, g[k])).join('')}
            </div>` : ''}
          </section>

          <div id="dash-alerts">${alertsHtml()}</div>

          <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
            ${statCard({ eyebrow: 'Ventas hoy', value: formatMoney(today), icon: 'cash', accent: '#214FC7', raw: today, fmt: 'money', foot: 'en pedidos pagados' })}
            ${statCard({ eyebrow: 'Ventas del mes', value: formatMoney(month.revenue), icon: 'chart', raw: month.revenue, fmt: 'money', delta: sales.text, deltaDir: sales.dir, foot: sales.text ? 'vs mes anterior' : '' })}
            ${statCard({ eyebrow: 'Pedidos del mes', value: month.count, icon: 'orders', raw: month.count, fmt: 'int', delta: cnt.text, deltaDir: cnt.dir, foot: cnt.text ? 'vs mes anterior' : '' })}
            ${statCard({ eyebrow: 'Ticket promedio', value: formatMoney(month.ticket), icon: 'trendUp', raw: month.ticket, fmt: 'money', delta: tick.text, deltaDir: tick.dir, foot: tick.text ? 'vs mes anterior' : '' })}
          </div>

          <div id="dash-range" class="space-y-6">${rangeHtml()}</div>
        </div>`

      const rangeEl = dashRoot.querySelector('#dash-range')
      const paintRange = (prev) => {
        glideSeg(rangeEl.querySelector('#adm-dash-range'), SEG_LOOK, prev && `[data-d="${prev}"]`, `[data-d="${currentDays}"]`)
      }
      paintRange()
      rollAll(dashRoot)
      rangeEl.addEventListener('click', (e) => {
        const btn = e.target.closest('#adm-dash-range button')
        if (!btn) return
        const prev = currentDays
        currentDays = Number(btn.dataset.d)
        rangeEl.innerHTML = rangeHtml()
        paintRange(prev)
        rollAll(rangeEl)
        rangeEl.querySelector(`[data-d="${currentDays}"]`)?.focus()
      })

      // Sin bloquear la pantalla: si Envia no responde, la alerta simplemente no sale
      labelAction({ mode: 'balance' }, { timeout: 15000 }).then((b) => {
        if (!Number.isFinite(b?.balance) || !dashRoot.isConnected) return
        balance = b.balance
        const el = dashRoot.querySelector('#dash-alerts')
        if (el) el.innerHTML = alertsHtml()
      }).catch(() => {})
    },
  }
}

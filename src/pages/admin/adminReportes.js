import { getAdminOrders, getAdminPromotions, getFunnelReport } from '../../store/index.js'
import { funnelRows } from '../../utils/funnel.js'
import { promoReport } from '../../utils/promotions.js'
import { formatMoney } from '../../utils/format.js'
import { escapeHtml as esc } from '../../utils/sanitize.js'
import { ICON } from './adminIcons.js'
import { isSuccessful, channelBreakdown } from '../../utils/manualOrder.js'
import { glideSeg, rollAll } from './adminGlide.js'

function parseCartItems(cartItems) {
  try {
    if (!cartItems) return []
    if (typeof cartItems === 'string') return JSON.parse(cartItems)
    if (Array.isArray(cartItems)) return cartItems
    return []
  } catch {
    return []
  }
}

export function pageAdminReportes(state) {
  const html = `<div id="adm-rep-root" class="admin-view-in space-y-6">
    <div class="flex items-center justify-center py-20">
      <div class="w-8 h-8 border-2 border-brand border-t-transparent rounded-full animate-spin"></div>
    </div>
  </div>`

  return {
    title: 'Reportes | G&L Admin',
    html,
    async onMount(root) {
      const repRoot = root.querySelector('#adm-rep-root')
      if (!repRoot) return

      const [orders, promotions] = await Promise.all([getAdminOrders(), getAdminPromotions()])
      // Promos que ya empezaron: cada una contra los mismos dias justo antes
      const promoHtml = promoSection(orders, promotions.filter(p => Date.parse(p.starts_at) <= Date.now() && (p.active || Date.parse(p.ends_at) <= Date.now())))

      let currentRange = '30d'
      let prevRange = null // de dónde viene la pastilla al repintar

      function getRangeDays(range) {
        if (range === '7d') return 7
        if (range === '30d') return 30
        if (range === '90d') return 90
        return null // Todo
      }

      function filterByRange(list, range) {
        const days = getRangeDays(range)
        if (!days) return list
        const cutoff = Date.now() - days * 86400000
        return list.filter(o => {
          const t = new Date(o.created_at).getTime()
          return Number.isFinite(t) && t >= cutoff
        })
      }

      function compute(range) {
        const inRange = filterByRange(orders, range)
        const successful = inRange.filter(o => isSuccessful(o.status))
        const revenue = successful.reduce((a, o) => a + (Number(o.total) || 0), 0)
        const avgTicket = successful.length ? revenue / successful.length : 0
        const conversionRate = inRange.length ? (successful.length / inRange.length) * 100 : 0

        // Revenue buckets (daily or monthly)
        const days = getRangeDays(range)
        const useDaily = days && days <= 30
        const buckets = []

        if (useDaily) {
          for (let i = days - 1; i >= 0; i--) {
            const d = new Date(Date.now() - i * 86400000)
            const key = d.toISOString().slice(0, 10)
            const label = d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' }).replace('.', '')
            buckets.push({ key, label, value: 0 })
          }
          const idx = new Map(buckets.map((b, i) => [b.key, i]))
          successful.forEach(o => {
            const d = new Date(o.created_at)
            if (Number.isNaN(d.getTime())) return
            const tz = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
            const k = tz.toISOString().slice(0, 10)
            const i = idx.get(k)
            if (i != null) buckets[i].value += Number(o.total) || 0
          })
        } else {
          // Monthly: last 6 months
          const now = new Date()
          for (let i = 5; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
            const label = d.toLocaleDateString('es-MX', { month: 'short', year: '2-digit' }).replace('.', '')
            buckets.push({ key, label, value: 0 })
          }
          const idx = new Map(buckets.map((b, i) => [b.key, i]))
          successful.forEach(o => {
            const d = new Date(o.created_at)
            if (Number.isNaN(d.getTime())) return
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
            const i = idx.get(key)
            if (i != null) buckets[i].value += Number(o.total) || 0
          })
        }

        // Revenue by category
        const catMap = new Map()
        successful.forEach(o => {
          parseCartItems(o.cart_items).forEach(it => {
            const type = (it?.type || 'Sin categoría').trim()
            const sub = Number(it?.subtotal) || (Number(it?.price || 0) * Number(it?.qty || 0))
            if (sub > 0) catMap.set(type, (catMap.get(type) || 0) + sub)
          })
        })
        const categories = [...catMap.entries()].sort((a, b) => b[1] - a[1])
        const catTotal = categories.reduce((a, c) => a + c[1], 0)

        // Top 10 products by units sold
        const prodMap = new Map()
        const prodRevMap = new Map()
        inRange.forEach(o => {
          parseCartItems(o.cart_items).forEach(it => {
            const name = (it?.name || '').trim()
            const qty = Number(it?.qty) || 0
            const sub = Number(it?.subtotal) || (Number(it?.price || 0) * qty)
            if (name && qty > 0) {
              prodMap.set(name, (prodMap.get(name) || 0) + qty)
              prodRevMap.set(name, (prodRevMap.get(name) || 0) + sub)
            }
          })
        })
        const topProducts = [...prodMap.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 10)
          .map(([name, qty]) => ({ name, qty, revenue: prodRevMap.get(name) || 0 }))

        // Payment methods
        const payMap = new Map()
        inRange.forEach(o => {
          const method = (o.payment_method || 'No especificado').trim()
          payMap.set(method, (payMap.get(method) || 0) + 1)
        })
        const payMethods = [...payMap.entries()].sort((a, b) => b[1] - a[1])
        const payTotal = payMethods.reduce((a, p) => a + p[1], 0)

        // Mismo numero de dias justo antes (solo con periodo acotado)
        let prev = null
        if (days) {
          const t1 = Date.now() - days * 86400000, t0 = t1 - days * 86400000
          const pIn = orders.filter(o => { const t = new Date(o.created_at).getTime(); return Number.isFinite(t) && t >= t0 && t < t1 })
          const pOk = pIn.filter(o => isSuccessful(o.status))
          const pRev = pOk.reduce((a, o) => a + (Number(o.total) || 0), 0)
          prev = { revenue: pRev, count: pIn.length, avg: pOk.length ? pRev / pOk.length : 0 }
        }

        return {
          prev, inRange, successful, revenue, avgTicket, conversionRate,
          buckets, categories, catTotal, topProducts,
          payMethods, payTotal, useDaily, channels: channelBreakdown(inRange),
        }
      }

      function getPayIcon(method) {
        const m = (method || '').toLowerCase()
        if (m.includes('efectivo') || m.includes('cash')) return ICON.cash('w-5 h-5')
        if (m.includes('tarjeta') || m.includes('credit') || m.includes('transfer') || m.includes('depósito') || m.includes('deposito')) return ICON.card('w-5 h-5')
        if (m.includes('envío') || m.includes('envio') || m.includes('delivery') || m.includes('domicilio')) return ICON.truck('w-5 h-5')
        if (m.includes('tienda') || m.includes('pickup') || m.includes('recoger') || m.includes('sucursal')) return ICON.store('w-5 h-5')
        return ICON.cash('w-5 h-5')
      }

      function renderBarChart(buckets, useDaily) {
        const max = Math.max(...buckets.map(b => b.value), 1)
        const bestIdx = buckets.reduce((bi, b, i, arr) => b.value > arr[bi].value ? i : bi, 0)
        const showEvery = useDaily
          ? (buckets.length <= 7 ? 1 : 5)
          : 1

        const gridLines = [1, 0.66, 0.33, 0].map(f => {
          const val = max * f
          let lbl = '0'
          if (f > 0) {
            lbl = val >= 1000 ? '$' + Math.round(val / 1000) + 'k' : '$' + Math.round(val)
          }
          return `<div class="flex items-center gap-2"><span class="eyebrow text-muted w-9 text-right tnum">${lbl}</span><div class="flex-1 border-t border-dashed border-line"></div></div>`
        }).join('')

        return `
          <div class="relative">
            <div class="absolute inset-0 flex flex-col justify-between pointer-events-none pt-1 pb-7">${gridLines}</div>
            <div class="relative flex items-end gap-[3px] h-[200px] pl-12 pr-1">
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
            <div class="flex gap-[3px] pl-12 pr-1 mt-2">
              ${buckets.map((b, i) => `<div class="flex-1 text-center">${i % showEvery === 0 ? `<span class="eyebrow text-muted tnum">${b.label}</span>` : ''}</div>`).join('')}
            </div>
          </div>`
      }

      function renderCategoryDonut(categories, catTotal) {
        if (!categories.length) {
          return `<p class="text-[13px] text-muted py-6 text-center">Sin datos de categorías en el periodo.</p>`
        }
        const COLORS = ['#214FC7', '#1E9E6A', '#C9821A', '#7C3AED', '#9AA0AE']
        const top = categories.slice(0, 4)
        const rest = categories.slice(4).reduce((a, c) => a + c[1], 0)
        const parts = rest > 0 ? [...top, ['Otras', rest]] : top
        const R = 15.9155 // circunferencia = 100
        let off = 0
        const arcs = parts.map(([, v], i) => {
          const pct = catTotal ? (v / catTotal) * 100 : 0
          const el = `<circle cx="21" cy="21" r="${R}" fill="none" stroke="${COLORS[i]}" stroke-width="5" stroke-dasharray="${pct} ${100 - pct}" stroke-dashoffset="${25 - off}"/>`
          off += pct
          return el
        }).join('')
        return `<div class="flex flex-col sm:flex-row lg:flex-col min-[1280px]:flex-row items-center gap-5">
          <svg viewBox="0 0 42 42" class="w-36 h-36 shrink-0" role="img" aria-label="Ingresos por categoría">
            <circle cx="21" cy="21" r="${R}" fill="none" stroke="#EEEFF2" stroke-width="5"/>${arcs}
          </svg>
          <ul class="w-full space-y-2.5 min-w-0">
            ${parts.map(([cat, val], i) => {
              const pct = catTotal ? Math.round((val / catTotal) * 100) : 0
              return `<li class="flex items-center gap-2.5 text-[13px]">
                <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${COLORS[i]}"></span>
                <span class="flex-1 min-w-0 truncate font-medium text-body">${esc(cat)}</span>
                <span class="font-semibold text-ink tnum shrink-0">${formatMoney(val)} <span class="text-muted font-normal">(${pct}%)</span></span>
              </li>`
            }).join('')}
          </ul>
        </div>`
      }

      function renderTopProducts(topProducts) {
        if (!topProducts.length) {
          return `<div class="text-center py-12">
            <div class="w-14 h-14 mx-auto rounded-2xl bg-canvas border border-line flex items-center justify-center text-muted mb-4">${ICON.products('w-7 h-7')}</div>
            <p class="font-display font-bold text-ink text-[15px]">Sin datos</p>
            <p class="text-[13.5px] text-muted mt-1">No hay productos vendidos en el periodo.</p>
          </div>`
        }
        return `<div class="hidden lg:block">
          <table class="w-full text-left">
            <thead>
              <tr class="border-b border-line">
                <th scope="col" class="eyebrow text-muted font-medium px-4 py-3 w-12">#</th>
                <th scope="col" class="eyebrow text-muted font-medium px-4 py-3">Producto</th>
                <th scope="col" class="eyebrow text-muted font-medium px-4 py-3 text-right">Uds.</th>
                <th scope="col" class="eyebrow text-muted font-medium px-4 py-3 text-right">Ingresos</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-line">
              ${topProducts.map((p, i) => `<tr>
                <td class="px-4 py-3 text-[13px] text-muted tnum">${i + 1}</td>
                <td class="px-4 py-3 text-[13.5px] font-medium text-body">${esc(p.name)}</td>
                <td class="px-4 py-3 text-right text-[13px] font-semibold text-ink tnum">${p.qty}</td>
                <td class="px-4 py-3 text-right text-[13px] font-semibold text-ink tnum">${formatMoney(p.revenue)}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
        <ul class="lg:hidden divide-y divide-line">
          ${topProducts.map((p, i) => `<li class="flex items-center gap-3 py-3 min-h-[44px]">
            <span class="w-6 text-[13px] text-muted tnum shrink-0">${i + 1}</span>
            <span class="flex-1 min-w-0 text-[13.5px] font-medium text-body">${esc(p.name)}</span>
            <span class="text-right shrink-0">
              <span class="block text-[13px] font-semibold text-ink tnum">${formatMoney(p.revenue)}</span>
              <span class="block text-[12px] text-muted tnum">${p.qty} uds.</span>
            </span>
          </li>`).join('')}
        </ul>`
      }

      function renderPaymentMethods(payMethods, payTotal) {
        if (!payMethods.length) {
          return `<p class="text-[13px] text-muted py-6 text-center">Sin datos de métodos de pago en el periodo.</p>`
        }
        const maxVal = payMethods[0]?.[1] || 1
        return `<div class="space-y-4">
          ${payMethods.map(([method, count]) => {
            const pct = payTotal ? Math.round((count / payTotal) * 100) : 0
            const barW = Math.max(4, (count / maxVal) * 100)
            return `<div>
              <div class="flex items-center justify-between mb-1.5">
                <span class="flex items-center gap-2 text-[13px] font-medium text-body">
                  <span class="w-8 h-8 rounded-[9px] bg-brand-tint-2 text-brand flex items-center justify-center shrink-0">${getPayIcon(method)}</span>
                  <span class="truncate">${esc(method)}</span>
                </span>
                <span class="text-[12.5px] font-semibold text-ink tnum shrink-0 ml-3">${count} <span class="text-muted font-normal">(${pct}%)</span></span>
              </div>
              <div class="h-2.5 bg-canvas rounded-full overflow-hidden ml-10">
                <div class="h-full rounded-full bg-brand" style="width:${barW}%;opacity:0.75"></div>
              </div>
            </div>`
          }).join('')}
        </div>`
      }

      function renderChannels(ch) {
        const rows = [['web', 'Web'], ['whatsapp', 'WhatsApp']].map(([k, l]) => `<div class="bg-canvas rounded-xl2 px-4 py-3">
            <p class="eyebrow text-muted">${l}</p>
            <p class="font-display font-extrabold text-ink text-[20px] tnum mt-1">${formatMoney(ch[k].revenue)}</p>
            <p class="text-[12.5px] text-muted tnum">${esc(String(ch[k].count))} pedido${ch[k].count === 1 ? '' : 's'}</p>
          </div>`).join('')
        return `<div class="grid grid-cols-2 gap-3">${rows}</div>`
      }

      function render() {
        renderMain()
        const head = repRoot.firstElementChild?.firstElementChild
        head?.insertAdjacentHTML('afterend', promoHtml)
        head?.insertAdjacentHTML('afterend', '<section id="rep-funnel" aria-labelledby="rep-funnel-h" class="bg-paper rounded-3xl border border-line shadow-card p-5 md:p-6"></section>')
        paintFunnel()
        if (funnel.status === 'idle') loadFunnel()
      }

      // Embudo de bolsas abandonadas: estado propio, un fallo aqui no toca el resto del reporte
      const funnel = { days: 7, status: 'idle', data: null, token: 0 }
      async function loadFunnel() {
        const token = ++funnel.token
        funnel.status = 'loading'
        paintFunnel()
        const res = await getFunnelReport(funnel.days)
        if (token !== funnel.token) return
        funnel.data = res
        funnel.status = res.error ? 'error' : 'ready'
        paintFunnel()
      }
      function paintFunnel() {
        const el = repRoot.querySelector('#rep-funnel')
        if (!el) return
        try {
          el.innerHTML = funnelHtml(funnel)
          el.querySelector('[data-fretry]')?.addEventListener('click', loadFunnel)
          el.querySelectorAll('[data-fd]').forEach(b => b.addEventListener('click', () => {
            funnel.days = Number(b.dataset.fd)
            loadFunnel()
          }))
        } catch (e) {
          console.warn('funnel', e)
          el.innerHTML = '<p class="text-[13px] text-muted py-4">No se pudo mostrar el embudo.</p>'
        }
      }

      function renderMain() {
        const d = compute(currentRange)
        const rangeLabel = currentRange === 'Todo' ? 'todo el historial' : `los últimos ${currentRange.replace('d', ' días')}`

        const pr = d.prev
        const dl = (now, before) => {
          if (!pr) return ''
          if (!before) return now ? '<span class="text-ok font-semibold">nuevo</span>' : ''
          const pct = Math.round(((now - before) / before) * 100)
          return `<span class="${pct >= 0 ? 'text-ok' : 'text-bad'} font-semibold">${pct >= 0 ? '▲' : '▼'} ${Math.abs(pct)}%</span> <span class="text-muted">vs. periodo anterior</span>`
        }
        const kpi = (label, value, foot, raw, fmt) => `<div class="px-5 py-4">
            <p class="text-[12px] font-medium text-muted">${label}</p>
            <p class="font-display font-bold text-ink text-[22px] min-[1280px]:text-[26px] tnum mt-0.5" data-roll="${raw}" data-roll-fmt="${fmt}">${value}</p>
            <p class="text-[12px] tnum mt-1 min-h-[1rem]">${foot || ''}</p>
          </div>`
        const card = (title, sub, body, extra = '') => `<section class="bg-paper rounded-3xl border border-line shadow-card p-5 md:p-6 ${extra}">
            <h3 class="font-display font-bold text-ink text-[16px]">${title}</h3>
            <p class="text-[12.5px] text-muted mt-0.5 mb-5">${sub}</p>
            ${body}
          </section>`

        repRoot.innerHTML = `
          <div class="admin-view-in space-y-5">
            <!-- Header -->
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p class="text-[14px] text-muted">Rendimiento de tu tienda en ${rangeLabel}.</p>
              <div class="adm-seg self-start sm:self-auto overflow-x-auto no-scrollbar [&_button.active]:bg-transparent! [&_button.active]:shadow-none!" id="adm-rep-range">
                ${['7d', '30d', '90d', 'Todo'].map(n => `<button data-r="${n}" aria-pressed="${n === currentRange}" class="min-h-[44px] sm:min-h-0 ${n === currentRange ? 'active' : ''}">${n}</button>`).join('')}
              </div>
            </div>

            <!-- Totales -->
            <div role="group" aria-label="Totales del periodo" class="bg-paper rounded-3xl border border-line shadow-card grid grid-cols-2 lg:grid-cols-4 divide-x divide-y lg:divide-y-0 divide-line overflow-hidden">
              ${kpi('Ventas', formatMoney(d.revenue), dl(d.revenue, pr?.revenue) || `${d.successful.length} completadas`, d.revenue, 'money')}
              ${kpi('Pedidos', d.inRange.length, dl(d.inRange.length, pr?.count) || `${d.successful.length} exitosos`, d.inRange.length, 'int')}
              ${kpi('Ticket promedio', formatMoney(d.avgTicket), dl(d.avgTicket, pr?.avg) || (d.successful.length ? `de ${d.successful.length} pedidos` : 'Sin datos'), d.avgTicket, 'money')}
              ${kpi('Conversión', d.conversionRate.toFixed(1) + '%', `${d.successful.length} de ${d.inRange.length} pedidos exitosos`, d.conversionRate, 'pct')}
            </div>

            <!-- Ingresos + desglose por categoría -->
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
              ${card(d.useDaily ? 'Ingresos diarios' : 'Ingresos mensuales', `Pedidos exitosos · ${rangeLabel}`, renderBarChart(d.buckets, d.useDaily), 'lg:col-span-2')}
              ${card('Ingresos por categoría', `Desglose · ${rangeLabel}`, renderCategoryDonut(d.categories, d.catTotal))}
            </div>

            <!-- Detalle -->
            <div class="grid grid-cols-1 xl:grid-cols-2 gap-5">
              ${card('Top 10 productos', `Por unidades vendidas · ${rangeLabel}`, renderTopProducts(d.topProducts))}
              <div class="space-y-5">
                ${card('Métodos de pago', `Distribución de pedidos · ${rangeLabel}`, renderPaymentMethods(d.payMethods, d.payTotal))}
                ${card('Por canal', `Pedidos no cancelados e ingresos de pedidos exitosos · ${rangeLabel}`, renderChannels(d.channels))}
              </div>
            </div>
          </div>`

        glideSeg(repRoot.querySelector('#adm-rep-range'), { radius: '8px', shadow: '0 1px 2px rgba(0,0,0,.06)' }, prevRange && `[data-r="${prevRange}"]`, `[data-r="${currentRange}"]`)
        prevRange = currentRange
        rollAll(repRoot)

        // Wire range selector
        repRoot.querySelectorAll('#adm-rep-range button').forEach(btn => {
          btn.addEventListener('click', () => {
            currentRange = btn.dataset.r
            render()
          })
        })
      }

      render()
    }
  }
}

const DAY_FMT = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'America/Mexico_City' })

const SINCE_FMT = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Mexico_City' })

function funnelHtml(f) {
  const seg = `<div class="adm-seg">${[7, 30].map(n => `<button data-fd="${n}" class="${n === f.days ? 'active' : ''}">${n} días</button>`).join('')}</div>`
  let body
  if (f.status !== 'ready') {
    body = f.status === 'error'
      ? '<div class="py-6 text-center"><p class="text-[13px] text-bad">No se pudo cargar el embudo.</p><button data-fretry class="mt-3 text-[13px] font-semibold text-brand underline">Reintentar</button></div>'
      : '<div class="flex justify-center py-8"><div class="w-6 h-6 border-2 border-brand border-t-transparent rounded-full animate-spin"></div></div>'
  } else if (!f.data.rows.length || !funnelRows(f.data.rows).rows[0].sessions) {
    body = '<p class="text-[13px] text-muted py-6 text-center">Todavía no hay visitas registradas</p>'
  } else {
    const { rows, abandoned } = funnelRows(f.data.rows)
    const total = rows[0].sessions
    const since = f.data.since && Number.isFinite(Date.parse(f.data.since))
      ? `<p class="text-[12px] text-muted mt-4">Se mide desde el ${SINCE_FMT.format(new Date(f.data.since))}.</p>` : ''
    body = `<p class="font-display font-extrabold text-ink text-[22px] tnum"><span class="text-brand">${abandoned}</span> de ${total} bolsas no terminaron en pedido</p>
      <div class="space-y-4 mt-5">${rows.map((r, i) => `<div>
        <div class="flex items-center justify-between mb-1.5">
          <span class="text-[13px] font-medium text-body">${esc(r.label)}</span>
          <span class="text-[12.5px] font-semibold text-ink tnum shrink-0 ml-3">${r.sessions} <span class="text-muted font-normal">(${r.pctOfCart}%)</span></span>
        </div>
        <div class="h-2.5 bg-canvas rounded-full overflow-hidden"><div class="h-full rounded-full" style="width:${r.sessions ? Math.max(4, r.pctOfCart) : 0}%;background:var(--color-brand);opacity:.8"></div></div>
      </div>`).join('')}</div>${since}`
  }
  return `<div class="flex items-start justify-between gap-3 mb-4">
      <div>
        <h3 id="rep-funnel-h" class="font-display font-bold text-ink text-[18px]">Bolsas abandonadas</h3>
        <p class="text-[12.5px] text-muted mt-0.5">Visitas con bolsa que no llegaron a enviar pedido · últimos ${f.days} días</p>
      </div>${seg}</div>${body}`
}

function delta(now, before) {
  if (!before) return now ? '<span class="text-ok">nuevo</span>' : '—'
  const pct = Math.round(((now - before) / before) * 100)
  return `<span class="${pct >= 0 ? 'text-ok' : 'text-bad'}">${pct >= 0 ? '+' : ''}${pct}%</span>`
}

function promoSection(orders, promos) {
  if (!promos.length) return ''
  const cards = promos.map(p => {
    const r = promoReport(orders, p)
    const running = Date.parse(p.ends_at) > Date.now()
    const row = (label, now, before, money) => `
      <div class="bg-canvas rounded-xl2 p-3">
        <p class="eyebrow text-muted">${label}</p>
        <p class="font-display font-bold text-ink text-[18px] tnum mt-1">${money ? formatMoney(now) : now}</p>
        <p class="text-[11.5px] text-muted tnum mt-0.5">antes ${money ? formatMoney(before) : before} · ${delta(now, before)}</p>
      </div>`
    return `
      <div class="bg-paper rounded-3xl border border-line shadow-card p-5 space-y-3">
        <div class="flex items-baseline justify-between gap-2">
          <p class="font-display font-bold text-ink text-[16px]">${esc(p.name)} <span class="text-brand tnum">−${p.discount_pct}%</span></p>
          <p class="text-[12px] text-muted tnum">${DAY_FMT.format(new Date(p.starts_at))} – ${DAY_FMT.format(new Date(p.ends_at))}${running ? ' · en curso' : ''}</p>
        </div>
        <div class="grid grid-cols-1 min-[480px]:grid-cols-3 gap-2.5">
          ${row('Pedidos', r.orders, r.prev.orders, false)}
          ${row('Ventas', r.sales, r.prev.sales, true)}
          ${row('Ticket prom.', r.avg, r.prev.avg, true)}
        </div>
      </div>`
  }).join('')
  return `
    <section aria-labelledby="rep-promos" class="space-y-3">
      <div>
        <h3 id="rep-promos" class="font-display font-bold text-ink text-[18px]">Promociones</h3>
        <p class="text-[12.5px] text-muted">Pedidos no cancelados durante cada promoción, comparados con el mismo número de días justo antes.</p>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">${cards}</div>
    </section>`
}

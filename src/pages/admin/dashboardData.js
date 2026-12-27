// Calculos del dashboard del admin: puros, sin store ni DOM (se prueban en Node).
// Los dias son LOCALES: toISOString() cortaba el dia en UTC y las ventas de la noche caian en "mañana".
import { isSuccessful } from '../../utils/manualOrder.js'
import { splitGalleryImages } from '../../utils/productImages.js'

const ENVIO = 'Envío a domicilio'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const status = (o) => (o.status || '').toString().trim().toLowerCase()
const total = (o) => Number(o.total) || 0
const time = (o) => new Date(o.created_at).getTime()
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const sum = (list) => list.reduce((a, o) => a + total(o), 0)
const between = (orders, from, to) => orders.filter((o) => { const t = time(o); return Number.isFinite(t) && t >= from && t < to })

// Pedidos que piden una accion del admin; cada filtro es lo que abre ?f=
export const ATTENTION = {
  pendientes: { label: 'Pendientes de pago', test: (o) => status(o) === 'pendientedepago' },
  'sin-guia': { label: 'Guías por generar', test: (o) => status(o) === 'pagado' && o.delivery_method === ENVIO && o.shipping_carrier !== 'local' && !o.label_status },
  'por-entregar': { label: 'Por entregar', test: (o) => status(o) === 'pagado' && (o.delivery_method !== ENVIO || o.shipping_carrier === 'local') },
  'en-camino': { label: 'En camino', test: (o) => !['cancelado', 'completado'].includes(status(o)) && (status(o) === 'enviado' || (o.label_status === 'generated' && !o.label_delivered_at)) },
}

export function parseDashQuery(search) {
  const q = new URLSearchParams(search || '')
  const f = q.get('f')
  const pedido = q.get('pedido')
  return { f: Object.hasOwn(ATTENTION, f) ? f : null, pedido: UUID.test(pedido || '') ? pedido : null }
}

export function attentionGroups(orders) {
  return Object.fromEntries(Object.entries(ATTENTION).map(([k, { test }]) => [k, orders.filter(test)]))
}
export const attentionTotal = (groups) => Object.values(groups).reduce((a, l) => a + l.length, 0)

export function localDayKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function salesOn(orders, now) {
  const key = localDayKey(now)
  return sum(orders.filter((o) => Number.isFinite(time(o)) && isSuccessful(o.status) && localDayKey(new Date(time(o))) === key))
}

const stats = (list) => {
  const paid = list.filter((o) => isSuccessful(o.status))
  const revenue = sum(paid)
  return { revenue, count: list.filter((o) => status(o) !== 'cancelado').length, ticket: paid.length ? revenue / paid.length : 0 }
}

// Del dia 1 a hoy contra los mismos dias del mes anterior (recortado si es mas corto)
export function monthStats(orders, now) {
  const from = new Date(now.getFullYear(), now.getMonth(), 1).getTime()
  const prevFrom = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const prevDays = new Date(now.getFullYear(), now.getMonth(), 0).getDate()
  const prevTo = new Date(prevFrom.getFullYear(), prevFrom.getMonth(), Math.min(now.getDate(), prevDays) + 1).getTime()
  const cur = stats(between(orders, from, now.getTime() + 1))
  const prev = stats(between(orders, prevFrom.getTime(), prevTo))
  return { ...cur, prevRevenue: prev.revenue, prevCount: prev.count, prevTicket: prev.ticket }
}

export function rangeStats(orders, days, now) {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1))
  const prevFrom = new Date(from.getFullYear(), from.getMonth(), from.getDate() - days)
  const inRange = between(orders, from.getTime(), now.getTime() + 1)
  const inPrev = between(orders, prevFrom.getTime(), from.getTime())
  const paid = inRange.filter((o) => isSuccessful(o.status))
  return { inRange, paid, revenue: sum(paid), prevRevenue: sum(inPrev.filter((o) => isSuccessful(o.status))), count: inRange.length, prevCount: inPrev.length }
}

export function dailyBuckets(orders, days, now) {
  const buckets = Array.from({ length: days }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - i))
    return { key: localDayKey(d), label: d, value: 0 }
  })
  const idx = new Map(buckets.map((b, i) => [b.key, i]))
  for (const o of orders) {
    if (!isSuccessful(o.status) || !Number.isFinite(time(o))) continue
    const i = idx.get(localDayKey(new Date(time(o))))
    if (i != null) buckets[i].value += total(o)
  }
  return buckets
}

export const safeImageUrl = (u) => (typeof u === 'string' && u.startsWith('https://') ? u : null)
export const shortRef = (id) => `GL-${String(id).slice(0, 8).toUpperCase()}`

export function parseItems(cart) {
  try {
    const v = typeof cart === 'string' ? JSON.parse(cart) : cart
    return Array.isArray(v) ? v : []
  } catch { return [] }
}

// Foto del pedido; si no la trae, la del producto (por id y luego por nombre)
export function productImage(item, products = []) {
  const own = safeImageUrl(item?.image)
  if (own) return own
  const name = (item?.name || '').trim().toLowerCase()
  const p = products.find((x) => item?.productId && String(x.id) === String(item.productId)) || products.find((x) => (x.name || '').trim().toLowerCase() === name)
  return safeImageUrl(splitGalleryImages(p?.images || []).gallery[0])
}

export function topProducts(orders, products, days, now, limit = 5) {
  const map = new Map()
  for (const o of rangeStats(orders, days, now).inRange) {
    if (status(o) === 'cancelado') continue
    for (const it of parseItems(o.cart_items)) {
      const name = (it?.name || '').trim()
      const qty = Number(it?.qty) || 0
      if (!name || qty <= 0) continue
      const row = map.get(name) || { name, units: 0, revenue: 0, image: null }
      row.units += qty
      row.revenue += qty * (Number(it.price) || 0)
      row.image ||= productImage(it, products)
      map.set(name, row)
    }
  }
  return [...map.values()].sort((a, b) => b.units - a.units).slice(0, limit)
}

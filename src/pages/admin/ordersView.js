// Pedidos del admin: calculos puros de lista (se prueban en Node).
const RANGE_DAYS = { hoy: 1, 7: 7, 30: 30 }
const STATUSES = ['pendientedepago', 'pagado', 'enviado', 'completado', 'cancelado']

export function paginate(list, page, size) {
  const pages = Math.max(1, Math.ceil(list.length / size))
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages)
  const start = (p - 1) * size
  const items = list.slice(start, start + size)
  return { items, page: p, pages, from: items.length ? start + 1 : 0, to: start + items.length, total: list.length }
}

export function statusCounts(list) {
  const counts = { all: list.length, ...Object.fromEntries(STATUSES.map(s => [s, 0])) }
  for (const o of list) { const k = (o.status || '').toString().trim().toLowerCase(); if (k in counts && k !== 'all') counts[k]++ }
  return counts
}

// range: 'all' | 'hoy' | '7' | '30'; los dias cuentan desde la medianoche LOCAL
export function inDateRange(order, range, now) {
  const days = RANGE_DAYS[range]
  if (!days) return true
  const t = new Date(order.created_at).getTime()
  if (!Number.isFinite(t)) return false
  return t >= new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1)).getTime()
}

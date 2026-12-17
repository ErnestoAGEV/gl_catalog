// Medición sin datos personales: reglas puras (el cliente con supabase vive en store/metrics.js).
const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000
const norm = (p) => String(p.name || '').trim().toLowerCase()

export function shouldCountView(productId, seen, isAdmin, isBot) {
  if (isAdmin || isBot || seen.has(productId)) return false
  seen.add(productId)
  return true
}

export function rankFavorites(products, top, limit, isInStock) {
  const ok = products.filter((p) => p.badge !== 'Borrador' && isInStock(p))
  const views = new Map(top.map((t) => [t.product_id, Number(t.views) || 0]))
  const byViews = ok.filter((p) => views.has(p.id)).sort((a, b) => views.get(b.id) - views.get(a.id))
  const names = new Set()
  const out = []
  for (const p of [...byViews, ...ok]) {
    if (out.length >= limit) break
    if (out.includes(p) || names.has(norm(p))) continue
    names.add(norm(p))
    out.push(p)
  }
  return out
}

let memSid = null // respaldo si el storage está bloqueado o lleno: mismo id durante la carga

// Un paso por sesión y entrega: otro id de sesión o una entrega nueva sí se envían
export function shouldSendStep(sent, sid, step, delivery) {
  const key = `${sid}|${step}|${delivery ?? ''}`
  if (sent.has(key)) return false
  sent.add(key)
  return true
}

export function resetFunnelMemory() { memSid = null }

export function funnelSessionId(storage, now) {
  let cur = null
  try { cur = JSON.parse(storage.getItem('gl_funnel_sid')) } catch { /* se usa el respaldo o se crea uno nuevo */ }
  if (!cur) cur = memSid
  const id = cur && cur.id && now - cur.ts <= THIRTY_DAYS ? cur.id : crypto.randomUUID()
  memSid = { id, ts: now }
  try { storage.setItem('gl_funnel_sid', JSON.stringify(memSid)) } catch { /* sin storage: queda memSid */ }
  return id
}

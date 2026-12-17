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

// sent: Map `sid|paso` -> última entrega enviada. Se envía si el paso es nuevo
// para la sesión o si la entrega cambió (envío -> recoger -> envío deja al servidor en la última).
// Sin entrega (undefined) en un paso ya enviado no hay nada nuevo que decir.
export function shouldSendStep(sent, sid, step, delivery) {
  const key = `${sid}|${step}`
  const d = delivery ?? ''
  if (sent.has(key) && (!d || sent.get(key) === d)) return false
  sent.set(key, d)
  return true
}

// Si el envío falló, se olvida el paso para que el siguiente intento sí salga
export function forgetStep(sent, sid, step) { sent.delete(`${sid}|${step}`) }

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

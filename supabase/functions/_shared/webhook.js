// Webhook de rastreo de Envia: firma y payload. Lógica pura (crypto.subtle: Deno y Node 20+, sin imports de Deno a nivel de módulo).
export const MAX_BODY = 65536 // 64 KB
const TOLERANCE_MS = 600_000   // 10 min en cualquier sentido

const utf8 = (s) => new TextEncoder().encode(s)
const hexToBytes = (hex) => Uint8Array.from(hex.match(/../g), (b) => parseInt(b, 16))

// X-Webhook-Signature = "v1=" + HMAC-SHA256 hex de `${timestamp}.${event}.${cuerpo crudo}`; la llave son los bytes UTF-8 del secreto tal cual.
// crypto.subtle.verify compara en tiempo constante. Cualquier falla de formato o excepción = false.
export async function verifySignature(secret, ts, event, raw, sigHeader, nowMs = Date.now()) {
  try {
    if (typeof secret !== 'string' || !secret || typeof raw !== 'string') return false
    if (typeof sigHeader !== 'string' || !/^v1=[0-9a-f]{64}$/i.test(sigHeader)) return false
    if (typeof ts !== 'string' || !/^\d{13}$/.test(ts) || Math.abs(nowMs - Number(ts)) > TOLERANCE_MS) return false
    if (typeof event !== 'string' || event.length < 1 || event.length > 100) return false
    const key = await crypto.subtle.importKey('raw', utf8(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
    return await crypto.subtle.verify('HMAC', key, hexToBytes(sigHeader.slice(3)), utf8(`${ts}.${event}.${raw}`))
  } catch {
    return false
  }
}

// Estado de Envia: texto de 1 a 40 caracteres (recortado); null si no es texto útil.
export const normStatus = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 40) : null)
export const isDelivered = (status) => /^delivered$/i.test(String(status ?? ''))

// { tracking, status } del evento (con o sin envoltorio `data`); null si faltan campos.
export function parseTrackingEvent(json) {
  const d = json?.data ?? json
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null
  const t = d.trackingNumber ?? d.tracking_number
  const tracking = typeof t === 'string' ? t.trim() : ''
  const status = normStatus(d.status)
  return tracking.length >= 1 && tracking.length <= 60 && status ? { tracking, status } : null
}

// Columnas de orders a escribir; label_delivered_at solo con Delivered (el update además exige que siga null).
export const trackColumns = (status, nowIso) => ({
  label_track_status: status, label_track_at: nowIso, ...(isDelivered(status) ? { label_delivered_at: nowIso } : {}),
})

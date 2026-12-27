// Cliente mínimo de Envia (POST /ship/rate/). Sin APIs de Deno a nivel de módulo: lo importa también Node en las pruebas.
import { MX_STATES } from './shipping.js'

// Códigos de estado de Envia (columna 2-digit de https://queries.envia.com/state?country_code=MX, consultado 2026-11-24).
const ENVIA_STATE = {
  AGU: 'AG', BCN: 'BC', BCS: 'BS', CAM: 'CM', CHP: 'CS', CHH: 'CH', CMX: 'CX', COA: 'CO',
  COL: 'CL', DUR: 'DG', GUA: 'GT', GRO: 'GR', HID: 'HG', JAL: 'JA', MEX: 'EM', MIC: 'MI',
  MOR: 'MO', NAY: 'NA', NLE: 'NL', OAX: 'OA', PUE: 'PU', QUE: 'QT', ROO: 'QR', SLP: 'SL',
  SIN: 'SI', SON: 'SO', TAB: 'TB', TAM: 'TM', TLA: 'TL', VER: 'VE', YUC: 'YU', ZAC: 'ZA',
}
export const enviaState = (code) => ENVIA_STATE[code] ?? code

// deliveryEstimate es texto libre ("2-4 días"): días = el número mayor (conservador). Sin número -> null.
function parseDays(r) {
  const txt = String(r.deliveryEstimate ?? '')
  // Fechas ("27/11") o cifras > 30 no son días
  const nums = /\d\/\d/.test(txt) ? null : txt.match(/\d+/g)?.map(Number)
  if (nums?.length) { const n = Math.max(...nums); return n > 30 ? null : n }
  const dd = r.deliveryDate
  return dd?.timeUnit === 'days' && Number.isFinite(dd.dateDifference) ? dd.dateDifference : null
}

export function parseRates(json, carrier) {
  if (!Array.isArray(json?.data)) return []
  return json.data
    .map((r) => ({ carrier: r.carrier ?? carrier, service: r.serviceDescription || r.service, serviceCode: r.service, price: parseFloat(r.totalPrice), days: parseDays(r) }))
    .filter((r) => Number.isFinite(r.price) && r.price > 0 && r.service)
    // Dueño: todos los envíos a domicilio; Ocurre = recoger en sucursal
    .filter((r) => !/ocurre/i.test(r.service.normalize('NFD').replace(/[\u0300-\u036f]/g, '')))
}

const addr = (a) => ({ ...a, state: enviaState(a.state), country: 'MX' })
const packages = (pkg) => [{
  type: pkg.kind, content: 'Ropa y accesorios', amount: 1, declaredValue: 0,
  lengthUnit: 'CM', weightUnit: 'KG', weight: Math.max(pkg.grams / 1000, 0.01),
  dimensions: { length: pkg.length, width: pkg.width, height: pkg.height },
}]

export async function rateCarrier({ baseUrl, apiKey, carrier, origin, destination, pkg }) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 8000)
  try {
    const res = await fetch(`${baseUrl}/ship/rate/`, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        origin: addr(origin),
        destination: addr(destination),
        packages: packages(pkg),
        shipment: { type: 1, carrier },
        settings: { currency: 'MXN' },
      }),
    })
    if (!res.ok) throw new Error(`Envia ${carrier}: HTTP ${res.status}`)
    return parseRates(await res.json(), carrier)
  } finally {
    clearTimeout(timer)
  }
}

// ---- Guías: POST /ship/generate/ ----

export const buildLabelRequest = ({ origin, destination, pkg, carrier, serviceCode, printSize, orderRef }) => ({
  origin: addr(origin),
  destination: addr(destination),
  packages: packages(pkg),
  shipment: { type: 1, carrier, service: serviceCode, orderReference: orderRef },
  settings: { printFormat: 'PDF', printSize, currency: 'MXN' },
})

export function parseLabel(json) {
  const d = json?.data?.[0]
  if (!d?.trackingNumber) return null
  const cost = Number(d.totalPrice)
  return { trackingNumber: String(d.trackingNumber), trackUrl: d.trackUrl ?? null, labelUrl: d.label || null, cost: Number.isFinite(cost) ? cost : null, carrier: d.carrier, service: d.service }
}

const errText = (json) => {
  const t = json?.error?.message ?? json?.error?.description ?? json?.message
  return typeof t === 'string' ? t.trim() : ''
}

export function enviaErrorMessage(json) {
  const t = errText(json).slice(0, 200)
  if (/saldo|balance|fondos|insufficient|insuficiente/i.test(t)) return 'No hay saldo suficiente en Envia. Recarga tu saldo y vuelve a intentar.'
  return t ? `Envia no pudo generar la guía: ${t}` : 'Envia no pudo generar la guía. Intenta de nuevo en unos minutos.'
}

// Solo datos de Envia, sin nada del cliente (Global Constraints del plan de guías).
export const rejectLog = (status, json) =>
  `status=${status} meta=${json?.meta ?? ''} code=${json?.error?.code ?? ''} msg=${errText(json).replace(/\s+/g, ' ').slice(0, 120)}`

// 'unknown' = no se sabe si Envia cobró: el pedido va a revisión, nunca se libera solo.
export function classifyGenerate(status, json) {
  const label = parseLabel(json)
  const ok2xx = status >= 200 && status < 300
  if (ok2xx && label?.labelUrl) return { kind: 'ok', label }
  // Con rastreo hubo guía: nunca 'rejected' (liberar permitiría comprarla otra vez).
  const unknown = label ? { kind: 'unknown', trackingNumber: label.trackingNumber } : { kind: 'unknown' }
  if (status >= 500 || status === 408 || status === 429 || label) return unknown
  if ((status >= 400 && status < 500) || json?.meta === 'error' || json?.error) return { kind: 'rejected', message: enviaErrorMessage(json) }
  return unknown
}

// Nunca lanza: cualquier excepción (red, timeout) es 'unknown'.
export async function generateLabel({ baseUrl, apiKey, body, fetchFn = fetch, timeoutMs = 30000 }) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const res = await fetchFn(`${baseUrl}/ship/generate/`, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
    })
    const text = await res.text()
    let json = null
    try { json = JSON.parse(text) } catch { /* cuerpo no-JSON */ }
    // status/json para registrar el rechazo con rejectLog (nunca el cuerpo enviado)
    return { ...classifyGenerate(res.status, json), status: res.status, json }
  } catch {
    return { kind: 'unknown' }
  } finally {
    clearTimeout(timer)
  }
}

// ---- Estado y ciudad desde el CP: GET geocodes.envia.com (público, sin llave). CP inexistente = 200 con [] ----

export function parseZipLookup(json) {
  if (!Array.isArray(json)) return null
  const state = MX_STATES.find((s) => s.code === json[0]?.state?.code?.['3digit'])
  const city = String(json[0]?.locality ?? '').trim().slice(0, 60)
  return state && city ? { state: state.code, stateName: state.name, city } : null
}

// Nunca lanza. { ok, place } | { ok: false, notFound: true } | { ok: false } (falló la consulta).
export async function lookupZip(zip, fetchFn = fetch) {
  if (!/^\d{5}$/.test(zip)) return { ok: false, notFound: true }
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 5000)
  try {
    const res = await fetchFn(`https://geocodes.envia.com/zipcode/MX/${zip}`, { signal: ctl.signal })
    if (!res.ok) return { ok: false }
    const json = await res.json()
    if (!Array.isArray(json)) return { ok: false }
    const place = parseZipLookup(json)
    return place ? { ok: true, place } : { ok: false, notFound: true }
  } catch {
    return { ok: false }
  } finally {
    clearTimeout(timer)
  }
}

// ---- Saldo (GET queries.envia.com/company/credit-line) y rastreo (POST /ship/generaltrack/) ----

export const balanceUrl = (sandbox) => `https://queries${sandbox ? '.test' : ''}.envia.com/company/credit-line`

export function parseBalance(json) {
  const balance = parseFloat(json?.data?.balance)
  if (json?.success !== true || !Number.isFinite(balance)) return null
  return { balance, currency: typeof json.data.currency === 'string' ? json.data.currency : 'MXN' }
}

// Nunca lanza. { balance, currency } | { denied: true } (401/403: la llave no sirve en queries) | null.
export async function fetchBalance({ sandbox, apiKey, fetchFn = fetch }) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 8000)
  try {
    const res = await fetchFn(balanceUrl(sandbox), { signal: ctl.signal, headers: { Authorization: `Bearer ${apiKey}` } })
    if (res.status === 401 || res.status === 403) return { denied: true }
    return res.ok ? parseBalance(await res.json()) : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export function parseTrackStatus(json) {
  const s = json?.meta === 'error' ? null : json?.data?.[0]?.status
  return typeof s === 'string' && s.trim() ? s : null
}

// Nunca lanza: red, timeout o respuesta no JSON = null.
export async function trackShipment({ baseUrl, apiKey, tracking, fetchFn = fetch }) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 8000)
  try {
    const res = await fetchFn(`${baseUrl}/ship/generaltrack/`, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ trackingNumbers: [tracking] }),
    })
    return res.ok ? parseTrackStatus(await res.json()) : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

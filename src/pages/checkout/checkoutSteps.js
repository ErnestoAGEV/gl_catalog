// Pasos del checkout en celular: reglas puras (el DOM vive en checkout.js).
import { isValidWhatsapp } from '../../utils/phone.js'
import { sanitizeText, sanitizeEmail } from '../../utils/sanitize.js'

const ZIPCODE_RE = /^[0-9]{4,6}$/
const DRAFT_KEY = 'gl_checkout_draft'
// Solo campos del formulario: nada de cupón ni token de Turnstile
const DRAFT_FIELDS = ['name', 'whatsapp', 'payment', 'delivery', 'email', 'street', 'numExt', 'numInt', 'neighborhood', 'city', 'zipCode', 'state', 'stateOther', 'references']

export function nameError(value) {
  const name = sanitizeText(value)
  if (!name) return 'Ingresa tu nombre completo.'
  if (name.length < 3) return 'El nombre debe tener al menos 3 caracteres.'
  return ''
}

export function emailError(value) {
  if (!String(value || '').trim()) return 'Ingresa tu correo.'
  if (!sanitizeEmail(value).valid) return 'El correo no es válido. Ejemplo: tucorreo@gmail.com'
  return ''
}

export function whatsappError(value) {
  if (!String(value || '').trim()) return 'Ingresa tu número de WhatsApp.'
  if (!isValidWhatsapp(value)) return 'Ingresa tu WhatsApp con lada. Ejemplo: 312 123 4567 o +1 619 555 1234.'
  return ''
}

export const stepsFor = (delivery) => (delivery === 'envio' ? [1, 2, 3] : [1, 2])

// Orden = el de las validaciones de siempre: el primero es el que se marca
export function missingFields(step, v = {}) {
  const out = []
  const add = (field, label, message) => { if (message) out.push({ field, label, message }) }
  if (step === 1) {
    add('name', 'nombre', nameError(v.name))
    add('whatsapp', 'WhatsApp', whatsappError(v.whatsapp))
  } else if (step === 2) {
    add('payment', 'pago', v.payment ? '' : 'Selecciona un método de pago.')
    add('delivery', 'entrega', v.delivery ? '' : 'Selecciona un método de entrega.')
  } else if (step === 3 && v.delivery === 'envio') {
    const t = (x) => sanitizeText(x) || ''
    const zip = String(v.zipCode || '').trim()
    add('email', 'correo', emailError(v.email))
    add('street', 'calle', t(v.street) ? '' : 'Ingresa la calle.')
    add('numExt', 'número', t(v.numExt) ? '' : 'Ingresa el número exterior.')
    add('neighborhood', 'colonia', t(v.neighborhood) ? '' : 'Ingresa la colonia / asentamiento.')
    add('city', 'ciudad', t(v.city) ? '' : 'Ingresa la ciudad.')
    add('zipCode', 'código postal', !zip ? 'Ingresa el código postal.' : ZIPCODE_RE.test(zip) ? '' : 'El código postal debe ser de 4 a 6 dígitos numéricos.')
    add('state', 'estado', v.state ? '' : 'Selecciona tu estado.')
    if (v.state === 'otro') add('stateOther', 'estado', t(v.stateOther) ? '' : 'Ingresa tu estado o región.')
  }
  return out
}

export function missingSummary(list) {
  const labels = list.map((m) => m.label)
  if (!labels.length) return ''
  return `Falta: ${labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(', ')} y ${labels.at(-1)}`}`
}

// Paso a mostrar: no pasa del último ni del primer paso con faltantes; mínimo 1
export function clampStep(wanted, v) {
  const steps = stepsFor(v.delivery)
  const cap = Math.max(1, Math.min(Number(wanted) || 1, steps.at(-1)))
  for (const s of steps) {
    if (s >= cap) break
    if (missingFields(s, v).length) return s
  }
  return cap
}

export function readDraft(storage) {
  try {
    const d = JSON.parse(storage.getItem(DRAFT_KEY))
    return d && typeof d === 'object' ? d : null
  } catch { return null }
}

export function writeDraft(storage, values) {
  try {
    const d = {}
    for (const k of DRAFT_FIELDS) if (values[k] != null && values[k] !== '') d[k] = values[k]
    storage.setItem(DRAFT_KEY, JSON.stringify(d))
  } catch { /* sin storage: no hay borrador */ }
}

export function clearDraft(storage) {
  try { storage.removeItem(DRAFT_KEY) } catch { /* sin storage */ }
}

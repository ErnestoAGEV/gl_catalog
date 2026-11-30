// Lógica pura de place-order (sin Deno ni red) para poder probarla con node.
export const ORDER_KEYS = [
  'p_customer_name', 'p_customer_whatsapp', 'p_payment_method', 'p_delivery_method', 'p_address', 'p_items',
  'p_coupon_code', 'p_customer_email', 'p_expected_total', 'p_shipping_quote_id', 'p_shipping_tier', 'p_address_parts',
]
export const TURNSTILE_HOSTS = ['glboutique.com.mx', 'www.glboutique.com.mx']
export const DENIED = 'No pudimos verificar que eres una persona. Recarga la página e intenta de nuevo.'

export const validToken = (t) => typeof t === 'string' && t.length > 0 && t.length <= 2048

// Solo los 12 argumentos conocidos de place_order; cualquier otra llave se descarta. null = no es un objeto.
export const pickOrder = (o) => o && typeof o === 'object' && !Array.isArray(o)
  ? Object.fromEntries(ORDER_KEYS.filter((k) => k in o).map((k) => [k, o[k]]))
  : null

// Respuesta de siteverify: éxito y emitido para nuestro dominio.
export const turnstileOk = (r) => r?.success === true && TURNSTILE_HOSTS.includes(r.hostname)

// Error de PostgREST → la forma { error: { message, details, hint } } que lee saveOrder.
export const rpcError = (e) => ({ error: { message: e.message, details: e.details ?? null, hint: e.hint ?? null } })

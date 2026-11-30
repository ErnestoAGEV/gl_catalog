import { FREE_SHIPPING_MIN } from './freeShipping.js'

export const BRAND = {
  name: import.meta.env.VITE_BRAND_NAME || 'G&L',
  tagline: 'Boutique de ropa para hombre. Desde 1995.',
  whatsapp: import.meta.env.VITE_WHATSAPP_NUMBER || '523121018263',
  freeShippingMin: FREE_SHIPPING_MIN,
}

// Formato internacional sin '+' (ej: 5255XXXXXXXX). Reemplazar por el número real.
export const STORE_WHATSAPP_NUMBER = import.meta.env.VITE_WHATSAPP_NUMBER || '523121018263'

// Clave pública de Cloudflare Turnstile (la secreta vive solo como secreto de la Edge Function).
export const TURNSTILE_SITE_KEY = '0x4AAAAAAGaVXgGJXPjW0tQo'

export const STORAGE_KEYS = {
  products: 'gl_products',
  cart: 'gl_cart',
  theme: 'gl_theme',
  coupon: 'gl_coupon',
  newsletter: 'gl_newsletter',
  productViews: 'gl_product_views',
}

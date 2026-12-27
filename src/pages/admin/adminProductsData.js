// Static data for the admin products page
import { isInfiniteStock } from '../../utils/stock.js'

export const BADGE_OPTIONS = [
  { value: '', label: 'Sin etiqueta', color: 'bg-gray-500' },
  { value: 'Nuevo', label: 'Nuevo', color: 'bg-blue-500' },
  { value: 'Oferta', label: 'Oferta', color: 'bg-red-500' },
  { value: 'Popular', label: 'Popular', color: 'bg-amber-500' },
  { value: 'Premium', label: 'Premium', color: 'bg-purple-500' },
]

export const CATEGORY_OPTIONS = [
  'Camisas',
  'Playeras',
  'Polos',
  'Pantalones',
  'Shorts',
  'Sudaderas',
  'Chamarras',
  'Chamarras',
  'Abrigos',
  'Zapatos',
  'Perfumes',
]

export const SIZE_OPTIONS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'XXXXL']

export const PANTS_SIZE_OPTIONS = ['28', '30', '32', '33', '34', '36', '38', '40', '42', '44', '46', '48', '50', '52']

export const PERFUME_SIZE_OPTIONS = ['85 ml', '100 ml', '125 ml', '150 ml', '200 ml']

// Tallas MX de calzado (22 a 31, en pasos de media talla)
export const SHOE_SIZE_OPTIONS = Array.from({ length: 19 }, (_, i) => String(22 + i * 0.5))

/**
 * Returns true if the given category/type name is a perfume category.
 * Matches "Perfumes", "Perfumes Dama", "Perfumes Arabes", etc.
 */
export function isPerfumeCategory(type) {
  return typeof type === 'string' && type.toLowerCase().startsWith('perfume')
}

/**
 * Returns true if the given category/type name is footwear.
 * Matches "Zapatos", "Tenis", "Botas", "Sandalias", "Calzado", "Huaraches"...
 */
export function isShoeCategory(type) {
  return typeof type === 'string' && /zapat|tenis|calzad|bota|sandali|huarache|mocasin|mocasín/i.test(type)
}

export function parseList(value) {
  return value
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
}

// ── Existencias y conteos (puro, lo usan la lista y sus pruebas) ──
// "Bajo" = 1 a 10 piezas. Vacío/∞ es ilimitado, nunca agotado (ver utils/stock.js).
export const LOW_STOCK_MAX = 10

export function stockState(stock) {
  if (isInfiniteStock(stock)) return 'infinite'
  const n = Number(stock)
  if (!Number.isFinite(n) || n <= 0) return 'out'
  return n <= LOW_STOCK_MAX ? 'low' : 'ok'
}

export function matchesStockFilter(product, filter) {
  const s = stockState(product.stock)
  if (filter === 'all') return true
  if (filter === 'in-stock') return s !== 'out'
  return s === filter // 'low' | 'out' | 'infinite'
}

export function productCounts(products) {
  const c = { total: products.length, low: 0, out: 0, published: 0, draft: 0 }
  for (const p of products) {
    const s = stockState(p.stock)
    if (s === 'low') c.low++
    if (s === 'out') c.out++
    if (p.badge === 'Borrador') c.draft++
    else c.published++
  }
  return c
}

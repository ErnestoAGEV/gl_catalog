import { formatMoney } from './format.js'

// Rangos de precio para los chips del filtro: terciles redondeados a $50.
// Sin traslape porque el filtro es inclusivo en ambos extremos (max = corte - 1).
export function priceRanges(prices) {
  const sorted = prices.filter(n => Number.isFinite(n)).sort((a, b) => a - b)
  if (new Set(sorted).size < 6) return []
  const cut = (i) => Math.round(sorted[Math.floor(sorted.length * i / 3)] / 50) * 50
  const x = cut(1)
  const y = cut(2)
  const all = y > x
    ? [
        { label: `Menos de ${formatMoney(x)}`, min: null, max: x - 1 },
        { label: `${formatMoney(x)} a ${formatMoney(y)}`, min: x, max: y - 1 },
        { label: `${formatMoney(y)} o más`, min: y, max: null },
      ]
    : [
        { label: `Menos de ${formatMoney(x)}`, min: null, max: x - 1 },
        { label: `${formatMoney(x)} o más`, min: x, max: null },
      ]
  // Un rango que no atrapa ningun precio solo confunde
  const ranges = all.filter(r => sorted.some(p => (r.min == null || p >= r.min) && (r.max == null || p <= r.max)))
  return ranges.length < 2 ? [] : ranges
}

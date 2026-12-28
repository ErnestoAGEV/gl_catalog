// Datos de la pagina "Pedido recibido": viajan por sessionStorage, asi que se
// validan campo por campo al leerlos (nunca se confia en lo guardado).
import { sanitizeText } from '../../utils/sanitize.js'

const str = (v, max) => sanitizeText(typeof v === 'string' ? v : '').slice(0, max)

export function parseCheckoutSuccess(raw) {
  try {
    const p = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!p || typeof p !== 'object' || Array.isArray(p)) return null
    const items = (Array.isArray(p.items) ? p.items : []).slice(0, 20).map(i => {
      if (!i || typeof i !== 'object') return null
      const name = str(i.name, 120)
      const qty = Number(i.qty)
      if (!name || !Number.isInteger(qty) || qty < 1 || qty > 99) return null
      const img = typeof i.img === 'string' ? i.img.trim().slice(0, 500) : ''
      return {
        name, qty,
        size: str(i.size, 20),
        color: str(i.color, 40),
        img: img.startsWith('https://') || /^\/(?![\/\\])/.test(img) ? img : '', // ruta propia, no //otro-sitio
      }
    }).filter(Boolean)
    const total = typeof p.total === 'number' && Number.isFinite(p.total) && p.total >= 0 ? p.total : null
    return {
      name: str(p.name, 60) || 'Cliente',
      waUrl: typeof p.waUrl === 'string' && p.waUrl.startsWith('https://') ? p.waUrl.slice(0, 2000) : '',
      items,
      total,
      delivery: p.delivery === 'envio' ? 'envio' : 'recoger',
      payment: ['Transferencia', 'Pago al recoger'].includes(p.payment) ? p.payment : '',
    }
  } catch (_err) {
    return null
  }
}

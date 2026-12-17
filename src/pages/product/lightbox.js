import { lockScroll, unlockScroll } from '../../utils/dom.js'
import { escapeHtml } from '../../utils/sanitize.js'

const MAX_SCALE = 5
const DOUBLE_TAP_SCALE = 2.5

/**
 * Visor de fotos a pantalla completa, pensado para el dedo: deslizar cambia de
 * foto, pellizcar o doble toque hace zoom, deslizar hacia abajo (>100px) cierra.
 * Tambien cierra con la X y con Esc. Sin dependencias: transform + pointer events.
 * El id fs-viewer lo retira startApp al navegar.
 */
export function openLightbox(images, startIndex, alt, onClose) {
  document.getElementById('fs-viewer')?.remove()
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const opener = document.activeElement
  const count = images.length
  let i = Math.min(Math.max(startIndex || 0, 0), count - 1)
  let scale = 1, x = 0, y = 0

  const v = document.createElement('div')
  v.id = 'fs-viewer'
  v.className = 'fixed inset-0 z-[60] bg-ink touch-none select-none overflow-hidden'
  v.setAttribute('role', 'dialog')
  v.setAttribute('aria-modal', 'true')
  v.setAttribute('aria-label', 'Fotos del producto')
  v.innerHTML = `
    <img class="absolute inset-0 w-full h-full object-contain pointer-events-none" draggable="false" alt="${escapeHtml(alt || '')}" src="${escapeHtml(images[i])}"/>
    <button type="button" data-close aria-label="Cerrar" class="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] w-11 h-11 rounded-full bg-paper/90 text-ink flex items-center justify-center">
      <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 6l12 12M18 6L6 18"/></svg>
    </button>
    ${count > 1 ? '<span data-count class="absolute left-4 top-[max(1.4rem,calc(env(safe-area-inset-top)+0.65rem))] font-mono text-[11px] tracking-[0.2em] uppercase text-paper/80"></span>' : ''}`
  const img = v.querySelector('img')
  const closeBtn = v.querySelector('[data-close]')
  const countEl = v.querySelector('[data-count]')

  const apply = (animate) => {
    img.style.transition = animate && !reduce ? 'transform .2s ease-out' : 'none'
    img.style.transform = `translate(${x}px,${y}px) scale(${scale})`
  }
  const paintCount = () => { if (countEl) countEl.textContent = `${i + 1} / ${count}` }
  const go = (n) => {
    i = (n + count) % count
    img.src = images[i]
    scale = 1; x = 0; y = 0
    apply(false)
    paintCount()
  }
  const close = () => {
    document.removeEventListener('keydown', onKey)
    v.remove()
    unlockScroll()
    onClose?.(i) // la ficha queda en la ultima foto vista
    if (opener?.isConnected) opener.focus?.()
  }
  const onKey = (e) => {
    // startApp puede haber quitado el visor al navegar
    if (!v.isConnected) { document.removeEventListener('keydown', onKey); return }
    if (e.key === 'Escape') { e.preventDefault(); close() }
    else if (e.key === 'Tab') { e.preventDefault(); closeBtn.focus() } // unico control enfocable
    else if (count > 1 && e.key === 'ArrowLeft') go(i - 1)
    else if (count > 1 && e.key === 'ArrowRight') go(i + 1)
  }

  // ── gestos ──
  const pts = new Map()
  let startDist = 1, startScale = 1, sx = 0, sy = 0, moved = false, multi = false, lastTap = 0
  // Zoom hacia un punto de la pantalla: el punto bajo el dedo se queda quieto
  const zoomAt = (cx, cy, s2) => {
    const r = v.getBoundingClientRect()
    const px = cx - r.left - r.width / 2, py = cy - r.top - r.height / 2
    x = px - (px - x) * s2 / scale
    y = py - (py - y) * s2 / scale
    scale = s2
  }
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1 }

  v.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return
    v.setPointerCapture(e.pointerId)
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pts.size === 1) { sx = e.clientX; sy = e.clientY; moved = false; multi = false }
    if (pts.size === 2) { multi = true; startDist = dist(); startScale = scale }
  })
  v.addEventListener('pointermove', (e) => {
    const prev = pts.get(e.pointerId)
    if (!prev) return
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pts.size === 2) {
      const [a, b] = [...pts.values()]
      zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, Math.min(Math.max(startScale * dist() / startDist, 0.8), MAX_SCALE))
    } else {
      x += e.clientX - prev.x
      y += e.clientY - prev.y
      if (Math.hypot(e.clientX - sx, e.clientY - sy) > 8) moved = true
    }
    apply(false)
  })
  // Acomoda al soltar o cancelar: sin zoom al centro; con zoom, el paneo no se sale de la foto
  const settle = () => {
    if (scale === 1) { x = 0; y = 0 }
    else {
      const mx = (scale - 1) * v.clientWidth / 2, my = (scale - 1) * v.clientHeight / 2
      x = Math.min(Math.max(x, -mx), mx); y = Math.min(Math.max(y, -my), my)
    }
    apply(true)
  }
  const end = (e) => {
    if (!pts.delete(e.pointerId) || pts.size > 0) return
    const dx = e.clientX - sx, dy = e.clientY - sy
    if (scale < 1.02) { scale = 1; if (multi) { x = 0; y = 0 } }
    // tras pellizcar solo se acomoda (multi)
    if (multi) { /* nada mas */ } else if (!moved && e.type === 'pointerup') {
      const now = Date.now()
      if (now - lastTap < 300) { lastTap = 0; if (scale > 1) { scale = 1; x = 0; y = 0 } else zoomAt(e.clientX, e.clientY, DOUBLE_TAP_SCALE) }
      else lastTap = now
    } else if (scale === 1) {
      if (count > 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) return go(dx < 0 ? i + 1 : i - 1)
      if (dy > 100 && Math.abs(dy) > Math.abs(dx)) return close()
      x = 0; y = 0
    }
    settle()
  }
  v.addEventListener('pointerup', end)
  // Un gesto cancelado por el sistema no es swipe ni cierre: solo se acomoda
  v.addEventListener('pointercancel', (e) => {
    pts.delete(e.pointerId)
    if (pts.size) return
    if (scale < 1.02) scale = 1
    settle()
  })

  closeBtn.addEventListener('click', close)
  document.addEventListener('keydown', onKey)
  document.body.appendChild(v)
  lockScroll()
  paintCount()
  closeBtn.focus()
}

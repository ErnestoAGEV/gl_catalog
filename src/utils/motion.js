// Microinteracciones compartidas (tienda y panel). Referencia visual aprobada:
// efectos-gl/index.html. Los estilos viven en src/style.css (.gl-odo, .gl-pill,
// .gl-pb, .gl-tilt). Todo respeta prefers-reduced-motion y, donde hay cursor,
// solo corre con puntero fino. Importable desde Node: el DOM solo se toca dentro
// de las funciones.

const mq = {}
const q = s => (typeof matchMedia === 'function' ? (mq[s] ||= matchMedia(s)) : { matches: false })
/** true si el usuario pidió menos movimiento. */
export const reducedMotion = () => q('(prefers-reduced-motion: reduce)').matches
const finePointer = () => q('(hover: hover) and (pointer: fine)').matches
const clamp = (v, m) => Math.max(-m, Math.min(m, v))
const raf = fn => requestAnimationFrame(fn)

// ── Lógica pura (con prueba en scripts/test-motion.mjs) ──

/** Parte el valor ya formateado en caracteres; `d` marca los dígitos que ruedan. */
export function splitChars(value, format = String) {
  if (value == null || (typeof value === 'number' && !Number.isFinite(value))) return []
  return [...String(format(value))].map(c => ({ c, d: /^\d$/.test(c) }))
}

/** Un paso de resorte (Euler semi-implícito): devuelve [posición, velocidad]. dt en segundos, tope 32 ms. */
export function stepSpring(p, v, target, dt, k = 200, c = 18) {
  dt = Math.min(dt, 0.032)
  v += (-k * (p - target) - c * v) * dt
  return [p + v * dt, v]
}

/** Giro [rotateX, rotateY] en grados para un cursor normalizado (-1..1) y un tope. */
export const tiltFor = (nx, ny, max) => [clamp(-ny * max, max) + 0, clamp(nx * max, max) + 0]

/** Desplazamiento [botón x, y, texto x, y] si el cursor (dx, dy desde el centro) está a `reach` px del botón; si no, null. */
export function magnetOffsets(dx, dy, w, h, reach = 60) {
  if (Math.abs(dx) >= w / 2 + reach || Math.abs(dy) >= h / 2 + reach) return null
  return [clamp(dx * 0.22, 10), clamp(dy * 0.22, 8), clamp(dx * 0.12, 8), clamp(dy * 0.12, 6)]
}

// Resorte multicanal que se puede interrumpir sin saltos. Con movimiento reducido salta directo al destino.
function makeSpring(n, apply, k, c, init = Array(n).fill(0)) {
  const p = init.slice(), v = Array(n).fill(0), t = init.slice()
  let id = 0, last = 0
  const tick = now => {
    const dt = (now - last) / 1000
    last = now
    let moving = false
    for (let i = 0; i < n; i++) {
      ;[p[i], v[i]] = stepSpring(p[i], v[i], t[i], dt, k, c)
      if (Math.abs(v[i]) > 0.02 || Math.abs(p[i] - t[i]) > 0.02) moving = true
    }
    if (!moving) for (let i = 0; i < n; i++) { p[i] = t[i]; v[i] = 0 }
    apply(p)
    id = moving ? raf(tick) : 0
  }
  return {
    to(...a) {
      a.forEach((x, i) => (t[i] = x))
      if (reducedMotion()) { p.splice(0, n, ...t); apply(p); return }
      if (!id) { last = performance.now(); id = raf(tick) }
    },
    get: () => p,
  }
}

// ── rollNumber ──

const ODO_DIGITS = [...'0123456789'].map(x => `<b>${x}</b>`).join('')
const rowShift = d => `translateY(${-d * 1.2}em)`

/**
 * Odómetro por dígito: `el` muestra `format(value)` y los dígitos ruedan al cambiar.
 * Lectores de pantalla leen un texto oculto con el valor final; sin movimiento reducido solo cambia el texto.
 */
export function rollNumber(el, value, format = String) {
  if (!el) return
  const chars = splitChars(value, format)
  const text = chars.map(x => x.c).join('')
  let sr = el.querySelector(':scope > .gl-odo-sr'), vis = el.querySelector(':scope > .gl-odo-vis')
  if (!sr || !vis) {
    el.textContent = ''
    sr = document.createElement('span'); sr.className = 'gl-odo-sr sr-only'
    vis = document.createElement('span'); vis.className = 'gl-odo-vis'; vis.setAttribute('aria-hidden', 'true')
    el.append(sr, vis)
  }
  sr.textContent = text
  const prev = [...vis.children]
  const same = prev.length === chars.length && prev.every((e, i) => (e.dataset.d !== undefined) === chars[i].d)
  if (!same || reducedMotion()) {
    // Estructura nueva (o sin movimiento): se pinta directo, sin rodar
    vis.textContent = ''
    chars.forEach(({ c, d }) => {
      const s = document.createElement('span')
      if (d) {
        s.className = 'gl-dg'; s.dataset.d = c
        s.innerHTML = `<i>${ODO_DIGITS}</i>`
        s.firstChild.style.transform = rowShift(c)
      } else s.textContent = c
      vis.append(s)
    })
    return
  }
  chars.forEach(({ c, d }, i) => {
    const e = prev[i]
    if (d) { if (e.dataset.d !== c) { e.dataset.d = c; e.firstChild.style.transform = rowShift(c) } }
    else e.textContent = c
  })
}

// ── glidePill ──

const pills = new WeakMap()

/**
 * Pastilla que se desliza (FLIP por transform) hasta el hijo de `group` que cumple `selectedSelector`
 * (p. ej. '[aria-pressed="true"]'). Se recalcula al cambiar tamaño, atributos o hijos del grupo,
 * así que sobrevive a que se vuelva a pintar. Devuelve { update, destroy }; llamarla dos veces sobre el mismo grupo reutiliza la anterior.
 * La pastilla va con z-index -1 dentro del grupo (aislado): el botón activo no debe pintar fondo propio.
 */
export function glidePill(group, selectedSelector) {
  if (!group) return { update() {}, destroy() {} }
  if (pills.has(group)) return pills.get(group)
  if (getComputedStyle(group).position === 'static') group.style.position = 'relative'
  group.classList.add('gl-glide')
  const pill = document.createElement('span')
  pill.className = 'gl-pill'
  pill.setAttribute('aria-hidden', 'true')
  group.prepend(pill)
  let ready = false, queued = false

  const set = (x, y, w, h, o) => {
    pill.style.width = w + 'px'; pill.style.height = h + 'px'
    pill.style.transform = `translate(${x}px,${y}px)`; pill.style.opacity = o
  }
  const place = animate => {
    queued = false
    if (!pill.isConnected) { group.prepend(pill); void pill.offsetWidth } // conserva el estilo viejo: el cambio siguiente sí anima
    const sel = group.querySelector(selectedSelector)
    if (!sel || sel.offsetParent === null) { pill.style.opacity = '0'; ready = false; return }
    let x, y
    if (sel.offsetParent === group) { x = sel.offsetLeft; y = sel.offsetTop }
    else { const g = group.getBoundingClientRect(), r = sel.getBoundingClientRect(); x = r.left - g.left - group.clientLeft + group.scrollLeft; y = r.top - g.top - group.clientTop + group.scrollTop }
    if (!ready || !animate) {
      pill.style.transition = 'none'
      set(x, y, sel.offsetWidth, sel.offsetHeight, 1)
      void pill.offsetWidth
      pill.style.transition = ''
      ready = true
    } else set(x, y, sel.offsetWidth, sel.offsetHeight, 1)
  }
  const soon = () => { if (!queued) { queued = true; raf(() => place(true)) } }

  const mo = new MutationObserver(soon)
  mo.observe(group, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-pressed', 'aria-selected', 'aria-checked', 'hidden'] })
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => place(false)) : null
  ro?.observe(group)
  place(false)

  const api = {
    update: () => place(true),
    destroy() { mo.disconnect(); ro?.disconnect(); pill.remove(); group.classList.remove('gl-glide'); pills.delete(group) },
  }
  pills.set(group, api)
  return api
}

// ── magnetic ──

const mags = new Set()
let magBound = false
function magMove(e) {
  if (e.pointerType === 'touch' || reducedMotion()) return
  mags.forEach(m => {
    if (!m.el.isConnected) { mags.delete(m); return }
    const [ox, oy] = m.s.get(), r = m.el.getBoundingClientRect()
    // El centro se mide sin el desplazamiento actual, o el botón "huiría" del cursor
    const cx = r.left + r.width / 2 - ox, cy = r.top + r.height / 2 - oy
    const o = magnetOffsets(e.clientX - cx, e.clientY - cy, r.width, r.height)
    o ? m.s.to(...o) : m.s.to(0, 0, 0, 0)
  })
}
const magReset = () => mags.forEach(m => m.s.to(0, 0, 0, 0))

/**
 * Botón magnético: se acerca al cursor (usa la propiedad `translate`, no pisa `transform`/:active).
 * Si dentro hay un [data-mag-label], el texto se mueve menos. Solo puntero fino. Devuelve la función para quitarlo.
 */
export function magnetic(el) {
  if (!el || !finePointer()) return () => {}
  const label = el.querySelector('[data-mag-label]')
  const s = makeSpring(4, p => {
    const at = p[0] === 0 && p[1] === 0 && p[2] === 0 && p[3] === 0
    el.style.translate = at ? '' : `${p[0]}px ${p[1]}px`
    if (label) label.style.translate = at ? '' : `${p[2]}px ${p[3]}px`
  }, 260, 20)
  const m = { el, s }
  mags.add(m)
  if (!magBound) {
    magBound = true
    document.addEventListener('pointermove', magMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', magReset)
  }
  return () => { mags.delete(m); s.to(0, 0, 0, 0) }
}

// ── initTilt ──

/**
 * Tarjetas que se inclinan (máx. 6°) con brillo suave. Un solo listener en `container` (delegación):
 * solo anima la tarjeta `cardSelector` bajo el cursor. Solo puntero fino. Devuelve la función para quitarlo.
 */
export function initTilt(container, cardSelector, max = 6) {
  if (!container || !finePointer()) return () => {}
  const springs = new WeakMap()
  let cur = null
  const springOf = card => {
    let s = springs.get(card)
    if (!s) {
      s = makeSpring(5, p => {
        const rest = Math.abs(p[0]) < 0.01 && Math.abs(p[1]) < 0.01 && p[4] < 0.01
        if (rest) {
          card.style.transform = ''
          card.style.removeProperty('--gx'); card.style.removeProperty('--gy'); card.style.removeProperty('--ga')
          card.classList.remove('gl-tilt')
          return
        }
        card.style.transform = `perspective(700px) rotateX(${p[0]}deg) rotateY(${p[1]}deg)`
        card.style.setProperty('--gx', p[2] + '%'); card.style.setProperty('--gy', p[3] + '%'); card.style.setProperty('--ga', p[4])
      }, 170, 15, [0, 0, 50, 50, 0])
      springs.set(card, s)
    }
    return s
  }
  const rest = card => card && springOf(card).to(0, 0, 50, 50, 0)
  const move = e => {
    if (e.pointerType === 'touch' || reducedMotion()) return
    const card = e.target.closest?.(cardSelector)
    if (card !== cur) { rest(cur); cur = card && container.contains(card) ? card : null }
    if (!cur) return
    if (!cur.classList.contains('gl-tilt')) {
      cur.classList.add('gl-tilt')
      if (getComputedStyle(cur).position === 'static') cur.style.position = 'relative'
    }
    const r = cur.getBoundingClientRect()
    const nx = clamp((e.clientX - r.left) / r.width * 2 - 1, 1), ny = clamp((e.clientY - r.top) / r.height * 2 - 1, 1)
    springOf(cur).to(...tiltFor(nx, ny, max), 50 + nx * 40, 50 + ny * 40, 1)
  }
  const leave = () => { rest(cur); cur = null }
  container.addEventListener('pointermove', move)
  container.addEventListener('pointerleave', leave)
  return () => { container.removeEventListener('pointermove', move); container.removeEventListener('pointerleave', leave); leave() }
}

// ── progressButton ──

const CHECK = '<svg class="gl-pb-ck" viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg>'

/**
 * Botón con progreso: mientras `promise` está pendiente se llena de forma indeterminada (sin porcentajes inventados);
 * al resolver dibuja el check y muestra opts.doneText ("Listo"); al fallar vuelve a su estado original.
 * Tras opts.resetMs (1600; null = se queda) el botón recupera su contenido. Devuelve la promesa original (mismo valor o error).
 */
export function progressButton(btn, promise, opts = {}) {
  const { doneText = 'Listo', resetMs = 1600 } = opts
  if (!btn || btn.dataset.glPb === 'run') return promise
  const nodes = [...btn.childNodes]
  const fill = Object.assign(document.createElement('span'), { className: 'gl-pb-fill' })
  fill.setAttribute('aria-hidden', 'true')
  const lbl = Object.assign(document.createElement('span'), { className: 'gl-pb-lbl' })
  lbl.setAttribute('aria-live', 'polite')
  lbl.append(...nodes)
  btn.append(fill, lbl)
  const prevMin = btn.style.minWidth
  btn.style.minWidth = btn.offsetWidth + 'px' // el texto cambia: el ancho no
  btn.classList.add('gl-pb')
  btn.dataset.glPb = 'run'
  btn.setAttribute('aria-busy', 'true')
  const restore = () => {
    fill.remove(); lbl.replaceChildren(); btn.append(...nodes); lbl.remove()
    btn.classList.remove('gl-pb'); delete btn.dataset.glPb
    btn.removeAttribute('aria-busy'); btn.style.minWidth = prevMin
  }
  return promise.then(
    v => {
      btn.dataset.glPb = 'done'; btn.removeAttribute('aria-busy')
      lbl.innerHTML = CHECK
      lbl.append(Object.assign(document.createElement('span'), { textContent: doneText }))
      if (resetMs != null) setTimeout(restore, resetMs)
      return v
    },
    e => { restore(); throw e },
  )
}

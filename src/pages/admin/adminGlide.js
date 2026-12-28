// Ayudas de microinteracciones del panel: pastilla que se desliza y contadores que ruedan.
import { glidePill, rollNumber, reducedMotion } from '../../utils/motion.js'
import { formatMoney } from '../../utils/format.js'

const set = (g, v) => Object.entries(v).forEach(([k, x]) => g.style.setProperty(k, x))

/** Pestañas subrayadas: la línea (2px de brand al fondo del botón) se desliza al elegida. Los botones no pintan su propio subrayado. */
export function glideTabs(group) {
  if (!group) return
  set(group, { '--pill-bg': 'transparent', '--pill-radius': '0', '--pill-shadow': 'inset 0 -2px 0 var(--color-brand)' })
  glidePill(group, '[aria-selected="true"]')
}

/**
 * Segmentado de opción única (aria-pressed): pastilla blanca que se desliza. `look` = { radius, shadow }.
 * Si `from`/`to` (selectores de botón) vienen, el grupo es nuevo tras repintar: arranca en `from` y se desliza a `to`.
 */
export function glideSeg(group, look, from, to) {
  if (!group) return
  set(group, { '--pill-bg': look.bg || '#fff', '--pill-radius': look.radius, '--pill-shadow': look.shadow })
  const a = from && group.querySelector(from), b = to && group.querySelector(to)
  const swap = a && b && a !== b
  if (swap) { a.setAttribute('aria-pressed', 'true'); b.setAttribute('aria-pressed', 'false') }
  glidePill(group, '[aria-pressed="true"]')
  if (swap) { void group.offsetWidth; a.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-pressed', 'true') }
}

const FMT = { money: formatMoney, int: String, pct: v => v.toFixed(1) + '%' }

/** Hace rodar desde cero los [data-roll="número"][data-roll-fmt="money|int|pct"] de `root` (el texto ya viene formateado en el HTML). */
export function rollAll(root) {
  root?.querySelectorAll('[data-roll]').forEach(el => {
    const v = Number(el.dataset.roll), f = FMT[el.dataset.rollFmt] || String
    if (!Number.isFinite(v)) return
    if (!reducedMotion()) rollNumber(el, v, () => f(v).replace(/\d/g, '0'))
    requestAnimationFrame(() => requestAnimationFrame(() => el.isConnected && rollNumber(el, v, f)))
  })
}

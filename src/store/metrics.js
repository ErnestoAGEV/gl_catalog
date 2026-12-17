import { state, emit } from './state.js'
import { supabase } from '../core/supabase.js'
import { shouldCountView, funnelSessionId, resetFunnelMemory, shouldSendStep, forgetStep } from '../utils/metrics.js'

const isBot = () => typeof navigator !== 'undefined' &&
  Boolean(navigator.webdriver || /bot|crawl|spider|lighthouse/i.test(navigator.userAgent))

// Respaldo en memoria: si sessionStorage falla, igual se cuenta una vez por carga
const viewedMem = new Set()

function viewedSet() {
  try { return new Set([...JSON.parse(sessionStorage.getItem('gl_viewed_session') || '[]'), ...viewedMem]) } catch { return new Set(viewedMem) }
}

export async function loadTopViewed() {
  try {
    const { data, error } = await supabase.rpc('top_viewed_products', { p_days: 30, p_limit: 24 })
    if (error) throw error
    state.topViewed = (data || []).map((r) => ({ product_id: r.product_id, views: Number(r.views) || 0 }))
    state.topViewedRev = (state.topViewedRev || 0) + 1
    emit()
  } catch (e) { console.warn('top_viewed_products', e) }
}

export function trackProductView(productId) {
  try {
    const seen = viewedSet()
    if (!supabase || !shouldCountView(productId, seen, state.isAdminAuthed, isBot())) return
    viewedMem.add(productId)
    try { sessionStorage.setItem('gl_viewed_session', JSON.stringify([...seen])) } catch { /* queda viewedMem */ }
    Promise.resolve(supabase.rpc('track_product_view', { p_product_id: productId }))
      .then((r) => r?.error && console.warn('track_product_view', r.error), (e) => console.warn('track_product_view', e))
  } catch (e) { console.warn('track_product_view', e) }
}

const sentSteps = new Map()

export function trackFunnelStep(step, opts = {}) {
  try {
    if (!supabase || state.isAdminAuthed || isBot()) return
    const sid = funnelSessionId(localStorage, Date.now())
    if (!shouldSendStep(sentSteps, sid, step, opts.delivery)) return
    const fail = (e) => { forgetStep(sentSteps, sid, step); console.warn('track_checkout_step', e) }
    Promise.resolve(supabase.rpc('track_checkout_step', { p_session: sid, p_step: step, p_delivery: opts.delivery || null }))
      .then((r) => r?.error && fail(r.error), fail)
  } catch (e) { console.warn('track_checkout_step', e) }
}

export function rotateFunnelSession() {
  resetFunnelMemory()
  try { localStorage.removeItem('gl_funnel_sid') } catch { /* sin storage */ }
}

// Solo admin: otro usuario recibe 42501. Nunca lanza: la seccion muestra su propio error.
export async function getFunnelReport(days) {
  try {
    const { data, error } = await supabase.rpc('checkout_funnel_report', { p_days: days })
    if (error) throw error
    const rows = (data || []).map((r) => ({ step: r.step, delivery: r.delivery, sessions: Number(r.sessions) || 0 }))
    return { rows, since: data?.[0]?.since || null, error: null }
  } catch (e) {
    console.warn('checkout_funnel_report', e)
    return { rows: [], since: null, error: e }
  }
}

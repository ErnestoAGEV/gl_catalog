import { createClient } from 'npm:@supabase/supabase-js@2'
import { isFreeShipping, buildPackage, pickTiers, localTiers } from '../_shared/shipping.js'
import { rateCarrier, lookupZip, buildLabelRequest, generateLabel, rejectLog, fetchBalance, trackShipment } from '../_shared/envia.js'
import { normStatus, trackColumns } from '../_shared/webhook.js'
import {
  labelConfig, orderRef, labelEligibility, validateAddress, receiverPhone, senderError,
  packageFor, defaultOption, checkRequote, runGenerate, quoteBodyOk,
} from '../_shared/label.js'

const ORIGINS = ['https://www.glboutique.com.mx', 'https://glboutique.com.mx', 'http://localhost:5173']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MODES = ['rates', 'generate', 'release', 'quote', 'balance', 'track']
const ORDER_COLS = 'id, status, delivery_method, shipping_carrier, shipping_tier, shipping_cost, subtotal, coupon_code, customer_name, customer_whatsapp, customer_email, address_parts, cart_items, label_status, label_tracking'
const LABEL_CLEARED = {
  label_status: null, label_locked_at: null, label_tracking: null, label_track_url: null, label_url: null,
  label_carrier: null, label_service: null, label_cost: null, label_created_at: null, label_sandbox: false,
  label_track_status: null, label_track_at: null, label_delivered_at: null,
}

const db = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'))

const corsFor = (req) => {
  const o = req.headers.get('origin')
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

const fmtMXN = (n) => Number(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2, maximumFractionDigits: 2 })
// supabase-js no lanza: convertir { error } en excepción para runGenerate.
const must = ({ data, error }) => { if (error) throw new Error(error.message); return data }
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

function validBody(b) {
  if (isObj(b) && b.mode === 'quote') return quoteBodyOk(b)
  if (isObj(b) && b.mode === 'balance') return true
  if (!isObj(b) || !MODES.includes(b.mode) || typeof b.orderId !== 'string' || !UUID.test(b.orderId)) return false
  if (b.kind !== undefined && b.kind !== 'envelope' && b.kind !== 'box') return false
  if (b.address != null && !isObj(b.address)) return false
  if (b.confirmGenerated !== undefined && typeof b.confirmGenerated !== 'boolean') return false
  if (b.mode === 'generate') {
    // La paquetería se valida contra settings.carriers al cargar los ajustes.
    if (typeof b.carrier !== 'string' || typeof b.serviceCode !== 'string' || !/^[\w.-]{1,60}$/.test(b.serviceCode)) return false
    if (typeof b.expectedCost !== 'number' || !Number.isFinite(b.expectedCost) || b.expectedCost < 0) return false
  }
  return true
}

const toOption = (r) => ({ carrier: r.carrier, service: r.service, serviceCode: r.serviceCode, cost: r.price, days: r.days })

// Liberar una guía ya generada (pagada) solo con confirmación explícita.
async function release(orderId, confirmGenerated) {
  const stale = new Date(Date.now() - 120_000).toISOString()
  const generated = confirmGenerated === true ? 'label_status.eq.generated,' : ''
  const rows = must(await db.from('orders').update(LABEL_CLEARED)
    .eq('id', orderId)
    .or(`label_status.eq.review,${generated}and(label_status.eq.generating,label_locked_at.lt.${stale})`)
    .select('id'))
  return rows.length ? { ok: true } : { error: 'No hay nada que liberar en este pedido.' }
}

// Saldo de la cuenta de Envia (misma cuenta/llave LABEL que las guías).
async function balance() {
  const cfg = labelConfig(Deno.env.toObject())
  if (cfg.error) return cfg
  const b = await fetchBalance({ sandbox: cfg.sandbox, apiKey: cfg.apiKey })
  if (b?.denied) return { error: 'Envia no dejó leer el saldo con esta llave.' }
  return b ?? { error: 'No se pudo leer el saldo de Envia.' }
}

// Respaldo manual del webhook: consulta el estado a Envia y lo guarda (misma regla que el webhook).
async function track(orderId) {
  const cfg = labelConfig(Deno.env.toObject())
  if (cfg.error) return cfg
  const order = must(await db.from('orders').select('id, label_status, label_tracking, label_sandbox').eq('id', orderId).maybeSingle())
  if (!order) return { error: 'No encontramos el pedido.' }
  if (order.label_status !== 'generated' || !order.label_tracking || order.label_sandbox) return { error: 'Este pedido no tiene una guía real para rastrear.' }
  const status = normStatus(await trackShipment({ baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, tracking: order.label_tracking }))
  if (!status) return { error: 'No se pudo consultar el rastreo.' }
  must(await db.from('orders').update(trackColumns(status, new Date().toISOString()))
    .eq('id', order.id).eq('label_tracking', order.label_tracking).is('label_delivered_at', null))
  return { ok: true }
}

// Flujo común de rates/generate. Regresa { error, ... } o el contexto para seguir.
async function prepare(body) {
  const cfg = labelConfig(Deno.env.toObject())
  if (cfg.error) return { out: cfg }

  const order = must(await db.from('orders').select(ORDER_COLS).eq('id', body.orderId).maybeSingle())
  if (!order) return { out: { error: 'No encontramos el pedido.' } }
  const ineligible = labelEligibility(order)
  if (ineligible) return { out: { error: ineligible } }

  const [settings, ws] = await Promise.all([
    db.from('shipping_settings').select('*').eq('id', 1).single().then(must),
    db.from('shipping_category_weights').select('category, grams, needs_box').then(must),
  ])
  if (body.mode === 'generate' && !settings.carriers?.includes(body.carrier)) return { bad: true }
  const weights = Object.fromEntries(ws.map((w) => [w.category, w]))

  const sender = senderError(settings.origin)
  if (sender) return { out: { error: sender } }
  const v = validateAddress(body.address ?? order.address_parts)
  if (!v.ok) return { out: { error: v.error, addressError: true } }
  const phone = cfg.sandbox ? settings.origin.phone : receiverPhone(order.customer_whatsapp)
  if (!phone) return { out: { error: 'El WhatsApp del cliente no es un número de México de 10 dígitos. Genera esta guía en el panel de Envia.' } }
  const p = packageFor(Array.isArray(order.cart_items) ? order.cart_items : [], weights, settings, body.kind)
  if (p.error) return { out: { error: p.error } }

  const a = v.address
  const destination = {
    name: String(order.customer_name ?? '').slice(0, 60), phone,
    ...(!cfg.sandbox && order.customer_email ? { email: order.customer_email } : {}),
    street: a.street, number: a.numExt + (a.numInt ? ' Int. ' + a.numInt : ''), district: a.neighborhood,
    city: a.city, state: a.state, postalCode: a.zip, reference: a.references,
  }
  return { cfg, order, settings, address: a, destination, pkg: p.pkg, ref: orderRef(order.id) }
}

async function rates(ctx) {
  const { cfg, order, settings, destination, pkg, ref } = ctx
  // Cada llamada es de una paquetería: se marca con el slug de settings, no con lo que regrese Envia.
  const results = await Promise.allSettled(settings.carriers.map(async (carrier) =>
    (await rateCarrier({ baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, carrier, origin: settings.origin, destination, pkg })).map((r) => ({ ...toOption(r), carrier }))))
  results.forEach((r, i) => r.status === 'rejected' && console.error('shipping-label', ref, settings.carriers[i], r.reason?.message))
  const options = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).sort((x, y) => x.cost - y.cost)
  if (!options.length) return { error: 'Envia no regresó opciones para este paquete. Intenta de nuevo o usa el panel de Envia.' }

  let coupon = null
  if (order.coupon_code) coupon = must(await db.from('coupons').select('free_shipping').eq('code', order.coupon_code).maybeSingle())
  return {
    options,
    defaultIndex: defaultOption(options, { carrier: order.shipping_carrier, tier: order.shipping_tier }),
    package: { kind: pkg.kind, grams: pkg.grams },
    paid: order.shipping_cost == null ? null : Number(order.shipping_cost),
    free: isFreeShipping(Number(order.subtotal), { freeShipping: coupon?.free_shipping }, Number(settings.free_shipping_min)),
    sandbox: cfg.sandbox,
    address: ctx.address,
  }
}

// Cotizador por CP (solo admin): precio al cliente con las reglas del checkout + costo real de Envia. Sin escrituras en BD ni CP en logs.
async function quickQuote({ zip, items, kind }) {
  const [settings, ws] = await Promise.all([
    db.from('shipping_settings').select('*').eq('id', 1).single().then(must),
    db.from('shipping_category_weights').select('category, grams, needs_box').then(must),
  ])
  const weights = Object.fromEntries(ws.map((w) => [w.category, w]))
  const freeShippingMin = Number(settings.free_shipping_min)
  const local = localTiers(settings, zip)
  if (local) {
    const geo = await lookupZip(zip) // solo informativo: si falla, sigue sin ciudad
    return { place: geo.place ?? null, local: true, standard: local.standard, express: null, options: [], freeShippingMin }
  }
  const geo = await lookupZip(zip)
  if (!geo.ok) return { error: geo.notFound ? 'No encontramos ese código postal.' : 'No se pudo consultar el código postal. Intenta de nuevo.' }
  const lines = items.map((i) => ({ type: i.category ?? undefined, qty: i.qty }))
  let pkg
  if (kind) { // empaque elegido: packageFor da los errores de "no cabe en sobre" / "demasiado pesado"
    const p = packageFor(lines, weights, settings, kind)
    if (p.error) return { error: p.error.replace('Genera esta guía en el panel de Envia.', 'Cotiza en el panel de Envia.') }
    pkg = p.pkg
  } else {
    pkg = buildPackage(lines, weights, settings)
    if (!pkg) return { error: 'Son demasiadas prendas para una caja. Cotiza en el panel de Envia.' }
    if (!Number.isFinite(pkg.grams)) return { error: 'No se pudo calcular el peso. Revisa el peso por defecto en esta página.' }
  }
  // Llaves de cotizar (producción), nunca las ENVIA_LABEL_* (sandbox: precios no reales).
  const baseUrl = Deno.env.get('ENVIA_BASE_URL'), apiKey = Deno.env.get('ENVIA_API_KEY')
  if (!baseUrl || !apiKey) return { error: 'El cotizador no está configurado.' }
  const destination = { name: 'Cliente', phone: '0000000000', street: 'Conocida', city: geo.place.city, state: geo.place.state, postalCode: zip }
  const results = await Promise.allSettled(settings.carriers.map(async (carrier) =>
    (await rateCarrier({ baseUrl, apiKey, carrier, origin: settings.origin, destination, pkg })).map((r) => ({ ...toOption(r), carrier }))))
  results.forEach((r, i) => r.status === 'rejected' && console.error('shipping-label quote', settings.carriers[i], r.reason?.message))
  const rates = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
  const tiers = pickTiers(rates.map((r) => ({ ...r, price: r.cost })))
  if (!tiers) return { error: 'Envia no regresó opciones para ese código postal.' }
  const pick = (t) => t && { carrier: t.carrier, service: t.service, price: t.price, days: t.days }
  return {
    place: geo.place, local: false, package: { kind: pkg.kind, grams: pkg.grams },
    standard: pick(tiers.standard), express: pick(tiers.express),
    options: rates.map(({ carrier, service, cost, days }) => ({ carrier, service, cost, days })).sort((x, y) => x.cost - y.cost),
    freeShippingMin,
  }
}

async function generate(ctx, body) {
  const { cfg, order, settings, address, destination, pkg, ref } = ctx
  const { carrier } = body
  let options
  try {
    options = (await rateCarrier({ baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, carrier, origin: settings.origin, destination, pkg })).map((r) => ({ ...toOption(r), carrier }))
  } catch (e) {
    console.error('shipping-label', ref, carrier, e?.message)
    return { error: 'No se pudo recotizar con Envia. Intenta de nuevo.' }
  }
  const rq = checkRequote(options, body, fmtMXN)
  if (rq.error) return rq
  const { option } = rq
  const id = order.id
  const orders = () => db.from('orders')
  const lockedAt = new Date().toISOString()
  const markReview = async (t) => { must(await orders().update({ label_status: 'review', label_tracking: t }).eq('id', id)) }

  const r = await runGenerate({
    ref,
    lock: async () => must(await orders().update({ label_status: 'generating', label_locked_at: lockedAt })
      .eq('id', id).is('label_status', null).is('label_tracking', null).or('status.is.null,status.neq.cancelado').select('id')).length === 1,
    build: () => buildLabelRequest({ origin: settings.origin, destination, pkg, carrier, serviceCode: option.serviceCode, printSize: settings.label_print_size, orderRef: ref }),
    send: async (req) => {
      const res = await generateLabel({ baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, body: req })
      if (res.kind !== 'ok' && res.status !== undefined) console.error('shipping-label', ref, carrier, res.kind, rejectLog(res.status, res.json))
      return res
    },
    save: async (label) => {
      const rows = must(await orders().update({
        label_status: 'generated', label_tracking: label.trackingNumber, label_track_url: label.trackUrl, label_url: label.labelUrl,
        label_carrier: carrier, label_service: option.service, label_cost: label.cost ?? option.cost,
        label_created_at: new Date().toISOString(), label_sandbox: cfg.sandbox, address_parts: address,
      }).eq('id', id).eq('label_status', 'generating').eq('label_locked_at', lockedAt).select('id'))
      if (rows.length !== 1) throw new Error('save: 0 filas')
    },
    unlock: async () => { must(await orders().update({ label_status: null, label_locked_at: null }).eq('id', id).eq('label_status', 'generating').eq('label_locked_at', lockedAt)) },
    markReview,
  })
  if (!r.label) return r
  const l = r.label
  // Guía comprada pero no guardada: dejar el rastreo en revisión para que liberar sea deliberado.
  if (!r.saved) await markReview(l.trackingNumber).catch((e) => console.error('shipping-label', ref, 'markReview falló:', e?.message))
  return {
    label: { tracking: l.trackingNumber, trackUrl: l.trackUrl, url: l.labelUrl, carrier, service: option.service, cost: l.cost ?? option.cost, sandbox: cfg.sandbox },
    saved: r.saved,
  }
}

Deno.serve(async (req) => {
  const cors = corsFor(req)
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'method' }, 405)

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '')
  const { data: auth, error: authErr } = token ? await db.auth.getUser(token) : { data: null, error: true }
  if (authErr || !auth?.user) return json({ error: 'auth' }, 401)
  // is_admin() con el token del usuario: sigue la misma regla que la base (hoy membresía; en la Fase D, también aal2).
  const asUser = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: isAdmin, error: adminErr } = await asUser.rpc('is_admin')
  if (adminErr || isAdmin !== true) return json({ error: 'forbidden' }, 403)

  let body
  try { body = await req.json() } catch { return json({ error: 'body' }, 400) }
  if (!validBody(body)) return json({ error: 'body' }, 400)

  try {
    if (body.mode === 'quote') return json(await quickQuote(body))
    if (body.mode === 'balance') return json(await balance())
    if (body.mode === 'track') return json(await track(body.orderId))
    if (body.mode === 'release') return json(await release(body.orderId, body.confirmGenerated))
    const ctx = await prepare(body)
    if (ctx.bad) return json({ error: 'body' }, 400)
    if (ctx.out) return json(ctx.out)
    return json(body.mode === 'rates' ? await rates(ctx) : await generate(ctx, body))
  } catch (e) {
    console.error('shipping-label', body.orderId ? orderRef(body.orderId) : '-', body.mode, e?.message)
    return json({ error: 'Algo falló. Intenta de nuevo.' })
  }
})

import { createClient } from 'npm:@supabase/supabase-js@2'
import { DENIED, pickOrder, validToken, turnstileOk, rpcError } from '../_shared/order.js'

const ORIGINS = ['https://www.glboutique.com.mx', 'https://glboutique.com.mx', 'http://localhost:5173']

const corsFor = (req) => {
  const o = req.headers.get('origin')
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

Deno.serve(async (req) => {
  const cors = corsFor(req)
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: { message: 'method' } }, 405)

  let body
  try { body = await req.json() } catch { return json({ error: { message: 'json' } }, 400) }
  const { token } = body ?? {}
  if (!validToken(token)) return json({ error: { message: DENIED } }, 403)
  const order = pickOrder(body.order)
  if (!order) return json({ error: { message: 'body' } }, 400)

  // Sin secreto nunca se deja pasar un pedido sin verificar.
  const secret = Deno.env.get('TURNSTILE_SECRET')
  if (!secret) return json({ error: { message: 'No pudimos procesar tu pedido. Intenta de nuevo más tarde.' } }, 500)

  // Misma cabecera verificada que shipping-quote.
  const ip = req.headers.get('cf-connecting-ip') ?? ''
  let verdict
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) }),
      signal: AbortSignal.timeout(5000),
    })
    verdict = await r.json()
  } catch {
    return json({ error: { message: 'No pudimos verificar que eres una persona. Intenta de nuevo en un momento.' } }, 500)
  }
  if (!turnstileOk(verdict)) return json({ error: { message: DENIED } }, 403)

  // place_order cuenta la IP del cliente (request_ip acepta x-gl-client-ip solo con service role).
  const db = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), {
    global: { headers: { 'x-gl-client-ip': ip || 'unknown' } },
  })
  const { error } = await db.rpc('place_order', order)
  if (error) return json(rpcError(error), 400)
  return json({ ok: true })
})

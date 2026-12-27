import { createClient } from 'npm:@supabase/supabase-js@2'
import { verifySignature, parseTrackingEvent, trackColumns, MAX_BODY } from '../_shared/webhook.js'

const db = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'))

// Sin CORS ni OPTIONS: lo llama el servidor de Envia, no un navegador. La autenticidad es la firma (verify_jwt: false).
const reply = (status) => new Response('{}', { status, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405)
  const secret = Deno.env.get('ENVIA_WEBHOOK_SECRET')
  if (!secret) return reply(503)
  if (Number(req.headers.get('content-length')) > MAX_BODY) return reply(413)
  const id = req.headers.get('x-webhook-id') ?? ''
  const ts = req.headers.get('x-webhook-timestamp') ?? ''
  const event = req.headers.get('x-webhook-event') ?? ''
  const sig = req.headers.get('x-webhook-signature') ?? ''
  // Rechazo barato antes de leer el cuerpo: formatos estrictos (verifySignature los vuelve a revisar)
  if (id.length < 1 || id.length > 100 || !/^\d{13}$/.test(ts) || !/^v1=[0-9a-f]{64}$/i.test(sig) || event.length < 1 || event.length > 100) return reply(401)
  const raw = await req.text()
  if (new TextEncoder().encode(raw).length > MAX_BODY) return reply(413)
  if (!(await verifySignature(secret, ts, event, raw, sig, Date.now()))) return reply(401)

  let json
  try { json = JSON.parse(raw) } catch { console.error('envia-webhook: cuerpo no JSON'); return reply(200) }
  const ev = parseTrackingEvent(json)
  if (!ev) {
    // Solo nombres de llaves (nunca valores) para ajustar el parser si Envia cambia el formato.
    console.error('envia-webhook: sin rastreo/estado. keys:', Object.keys(json ?? {}), 'data:', Object.keys(json?.data ?? {}))
    return reply(200)
  }
  // Idempotente: un estado no pisa un pedido ya entregado. El estado de pago (orders.status) no se toca.
  const { error } = await db.from('orders').update(trackColumns(ev.status, new Date().toISOString()))
    .eq('label_tracking', ev.tracking).eq('label_status', 'generated').eq('label_sandbox', false).is('label_delivered_at', null)
  if (error) { console.error('envia-webhook: update falló:', error.message); return reply(500) } // Envia reintenta
  console.log('envia-webhook: ok …' + ev.tracking.slice(-4), ev.status)
  return reply(200)
})

// Filas del embudo de bolsas abandonadas a partir de checkout_funnel_report.
// sessions puede llegar como string (bigint): se pasa a Number.
export function funnelRows(raw) {
  const sum = (step, delivery) => (raw || [])
    .filter((r) => r.step === step && (!delivery || r.delivery === delivery))
    .reduce((a, r) => a + (Number(r.sessions) || 0), 0)
  const cart = sum('cart_view')
  const step3Base = sum('checkout_step2', 'envio')
  const defs = [
    ['Con bolsa', cart],
    ['Empezaron checkout', sum('checkout_step1')],
    ['Llegaron a cómo recibir', sum('checkout_step2')],
    ['Llegaron a dirección (envío)', sum('checkout_step3')],
    ['Enviaron pedido', sum('order_sent')],
  ]
  const rows = defs.map(([label, sessions]) => ({ label, sessions, pctOfCart: cart ? Math.min(100, Math.round((sessions / cart) * 100)) : 0 }))
  return { rows, step3Base, abandoned: Math.max(0, cart - rows[4].sessions) }
}

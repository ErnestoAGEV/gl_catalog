import { TURNSTILE_SITE_KEY } from './config.js'

let loading
// El script de Cloudflare se carga solo cuando se monta el checkout.
const load = () => loading ??= new Promise((resolve, reject) => {
  if (window.turnstile) return resolve(window.turnstile)
  const s = document.createElement('script')
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
  s.async = true
  s.onload = () => { if (window.turnstile) return resolve(window.turnstile); loading = null; reject(new Error('turnstile')) }
  s.onerror = () => { loading = null; reject(new Error('turnstile')) }
  document.head.append(s)
})

export function mountTurnstile(el) {
  let token = ''
  let id
  let failed = false
  load().then((t) => {
    id = t.render(el, {
      sitekey: TURNSTILE_SITE_KEY,
      callback: (v) => { token = v },
      'expired-callback': () => { token = '' },
      'error-callback': () => { token = '' },
    })
  }).catch(() => { failed = true })
  return {
    token: () => token,
    failed: () => failed,
    reset() { token = ''; if (id !== undefined) window.turnstile.reset(id) },
    remove() { if (id !== undefined) window.turnstile.remove(id); id = undefined },
  }
}

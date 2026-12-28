export function showToast(message, type = 'success', duration = null) {
  let container = document.getElementById('toast-container')
  
  // Ensure container exists
  if (!container) {
    container = document.createElement('div')
    container.id = 'toast-container'
    // Keep toast above modal overlays using shared layer scale.
    container.className = 'fixed bottom-28 md:bottom-10 left-1/2 -translate-x-1/2 layer-toast flex flex-col gap-2 pointer-events-none'
    container.setAttribute('role', 'status')
    container.setAttribute('aria-live', 'polite')
    document.body.appendChild(container)
  }

  const toast = document.createElement('div')
  // Los errores interrumpen al lector de pantalla; el resto espera su turno
  if (type === 'error') toast.setAttribute('role', 'alert')
  const isDark = document.documentElement.classList.contains('dark')
  
  // Base classes
  const baseClasses = 'pointer-events-auto flex items-center gap-2 px-5 py-3 rounded-full shadow-xl shadow-black/20 text-sm font-medium gl-toast'
  
  // Color classes
  const colors = type === 'error' 
    ? (isDark ? 'bg-red-900/90 text-red-100 border border-red-800' : 'bg-red-500 text-white')
    : (isDark ? 'bg-gray-800/95 text-white border border-gray-700' : 'bg-gray-900/95 text-white')

  toast.className = `${baseClasses} ${colors}`
  
  // Icon
  const icon = type === 'error'
    ? `<svg class="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`
    : `<svg class="w-4 h-4 flex-shrink-0 text-brand-light" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>`

  const retryBtn = type === 'error'
    ? `<button type="button" data-reload class="ml-2 text-xs underline underline-offset-2 opacity-80 hover:opacity-100 flex-shrink-0">Recargar</button>`
    : ''

  toast.innerHTML = `${icon}<span class="flex-1"></span>${retryBtn}`
  toast.querySelector('span.flex-1').textContent = message // texto plano: el mensaje puede traer nombres del cliente

  container.appendChild(toast)

  // Cae desde arriba con rebote (.gl-toast/.in en style.css); forzar el layout evita que el navegador se salte el estado inicial
  void toast.offsetWidth
  toast.classList.add('in')

  // Sale hacia arriba; se puede quitar tocándola (menos el botón de recargar)
  let timer
  const dismiss = () => {
    if (toast.dataset.out) return
    toast.dataset.out = '1'
    clearTimeout(timer)
    toast.classList.remove('in')
    toast.classList.add('out')
    setTimeout(() => toast.remove(), 250)
  }
  toast.addEventListener('click', e => { if (!e.target.closest('[data-reload]') && !String(getSelection?.() || '')) dismiss() }) // no cerrar al seleccionar texto para copiarlo

  // Remove after delay (errors stay longer)
  const delay = duration ?? (type === 'error' ? 6000 : 2500)
  timer = setTimeout(dismiss, delay)
}

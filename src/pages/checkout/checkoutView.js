import { formatMoney } from '../../utils/format.js'
import { BRAND } from '../../utils/config.js'
import { getState, getProductById } from '../../store/index.js'
import { isPerfumeCategory } from '../admin/adminProductsData.js'
import { escapeHtml } from '../../utils/sanitize.js'
export { shippingBlockHTML, carrierName, TIER_NAMES } from './shippingBlock.js'
import { MX_STATES } from '../../../supabase/functions/_shared/shipping.js'

const waIcon = `<svg class="w-6 h-6" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>`

const waIconSmall = `<svg class="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M17.5 14.4c-.3-.1-1.8-.9-2-1-.3-.1-.5-.1-.7.2s-.8 1-.9 1.2-.3.2-.6.1-1.3-.5-2.4-1.5c-.9-.8-1.5-1.8-1.6-2-.2-.3 0-.5.1-.6l.5-.5c.1-.2.2-.3.3-.5s0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4s-1 1-1 2.5 1.1 2.9 1.2 3.1c.2.2 2.1 3.2 5.1 4.5.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.8-.7 2-1.4s.2-1.3.2-1.4-.3-.2-.6-.4M12 21.8a9.9 9.9 0 01-5-1.4l-.4-.2-3.7 1 1-3.7-.2-.4a9.9 9.9 0 01-1.5-5.3c0-5.5 4.4-9.9 9.9-9.9 2.6 0 5.1 1 7 2.9a9.8 9.8 0 012.9 7c0 5.5-4.4 9.9-9.9 9.9m8.4-18.3A11.8 11.8 0 0012 0C5.5 0 .2 5.3.2 11.9c0 2.1.5 4.1 1.6 6L0 24l6.3-1.7a11.9 11.9 0 005.7 1.5c6.6 0 11.9-5.3 11.9-11.9a11.8 11.8 0 00-3.5-8.4z"/></svg>`

// Cada campo con su label asociado y un hueco para su error (aria-describedby)
function fieldHTML({ name, label, span = '', placeholder = '', autocomplete = '', attrs = '', textarea = false }) {
  const id = `co-${name}`
  const common = `id="${id}" name="${name}" placeholder="${placeholder}" ${autocomplete ? `autocomplete="${autocomplete}"` : ''} ${attrs} class="placeholder:!text-ink/40"`
  return `
                <div class="field ${span}">
                  <label for="${id}" class="!text-[11px]">${label}</label>
                  ${textarea ? `<textarea ${common} rows="2"></textarea>` : `<input ${common}/>`}
                  <p id="${id}-error" class="mt-1.5 text-[12px] text-red-600 empty:hidden"></p>
                </div>`
}

const checkIcon = `<svg class="w-3 h-3 hidden group-aria-checked:block" fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>`

function cartItemsHTML() {
  const state = getState()
  if (!state.cart || !state.cart.length) return ''
  return state.cart.map(item => {
    const p = getProductById(item.productId)
    if (!p) return ''
    const qty = Number(item.qty) || 1
    const isPerfume = isPerfumeCategory(p.type)
    const imgClass = isPerfume ? 'w-full h-full object-contain p-2 bg-white' : 'w-full h-full object-cover'
    const safeName = escapeHtml(p.name)
    const safeImg = escapeHtml(p.images?.[0] || '')
    const safeSize = escapeHtml(item.size || '')
    const safeColor = escapeHtml(item.color || '')
    const sizeLabel = isPerfume || /\d+\s*ml$/i.test(item.size || '') ? 'Presentaci&oacute;n' : 'Talla'
    return `
      <li class="flex gap-4">
        <div class="relative w-16 h-20 flex-shrink-0 rounded bg-fog overflow-visible">
          <img src="${safeImg}" alt="${safeName}" loading="lazy" class="${imgClass} rounded"/>
          ${qty > 1 ? `<span class="absolute -top-1.5 -right-1.5 z-10 min-w-[20px] h-[20px] px-1 rounded-full bg-ink text-paper font-mono text-[11px] font-bold flex items-center justify-center">${qty}</span>` : ''}
        </div>
        <div class="flex-1 min-w-0">
          <div class="font-display font-bold text-[15px] leading-tight tracking-[-0.02em]">${safeName}</div>
          <div class="font-mono text-[11px] text-ink/55 mt-1">${safeSize ? `${sizeLabel} ${safeSize}` : ''}${safeSize && safeColor ? ' · ' : ''}${safeColor}</div>
        </div>
        <div class="text-right">
          <div class="font-mono text-[13px] font-semibold">${formatMoney(p.price * qty)}</div>
        </div>
      </li>`
  }).filter(Boolean).join('')
}

export function checkoutHTML({ subtotal, discount, total, freeShipping, itemCount, coupon, upsellProducts = [] }) {
  return `
  <div class="w-full">

    <!-- Hero Strip -->
    <section class="pt-6 lg:pt-8 pb-6 lg:pb-6 border-b border-ink/10">
      <div class="max-w-[1440px] mx-auto px-6 lg:px-10">
        <div class="flex items-center gap-3 mb-4 md:min-h-11 lg:mb-2 reveal in">
          <button type="button" id="co-back" data-co-back class="hidden md:hidden items-center min-h-11 gap-2 font-mono text-[11px] tracking-[0.28em] uppercase text-ink/55 hover:text-ink transition-colors">
            <svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="1.6" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"/></svg>
            Atr&aacute;s
          </button>
          <a id="co-bag-link" href="/cart" class="inline-flex items-center min-h-11 gap-2 font-mono text-[11px] tracking-[0.28em] uppercase text-ink/55 hover:text-ink transition-colors">
            <svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="1.6" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"/></svg>
            Volver a la bolsa
          </a>
        </div>
        <div class="max-md:hidden grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-end">
          <div class="lg:col-span-9">
            <h1 class="font-display font-extrabold text-[52px] leading-[0.95] tracking-[-0.04em]">
              Completa tu<br/><span class="text-brand">pedido</span>.
            </h1>
          </div>
          <div class="lg:col-span-3 lg:text-right">
            <p class="text-[15px] text-ink/70 max-w-[340px] lg:ml-auto leading-relaxed">
              Sin pago en l&iacute;nea: confirmamos por WhatsApp.
            </p>
          </div>
        </div>
        <!-- Barra de pasos (en celular reemplaza al titulo gigante) -->
        <div id="co-progress" class="md:mt-5 md:max-w-xl" aria-live="polite">
          <div id="co-segs" class="flex gap-1.5"></div>
          <div id="co-step-label" class="mt-2 font-mono text-[11px] tracking-[0.2em] uppercase text-ink/60"></div>
        </div>
      </div>
    </section>

    <!-- Main 2-column -->
    <section class="py-6 lg:py-10">
      <div class="max-w-[1440px] mx-auto px-6 lg:px-10">
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">

          <!-- LEFT: Form -->
          <form id="checkout-form" class="lg:col-span-7 space-y-14" novalidate>

            <!-- Hidden selects for validator compatibility -->
            <select name="paymentMethod" class="hidden">
              <option value="">Seleccionar...</option>
              <option value="Transferencia" selected>Transferencia</option>
              <option value="Pago al recoger">Pago al recoger</option>
            </select>
            <select name="deliveryMethod" class="hidden">
              <option value="">Seleccionar...</option>
              <option value="Recoger en tienda">Recoger en tienda</option>
              <option value="Envío a domicilio" selected>Env&iacute;o a domicilio</option>
            </select>

            <!-- STEP 1: Contacto -->
            <section class="reveal in" data-step="1">
              <div class="flex items-center gap-5 mb-7">
                <div class="step-num">01<span class="text-brand">.</span></div>
                <div>
                  <h2 tabindex="-1" class="font-display font-extrabold text-[28px] leading-none tracking-[-0.03em] outline-none">Contacto</h2>
                  <p class="font-mono text-[11px] tracking-[0.28em] uppercase text-ink/55 mt-1.5">&iquest;C&oacute;mo te contactamos?</p>
                </div>
                <span class="max-md:hidden ml-auto font-mono text-[11px] tracking-[0.24em] uppercase text-brand">En curso &rarr;</span>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-x-6">
                ${fieldHTML({ name: 'name', label: 'Nombre completo', placeholder: 'Ej. Eduardo N&uacute;&ntilde;ez', autocomplete: 'name', attrs: 'required aria-required="true"' })}
                ${fieldHTML({ name: 'whatsapp', label: 'WhatsApp (con lada si no es de M&eacute;xico)', placeholder: 'Ej. 312 123 4567', autocomplete: 'tel', attrs: 'type="tel" inputmode="tel" required aria-required="true"' })}
              </div>
            </section>

            <!-- STEP 2: Pago & entrega -->
            <section class="reveal hidden" data-step="2">
              <div class="flex items-center gap-5 mb-7">
                <div class="step-num">02<span class="text-brand">.</span></div>
                <div>
                  <h2 tabindex="-1" class="font-display font-extrabold text-[28px] leading-none tracking-[-0.03em] outline-none">Pago &amp; entrega</h2>
                  <p class="font-mono text-[11px] tracking-[0.28em] uppercase text-ink/55 mt-1.5">Sin pago en l&iacute;nea &mdash; confirmamos por WhatsApp</p>
                </div>
              </div>

              <div id="pay-label" class="font-mono text-[11px] tracking-[0.24em] uppercase text-ink/55 mb-3">&iquest;C&oacute;mo pagas?</div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mb-8" id="pay-group" role="radiogroup" aria-labelledby="pay-label">
                <button type="button" class="choice group active" data-val="transferencia" role="radio" aria-checked="true" tabindex="0">
                  <span class="dot after:!hidden">${checkIcon}</span>
                  <div class="flex-1">
                    <div class="font-display font-bold text-[18px] leading-none tracking-[-0.02em]">Transferencia</div>
                    <div class="meta mt-2 font-mono text-[11px] text-ink/55">SPEI &middot; BBVA &middot; Te compartimos los datos por WhatsApp</div>
                  </div>
                </button>
                <button type="button" class="choice group" data-val="recoger" role="radio" aria-checked="false" tabindex="-1">
                  <span class="dot after:!hidden">${checkIcon}</span>
                  <div class="flex-1">
                    <div class="font-display font-bold text-[18px] leading-none tracking-[-0.02em]">Pago al recoger</div>
                    <div class="meta mt-2 font-mono text-[11px] text-ink/55">Efectivo &middot; TPV en tienda</div>
                  </div>
                </button>
              </div>

              <div id="dlv-label" class="font-mono text-[11px] tracking-[0.24em] uppercase text-ink/55 mb-3">&iquest;C&oacute;mo lo recibes?</div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3" id="dlv-group" role="radiogroup" aria-labelledby="dlv-label">
                <button type="button" class="choice group active" data-val="envio" role="radio" aria-checked="true" tabindex="0">
                  <span class="dot after:!hidden">${checkIcon}</span>
                  <div class="flex-1">
                    <div class="font-display font-bold text-[18px] leading-none tracking-[-0.02em]">Env&iacute;o a domicilio</div>
                    <div class="meta mt-2 font-mono text-[11px] text-ink/55">2 a 6 d&iacute;as h&aacute;biles &middot; todo M&eacute;xico</div>
                  </div>
                  <div class="max-md:hidden font-mono text-[11px] tracking-wider uppercase text-right">${freeShipping ? 'Gratis' : `Gratis desde ${formatMoney(BRAND.freeShippingMin)}`}</div>
                  <div class="md:hidden max-w-[7rem] font-mono text-[11px] tracking-wider uppercase text-right">${freeShipping ? 'Gratis' : 'Precio seg&uacute;n tu c&oacute;digo postal'}</div>
                </button>
                <button type="button" class="choice group" data-val="tienda" role="radio" aria-checked="false" tabindex="-1">
                  <span class="dot after:!hidden">${checkIcon}</span>
                  <div class="flex-1">
                    <div class="font-display font-bold text-[18px] leading-none tracking-[-0.02em]">Recoger en tienda</div>
                    <div class="meta mt-2 font-mono text-[11px] text-ink/55">Centro &middot; Villa de &Aacute;lvarez</div>
                  </div>
                  <div class="max-md:hidden font-mono text-[11px] tracking-wider uppercase">Hoy</div>
                  <div class="md:hidden font-mono text-[11px] tracking-wider uppercase">Gratis</div>
                </button>
              </div>
            </section>

            <!-- STEP 3: Dirección -->
            <section id="address-wrap" class="reveal hidden" data-step="3">
              <div class="flex items-center gap-5 mb-7">
                <div class="step-num">03<span class="text-brand">.</span></div>
                <div>
                  <h2 tabindex="-1" class="font-display font-extrabold text-[28px] leading-none tracking-[-0.03em] outline-none">Direcci&oacute;n</h2>
                  <p class="font-mono text-[11px] tracking-[0.28em] uppercase text-ink/55 mt-1.5">&iquest;D&oacute;nde lo dejamos?</p>
                </div>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-12 gap-x-6">
                ${fieldHTML({ name: 'email', label: 'Correo (para el aviso de env&iacute;o)', span: 'md:col-span-12', placeholder: 'Ej. tucorreo@gmail.com', autocomplete: 'email', attrs: 'type="email" inputmode="email"' })}
                ${fieldHTML({ name: 'street', label: 'Calle', span: 'md:col-span-8', placeholder: 'Ej. Av. Constituci&oacute;n', autocomplete: 'address-line1' })}
                ${fieldHTML({ name: 'numExt', label: 'N&uacute;m. ext.', span: 'md:col-span-2', placeholder: 'Ej. 140' })}
                ${fieldHTML({ name: 'numInt', label: 'N&uacute;m. int.', span: 'md:col-span-2', placeholder: 'Opcional', autocomplete: 'address-line2' })}
                ${fieldHTML({ name: 'neighborhood', label: 'Colonia', span: 'md:col-span-6', placeholder: 'Ej. Centro', autocomplete: 'address-level3' })}
                ${fieldHTML({ name: 'city', label: 'Ciudad', span: 'md:col-span-3', placeholder: 'Ej. Guadalajara', autocomplete: 'address-level2' })}
                ${fieldHTML({ name: 'zipCode', label: 'C&oacute;digo postal', span: 'md:col-span-3', placeholder: 'Ej. 28000', autocomplete: 'postal-code', attrs: 'inputmode="numeric" maxlength="6"' })}
                <div class="field md:col-span-6">
                  <label for="co-state" class="!text-[11px]">Estado</label>
                  <select id="co-state" name="state" autocomplete="address-level1">
                    <option value="">Selecciona tu estado</option>
                    ${MX_STATES.map(s => `<option value="${s.code}">${s.name}</option>`).join('')}
                    <option value="otro">Otro / fuera de M&eacute;xico</option>
                  </select>
                  <p id="co-state-error" class="mt-1.5 text-[12px] text-red-600 empty:hidden"></p>
                </div>
                <div id="state-other-wrap" class="hidden md:col-span-6">
                  ${fieldHTML({ name: 'stateOther', label: 'Estado o regi&oacute;n', placeholder: 'Ej. California', autocomplete: 'off' })}
                </div>
                ${fieldHTML({ name: 'references', label: 'Referencias', span: 'md:col-span-6', placeholder: 'Ej. Casa azul, entre Hidalgo y Aldama', textarea: true })}
              </div>
              <!-- Opciones de envio: las pinta checkout.js segun la cotizacion -->
              <div id="ship-block" class="mt-2" aria-live="polite"></div>
            </section>

            <!-- Verificacion anti-bots (Turnstile) -->
            <div id="turnstile-box" data-collapse class="h-0 !mb-0 overflow-hidden"></div>

            <!-- Form error -->
            <div id="form-error" data-collapse role="alert" class="hidden h-0 !mb-0 overflow-hidden font-mono text-[12px] tracking-[0.12em] uppercase text-red-600"></div>

            <!-- Controles del paso: barra fija en celular, en linea al pie del formulario en escritorio -->
            <div id="co-bar" class="max-md:!mb-0 fixed inset-x-0 bottom-0 z-40 bg-paper border-t border-ink/10 pb-safe md:static md:z-auto md:bg-transparent md:border-0 md:pb-0">
              <div class="px-4 pt-2 pb-3 md:p-0">
                <p id="co-missing" class="mb-2 text-[12px] text-bad text-center md:text-left empty:hidden" aria-live="polite"></p>
                <div class="md:flex md:items-center md:gap-4">
                  <button type="button" data-co-back class="hidden max-md:!hidden items-center justify-center min-h-14 px-6 rounded-full border border-ink/20 font-mono text-[11px] tracking-[0.2em] uppercase text-ink/70 hover:text-ink hover:border-ink transition-colors">Atr&aacute;s</button>
                  <button id="co-next" type="button" class="flex items-center justify-center w-full h-12 md:h-14 md:flex-1 rounded-full bg-ink text-paper text-[15px] font-semibold hover:bg-brand transition-colors">Siguiente</button>
                  <button id="co-send" type="submit" class="hidden items-center justify-center gap-2 bg-[#25D366] text-paper w-full h-12 md:h-14 md:flex-1 rounded-full text-[15px] md:text-[16px] font-semibold hover:bg-[#1ebc59] transition-colors">
                    ${waIconSmall}
                    Enviar pedido por WhatsApp
                  </button>
                </div>
              </div>
            </div>

            <!-- Submit -->
            <section class="reveal hidden" data-final>
              <p class="mt-4 font-mono text-[11px] tracking-[0.2em] uppercase text-ink/60 text-center leading-relaxed">
                Sin pago en l&iacute;nea &middot; todo se confirma por WhatsApp &middot; consulta <a href="/cambios" class="underline underline-offset-2 hover:text-ink">cambios</a> y <a href="/envios" class="underline underline-offset-2 hover:text-ink">env&iacute;os</a>
              </p>
              <p class="mt-3 text-[13px] text-ink/60 text-center leading-relaxed">
                Al enviar tu pedido aceptas los <a href="/terminos" class="underline underline-offset-2 hover:text-ink">T&eacute;rminos</a> y el <a href="/privacidad" class="underline underline-offset-2 hover:text-ink">Aviso de privacidad</a>.
              </p>
            </section>

          </form>

          <!-- RIGHT: Order Summary -->
          <aside data-final-m class="lg:col-span-5 order-last md:order-first lg:order-none max-md:hidden lg:sticky lg:top-24 lg:self-start lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto hide-scrollbar">
            <details id="co-summary" class="group/sum" open>
              <summary class="lg:hidden flex items-center justify-between gap-3 bg-fog rounded-lg px-5 min-h-14 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <span id="co-summary-count" class="font-mono text-[11px] tracking-[0.2em] uppercase text-ink/70">Tu pedido &middot; ${itemCount} ${itemCount === 1 ? 'pieza' : 'piezas'}</span>
                <span class="flex items-center gap-2 font-display font-bold text-[18px] digit-tabular"><span id="co-summary-total">${formatMoney(total)}</span>
                  <svg class="w-4 h-4 transition-transform group-open/sum:rotate-180" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
                </span>
              </summary>
              <div id="checkout-summary-column" class="mt-3 lg:mt-0">
                ${checkoutSummaryHTML({ subtotal, discount, total, freeShipping, itemCount, coupon, upsellProducts })}
              </div>
            </details>
          </aside>

        </div>
      </div>
    </section>

  </div>`
}

export function checkoutSummaryHTML({ subtotal, discount, total, freeShipping, itemCount, coupon, shipLabel = freeShipping ? 'Gratis' : 'Te lo confirmamos por WhatsApp' }) {
  const items = cartItemsHTML()

  return `
    <div class="space-y-4">

      <!-- Items card -->
      <div class="bg-fog rounded-lg p-6">
        <div class="flex items-center justify-between mb-5">
          <div class="font-mono text-[11px] tracking-[0.28em] uppercase text-ink/55">Tu pedido</div>
          <a href="/cart" class="ul-link inline-flex items-center min-h-11 text-[11px] font-mono uppercase tracking-wider">Editar &rarr;</a>
        </div>
        <ul class="space-y-4">
          ${items}
        </ul>

        <!-- Totals -->
        <div class="mt-6 pt-5 border-t border-ink/10 space-y-3 font-mono text-[13px] digit-tabular">
          <div class="flex justify-between">
            <span class="text-ink/65">Subtotal &middot; ${itemCount} pzs</span>
            <span>${formatMoney(subtotal)}</span>
          </div>
          <div id="discount-row" class="${coupon ? 'flex' : 'hidden'} justify-between text-brand">
            <span>Descuento &middot; <span id="discount-code">${coupon?.code || ''}</span></span>
            <span id="discount-amount">&minus;${formatMoney(discount)}</span>
          </div>
          <div class="flex justify-between gap-4">
            <span class="text-ink/65">Env&iacute;o</span>
            <span class="text-right ${shipLabel === 'Gratis' ? 'text-brand' : 'text-ink/65'}">${shipLabel}</span>
          </div>
        </div>

        <!-- Grand total -->
        <div class="mt-5 pt-5 border-t border-ink/10 flex items-baseline justify-between">
          <div class="font-mono text-[11px] tracking-[0.28em] uppercase">Total</div>
          <div id="total-amount" class="font-display font-extrabold text-[48px] leading-none tracking-[-0.04em] digit-tabular">${formatMoney(total)}</div>
        </div>
        <div class="mt-1 font-mono text-[11px] tracking-[0.2em] uppercase text-ink/45 text-right">MXN &middot; IVA incluido</div>
      </div>

      <!-- Trust strip -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-px bg-ink/10 rounded-lg overflow-hidden">
        <div class="bg-paper px-4 py-3 sm:p-5 flex sm:block items-center gap-3 sm:text-center">
          <svg class="w-5 h-5 shrink-0 sm:mx-auto sm:mb-2 text-brand" fill="none" stroke="currentColor" stroke-width="1.6" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m5.6-4A11.96 11.96 0 0112 2.9 11.96 11.96 0 013.4 6 12 12 0 003 9c0 5.6 3.8 10.3 9 11.6 5.2-1.3 9-6 9-11.6 0-1-.1-2-.4-3z"/></svg>
          <div class="font-mono text-[11px] tracking-[0.12em] uppercase leading-snug">Sin pago en l&iacute;nea</div>
        </div>
        <div class="bg-paper px-4 py-3 sm:p-5 flex sm:block items-center gap-3 sm:text-center">
          <svg class="w-5 h-5 shrink-0 sm:mx-auto sm:mb-2 text-brand" fill="none" stroke="currentColor" stroke-width="1.6" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8 10h8M8 14h5m-9 6l1.5-4A8 8 0 1112 20a8 8 0 01-3.6-.9L4 20z"/></svg>
          <div class="font-mono text-[11px] tracking-[0.12em] uppercase leading-snug">Confirmamos por WhatsApp</div>
        </div>
        <div class="bg-paper px-4 py-3 sm:p-5 flex sm:block items-center gap-3 sm:text-center">
          <svg class="w-5 h-5 shrink-0 sm:mx-auto sm:mb-2 text-brand" fill="none" stroke="currentColor" stroke-width="1.6" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
          <div class="font-mono text-[11px] tracking-[0.12em] uppercase leading-snug">Transferencia o en tienda</div>
        </div>
      </div>

      <!-- Manifesto micro -->
      <div class="border border-ink/10 rounded-lg p-5">
        <div class="font-display font-medium text-[15px] leading-snug tracking-[-0.01em]">
          &ldquo;Confirmamos cada pedido por WhatsApp con una persona de nuestro equipo, para asegurarnos de que <strong>todo llegue en orden</strong>.&rdquo;
        </div>
        <div class="mt-3 font-mono text-[11px] tracking-[0.24em] uppercase text-ink/55">&mdash; Equipo G&amp;L</div>
      </div>

    </div>`
}

export function couponAppliedHTML(coupon) {
  return ''
}

export function couponInputHTML() {
  return ''
}

const CHECK_SM = `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="3.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>`

function successStepsHTML(delivery, payment) {
  const rest = delivery === 'envio' ? ['Pago', 'Envío']
    : payment === 'Pago al recoger' ? ['Recoges y pagas en tienda']
    : ['Pago', 'Recoges en tienda']
  const steps = ['Recibido', 'Te confirmamos por WhatsApp', ...rest]
  return steps.map((label, i) => {
    const state = i === 0 ? 'done' : i === 1 ? 'current' : 'todo'
    const marker = state === 'done'
      ? `<span class="os-dot bg-brand text-paper">${CHECK_SM}</span>`
      : state === 'current'
        ? `<span class="os-dot os-dot-now bg-paper border-2 border-brand"><span class="w-2 h-2 rounded-full bg-brand"></span></span>`
        : `<span class="os-dot bg-canvas border-2 border-line-strong"></span>`
    const line = i === 0 ? '' : `<span class="os-line" aria-hidden="true">${i === 1 ? '<span class="os-line-fill"></span>' : ''}</span>`
    return `<li class="os-step relative flex-1 min-w-0 flex flex-col items-center text-center px-0.5" ${state === 'current' ? 'aria-current="step"' : ''}>
      ${line}${marker}
      <span class="mt-2 font-mono text-[10px] sm:text-[11px] leading-snug tracking-[.04em] uppercase break-words max-w-full ${state === 'todo' ? 'text-muted' : 'text-ink'}">${escapeHtml(label)}</span>
    </li>`
  }).join('')
}

function successItemsHTML(items, total) {
  if (!items.length) return ''
  const rows = items.map(i => {
    const meta = [i.size && `Talla ${i.size}`, i.color].filter(Boolean).map(escapeHtml).join(' · ')
    const thumb = i.img
      ? `<img src="${escapeHtml(i.img)}" alt="" width="56" height="70" loading="lazy" class="w-14 h-[70px] object-cover rounded-md bg-fog flex-shrink-0">`
      : `<span class="w-14 h-[70px] rounded-md bg-fog flex-shrink-0" aria-hidden="true"></span>`
    return `<li class="flex items-center gap-3 py-3">
      ${thumb}
      <div class="min-w-0 flex-1">
        <p class="text-[14px] font-semibold text-ink leading-snug">${escapeHtml(i.name)}</p>
        ${meta ? `<p class="text-[12px] text-muted mt-0.5">${meta}</p>` : ''}
      </div>
      <span class="font-mono text-[12px] text-body bg-fog rounded-full px-2.5 py-1 flex-shrink-0">×${i.qty}</span>
    </li>`
  }).join('')
  return `<section class="os-in bg-paper border border-line rounded-xl px-5 py-4 mb-6 text-left" style="--d:.95s" aria-label="Tu pedido">
      <h2 class="font-mono text-[11px] tracking-[.18em] uppercase text-muted mb-1">Tu pedido</h2>
      <ul class="divide-y divide-line">${rows}</ul>
      ${total === null ? '' : `<div class="flex items-baseline justify-between border-t border-line-strong pt-3 mt-1"><span class="text-[14px] text-body">Total</span><span class="font-display font-extrabold text-[22px] tracking-[-0.02em] text-ink">${formatMoney(total)}</span></div>`}
    </section>`
}

const BURST_COLORS = ['#214fc7', '#1E9E6A', '#0b0b0f']

export function checkoutSuccessHTML({ name, waUrl, items = [], total = null, delivery = 'recoger', payment = '' }) {
  const safeName = escapeHtml(name || 'Cliente')
  const safeWaUrl = escapeHtml(waUrl || '')
  const burst = Array.from({ length: 8 }, (_, i) => `<span class="os-spark" style="--a:${i * 45}deg;background:${BURST_COLORS[i % 3]}"></span>`).join('')
  const extra = delivery === 'envio'
    ? 'Si pagas por transferencia, en esa misma conversaci&oacute;n te comparte los datos bancarios. Una vez confirmado el pago, enviamos tu pedido y te compartimos la gu&iacute;a por WhatsApp.'
    : payment === 'Pago al recoger'
      ? 'Recoges tu pedido en tienda y pagas al recoger.'
      : 'Si pagas por transferencia, en esa misma conversaci&oacute;n te comparte los datos bancarios. Recoges tu pedido en tienda.'
  return `
    <div class="min-h-screen -mb-24 bg-canvas flex flex-col items-center px-5 pt-24 pb-16 sm:pt-28">
      <div class="w-full max-w-[560px] text-center">

        <div class="os-mark relative w-[88px] h-[88px] mx-auto mb-7" aria-hidden="true">
          <svg viewBox="0 0 88 88" width="88" height="88" fill="none" aria-hidden="true">
            <circle class="os-circle" cx="44" cy="44" r="40" stroke="#214fc7" stroke-width="3" stroke-linecap="round" transform="rotate(-90 44 44)"/>
            <path class="os-check" d="M28 45.5l11 11 21-23" stroke="#214fc7" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          ${burst}
        </div>

        <p class="os-in font-mono text-[11px] tracking-[.18em] text-muted mb-3" style="--d:.5s">PEDIDO RECIBIDO</p>
        <h1 class="os-in font-display font-extrabold text-[clamp(36px,8vw,56px)] tracking-[-0.04em] leading-[1.02] text-ink mb-3" style="--d:.57s">Gracias, ${safeName}.</h1>
        <p class="os-in text-[15px] text-body leading-relaxed max-w-sm mx-auto mb-9" style="--d:.64s">Registramos tu pedido con &eacute;xito y te contactaremos por WhatsApp en los pr&oacute;ximos minutos.</p>

        <div class="os-in mb-9" style="--d:.75s">
          <ol class="flex items-start">${successStepsHTML(delivery, payment)}</ol>
          <p class="text-[13px] text-body leading-relaxed max-w-md mx-auto mt-5">Un asesor te contacta por WhatsApp en horario de tienda para confirmar tallas, total${delivery === 'envio' ? ' y env&iacute;o' : ''}. ${extra}</p>
        </div>

        ${successItemsHTML(items, total)}

        <div class="os-in" style="--d:1.05s">
          ${safeWaUrl ? `<a
            href="${safeWaUrl}"
            target="_blank"
            rel="noopener noreferrer"
            class="flex items-center justify-between gap-3 bg-[#25D366] text-paper pl-7 pr-3 h-16 w-full rounded-full text-[17px] font-semibold hover:bg-[#1ebc59] transition-colors"
          >
            <span class="flex items-center gap-3">
              ${waIcon}
              Abrir WhatsApp
            </span>
            <span class="w-12 h-12 rounded-full bg-paper text-[#25D366] flex items-center justify-center flex-shrink-0">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14M13 5l7 7-7 7"/></svg>
            </span>
          </a>` : ''}
          <a href="/catalog" class="ul-link text-[14px] font-semibold mt-6 inline-block">Volver a la tienda</a>
        </div>
      </div>
    </div>`
}

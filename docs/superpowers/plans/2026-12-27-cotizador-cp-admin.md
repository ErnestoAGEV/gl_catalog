# Cotizador de envío solo con código postal (Admin → Envíos)

Pedido del dueño (2026-12-27): en el admin, cotizar un envío escribiendo solo el código postal, para pasarle el precio al cliente por WhatsApp. El cotizador del checkout y el de "Nuevo pedido" ya existen, pero piden estado, ciudad y prendas.

## Decisiones
- Va como tarjeta **"Cotizar envío"** al inicio de Admin → Envíos (`src/pages/admin/adminShipping.js`). "Envíos" ya está en el menú; no se agrega una entrada nueva.
- Campos: **Código postal** (obligatorio, 5 dígitos) y **Prendas** (opcional, entero 1–30, por defecto 1). Nada más.
- El backend es un modo nuevo, `mode: 'quote'`, en la Edge Function **`shipping-label`**, que ya es solo para admin (JWT + `is_admin()` con el token del usuario). NO va en `shipping-quote`, que es pública.
- Estado y ciudad salen del CP con `GET https://geocodes.envia.com/zipcode/MX/{zip}` (público, sin llave; verificado: 28000 → `state.code['3digit']='COL'`, `locality='Colima'`). Un CP inexistente regresa 200 con `[]`.
- Paquete: `buildPackage([{ type: undefined, qty: pieces }], {}, settings)`, que usa `default_grams`/`default_needs_box`. Si regresa null: error "Son demasiadas prendas para una caja. Cotiza en el panel de Envia."
- Tarifas con las llaves de **cotizar** (`ENVIA_BASE_URL`/`ENVIA_API_KEY`, las de producción que usa el checkout), NUNCA con las `ENVIA_LABEL_*` (sandbox: sus precios no son reales). Si faltan: `{ error: 'El cotizador no está configurado.' }`.
- Destino placeholder, igual que `shipping-quote`: `{ name: 'Cliente', phone: '0000000000', street: 'Conocida', city, state, postalCode: zip }`.
- CP en `settings.local_delivery_zips` → `localTiers` (entrega local, sin llamar a Envia).
- Respuesta: precio al cliente con las mismas reglas del checkout (`pickTiers`: Estándar/Express redondeados a $5) más la lista de opciones con el **costo real** de Envia (es admin, puede verlo). Incluye `freeShippingMin`.
- Sin escrituras en BD (no se crea `shipping_quotes`) y sin datos de clientes en los logs.

## Tareas

### 1. `supabase/functions/_shared/envia.js`
- `export function parseZipLookup(json)` (pura): toma `json[0]`; `state = json[0]?.state?.code?.['3digit']` debe existir en `MX_STATES` (importar de `./shipping.js`); `city = String(json[0].locality ?? '').trim().slice(0, 60)`, que no debe quedar vacía. Regresa `{ state, stateName, city }` o `null`.
- `export async function lookupZip(zip, fetchFn = fetch)`: valida `/^\d{5}$/` (si no, null), hace fetch con AbortController de 5 s y regresa `parseZipLookup(await res.json())`; con `!res.ok` o cualquier excepción regresa `null`. Nunca lanza.

### 2. `supabase/functions/shipping-label/index.js`
- `MODES` += `'quote'`.
- `validBody`: si `b.mode === 'quote'`, exige `typeof b.zip === 'string' && /^\d{5}$/.test(b.zip)` y `b.pieces === undefined || (Number.isInteger(b.pieces) && b.pieces >= 1 && b.pieces <= 30)`, y regresa sin pedir `orderId`. Los demás modos quedan igual.
- `async function quickQuote({ zip, pieces = 1 })`:
  1. Lee `shipping_settings` (id 1) con `must`.
  2. `place = await lookupZip(zip)`; si es null → `{ error: 'No encontramos ese código postal.' }`.
  3. `local = localTiers(settings, zip)`; si hay → `{ place, local: true, standard: local.standard, express: null, options: [], freeShippingMin }`.
  4. `pkg = buildPackage(...)`; si es null → el error de "demasiadas prendas".
  5. Llaves de cotizar; si faltan → error de no configurado.
  6. `Promise.allSettled` sobre `settings.carriers` con `rateCarrier`; los rechazos se registran como `console.error('shipping-label quote', carrier, msg)` (sin CP).
  7. Sin tarifas → `{ error: 'Envia no regresó opciones para ese código postal.' }`.
  8. `tiers = pickTiers(rates)`. Regresa `{ place, local: false, package: { kind, grams }, standard: pick(tiers.standard), express: pick(tiers.express), options: rates.map(r => ({ carrier, service, cost: r.price, days })).sort(por costo), freeShippingMin: Number(settings.free_shipping_min) }`, donde `pick = t => t && { carrier, service, price, days }`.
- En `Deno.serve`: `if (body.mode === 'quote') return json(await quickQuote(body))` antes de `release`, dentro del mismo try. El `catch` usa `orderRef(body.orderId)`; para quote debe registrar `'quote'` y no `GL-undefined`.

### 3. `src/store/shipping.js`
- Reusar `labelAction({ mode: 'quote', zip, pieces })`. No hace falta un helper nuevo.

### 4. `src/pages/admin/adminShipping.js`
- Tarjeta nueva al inicio de `body.innerHTML`, con el mismo estilo de sección (`bg-paper rounded-3xl border border-line shadow-card p-5`). Título "Cotizar envío" y texto de ayuda "Escribe el código postal del cliente. Usa el peso promedio por prenda."
- Un `<form id="quick-quote" novalidate>` con CP (`inputmode="numeric" maxlength="5" autocomplete="off"`, con label), Prendas (`type=number min=1 max=30 value=1`, con label) y botón "Cotizar". El resultado va en `<div id="quick-quote-out" aria-live="polite">`.
- Validación en el cliente: CP de 5 dígitos ("Escribe un código postal de 5 dígitos.") y prendas enteras 1–30. Mientras cotiza, el botón queda deshabilitado con el texto "Cotizando…". Usar un contador de secuencia para ignorar respuestas viejas.
- `export function quickQuoteHtml(r)` (pura, testeable): con `r.error` muestra un `<p class="text-bad">`. Si no, muestra la línea "Ciudad, Estado · Sobre/Caja N g", luego **Precio al cliente**: Estándar `money` · N días (paquetería) y Express si hay; si es local, "Entrega local". Debajo, la nota "Compras desde $X tienen Estándar gratis." y un `<details>` "Costo real en Envia" con la lista de opciones. TODO el texto pasa por `esc()`; los números por `formatMoney` (de `../../utils/format.js`) y `carrierName`.

### 5. Pruebas (Node, `npm test`)
- `scripts/test-envia.mjs`: `parseZipLookup` con un JSON válido (forma real de arriba), con `[]`, con un estado que no existe, con `locality` vacía y con `null`. `lookupZip` con un CP inválido (no llama a fetch), con `fetchFn` que lanza (→ null) y con `fetchFn` ok.
- `scripts/test-admin-escaping.mjs` (o uno nuevo importado en `scripts/test.mjs`): `quickQuoteHtml` escapa `<script>` en city/service y muestra el error.

### 6. Despliegue
- `npm test` y `npm run build` en verde.
- Revisión de Fable sobre el diff.
- Desplegar `shipping-label` (index.js + `_shared/*`) con el MCP de Supabase. Esto también publica el cambio de admin a `is_admin()` (commit 06bc358), que hoy es equivalente (`is_admin` = membresía en admin_users; authenticated tiene EXECUTE).
- Merge a main → Vercel.
- Smoke: POST sin token → 401; `mode:'quote'` con zip `'abc'` → 400.

## Ajustes de la revisión de Fable (2026-12-27). Tienen prioridad sobre lo de arriba
1. `lookupZip` regresa `{ ok: true, place }`, `{ ok: false, notFound: true }` (JSON `[]` o sin estado/ciudad válidos) o `{ ok: false }` (timeout, !res.ok, JSON que no es array, excepción). Mensajes: no encontrado → "No encontramos ese código postal."; fallo → "No se pudo consultar el código postal. Intenta de nuevo." `parseZipLookup` exige `Array.isArray(json)`. Probar los tres casos.
2. `quickQuote`: `localTiers` va ANTES de `lookupZip`; en la rama local, `place` es opcional y se intenta sin bloquear (si falla, va null). `quickQuoteHtml` tolera `place` null.
3. `quickQuoteHtml` va en el módulo puro **`src/pages/admin/quickQuoteView.js`**, que importa solo `../../utils/format.js`, `../../utils/sanitize.js` y `../checkout/shippingBlock.js` (patrón de `orderLabelView.js`). `adminShipping.js` lo importa. La prueba va en un archivo nuevo, `scripts/test-quick-quote.mjs`, agregado a `scripts/test.mjs`.
4. `labelAction(body, { timeout = 70000, connError = LABEL_NO_CONN } = {})`; el cotizador pasa `{ timeout: 20000, connError: 'No se pudo conectar con el cotizador. Intenta de nuevo.' }`.
5. Nits incluidos: sin contador de secuencia (basta el botón deshabilitado); si `!Number.isFinite(pkg.grams)` → "No se pudo calcular el peso. Revisa el peso por defecto en esta página."; `options` con el slug de `settings.carriers` vía `toOption` (como `rates()`); `kind` a texto con tabla fija `{ envelope: 'Sobre', box: 'Caja' }`; texto de ayuda: "Usa el peso por defecto por prenda; es aproximado."; en `validBody`, la rama `quote` va al inicio con su propio `return`.
6. El despliegue y los smoke tests los hace la sesión principal, no el implementador.

## Parte 2 (2026-12-27): elegir qué se envía
Pedido del dueño: "no pesa lo mismo un pantalón o una chamarra que una playera". El cotizador debe usar el peso por categoría que ya existe (`shipping_category_weights`, editable en la misma página), no solo el peso por defecto.

- **UI** (`adminShipping.js`): el campo "Prendas" se reemplaza por una lista con una fila por categoría y un input de cantidad (`type=number min=0 max=30 step=1`, por defecto 0, con label "Cantidad de <cat>"). Las categorías son la misma lista `categories` que ya usa la sección "Peso por categoría" (filas de pesos + tipos de producto). Debajo, la línea en vivo "N prendas" (`aria-live`). Validación en el cliente: el total debe ir de 1 a 30 ("Elige al menos una prenda (máximo 30)."). El cuerpo se arma solo con las categorías que tienen cantidad > 0: `items: [{ category, qty }]`. Si no hay categorías (catálogo vacío), queda un solo input "Prendas" que manda `items: [{ category: null, qty }]`. En pantalla chica no debe desbordar: grid de 2 columnas en móvil y 3 en sm.
- **`validBody` (quote)**: `zip` como antes. `items` es un array de 1 a 40 elementos; cada uno es `{ category: string de 1 a 60 caracteres o null, qty: entero de 1 a 30 }`, y la suma de `qty` va de 1 a 30. `pieces` se elimina, porque el admin nuevo y la función se publican juntos.
- **`quickQuote`**: lee también `shipping_category_weights` (category, grams, needs_box) en paralelo con settings. Arma `weights` igual que `prepare()` y llama `buildPackage(items.map(i => ({ type: i.category ?? undefined, qty: i.qty })), weights, settings)`. Una categoría desconocida usa el valor por defecto (ya lo hace `buildPackage`). Lo demás no cambia.
- **`quickQuoteView.js`**: el encabezado ya muestra "Sobre/Caja N g", así que no cambia. Agregar debajo la nota en gris "Peso estimado con el peso por categoría de esta página."
- **Pruebas**: probar `validBody` requiere exportarlo; para no tocar el entrypoint, extraer la validación de quote a una función pura `quoteBodyOk(b)` en `_shared/label.js` y probarla en `scripts/test-labels.mjs`: válido; vacío; qty 0; total 31; category de 61 caracteres; category numérica; 41 items; null permitido. `index.js` la usa.
- El despliegue y el merge los hace la sesión principal.

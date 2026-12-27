# Envíos: extras del cotizador, rastreo por WhatsApp, saldo y estado automático

Pedido del dueño (2026-12-27), después del cotizador por CP y categorías (main c981e72, shipping-label desplegada). Recolección: NO (el dueño lleva los paquetes; cuando la necesite, la pide en el panel de Envia).

Reglas que no cambian: la función `shipping-label` solo la usa un admin (JWT + `rpc('is_admin')` con el token del usuario, antes de leer el body); todo texto en HTML pasa por `esc`/`escapeHtml(String(v))`; sin datos de clientes en los logs; las vistas puras se prueban en Node (`scripts/test.mjs`).

## Tanda 1: solo admin, sin BD

### 1. Copiar para WhatsApp (cotizador)
- `quickQuoteView.js`: `export function quoteWhatsappText(r, { zip, paid })`, texto plano (sin HTML):
  - `Envío a Colima, Colima (CP 28000):`
  - `• Estándar: $150 (5 días)`
  - `• Express: $230 (2 días)` (si hay)
  - Con monto de compra (punto 2): las líneas dicen lo que paga el cliente, p. ej. `• Estándar: gratis` / `• Express: $80`.
  - Sin monto: `Compras desde $1,499: Estándar gratis.`
  - Local: `• Entrega local: $60`.
- En la tarjeta, debajo del resultado, botón "Copiar para WhatsApp" (solo si no hay error). Usa `navigator.clipboard.writeText` y `showToast` de éxito o error, igual que `copy` en `orderLabel.js`.

### 2. Monto de la compra (cotizador, solo en el cliente)
- Input opcional "Monto de la compra (MXN)", `type=number min=0 max=100000 step=0.01`.
- Si tiene valor: con `isFreeShipping(monto, null, r.freeShippingMin)` y `chargeFor({ standard, express }, tier, free)` de `_shared/shipping.js` (ya los importa el navegador), `quickQuoteHtml` muestra "El cliente paga". Ejemplos: Estándar gratis y Express $X de diferencia; o los precios normales con "le faltan $Y para envío gratis".
- En entrega local, el envío gratis también aplica a Estándar, igual que en el checkout (verificar en `shippingBlock.js`/checkout y seguir la misma regla).
- Sin red: se recalcula al cambiar el monto si ya hay una cotización.

### 3. Crear pedido con esta cotización
- Botón "Crear pedido con esta dirección", que aparece cuando hay `r.place` con `state` y `city`.
- Si ya existe un borrador en `sessionStorage['gl:newOrderDraft']` con productos o nombre, pide `confirmDelete({ title: 'Reemplazar borrador', ... })`.
- Escribe el borrador `{ deliveryMethod: 'Envío a domicilio', address: { zip, state, stateName, city } }` (lo demás vacío) y hace `navigate('/admin/orders/new')`. El `restore()` de `adminNewOrder.js` ya mezcla el borrador parcial. Verificar que funcione sin `items`; si no, mandar `items: []`.
- No pasa las categorías (no son productos).

### 4. Elegir sobre o caja (cotizador)
- Radios "Empaque: Automático / Sobre / Caja" (por defecto Automático). Se mandan como `kind: undefined | 'envelope' | 'box'`.
- `quoteBodyOk` acepta `kind` ausente, `'envelope'` o `'box'`.
- `quickQuote` usa `packageFor(items, weights, settings, kind)` de `label.js` (ya existe; da los errores "no cabe en sobre" o "demasiado pesado") en lugar de `buildPackage` directo, y conserva el guard de gramos no finitos.

### 5. Mandar rastreo por WhatsApp (bloque Guía del pedido)
- `orderLabelView.js`: `export function trackingWhatsappHref(order)`. Regresa null si `label_sandbox`, si no hay `label_tracking` o si el teléfono no es válido.
- Teléfono: con `phoneKey()` de `src/utils/phone.js`, 10 dígitos → `52` + número. Si no, los dígitos si son de 8 a 15 (`isValidWhatsapp`).
- Texto (sin `¡`, tuteo): `Hola {primer nombre}, tu pedido {GL-xxxxxxxx} ya va en camino con {Paquetería}. Número de rastreo: {tracking}.` y, si `label_track_url` empieza con `https://`, ` Síguelo aquí: {url}`.
- `https://wa.me/{tel}?text=${encodeURIComponent(texto)}`.
- En el estado `generated`, un `<a target="_blank" rel="noopener noreferrer">` "Mandar rastreo por WhatsApp" junto a "Imprimir guía"; su `href` pasa por `esc`.

## Tanda 2: saldo y estado automático (BD + funciones)

### 6. Saldo de Envia
- `shipping-label`, modo `balance` (sin orderId):
  - `GET https://queries.envia.com/company/credit-line`, o `https://queries.test.envia.com/...` si `labelConfig` es sandbox, con la llave LABEL y timeout de 8 s.
  - Respuesta `{ success, data: { balance, currency } }`. Si `success !== true` o el balance no es finito → `{ error: 'No se pudo leer el saldo de Envia.' }`. Si sale bien → `{ balance: Number, currency }`.
  - Ruta: docs.envia.com/reference/company-credit-line. Sin verificar si la llave de /ship sirve en queries: si responde 401, el error lo dice y queda pendiente.
- UI:
  - (a) Línea al inicio de Admin → Envíos: "Saldo de Envia: $X", en rojo con "Recarga antes de generar guías" si es menor a $300 (`// shortcut: umbral fijo, hacerlo editable si el dueño lo pide`).
  - (b) En el paso de opciones del bloque Guía (`ratesHtml`), si el saldo es menor que el costo elegido, aviso "Tu saldo de Envia ($X) no alcanza para esta guía." El saldo se pide una vez al abrir las opciones; si falla, no se muestra nada y no bloquea.

### 7. Estado del envío automático
**BD** (migración `envia_tracking`, la aplica la sesión principal):
- `orders` gana tres columnas: `label_track_status text` (texto de Envia, máximo 40), `label_track_at timestamptz` y `label_delivered_at timestamptz`.
- Tabla `envia_webhook_events(id text primary key, received_at timestamptz not null default now())` con RLS activado y sin políticas (solo service_role). La columna `id` es el `X-Webhook-Id`.
- Revisar que las políticas o columnas que el admin puede leer de `orders` cubran las nuevas (el admin ya lee `select *`).

**Edge Function nueva `envia-webhook`** (`verify_jwt: false`; la autenticidad es la firma):
- Solo POST. Cuerpo crudo de hasta 64 KB (si es mayor → 413).
- Headers obligatorios: `X-Webhook-Id` (de 1 a 100 caracteres), `X-Webhook-Timestamp` (milisegundos, a no más de 10 min del reloj en cualquier sentido), `X-Webhook-Event` y `X-Webhook-Signature` (`v1=<hex>`).
- Firma: HMAC-SHA256 (WebCrypto), con llave igual a los bytes UTF-8 del secreto `ENVIA_WEBHOOK_SECRET` tal cual (64 hex, sin decodificar) y mensaje `${timestamp}.${event}.${rawBody}`. Se compara en tiempo constante contra el hex. Cualquier falla → 401 `{}`, sin detalles. Sin secreto configurado → 503.
- La lógica pura va en `_shared/webhook.js` (`verifySignature(secret, ts, event, raw, sigHeader, nowMs)` y `parseTrackingEvent(json)`) para probarla en Node con un vector calculado con `node:crypto`.
- Dedupe: `insert into envia_webhook_events(id)`. Si es duplicado (23505) → 200 sin hacer nada.
- Payload: probar `json.data ?? json`. Tomar `trackingNumber ?? tracking_number` (string de 1 a 60) y `status` (string; recortar a 40).
- Actualizar `orders`: `label_track_status`, `label_track_at = now()` y, si `status` es Delivered (sin distinguir mayúsculas), `label_delivered_at = now()`. Solo donde `label_tracking = trackingNumber` y `label_sandbox = false`.
- El estado de pago (`orders.status`) NO se toca: lo decide el dueño.
- Responder 200 rápido. El log no lleva datos del cliente ni el número de rastreo completo (solo los últimos 4).

**Respaldo manual**: `shipping-label`, modo `track` con `orderId`:
- `POST {labelBaseUrl}/ship/generaltrack/` con `{ trackingNumbers: [label_tracking] }` y la llave LABEL.
- Toma `data[0].status` y actualiza las mismas columnas (mismo recorte y la misma regla de Delivered).
- Solo para pedidos con `label_status = 'generated'` y no sandbox.
- `meta === 'error'` o respuesta no JSON → `{ error: 'No se pudo consultar el rastreo.' }`.

**UI**:
- Bloque Guía (generated): línea "Estado: {Envia status traducido}" y "Actualizado {fecha}", con botón "Actualizar estado" (modo `track`).
- Tabla fija de traducción para los principales: Created → Guía creada, Picked Up → Recolectado, Shipped → En camino, Out for Delivery → En reparto, Delivered → Entregado, Delayed → Retrasado, Returned → Devuelto, Undeliverable → No se pudo entregar, Lost → Extraviado, Canceled → Cancelado, Damaged → Dañado, Address error → Error de dirección, Pending → Pendiente. El resto se muestra tal cual, escapado.
- Lista de pedidos: si hay `label_track_status`, una pastilla chica con el estado traducido junto a la de entrega.

**Configuración del dueño** (después del deploy):
1. Panel de Envia → Settings → Developers → Webhooks: agregar el webhook de tipo tracking con la URL `https://bcnfbrhcubpysqpyhbvf.supabase.co/functions/v1/envia-webhook`.
2. Copiar el secreto (`auth_token`) a Supabase como `ENVIA_WEBHOOK_SECRET`.

## Pruebas
- Node: `quoteWhatsappText` (normal, con monto gratis, local, sin express), `quickQuoteHtml` con monto, `quoteBodyOk` con `kind`, `trackingWhatsappHref` (sandbox → null, teléfono inválido → null, URL no https omitida, texto codificado), `verifySignature` (válida, otra firma, timestamp viejo, header sin `v1=`, secreto vacío), `parseTrackingEvent` (envuelto/no envuelto, campos faltantes) y la traducción de estados.
- Deploy: `shipping-label` y `envia-webhook` desde la copia en el scratchpad con `config.toml` (entrypoint `index.js`; `verify_jwt=false` solo para `envia-webhook`).
- Smoke: webhook sin firma → 401; con firma de un secreto falso → 401; `shipping-label` sin token → 401.

## Ajustes de la revisión de Fable (2026-12-27). Tienen prioridad sobre lo de arriba
1. `LABEL_CLEARED` (shipping-label) también limpia `label_track_status`, `label_track_at` y `label_delivered_at`.
2. `balance` y `track` se despachan ANTES de `prepare()`. `validBody` tiene una rama propia para `balance` (sin orderId) y `track` exige un UUID. `track` hace su propio select (`id, label_status, label_tracking, label_sandbox`), exige `label_status='generated'`, rastreo y no sandbox, y actualiza con `.eq('id', id).eq('label_tracking', tracking)`. El `catch` del handler no debe loguear `GL-undefined` en los modos sin orderId.
3. `_shared/webhook.js`: validación estricta previa (firma `/^v1=[0-9a-f]{64}$/i`, timestamp `/^\d{13}$/`, evento de 1 a 100 caracteres, id de 1 a 100). La firma se verifica con `crypto.subtle.importKey('raw', utf8(secret), {name:'HMAC',hash:'SHA-256'}, false, ['verify'])` + `crypto.subtle.verify('HMAC', key, hexToBytes(sig), utf8(msg))`, sin comparación manual de hex. Es async y corre en Deno y en Node 20+ (`globalThis.crypto`).
4. SIN tabla `envia_webhook_events` y sin dedupe: el update es idempotente.
5. Contra regresión: `label_delivered_at` solo se escribe si es null (`.is('label_delivered_at', null)`). Un evento que no es Delivered NO actualiza pedidos ya entregados (`.is('label_delivered_at', null)` en ese update). Error de BD → 500, para que Envia reintente. Rastreo desconocido (0 filas) → 200.
6. Si `parseTrackingEvent` no encuentra los campos → 200, y se loguean solo los nombres de las llaves (`Object.keys(json)` y `Object.keys(json.data ?? {})`), sin valores.
7. `quoteWhatsappText`/`quickQuoteHtml`: se llama a `chargeFor(..., 'express', ...)` solo si `r.express`. En local, `chargeFor(standard)` con gratis da 0, igual que el checkout (correcto).
8. Migración idempotente en `supabase/envia-tracking.sql`: `add column if not exists` para las 3 columnas y `check (label_track_status is null or char_length(label_track_status) <= 40)`, con `drop constraint if exists` antes. La aplica la sesión principal. Documentar `envia-webhook`, `ENVIA_WEBHOOK_SECRET` y los modos `quote`/`balance`/`track` en `supabase/functions/README.md`. Anotar ahí que, si Envia reintenta con el timestamp original, la tolerancia de 10 min puede rechazarlo; el botón "Actualizar estado" lo cubre.
Nits incluidos:
- El webhook no lleva CORS ni OPTIONS. Revisa `Content-Length` antes de leer el cuerpo y el largo después.
- `kind` en quote: `packageFor` solo cuando viene `kind`. En automático se conservan `buildPackage` y los mensajes actuales del cotizador; los mensajes de `packageFor` que dicen "Genera esta guía…" se cambian por texto de cotizador cuando se usan desde quote (o se mapean).
- La traducción de estados no distingue mayúsculas.
- El saldo no bloquea el render de Envíos.

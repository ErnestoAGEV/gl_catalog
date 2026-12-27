# Edge Functions

## shipping-quote

Cotiza envío con Envia.com. Archivos: `shipping-quote/index.js` (entrypoint) + `_shared/shipping.js` + `_shared/envia.js`.

**Deploy**: con el MCP de Supabase (`deploy_edge_function`, entrypoint `index.js`, subiendo los tres archivos) o desde el Dashboard → Edge Functions. `verify_jwt` queda activo (el sitio manda la anon key en `Authorization`).

**Secretos** (Dashboard → Edge Functions → Secrets; nunca en archivos):
- `ENVIA_API_KEY`
- `ENVIA_BASE_URL`: sandbox `https://api-test.envia.com`, producción `https://api.envia.com`

`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los pone Supabase.

## shipping-label

Genera guías de Envia desde el admin. Modos: `rates`, `generate`, `release` (por pedido), `quote` (cotizador por CP, con `kind` opcional `envelope`/`box`), `balance` (saldo de Envia, sin pedido) y `track` (consulta el estado de una guía real y lo guarda). Archivos: `shipping-label/index.js` (entrypoint) + `_shared/shipping.js` + `_shared/envia.js` + `_shared/label.js` + `_shared/webhook.js`.

`balance` hace `GET queries.envia.com/company/credit-line` (o `queries.test.envia.com` en sandbox) con la llave `ENVIA_LABEL_API_KEY`. Pendiente de verificar que esa llave sirva en `queries`; si Envia responde 401/403, el admin no muestra saldo y la función responde "Envia no dejó leer el saldo con esta llave." `track` hace `POST /ship/generaltrack/` y solo aplica a pedidos con `label_status = 'generated'` y no sandbox.

**Solo admin**: `verify_jwt` activo; la función valida el JWT de la sesión (`auth.getUser`) y que el usuario esté en `admin_users`. La anon key recibe 401; un usuario que no es admin, 403. Compra guías con saldo real de Envia.

**Deploy**: primero correr `supabase/envia-tracking.sql` (liberar una guía ahora limpia las columnas de estado). Luego con el MCP de Supabase (`deploy_edge_function`, nombre `shipping-label`, entrypoint `index.js`, `verify_jwt: true`, subiendo los cinco archivos).

**Secretos obligatorios** (sin ellos, o con otro host, responde "Las guías no están configuradas." y no llama a Envia; nunca usa `ENVIA_BASE_URL`/`ENVIA_API_KEY`):
- `ENVIA_LABEL_BASE_URL`: sandbox `https://api-test.envia.com`, producción `https://api.envia.com`
- `ENVIA_LABEL_API_KEY`: la llave de esa misma cuenta

Sandbox = cuenta de sandbox de Envia aparte, con sus propias paqueterías y saldo de prueba (las guías salen con `label_sandbox = true` y el teléfono del remitente como destinatario). Producción = esos dos secretos con `https://api.envia.com` y la llave real.

**Formatos de impresión** (`shipping_settings.label_print_size`, `PDF`): pendiente de verificar por paquetería con `GET /carrier-print-option?carrier_id=<id>`.

## envia-webhook

Recibe el webhook de rastreo de Envia y guarda el estado del envío en `orders` (`label_track_status`, `label_track_at` y, con `Delivered`, `label_delivered_at`). Archivos: `envia-webhook/index.js` (entrypoint) + `_shared/webhook.js`. Nunca toca `orders.status` (el estado de pago lo decide el dueño).

**Deploy**: después de `supabase/envia-tracking.sql`. Con el MCP de Supabase (`deploy_edge_function`, nombre `envia-webhook`, entrypoint `index.js`, **`verify_jwt: false`**: Envia no manda JWT; la autenticidad es la firma, subiendo los dos archivos).

**Secreto obligatorio**: `ENVIA_WEBHOOK_SECRET` (el `auth_token` del webhook en Envia, 64 hex, se usa tal cual). Sin él responde 503.

**Configuración en Envia**: panel → Settings → Developers → Webhooks → webhook de tipo tracking con la URL `https://bcnfbrhcubpysqpyhbvf.supabase.co/functions/v1/envia-webhook`; copiar su secreto a Supabase.

**Verificación**: solo POST, cuerpo de hasta 64 KB (413), headers `X-Webhook-Id`, `X-Webhook-Timestamp` (ms, a ±10 min del reloj), `X-Webhook-Event` y `X-Webhook-Signature` (`v1=<hex>` = HMAC-SHA256 de `timestamp.evento.cuerpo` con el secreto). Cualquier falla de firma → 401 `{}`. Sin CORS. Es idempotente (no hay tabla de eventos): un estado no pisa un pedido ya entregado, un rastreo desconocido responde 200 y un error de BD responde 500 para que Envia reintente. Si el payload no trae rastreo/estado, responde 200 y loguea solo los nombres de las llaves.

**Limitación**: si Envia reintenta con el timestamp original, la tolerancia de 10 min puede rechazarlo; el botón "Actualizar estado" del pedido (modo `track`) lo cubre.

## place-order

Recibe `{ token, order }` del checkout, verifica Cloudflare Turnstile y llama `place_order` con service role (pasando la IP del cliente en `x-gl-client-ip`). Archivos: `place-order/index.js` (entrypoint) + `_shared/order.js`.

**Deploy**: con el MCP de Supabase (`deploy_edge_function`, nombre `place-order`, entrypoint `index.js`, `verify_jwt: true`, subiendo los dos archivos).

**Secreto obligatorio**: `TURNSTILE_SECRET` (Cloudflare → Turnstile → widget). Sin él responde 500 y no deja pasar ningún pedido. La site key es pública y vive en `src/utils/config.js` (`TURNSTILE_SITE_KEY`).

Respuestas: `200 { ok: true }`; `400 { error: { message, details, hint } }` (lo que lanzó `place_order`); `403 { error: { message } }` si Turnstile falla o falta el token.

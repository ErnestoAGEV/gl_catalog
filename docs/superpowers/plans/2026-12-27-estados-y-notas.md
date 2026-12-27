# Estados de pedido (Pagado, Enviado) y notas internas

Pedido del dueño (2026-12-27): estado "Enviado" (y "Pagado") y notas internas en cada pedido. Sale de la rama `feature/envios-extras` (ya trae la pastilla de rastreo en `adminOrders.js`).

## Hechos verificados
- `orders.status` no tiene CHECK en la BD (solo `channel` y `label_status`). En producción hoy hay solo `completado` (6) y `cancelado` (8).
- Ingresos y clientes ya tratan `pagado`/`enviado`/`completado` como exitosos (`isSuccessful` en `src/utils/manualOrder.js:71`, `adminDashboard.js:12`, `adminClientes.js:32`).
- Correo de confirmación:
  - Admin: `shouldSendConfirmation` (`manualOrder.js:76`) lo dispara solo al pasar a `completado`, para pedidos web con correo y sin `confirmation_sent_at`.
  - BD: `send_order_confirmation` (`order-confirmation.sql:39`, redefinida en `manual-orders.sql:144`) rechaza si `status <> 'completado'`.
- Aviso a staff (`order-staff-notify.sql:207`, `manual-orders.sql:114`): solo al insertar y al cancelar. No cambia.
- `admin_place_order` valida `p_status in ('pendientedepago','completado','cancelado')` (`manual-orders.sql:55`).

## Decisiones
- Flujo: Pendiente de pago → **Pagado** → **Enviado** → Completado, y además Cancelado. Etiquetas: "Pendiente", "Pagado", "Enviado", "Completado", "Cancelado". Colores:
  - Pagado: azul (`text-brand bg-brand-tint`, o los tokens azules que existan en tailwind.config).
  - Enviado: violeta o índigo si hay token; si no, `text-ink bg-canvas`. No inventar tokens: revisar `tailwind.config.js`.
- El correo de confirmación sale en el **primer** estado exitoso (pagado, enviado o completado). `confirmation_sent_at` ya evita duplicados.
  - JS: `shouldSendConfirmation` usa `isSuccessful(newStatus)`.
  - SQL: `send_order_confirmation` acepta los tres.
- Sin cambios automáticos de estado por ahora: la pastilla de rastreo ya muestra En camino o Entregado. Se puede automatizar después, si el dueño lo pide.
- **Notas internas**: columna `orders.admin_note text` con un máximo de 2000 caracteres. Solo admin: el RLS de `orders` ya restringe el update a admin. Verificar que anon no tenga UPDATE ni SELECT de orders. No aparece en la hoja impresa del cliente, ni en correos, ni en "copiar resumen".

## SQL (archivo `supabase/estados-y-notas.sql`, idempotente; lo aplica la sesión principal)
1. `alter table public.orders add column if not exists admin_note text;`
2. Constraint `orders_admin_note_len`, con `drop if exists` antes: `check (admin_note is null or char_length(admin_note) <= 2000)`.
3. Constraint `orders_status_check`, con `drop if exists` antes: `check (status is null or status in ('pendientedepago','pagado','enviado','completado','cancelado'))`.
4. `create or replace` de `send_order_confirmation`, copiando la definición VIGENTE (la de `manual-orders.sql`, la última aplicada; comparar contra `pg_get_functiondef` en producción antes de aplicar). Único cambio: `if coalesce(v_order.status,'') not in ('pagado','enviado','completado') then return 'not_completed'; end if;`. Mismos grants y `search_path`.
5. `create or replace` de `admin_place_order` con la definición vigente y un único cambio: la lista de `p_status` válidos incluye `pagado` y `enviado`. Mismos grants.
   - Si los puntos 4 y 5 se vuelven largos, va en el archivo SQL y se aplica completo.
   - Actualizar también `manual-orders.sql` y `order-confirmation.sql` en el repo para que no queden desfasados (o anotar que `estados-y-notas.sql` los reemplaza).

## UI
- `adminOrders.js`:
  - `STATUS_META` y `STATUS_OPTS` incluyen pagado y enviado.
  - Botones de filtro: "Pagados" y "Enviados".
  - `FILTER_LABELS` y `counts` (línea ~594) incluyen los nuevos.
  - `completedOrders` (línea ~506) usa `isSuccessful` en lugar de `=== 'completado'`. Revisar qué KPI alimenta y que su texto siga siendo correcto.
- `adminIcons.js:55`: el mapa de estados incluye los nuevos (revisar dónde se usa).
- `adminDashboard.js:137,200`: el objeto de conteo y la leyenda de estados incluyen pagado y enviado.
- `adminNewOrder.js:17` STATUSES: agregar Pagado y Enviado.
- Notas, en el detalle del pedido (`adminOrders.js`, cerca de "Costo de envío"):
  - Formulario "Notas internas (solo tú las ves)" con `textarea` (`maxlength=2000`, label, contador opcional) y botón Guardar.
  - Guarda con `updateAdminOrder(orderId, { admin_note })` (ya existe en `src/store/orders.js`). Valor vacío → `null`. Recorta con `.trim()` y valida el largo en el cliente.
  - Toast de éxito o error.
  - En la lista, un ícono chico de nota (`aria-label="Tiene nota interna"`) en los pedidos con nota.
  - Buscar también en notas desde el buscador de pedidos: barato, porque ya busca en memoria.
  - Escapar siempre.
- Pruebas Node: `isSuccessful`/`shouldSendConfirmation` con pagado y enviado (envío único). Si la vista de notas es pura, prueba de escape.

## Deploy (sesión principal)
Aplicar el SQL antes de publicar el front. Smoke: un update de status con valor inválido falla (dentro de una transacción con rollback, o con un pedido cancelado de prueba); `send_order_confirmation` sigue regresando `not_completed` para pendientes.

## Ajustes de la revisión de Fable (2026-12-27). Tienen prioridad sobre lo de arriba
1. `send_order_confirmation` se copia de `manual-orders.sql:123-165`, que trae la guarda `channel='whatsapp' → 'manual'`, NUNCA de `order-confirmation.sql`. En `order-confirmation.sql`, cambiar también el estado y agregar la guarda (o un aviso de que lo reemplaza `estados-y-notas.sql`), porque ese archivo dice que se puede volver a correr entero.
2. `estados-y-notas.sql` va envuelto en `begin; … commit;`. La sesión principal ya verificó en producción que `status` solo tiene `completado` y `cancelado`, así que el CHECK no falla.
3. `src/store/orders.js`: exportar `updateAdminOrderNote(orderId, note)`, siguiendo el patrón de `updateAdminOrderShipping`, porque `updateAdminOrder` es privada.
4. Tocar `adminDashboard.js` lo mínimo (el dashboard se rehace después): el `pct` de éxito suma pagado + enviado + completado, y el conteo y la leyenda incluyen los estados nuevos.
5. `adminOrders.js:506-512`: con `isSuccessful`, el pie dice "pedidos pagados" en lugar de "pedidos completados".
Nits incluidos:
- `admin_note` NO va en `printPayload` ni en `summaryLines`.
- Después de guardar, actualizar `order.admin_note` en `ordersById`, y que el re-render no borre un textarea sin guardar.
- Corregir los textos "completados" en `adminClientes.js:151` y `adminDashboard.js:275` y en los comentarios de `orderEmail.js` y `order-confirmation.sql`.
- Sin contador de caracteres.
- Agregar un assert de `p_status => 'pagado'` en `supabase/checks/manual-orders.sql`.
- El SQL se aplica ANTES de publicar el front.

# Rediseño del Dashboard del admin

Aprobado por el dueño (2026-12-27). Propuesta "Por atender" + referencias de Pinterest elegidas: **Saledash** (Korsa Agency: claro, cifra grande de ventas junto a la gráfica, canal por pedido, producto más vendido con foto) y **Ecommerce Admin: Sleek UI** (fila de más vendidos con fotos). Modo Operate: el sistema visual del admin se queda igual (tokens de `src/style.css`, `bg-paper rounded-3xl border border-line shadow-card`, `adm-btn`, `eyebrow`, `tnum`, `statCard`/`statusPill`/`ICON` de `adminIcons.js`). No se inventan tokens ni fuentes.

Archivo principal: `src/pages/admin/adminDashboard.js`. Lógica pura nueva en **`src/pages/admin/dashboardData.js`** (sin store ni DOM; se prueba en Node), con funciones que reciben `orders`, `products` y `now`.

## Estructura, de arriba abajo
1. **Encabezado**: "Hoy · {día largo es-MX}" (p. ej. "Hoy · sábado 27 de diciembre"). A la derecha, tres botones: `+ Nuevo pedido` (`/admin/orders/new`, primario), `Cotizar envío` (`/admin/envios`) y `+ Producto` (`/admin/products`), como ghost. Se quitan "Hola, Gerencia 👋" y la tarjeta negra de acciones rápidas.
2. **Por atender** (`eyebrow`), con 4 tarjetas que llevan al listado ya filtrado. Si el conteo es 0, la tarjeta se ve apagada (`text-faint`, sin acento) pero sigue siendo un link. Todas cuentan pedidos de cualquier fecha:
   - **Pendientes de pago**: `status='pendientedepago'`. Muestra el conteo y la suma de `total`. → `/admin/orders?f=pendientes`
   - **Guías por generar**: `status='pagado'`, `delivery_method='Envío a domicilio'`, `shipping_carrier!=='local'` y `label_status` vacío. → `?f=sin-guia`
   - **Por entregar**: `status='pagado'` y (recoger en tienda o `shipping_carrier==='local'`). → `?f=por-entregar`
   - **En camino**: `status='enviado'` o (`label_status='generated'` y `label_delivered_at` vacío), excluyendo cancelados y completados. → `?f=en-camino`
3. **Alertas** (una línea, solo si hay algo):
   - "Saldo de Envia $X · recarga antes de generar guías", si el saldo es menor a 300. Se consulta sin bloquear con `labelAction({ mode: 'balance' }, { timeout: 15000 })` de `src/store/shipping.js`; si falla, no se muestra.
   - "N agotados" → `/admin/products`, si hay productos con stock numérico ≤ 0 (la regla `outStockCount` ya existe).
4. **KPIs del mes** (4 tarjetas compactas con `statCard`):
   - **Ventas hoy**: día LOCAL. Corrige el bug de usar `toISOString()` en UTC.
   - **Ventas del mes**: del día 1 del mes local hasta ahora, comparado con los mismos días del mes anterior. Si el mes anterior tiene menos días, se recorta a su fin.
   - **Pedidos del mes** (no cancelados).
   - **Ticket promedio del mes**.
   - Ingresos = `isSuccessful` (pagado, enviado, completado), reusando `src/utils/manualOrder.js`.
5. **Ventas por día + Por canal** (grid de 3 en xl: la gráfica ocupa 2):
   - La tarjeta de la gráfica, estilo Saledash: arriba a la izquierda, "Ventas · últimos N días" con la cifra grande (`font-display font-extrabold text-[30px]`) y el delta vs el periodo previo; el selector `adm-seg` de 7/30/90 a la derecha. Abajo, la gráfica de barras actual (se conserva `renderBarChart`, con los buckets por día local).
   - **Por canal**: Web y WhatsApp, cada uno con su barra horizontal de proporción, el % de ingresos, el monto y el número de pedidos, en el rango del selector. Usa `channelBreakdown` de `manualOrder.js`.
6. **Pedidos recientes + Más vendidos** (grid de 3 en xl):
   - **Pedidos recientes** (6). Cada fila es un link a `/admin/orders?pedido={id}`, que abre ese pedido. Muestra iniciales, nombre, la referencia corta `GL-xxxxxxxx` (no el uuid), la hora relativa, la pastilla de canal (Web/WhatsApp, como la columna "Platform" de Saledash, con `text-muted bg-canvas`), el total y el `statusPill`.
   - **Más vendidos**, en el rango del selector: SIN cancelados (corrige el bug actual). Top 5, con **foto** (`cart_item.image`; si no hay, la busca en `products` por id o nombre; si tampoco, un recuadro `bg-canvas` con ícono), nombre truncado, unidades y monto vendido. El primero va más grande, como el producto destacado de Saledash, y los demás en lista. `loading="lazy"`, con `alt` = nombre.
7. Se quitan la dona de estados y la tarjeta de suscriptores (siguen en Newsletter).

## `adminOrders.js`: aceptar los links
- `?f=pendientes|sin-guia|por-entregar|en-camino` aplica ese filtro predefinido usando las MISMAS funciones puras de `dashboardData.js`. Se muestra un chip "Filtro: {nombre} ×" que lo quita (y limpia la URL con `navigate(..., { replace: true })` o `history.replaceState`). Los filtros por estado existentes siguen igual.
- `?pedido={uuid}` (validar con regex de uuid) abre el detalle de ese pedido al cargar, si existe.

## Calidad
- Todo el texto de la BD pasa por `esc` (nombres, productos); las URLs de imagen solo si empiezan con `https://`.
- Estados de carga: skeleton de tarjetas (no el spinner centrado).
- Vacíos útiles: "Sin pedidos por atender. Todo al día." y "Sin ventas en este periodo."
- Responsive: en móvil, Por atender va en 2×2, los KPIs en 2×2, y luego la gráfica, el canal, los recientes y los más vendidos apilados. Nada desborda a 360 px.
- Accesible: los links de las tarjetas con texto completo (p. ej. "3 pendientes de pago, ver pedidos"), y el selector de rango con `aria-pressed`.
- Movimiento: solo el `admin-view-in` existente.

## Pruebas (Node, `scripts/test-dashboard.mjs` + import en `scripts/test.mjs`)
- `dashboardData.js`, con datos fijos y `now` fijo:
  - los 4 grupos de Por atender (cada regla, incluidos los bordes local/recoger y cancelados);
  - las ventas de hoy en día local con un pedido a las 23:30 hora local;
  - mes vs mes anterior, incluido el recorte de días;
  - que los más vendidos excluyan cancelados y ordenen bien;
  - el fallback de imagen;
  - el parse de `?f=` y `?pedido=`.

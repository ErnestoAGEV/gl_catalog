# Admin en celular y tablet

Pedido del dueño (2026-12-27): "si hay que adaptar o hacer otra interfaz para celular hazlo, igual busca inspiración, pero deja la vista de pc como está".

**Regla de oro:** no cambia NADA de lo que se ve a partir de `lg` (1024 px CSS). La PC del dueño mide 1536 px con fuente raíz de 20 px, es decir 76.8rem, así que siempre está en `lg` o más. Todo cambio va con prefijos `max-lg:` o como base móvil acompañada de un `lg:` que restaura exactamente lo de hoy. **Antes de commitear**, comparar en Playwright a 1536 px que el escritorio quedó idéntico.

## Referencias de Pinterest
- **Tonomo, Mobile Orders List**: `C:\Users\vevle\AppData\Local\Temp\claude-chrome-screenshots-IGDktq\screenshot-1798404192638-63.png`. Se toman de ella los filtros en **un renglón que se desliza de lado** (chips) y las tarjetas compactas con su pastilla de estado.
- **Overview Page UI Mobile**: `C:\Users\vevle\AppData\Local\Temp\claude-chrome-screenshots-IGDktq\screenshot-1798404192639-64.png`. Se toma de ella la **barra de navegación inferior** con 5 íconos.

## Estado actual
Capturas en Playwright con viewport de 390 y 820 px, en `C:\Users\vevle\AppData\Local\Temp\claude\s\420048668118\scratchpad\` (archivos `m-*.png` y `t-*.png`).

## Cambios (solo debajo de `lg`)
1. **Barra inferior** en `src/components/layout.js` (`layoutAdmin`):
   - Va fija abajo (`lg:hidden`), con fondo `bg-paper`, `border-t border-line` y padding `env(safe-area-inset-bottom)`.
   - Lleva 5 destinos: Inicio (`/admin/dashboard`), Órdenes (con el mismo contador que el menú lateral; `setNavBadge` actualiza los dos), Productos, Clientes y **Más**. "Más" abre el drawer de menú que ya existe; reutilizar su botón y su lógica, sin duplicar listeners.
   - Cada destino lleva ícono arriba y texto abajo (11-12 px), con área táctil de al menos 44 px. El activo va en `text-brand` con `aria-current="page"`. Es un `<nav aria-label="Navegación principal">`.
   - El `<main>` recibe un padding inferior para que la barra no tape contenido (solo debajo de `lg`). Los toasts y avisos flotantes no deben quedar tapados.
2. **Pestañas sin barrita gris**: agregar en `src/style.css` la utilidad `.no-scrollbar` (`scrollbar-width:none` y `::-webkit-scrollbar{display:none}`) y aplicarla a los tablists de Pedidos, Productos y Promociones.
3. **Pedidos** (`adminOrders.js`):
   - Debajo de `lg`, los dos segmentados (fecha y canal) van en **un solo renglón** que se desliza de lado (`flex overflow-x-auto no-scrollbar`), sin cambiar sus botones ni su lógica.
   - **Tablet**: la tabla se sale de la tarjeta a 820 px. Por eso, debajo de `lg` se muestran las tarjetas móviles y la tabla solo desde `lg`. Revisar Productos y Clientes con la misma regla, si también se salen a 820 px.
4. **Dashboard** (`adminDashboard.js`): debajo de `sm`, los 3 botones de arriba (Nuevo pedido, Cotizar envío, Producto) van en un `grid grid-cols-3 gap-2`, compactos y con el texto completo o corto ("Cotizar"). Que no queden chuecos.
5. **Promociones**: debajo de `lg`, ocultar el `<h1>` propio de la página, porque la barra superior ya dice "Promociones". La descripción se queda.
6. **Envíos**: debajo de `sm`, los campos de cantidad del cotizador van a 3 columnas con inputs más bajos (`h-10`) para acortar la página.

## Calidad
- No tocar lógica ni ids.
- Accesibilidad: foco visible y áreas táctiles de 44 px.
- Verificar en Playwright, con el dev server en `http://localhost:5174`, a 390 px, 820 px y 1536 px. La sesión de admin ya está abierta en ese navegador. A 1536 px, comparar contra el diseño actual.
- `node scripts/test.mjs` y `npx vite build` deben pasar.

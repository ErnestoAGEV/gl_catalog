# Rediseño de Clientes y Envíos

Pedido del dueño (2026-12-27). Es parte del rediseño de todo el admin, en modo Operate: se usan los tokens y helpers que ya existen. No cambia la lógica (cálculo de clientes, exportar CSV, orden de columnas, cotizador, pesos, guardar ajustes y saldo de Envia).

Archivos: `src/pages/admin/adminClientes.js`, `src/pages/admin/adminShipping.js` y, si hace falta, su helper del cotizador (`quickQuoteHtml`).

## Referencias de Pinterest
- **Customer Details & Invoice Dashboard** ("A Softer Kind of UI Kit"): `C:\Users\vevle\AppData\Local\Temp\claude-chrome-screenshots-IGDktq\screenshot-1798401202471-45.png`. Lo que tomamos: la ficha del cliente con una cabecera grande (avatar, nombre y contacto); una franja de totales en una sola tarjeta con divisores; debajo, la tabla de sus pedidos.
- **ParcelGrid, multi-carrier shipping**: `C:\Users\vevle\AppData\Local\Temp\claude-chrome-screenshots-IGDktq\screenshot-1798401232623-47.png`. Lo que tomamos: la franja de datos arriba y la herramienta principal ancha, con la configuración aparte y en orden.

## Clientes
1. Las 4 `statCard` se cambian por **una franja** con el mismo patrón que Productos: tarjeta `bg-paper rounded-3xl border shadow-card` con `divide-x`. Lleva Clientes, Nuevos (7 días), Ticket promedio y Recompra. No es clicable (`<div>`, no botones). En móvil usa `grid-cols-2` con `divide-y` o separadores, sin desbordar.
2. **Tabla**:
   - Columnas: Cliente (avatar, nombre y, debajo, el WhatsApp en `text-muted tnum`; desaparece la columna WhatsApp), Pedidos, Total gastado, Última compra, Ticket promedio y un chevron.
   - Quitar `min-w-[700px]` y `overflow-x-auto`, usar `px-4` y `whitespace-nowrap` en números y fechas, y poner el nombre con `truncate max-w-[240px]`.
   - Los encabezados ordenables pasan a ser `<button>` dentro del `<th>`, con `aria-sort` en el `th` activo. Se mantienen `data-sort` y la lógica de orden.
   - Que no desborde a 1536 px con la fuente raíz de 20 px.
3. **Ficha (drawer)**:
   - El título es el nombre del cliente, en lugar de "Detalle de cliente". La cabecera lleva el avatar grande, el WhatsApp como enlace (ya existe) y "Cliente desde {primera compra}".
   - Los 4 totales van en una franja con divisores (Pedidos, Total gastado, Ticket promedio y Última compra), no en 4 cajitas.
   - En el historial, cada pedido es un `<a href="/admin/orders?pedido={id}">` (el enlace profundo ya existe en Pedidos). Muestra `shortRef(id)` de `dashboardData.js`, la fecha, el `statusPill`, el total y el resumen de productos en `text-muted`.
   - Accesibilidad: `role="dialog"`, `aria-modal="true"` y `aria-labelledby` en el título; el botón de cerrar con `aria-label="Cerrar"`; Escape cierra y el listener se quita al cerrar; el foco va al botón de cerrar al abrir y vuelve a la fila al cerrar.
4. Se cambia `text-faint` por `text-muted` en todo el texto.

## Envíos
1. **Quitar el encabezado propio** (eyebrow "Tienda" y h1 "Envíos"), porque la barra superior ya muestra el título. La nota "Los cambios se aplican en la siguiente cotización del checkout." pasa al formulario de ajustes, junto a su botón de guardar.
2. **Ancho**: quitar `max-w-3xl`. En `min-[1280px]` van 2 columnas: a la izquierda, ancha, **Cotizar envío**, que es la herramienta del día a día; a la derecha, **Peso por categoría**. Debajo, el formulario de ajustes ocupa todo el ancho, con sus secciones (Empaque, Remitente, Guías, Valor por defecto, Envío gratis y Entrega local) en `grid min-[1280px]:grid-cols-2`. Sigue siendo **un solo form** y un solo botón de guardar, que queda abajo.
3. El **saldo de Envia** (`#envia-balance`) va como franja pequeña arriba del cotizador, con el mismo id y `aria-live`.
4. En los títulos de sección usar `font-display font-bold text-ink text-[16px]`, como ya está. En Peso por categoría, el botón Guardar de cada fila pasa a ghost/secundario (`adm-btn-ghost`), para que no compitan muchos botones negros.
5. Se cambia `text-faint` por `text-muted` en todo el texto, incluido el "Cargando ajustes...".

## Calidad
- Todo texto que venga de la BD pasa por `esc`. Se conservan todos los ids, names y data-* que usa el código.
- No usar `text-faint` en texto. El foco debe ser visible.
- La fuente raíz es de 20 px: para anchos reales usar `min-[...px]`.
- `node scripts/test.mjs` y `npx vite build` deben pasar.

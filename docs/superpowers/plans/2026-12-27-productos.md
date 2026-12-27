# Rediseño de Productos (lista + formulario)

Pedido del dueño (2026-12-27), parte del rediseño de todo el admin. Archivos: `src/pages/admin/adminProducts.js`, `adminProductCard.js` y `adminProductForm.js`. Se trabaja en modo Operate: tokens y helpers existentes.

**No cambia la lógica:** guardar, editar, borrar, publicar, subir imágenes, ordenar, filtros, paginación y los estados guardados de filtros (`readAdminProductsState`/`saveAdminProductsState`) siguen igual.

## Referencias de Pinterest (elegidas)
- **Store Inventory Dashboard** (Odama, Dribbble): `C:\Users\vevle\AppData\Local\Temp\claude-chrome-screenshots-IGDktq\screenshot-1798400697617-37.png`. Lo que tomamos: la franja de "estadísticas del catálogo" en una sola tarjeta con divisores, que no son tarjetas sueltas; filas con foto grande, nombre y datos secundarios; el stock como número claro; el interruptor de visibilidad; las acciones como íconos a la derecha; la paginación "Página 1 de N".
- **Inventar — Product Inventory Management** (Hushline): `C:\Users\vevle\AppData\Local\Temp\claude-chrome-screenshots-IGDktq\screenshot-1798400693430-35.png`. Lo que tomamos: pestañas de estado con conteo ("Todos 12 · Publicados · Borradores") y la pastilla de stock por fila ("12 en stock" / "Agotado"). Es oscuro: solo se usa su estructura, no sus colores.

## Problemas de hoy
- Las 3 cajitas KPI (Catálogo, Bajo stock, Agotados) parecen botones pero no hacen nada.
- Tres `<select>` seguidos para filtrar.
- La tabla tiene `min-w-[680px]` y `overflow-x-auto`. Con la fuente de 20 px del dueño se corre el mismo riesgo de desborde que en Pedidos.
- Hay `text-faint` en datos.
- El formulario sale como un bloque al final de la página: "Agregar producto" no se siente como una pantalla aparte.
- "+ Producto" del Dashboard solo lleva a la lista, no abre el formulario.

## Diseño
1. **Franja de resumen** en una tarjeta (`bg-paper rounded-3xl border shadow-card`) con 3 segmentos separados por `divide-x`: "Productos N", "Stock bajo N" en `text-warn` y "Agotados N" en `text-bad`.
   - Cada segmento es un **botón** que aplica el filtro de stock correspondiente. "Productos" limpia el filtro de stock.
   - Llevan `aria-pressed` y se marcan con `bg-canvas` cuando su filtro está activo.
   - A la derecha va el botón `+ Agregar producto`, el actual.
2. **Pestañas de estado con conteo**, iguales en estilo a las de Pedidos (subrayado, `role="tablist"`): `Todos N · Publicados N · Borradores N`. Reemplazan el `<select id="filter-status">` y mantienen el mismo valor de estado guardado.
3. **Barra de herramientas**: buscador, select de Categoría, select de Stock y el botón limpiar filtros. Limpiar se muestra solo si hay algún filtro activo, y lleva el texto "Limpiar" (no solo el ícono).
4. **Tabla**:
   - Columnas: Producto (foto 48 px, nombre, etiqueta; debajo, en `text-muted`, tallas y colores), Categoría, Precio, Stock, Visible (interruptor) y acciones.
   - Quitar `min-w-[680px]` y `overflow-x-auto` (cortan menús) y usar `px-4`.
   - Nombre con `truncate` dentro de un contenedor `max-w-[260px]`.
   - Las celdas de precio y stock con `whitespace-nowrap`.
   - Que no desborde con 1536 px de viewport y fuente raíz de 20 px. La columna Categoría se oculta debajo de `min-[1440px]` si hace falta.
   - Los botones de acción con `aria-label` ("Editar {nombre}", "Borrar {nombre}").
5. **Stock**: en lugar de "N uds", una pastilla "N en stock" (`bg-canvas text-ink`); "N · bajo" queda en warn, "Agotado" en bad y "∞ Ilimitado" se queda igual.
6. **Formulario**: se abre como **drawer lateral derecho**, igual que el detalle de Pedidos, con el mismo patrón de `adm-anim-drawer`, `lockScroll`/`unlockScroll` y cierre con backdrop, X y Escape.
   - El título del drawer dice "Nuevo producto" o "Editar {nombre}".
   - El pie es fijo (sticky) con "Cancelar" (ghost) y "Guardar" (primary).
   - Las secciones van con encabezados `text-[13px] font-semibold text-ink` (no eyebrows): Información, Precio y stock, Tallas, Colores, Imágenes.
   - Mantener todos los ids y names que usa el código de guardado.
   - Si mover el formulario a un drawer exige reescribir demasiada lógica, mantenerlo donde está pero como tarjeta con el mismo encabezado y pie fijo, y avisar la desviación.
7. **Atajo**: `/admin/products?nuevo=1` abre el formulario vacío al cargar y limpia la URL con `history.replaceState`. El botón "+ Producto" del Dashboard (`src/pages/admin/adminDashboard.js`) apunta ahí.
8. **Móvil**: tarjetas como hoy, con la pastilla de stock y el interruptor visibles.

## Calidad
- Todo texto de la BD pasa por `esc`. Las imágenes usan la regla actual.
- No usar `text-faint` en texto.
- Foco visible. El drawer con `role="dialog"`, `aria-modal`, `aria-labelledby` y el foco al primer campo.
- Breakpoints: la fuente raíz es de 20 px, así que para anchos reales se usa `min-[...px]`.

## Pruebas
- Lógica pura nueva, por ejemplo los conteos por estado y stock: en un módulo puro, con asserts en un `scripts/test-*.mjs` importado desde `scripts/test.mjs`.
- `node scripts/test.mjs` y `npx vite build` deben pasar.

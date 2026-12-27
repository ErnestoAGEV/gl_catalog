# Promociones: descuento a productos específicos + rediseño

Pedido del dueño (2026-12-27): "si le quiero poner descuento a algunos productos específicos, hasta cierta fecha". Hoy las promociones aplican a toda la tienda o por categoría, con fecha de inicio y fin y la validación del precio en el servidor (`promo_info` dentro de `place_order`). Este cambio agrega un tercer alcance, **Productos**, y además rediseña la sección.

## Base de datos (escrita por Opus)
La migración es `supabase/promotions-productos.sql`:
- Nueva columna `promotions.product_ids uuid[] not null default '{}'`.
- CHECK para que no haya categorías y productos en la misma promo, y otro con un máximo de 300 productos.
- `promo_info` cambia con esta regla: si `product_ids` tiene datos, aplica solo a esos productos; si no, y hay `categories`, solo a esas categorías; si las dos están vacías, a toda la tienda.

**No editar el SQL.** Opus lo aplica a producción, porque es aditivo.

## Lógica en JS (tiene que dar lo mismo que el SQL)
- En `src/utils/promotions.js` `promoFor`, el filtro de alcance pasa a ser:
  `pr.product_ids?.length ? pr.product_ids.includes(product.id) : (!pr.categories?.length || pr.categories.includes(product.type))`.
  Se agregan casos de prueba en el test que ya cubre `promoFor`/`applyPromotions` (buscar con grep en `scripts/`): una promo de productos aplica solo a ese id, no aplica a otro producto de la misma categoría y respeta las fechas.
- Hay que encontrar con grep **todos** los usos de `.categories` de una promoción y ajustarlos para que la promo por productos no se trate como "toda la tienda". Por ejemplo `reach()`, el aviso de promos que se empalman y la tarjeta en `src/pages/admin/adminPromotions.js`, `src/components/promoBar.js`, la página de producto, `catalogCard.js`, `adminNewOrder.js`, `adminReportes.js` y `src/store/categories.js` (renombrar categoría, que no toca `product_ids`).

## Rediseño de la sección (referencia de Pinterest)
La referencia es **Lemon Squeezy, Discounts** (Dribbble): `C:\Users\vevle\AppData\Local\Temp\claude-chrome-screenshots-IGDktq\screenshot-1798403536154-60.png`. Se toman de ella la **tabla** con Nombre, Estado (pastilla), Productos ("Toda la tienda", "Playeras, Polos" o "Verde Tabaco - 3713 + 2 más"), Descuento y Vigencia, más las acciones a la derecha.

1. **Pestañas con conteo**, en el mismo estilo que Pedidos y Productos (subrayado, `role="tablist"`, sin `-mb-px`, con `overflow-y-hidden`): `Todas · Activas · Programadas · Terminadas`, usando `promoStatus()`. El botón "+ Crear promoción" queda a la derecha.
2. **Tabla** en lugar de la cuadrícula de tarjetas:
   - Columnas: Nombre (con su punto de color si tiene `accent_color`), Estado (pastilla de `promoStatus`), Aplica a, Descuento (`-20%`), Vigencia ("27 dic – 5 ene", y debajo, en `text-muted`, "termina en 3 días" o "empieza en 2 días") y acciones (editar y borrar como íconos con `aria-label`).
   - En móvil, tarjetas apiladas.
   - Sin `min-w` ni scroll horizontal; usar `px-4`. Tiene que caber a 1536 px con la fuente raíz de 20 px.
   - Se mantiene la lógica de editar, borrar y activar que ya existe, con los mismos ids y data-*.
3. **Formulario (modal actual)**:
   - El "Alcance" queda con 3 opciones: `Toda la tienda · Categorías · Productos`.
   - Con **Productos** aparece un selector: un buscador (por nombre) y una lista con scroll (`max-h-[320px] overflow-y-auto`). Cada fila tiene checkbox, foto de 40 px, nombre, precio y la categoría en `text-muted`. Arriba de la lista va "N seleccionados" con un botón "Quitar todos", y los seleccionados se muestran primero.
   - La fuente es `getState().products`, todos los productos, incluidos los borradores.
   - Al guardar se manda `product_ids` y `categories: []`; con Categorías se manda `product_ids: []`.
   - Validación: con Productos hay que elegir al menos uno ("Elige al menos un producto o cambia a 'Toda la tienda'.").
   - La vista previa ("Aplica a N productos…") usa la misma regla.
4. Se cambia `text-faint` por `text-muted` en el texto. El modal debe cerrarse con Escape si todavía no lo hace.

## Atajo opcional, solo si sale barato
En Productos (`adminProductCard.js`), si el producto tiene una promo activa, mostrar una pastilla pequeña `-20% hasta 5 ene` junto al precio. Si ya se muestra algo parecido, se deja como está.

## Calidad
- Todo texto que viene de la BD pasa por `escapeHtml`/`esc`.
- La fuente raíz es de 20 px: para anchos reales usar `min-[...px]`.
- `node scripts/test.mjs` y `npx vite build` tienen que pasar.

# Rediseño de la tienda en celular — diseño

Fecha: 2026-12-16 · Dueño: Ernesto · Maquetas: `.superpowers/brainstorm/51505-1797456712/content/`
(`home-entrada.html`, `filtros.html`, `pagina-producto.html`, `bolsa-checkout.html`; las elegidas se citan abajo).

## Por qué

A la gente le cuesta comprar desde el celular:
- **Se pierden al entrar.** El inicio abre con un anuncio grande; ver una prenda requiere bajar más de dos pantallas. La lupa del buscador ya ayudó.
- **Los filtros confunden.** En "Ver todo" el panel mezcla las tallas de toda la tienda (letra, cintura, calzado, ml) y pide escribir precios.
- **La página de producto no deja ver la prenda.** El dueño manda links de producto por WhatsApp para que vean las fotos "con más detalle", pero la foto ocupa un tercio de la pantalla y en celular no hay zoom.
- **Bolsas abandonadas.** El dueño quiere que más bolsas terminen en pedido, y quiere **saber cuántas se abandonan** (hoy no hay ninguna medición).

Éxito = menos pasos para llegar a una prenda y para terminar un pedido, y un número semanal de bolsas abandonadas que el dueño puede ver.

## Metas / no metas / anti-metas

- **Metas:** inicio, filtros, producto, bolsa y checkout en celular según las maquetas elegidas; medir el embudo bolsa → checkout → pedido; que "Los favoritos" salga de visitas reales.
- **No metas:** las tarjetas de prenda del catálogo (el dueño las quiere como están: cada "Playera Rusty" es un estampado distinto, no se agrupan colores); el escritorio (no debe romperse, pero no se rediseña); el admin salvo la vista del embudo y la foto de categoría; pagos en línea.
- **Anti-metas (sería un fracaso aunque funcione):** perder el estilo actual que al dueño le gusta (etiquetas mono en mayúsculas con tracking, títulos Manrope extrabold, azul `--color-brand`); romper el envío de pedidos (Turnstile + Edge Function, rama de seguridad recién publicada); guardar datos personales en la medición; subir el consumo de Storage/egress de Supabase (ver nota de cached egress).

## Restricciones

- Vanilla JS + Tailwind, páginas en `src/pages/*`, layout en `src/components/layout.js`. Reutilizar lo que existe (galería con swipe en `product.js`, barra fija `#pdp-sticky`, hoja inferior `bottom-sheet` de filtros, `formatMoney`, `BRAND.freeShippingMin`, cotizador de envío `shippingBlock.js`).
- **Se publica todo junto** (decisión del dueño): una rama `rediseno-movil`, se enseña completa en localhost, y con el OK se fusiona a `main` (desplegar = push a main).
- Tocar Supabase cuenta como producción: la tabla de medición se prueba con `set role` + rollback y se enseña antes de aplicarla.
- El contenido del hero viene de `site_content` (admin → Contenido, filas `content.v=2`); el anuncio debe seguir saliendo de ahí.
- Textos en español, en el tono actual. Sin cifras inventadas.

## Enfoques considerados (cómo construirlo)

1. **Por pantalla, publicando cada una** — mejoras antes y fallos más fáciles de aislar. *No elegido.*
2. **Todo junto, una sola publicación** — **elegido por el dueño**: quiere revisar y lanzar el rediseño completo de una vez. Mitigación del riesgo: el checkout se prueba de punta a punta (pedido real de prueba por la Edge Function) antes del OK.
3. **Prueba A/B** — descartado: no hay medición de visitas para decidir un ganador.

Medición: **tabla propia en Supabase** en vez de una herramienta de analítica de terceros (no existe ninguna hoy; Vercel Analytics no da eventos propios en plan gratuito; evita scripts y avisos de cookies). *Llamada de Claude.*

## Lo que se decidió, pantalla por pantalla

### Inicio (maqueta `home-entrada.html`, opción A)
- Primera pantalla, en este orden: **barra de búsqueda visible** (no solo lupa; abre el mismo buscador que hoy) → **fila de círculos con foto, una por cada categoría activa** (desplazable horizontal, en el orden de categorías del admin) → **anuncio** del hero, más bajo que hoy (~150–200px de alto, foto con texto encima y su enlace; sigue leyendo `site_content` y conserva el carrusel si hay varias diapositivas) → **"Los favoritos"** (se conserva el nombre: sale de lo más visto, no de ventas) con "Ver todo →".
- **Foto de cada círculo editable en el admin (decisión del dueño):** en Admin → Categorías, cada categoría gana un campo "Foto del círculo" para subirla o cambiarla. Columna nueva nullable en `categories` (p. ej. `image_url`). **Fotos de arranque (decisión del dueño):** el constructor elige una foto por categoría de bancos con licencia de uso comercial gratuita (Unsplash o Pexels), que combinen con el diseño (luz natural, fondos neutros, misma temperatura de color, prenda protagonista, sin logos de marcas ajenas ni caras en primer plano). Se guardan en `public/img/` (no en el Storage de Supabase), cuadradas ~300px webp (el círculo lo hace el CSS), con la fuente anotada en un comentario o archivo de créditos. El dueño las ve en la demo local y puede reemplazar cualquiera desde el admin. Si una categoría nueva no tiene foto, se usa la primera foto de su producto más reciente. La imagen se reduce en el navegador antes de subirla (webp, ~300px) para no llenar el Storage del plan gratuito.
- Las cuatro fotos grandes de categoría (`categoryTiles` / Admin → Contenido) siguen existiendo para escritorio; en celular la fila de círculos las sustituye.
- Lo que hoy va después (cifras 31 años/265 piezas, manifiesto, etc.) puede quedarse más abajo; no debe ir antes de lo anterior. *Llamada de Claude:* las cifras pasan debajo de "Los favoritos".
- **"Los favoritos" con visitas reales (decisión del dueño, tras auditoría de Fable).** Hoy el conteo vive solo en el `localStorage` de cada aparato (`src/store/products.js:402-430`), y el visitante nuevo ve los 6 productos más recientes (hoy: 4 colores del mismo polo). Se cambia a:
  - Tabla `product_views(product_id, day, count)` (día en America/Mexico_City) y RPC `SECURITY DEFINER` con `rate_check` que suma +1; anon sin acceso a la tabla.
  - `trackProductView` cuenta **una vez por producto y sesión** (`Set` en `sessionStorage`), no cuenta si `state.isAdminAuthed`, y no se dispara en las reconstrucciones de la ficha (`forceRebuild`).
  - `getMostViewedProducts` lee el top de los **últimos 30 días** (RPC de lectura o vista con solo `product_id` y total), excluye borradores y agotados (`isInStock`), y deja **un producto por nombre** (sin 4 colores del mismo modelo).
  - Respaldo mientras no haya visitas suficientes: completar con los más recientes, también uno por nombre; no mezclar visualmente nada más.
  - **Textos:** se quitan "Más vendido" y "LO MÁS PEDIDO" (`home.js:35`, `:160-165`, `index.html:343-348`) y el subtítulo pasa a algo cierto, p. ej. "Lo que más están viendo nuestros clientes este mes." (texto final: propuesta del constructor, en la demo).
  - Retención: borrar filas de más de 180 días (pg_cron).
- El acomodo nuevo es solo celular (`< md`); escritorio se queda como está. El conteo real de visitas y los textos corregidos aplican a ambos.

### Filtros del catálogo (maqueta `filtros.html`, opción B)
- Se conserva la hoja inferior "Filtrar" y el botón "Ver N productos". Tallas y colores **ya** se limitan a la categoría activa y los colores ya llevan nombre (`catalog.js:507`, `:585-593`); eso no se rehace.
- **Precio con botones de rango** en vez de dos casillas de texto. Rangos *llamada de Claude*: calcularlos sobre los productos visibles a partir de los precios reales (tres tramos por terciles redondeados a $50), no fijos. Aplica también a escritorio (es el mismo panel).
- **En "Ver todo"** (sin categoría) y en páginas de marca con varias categorías: la hoja muestra primero la elección de categoría; tallas, precio y color aparecen al elegir una. En escritorio la columna ya lista categorías arriba; basta con ocultar tallas hasta elegir. *Llamada de Claude, aceptada por el dueño.*
- Si algún punto de color sigue gris es un nombre fuera de `src/utils/colors.js`: revisar los nombres reales en la base y completar el mapa.
- Las tarjetas del catálogo **no se tocan**.

### Página de producto (maqueta `pagina-producto.html`, opción A)
- **Foto protagonista:** galería a todo el ancho en celular, proporción 4:5, sin márgenes laterales; puntos de posición (ocultos si hay una sola foto). Se reutiliza el swipe actual.
- **Tocar la foto abre visor a pantalla completa con zoom** (pellizco y doble toque; cerrar con ✕ o deslizando hacia abajo). Hoy el zoom solo existe en `md+`.
- **Título limpio (decisión del dueño):** "Ragnar Vintage" en vez de "Oggi - Ragnar Vintage 2611139.", sin palabra de tipo al frente. Arriba, en la etiqueta mono chica: "OGGI · PANTALONES". El código pasa a "Detalles del producto". Para el dueño jeans y pantalones son lo mismo; se usa el nombre de la categoría tal cual. Al mostrar (sin cambiar datos ni `<title>`/SEO): quitar el prefijo "Marca - " y un número final de 5+ dígitos y el punto final. Solo afecta el título visible de la página de producto.
- **Botón "Agregar a la bolsa" fijo abajo** siempre visible en celular (hoy aparece al bajar), encima de la barra de navegación inferior (que se queda en producto), con **botón chico de WhatsApp** a su lado. Se quita el botón grande "Consultar por WhatsApp"; se queda el enlace "¿No encuentras tu talla?" y el de agotado.
- Se mantiene el estilo actual (mono, Manrope, azul).

### Bolsa (maqueta `bolsa-checkout.html`, "Nueva")
- Título chico ("Tu bolsa" + "N piezas") en vez del título gigante.
- **Barra de envío gratis** arriba: "Te faltan $X para el envío gratis" con progreso hacia `BRAND.freeShippingMin` ($1,499); al alcanzarlo, "Tu envío es gratis".
- Renglones con foto, nombre, talla · color, − cantidad +, precio.
- Aviso corto: "Sin pago en línea: confirmas y pagas por WhatsApp. Cambios en 8 días."
- **Barra fija abajo** con subtotal y botón "Continuar · $total". En bolsa y checkout se oculta la barra de navegación inferior (WhatsApp / Tienda / Bolsa) para dejar el botón solo. *Llamada de Claude.*
- **El cupón se queda en la bolsa**, como hoy (`cart.js:303`); se ubica debajo de los renglones, antes del aviso. El checkout lo sigue leyendo como hoy.
- Recomendados siguen existiendo, debajo de todo.

### Checkout por pasos (maqueta `bolsa-checkout.html`, opción B)
- Tres pantallas dentro de `/checkout` con barra de progreso y "Paso N de 3":
  1. **Tus datos:** nombre y WhatsApp.
  2. **¿Cómo lo recibes?:** envío a domicilio ("precio según tu código postal") o recoger en tienda (gratis, sucursales **Centro · Villa de Álvarez**), y cómo pagas (transferencia / pago al recoger) con las mismas reglas de hoy.
  3. **Dirección:** solo si eligió envío; con recoger en tienda se salta y el paso 2 termina en el envío del pedido. Incluye correo (obligatorio con envío, como hoy), CP, calle, número, colonia, ciudad, estado, referencias. **Aquí aparece la cotización real** y la elección Estándar/Express del cotizador actual (necesita CP, estado y ciudad). Resumen (desplegable "N piezas · $total") disponible en el último paso.
- Botón fijo abajo: "Siguiente" en pasos intermedios, **"Enviar pedido por WhatsApp"** (verde) en el último.
- **Errores (corrección de noviembre):** cada campo valida al salir de él y muestra su mensaje debajo; "Siguiente"/"Enviar" nunca se apagan sin razón: si falta algo, encima del botón dice **"Falta: …"** con los campos y lleva el foco al primero.
- **Primer campo arriba (corrección de noviembre):** sin título gigante; el primer campo queda en la primera pantalla.
- "Atrás" regresa al paso anterior sin perder lo escrito; el botón atrás del navegador también (un estado de historial por paso; verificar que el router no re-renderice `/checkout` en cada `popstate`). Lo escrito se guarda en `sessionStorage` (hoy no se guarda nada) y se borra al enviar el pedido.
- Turnstile, `place_order` vía Edge Function, el mensaje de WhatsApp y el cotizador **no cambian de lógica**; solo se reacomoda la vista.
- Escritorio: puede seguir en una sola página (*llamada de Claude*), mientras no se rompa.

### Medición de bolsas abandonadas
- Tabla nueva `checkout_funnel` (o nombre equivalente): `id`, `session_id` (uuid aleatorio en `localStorage`, sin datos personales), `step` (`cart_view` con artículos, `checkout_step1`, `checkout_step2`, `checkout_step3`, `order_sent`), `delivery` (`envio`/`recoger`, nullable), `created_at`. Un registro por sesión y paso (único `session_id, step`).
- **El `session_id` se renueva después de `order_sent`** (y a los 30 días sin uso), para que un cliente que vuelve y abandona sí cuente. *Llamada de Claude.*
- **Escritura por RPC `SECURITY DEFINER` con `rate_check`**, como las demás escrituras anónimas: anon no tiene INSERT directo en ninguna tabla (`supabase/anon-writes.sql`, `supabase/checks/security-hardening.sql:29`) y eso no se cambia. La tabla: sin acceso anon; admin puede leer. Validar `step` con check. Probar con `set role` + rollback.
- La página la escribe en segundo plano; si falla, no afecta la compra.
- **Escritorio** (checkout de una página) registra solo `cart_view`, `checkout_step1` (al abrir checkout) y `order_sent`.
- **Vista en admin → Reportes:** embudo de los últimos 7 y 30 días: sesiones con bolsa → empezaron checkout → paso 2 → pedido enviado; el paso 3 se mide solo entre quienes eligieron envío (recoger en tienda no cuenta como abandono en el paso 3). "Bolsas abandonadas" = sesiones con bolsa sin `order_sent`. Fechas en America/Mexico_City.
- Retención: *llamada de Claude* — borrar registros de más de 180 días (pg_cron ya se usa).

## Lo que queda al constructor
- Componentes y clases exactas, respetando el sistema actual.
- Animaciones (sutiles, con `prefers-reduced-motion`).
- Cómo implementar el visor con zoom (sin dependencias nuevas si es razonable).
- Verificar el posible desbordamiento horizontal visto en capturas headless a 390px (contenido cortado a la derecha) en un celular real o emulación móvil; corregir si es real.
- Pruebas: las existentes deben pasar; agregar las de validación por paso y de la lógica de rangos de precio/nombre mostrado.

## Verificación antes del OK del dueño
- Recorrido completo en emulación de iPhone y Android (360 y 390 px): inicio → categoría → filtro → producto → zoom → agregar → bolsa → checkout (envío y recoger) → pedido de prueba enviado y visible en admin.
- Embudo en admin muestra los pasos del recorrido de prueba.
- Una visita de prueba a una ficha suma 1 en `product_views` (y no suma al recargar ni con sesión de admin).
- Escritorio revisado en 1440px sin regresiones.

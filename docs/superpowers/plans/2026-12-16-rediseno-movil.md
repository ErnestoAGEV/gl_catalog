# Rediseño de la tienda en celular — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Inicio, filtros, producto, bolsa y checkout rediseñados para celular; "Los favoritos" con visitas reales; embudo de bolsas abandonadas en el admin.

**Architecture:** Vanilla JS que pinta HTML por plantillas (`src/pages/*`), estado en `src/store/*`, utilidades puras en `src/utils/*` probadas con `node:assert` desde `scripts/test.mjs`. Dos tablas nuevas en Supabase escritas solo por RPCs `SECURITY DEFINER` con `rate_check`. El shell estático de la home en `index.html` es copia a mano salvo las regiones `<!--hc:x-->` que reescribe `scripts/prerender.mjs`.

**Tech Stack:** Vite 6, Tailwind 4, supabase-js 2, Postgres (Supabase), pg_cron, sharp (solo script de fotos).

**Spec:** `docs/superpowers/specs/2026-12-16-rediseno-movil-design.md`

## Global Constraints

- Rama `rediseno-movil`. Nada se publica ni se aplica en Supabase sin OK del dueño tras la demo en localhost; se publica todo junto (merge a `main` + push).
- Estilo actual intacto: etiquetas `font-mono text-[11px] tracking-[0.2em+] uppercase`, títulos `font-display font-extrabold`, azul `text-brand` / `--color-brand #214fc7`, tinta `--color-ink #15171C`.
- Cambios de acomodo solo en celular (`max-md:` / `md:hidden`); escritorio (≥768px) sin regresiones. Excepciones explícitas: precio por rangos en filtros, textos de "Los favoritos", conteo real de visitas.
- Las tarjetas de prenda del catálogo (`catalogCard.js`) no se tocan.
- anon nunca recibe INSERT/SELECT directo en tablas nuevas (`supabase/checks/security-hardening.sql:29` debe seguir pasando).
- Sin datos personales en medición. Fechas de reportes en `America/Mexico_City`.
- Subidas a Storage con `cacheControl: '31536000'`; fotos de categoría ≤300px webp.
- Turnstile, `saveOrder`/`place_order`, el mensaje de WhatsApp y `quoteShipping` no cambian de lógica.
- Envío gratis desde `BRAND.freeShippingMin` (no escribir 1499 a mano). Sucursales: "Centro · Villa de Álvarez".
- Textos en español; nada de cifras inventadas; quitar "Más vendido" y "LO MÁS PEDIDO".
- Todo cambio en `src/pages/home/` fuera de regiones `hc:` se copia al shell de `index.html`; verificar con `grep` sobre `dist/index.html` tras `npm run build`.
- `npm test` y `npm run build` pasan al final de cada tarea.

## Review Focus

1. **Recargar o volver atrás en una ficha** no debe sumar otra visita; el admin con sesión no suma. → test en Task 2 (`shouldCountView`).
2. **Atrás del navegador, recarga o upsell dentro del checkout** dejan al cliente en el paso correcto sin borrar lo escrito; atrás desde el paso 1 vuelve a la bolsa; Adelante no salta validación. → tests de `clampStep` en Task 8 + prueba manual del paso 6.
3. **Recoger en tienda** salta el paso 3 y el pedido sale desde el paso 2; el embudo no lo cuenta como abandono del paso 3. → tests en Task 8 (`stepsFor`, `clampStep`) y Task 9 (`step3Base`).
4. **Producto con una sola foto o perfume** (fondo blanco, `contain`): sin puntos, el visor abre igual. → test manual en Task 6 + `galleryDots(1) === ''`.
5. **Sin visitas registradas aún / RPC caída**: "Los favoritos" no queda vacío ni repite 4 colores del mismo modelo. → test en Task 2 (`rankFavorites` con `top=[]`).

---

### Task 1: SQL de medición y foto de categoría (sin aplicar)

**Files:**
- Create: `supabase/metricas.sql`
- Create: `supabase/checks/metricas.sql`

**Interfaces:**
- Produces (RPCs, todos `set search_path = public, pg_temp`):
  - `track_product_view(p_product_id uuid) returns void` — anon/authenticated; `if public.is_admin() then return; end if;` (cubre la carrera de sesión de admin en carga directa); `rate_check('view_ip', request_ip())` falso → return silencioso; upsert `+1` en `product_views(product_id, day)` con `day = (now() at time zone 'America/Mexico_City')::date`; ignora ids que no existen en `products`.
  - `top_viewed_products(p_days int default 30, p_limit int default 24) returns table(product_id uuid, views bigint)` — anon/authenticated, `stable`, solo agregados; acota `p_days` a 1..90 y `p_limit` a 1..50; join a `products` excluyendo `badge = 'Borrador'`.
  - `track_checkout_step(p_session uuid, p_step text, p_delivery text default null) returns void` — anon/authenticated; `rate_check('funnel_ip', request_ip())`; `insert … on conflict (session_id, step) do update set delivery = coalesce(excluded.delivery, checkout_funnel.delivery)`.
  - `checkout_funnel_report(p_days int) returns table(step text, delivery text, sessions bigint, since timestamptz)` — `security definer`; si `not public.is_admin()` → `raise exception` (así hereda la exigencia de MFA de `admin-mfa.sql`); `since` = `min(created_at)` de toda la tabla. Las tablas no necesitan política de select: solo se leen por este RPC.
- Produces (tablas): `product_views(product_id uuid references products(id) on delete cascade, day date, count int not null default 0, primary key (product_id, day))`; `checkout_funnel(id bigint generated always as identity primary key, session_id uuid not null, step text not null check (step in ('cart_view','checkout_step1','checkout_step2','checkout_step3','order_sent')), delivery text check (delivery in ('envio','recoger')), created_at timestamptz not null default now(), unique (session_id, step))`; columna `categories.image_url text null`.

- [ ] **Step 1:** Leer `supabase/security-base.sql` (`rate_check`, `request_ip`, `security_limits`) y `supabase/coupons.sql:37-60` como patrón. Escribir `metricas.sql`: tablas, RLS activado en ambas, `revoke all … from anon, authenticated` (sin políticas: solo los RPCs las tocan), filas `security_limits` `('view_ip', 120, interval '10 minutes')` y `('funnel_ip', 60, interval '10 minutes')` con `on conflict do nothing`, los 4 RPCs con `revoke all … from public` y `grant execute` (anon+authenticated salvo el reporte: solo authenticated), `alter table categories add column if not exists image_url text`, y dos jobs pg_cron diarios que borran filas con más de 180 días (`cron.schedule('metricas-retencion', '15 9 * * *', …)`; revisar cómo `newsletter-correos.sql` registra sus jobs y copiar el patrón).
- [ ] **Step 2:** Escribir `checks/metricas.sql` con el patrón del repo (`supabase/checks/coupons.sql:1-12`): un bloque `do $$ … $$` que, con `set local role anon` y `request.jwt.claims`/`request.headers` falsos (patrón en `checks/security-hardening.sql`), asserta: anon no puede `select` ni `insert` en `product_views`/`checkout_funnel`; `track_product_view` dos veces sobre un producto real deja `count = 2`; con claims de admin no suma; `track_checkout_step` repetido deja 1 fila y una segunda llamada con `delivery` la actualiza; `checkout_funnel_report` como anon lanza error; termina en `raise exception 'CHECK_OK'` para deshacer todo.
- [ ] **Step 3:** **Gate del dueño.** (a) Pedir permiso para la prueba en seco: un solo `execute_sql` con el contenido de `metricas.sql` seguido del bloque del check; debe terminar en el error `CHECK_OK` (todo se deshace, DDL y cron incluidos). (b) Pedir permiso aparte para aplicar antes de la demo (tablas y columna nuevas; los clientes no lo notan): `apply_migration` con `metricas.sql`, y después correr `checks/security-hardening.sql` → `CHECK_OK`.
- [ ] **Step 4: Commit** `feat(metricas): visitas reales, embudo del checkout y foto de categoria (SQL)`.

### Task 2: Visitas reales en "Los favoritos" + cliente de medición

**Files:**
- Create: `src/utils/metrics.js`, `scripts/test-metrics.mjs`
- Modify: `src/store/products.js:402-430`, `src/store/index.js:3`, `src/core/startApp.js:100,701` (firma de `/` incluye `s.topViewedRev`), `src/pages/home/home.js:19-45,160-176`, `index.html:343-348` (y cualquier otra copia de "LO MÁS PEDIDO"/"Más vendido"), `scripts/test.mjs`
- Create: `src/store/metrics.js`

**Interfaces:**
- Produces (puras, `src/utils/metrics.js`):
  - `shouldCountView(productId: string, seen: Set<string>, isAdmin: boolean, isBot: boolean) -> boolean` — `isBot` = `navigator.webdriver || /bot|crawl|spider|lighthouse/i.test(navigator.userAgent)`; el RPC además ignora admins en servidor.
  - `rankFavorites(products: Product[], top: {product_id: string, views: number}[], limit: number, isInStock: (p) => boolean) -> Product[]` — excluye `badge === 'Borrador'` y agotados; ordena por `views` desc; uno por nombre (`p.name.trim().toLowerCase()`); completa con el resto en el orden recibido (`created_at desc`), también uno por nombre.
  - `funnelSessionId(storage: Storage, now: number) -> string` — lee `gl_funnel_sid` `{id, ts}`; si falta o `now - ts > 30 días` crea `crypto.randomUUID()`; actualiza `ts`.
- Produces (`src/store/metrics.js`): `loadTopViewed(): Promise<void>` (guarda en `state.topViewed`, emite), `trackProductView(productId)`, `trackFunnelStep(step: string, opts?: {delivery?: 'envio'|'recoger'}): void` (fire-and-forget, nunca lanza), `rotateFunnelSession(): void`.
- `getMostViewedProducts(limit)` sigue existiendo con la misma firma, ahora vía `rankFavorites(state.products, state.topViewed || [], limit, isInStock)`.

- [ ] **Step 1: Test que falla** en `scripts/test-metrics.mjs`:
```js
const seen = new Set()
assert.equal(shouldCountView('a', seen, false, false), true)
assert.equal(shouldCountView('a', seen, false, false), false)   // misma sesión
assert.equal(shouldCountView('b', new Set(), true, false), false) // admin
assert.equal(shouldCountView('c', new Set(), false, true), false) // bot
const P = (id, name, extra = {}) => ({ id, name, badge: '', ...extra })
const prods = [P('1','Polo WP'), P('2','Polo WP'), P('3','Jean R'), P('4','Draft',{badge:'Borrador'}), P('5','Sin stock')]
const inStock = (p) => p.id !== '5'
assert.deepEqual(rankFavorites(prods, [{product_id:'3',views:9},{product_id:'5',views:50},{product_id:'4',views:40}], 3, inStock).map(p=>p.id), ['3','1'])
assert.deepEqual(rankFavorites(prods, [], 6, inStock).map(p=>p.id), ['1','3'])
```
  y `funnelSessionId` con un `Storage` falso: mismo id dentro de 30 días, id nuevo a los 31. Importar en `scripts/test.mjs`.
- [ ] **Step 2:** `node scripts/test-metrics.mjs` → falla (módulo no existe).
- [ ] **Step 3:** Implementar `src/utils/metrics.js` y `src/store/metrics.js`. `trackProductView` usa un `Set` respaldado en `sessionStorage` clave `gl_viewed_session` y `state.isAdminAuthed`, y llama `supabase.rpc('track_product_view', { p_product_id })` sin `await` en el flujo de la página (errores a `console.warn`). Mover `trackProductView` fuera de `products.js`, borrar `getProductViewCounts` y la clave `productViews` si nadie más la usa (grep). `loadTopViewed` se llama donde arranca la carga pública de productos (buscar `loadProducts(` en `src/core/startApp.js`), incrementa `state.topViewedRev` y emite; agregar `s.topViewedRev` a la firma de `'/'` (`startApp.js:701`) para que la home en caché se reconstruya.
- [ ] **Step 4:** Textos: en `home.js` quitar la tarjeta "Más vendido" (`topProductCard`, ya no se usa `getMostViewedProducts(1)`), cambiar "LO MÁS PEDIDO" por "Lo más visto" y el subtítulo por "Lo que más están viendo nuestros clientes este mes."; mismo cambio en el shell de `index.html`. El título de sección "Los favoritos" se queda.
- [ ] **Step 5:** `npm test` → PASS; `npm run build` → PASS y `grep -c "LO MÁS PEDIDO\|Más vendido" dist/index.html` → `0`.
- [ ] **Step 6: Commit** `feat(home): los favoritos salen de visitas reales`.

### Task 3: Inicio en celular — buscador, círculos de categoría, anuncio compacto

**Files:**
- Create: `public/img/cat-circle/<slug>.webp` (uno por categoría activa), `public/img/cat-circle/CREDITOS.md`, `scripts/test-home-circles.mjs`
- Modify: `src/pages/home/homeSections.js`, `src/pages/home/home.js`, `scripts/prerender.mjs:549-610`, `index.html` (shell), `scripts/test.mjs`

**Interfaces:**
- Consumes: `categories.image_url` (Task 1), `getActiveCategories()`.
- Produces: `categoryCirclesHtml(categories: {name: string, image_url?: string|null}[], fallbackImage: (name) => string|null) -> string` en `homeSections.js` (pura). Cada círculo: `<a href="/categoria/${encodeURIComponent(name)}">` con imagen 64×64 `rounded-full object-cover` y nombre debajo `text-[12px] font-semibold`; si no hay imagen ni respaldo, círculo `bg-fog` con la inicial. Imagen local por defecto: `/img/cat-circle/${slug}.webp` con `slug = name` sin acentos, minúsculas, espacios→`-`.

- [ ] **Step 1: Test que falla** `scripts/test-home-circles.mjs`: con `[{name:'Pantalones',image_url:null},{name:'Perfumes Dama',image_url:'https://x/y.webp'}]` el HTML contiene `href="/categoria/Pantalones"`, `src="/img/cat-circle/pantalones.webp"`, `src="https://x/y.webp"`, y escapa `<` en nombres (`escapeHtml`).
- [ ] **Step 2:** Correr → FAIL.
- [ ] **Step 3:** Implementar `categoryCirclesHtml`. Prioridad de imagen: `image_url` → archivo local `/img/cat-circle/<slug>.webp` → `fallbackImage(name)` (primera foto del producto más reciente de esa categoría). Como la existencia del archivo local no se puede saber en runtime, la lista de slugs con foto local se exporta como `CIRCLE_IMAGES` (Set) desde `homeData.js` y se actualiza al agregar fotos.
- [ ] **Step 4:** Fotos: por cada categoría activa (consultar `select name from categories where active order by display_order`), elegir en Unsplash o Pexels una foto con licencia comercial gratuita según el spec (luz natural, fondo neutro, prenda protagonista, sin logos ajenos ni caras en primer plano, tonos cálidos-neutros parecidos entre sí). Descargar a una carpeta temporal fuera del repo, recortar a cuadrado 300×300 y exportar webp q≈80 con `sharp` (script en el scratchpad, no en el repo), copiar a `public/img/cat-circle/`. Anotar en `CREDITOS.md`: categoría, autor, URL, licencia. Llenar `CIRCLE_IMAGES`.
- [ ] **Step 5:** Home en celular (`< md`), orden nuevo arriba de todo: barra `<button data-hsearch-open>` de ancho completo con lupa y el texto "¿Qué buscas? Jeans, polos, perfume…" (reusa el buscador de `headerSearch.js`), región `${region('circles', categoryCirclesHtml(…))}` en una fila `overflow-x-auto snap-x` (`md:hidden`), luego el hero compacto: hoy son dos regiones separadas, texto (`heroLeftHtml`) y foto cuadrada (`heroRightHtml`), dentro de un contenedor `min-h-[420px]` (`index.html:136`); en `< md` se superponen con clases `max-md:` en esas plantillas y en el contenedor (foto `max-md:h-[200px]` de fondo, texto encima con degradado), sin duplicar diapositivas ni cambiar el carrusel ni `site_content`; revisar que el preload del LCP (`index.html:24-32`) siga apuntando a la foto del hero, luego "Los favoritos", luego cifras. Escritorio: sin cambios (el mosaico `tiles` sigue en `md:`).
- [ ] **Step 6:** `prerender.mjs`: pedir `select=name,image_url&active=eq.true&order=display_order.asc` y reemplazar la región `circles` con la misma plantilla (patrón `put(homeShellContent, 'tiles', …)`). Copiar el nuevo orden del shell a `index.html` con el marcador `<!--hc:circles--><!--/hc:circles-->`.
- [ ] **Step 7:** `npm test`, `npm run build` → PASS; `grep -c "hc:circles" dist/index.html` → `2`; `grep -c "cat-circle" dist/index.html` ≥ número de categorías activas.
- [ ] **Step 8: Commit** `feat(home): buscador y circulos de categoria arriba en celular`.

### Task 4: Admin → Categorías: foto del círculo

**Files:**
- Modify: `src/utils/resizeImage.js:39`, `src/store/categories.js`, `src/store/index.js`, `src/pages/admin/adminCategories.js`, `scripts/test-resize-image.mjs`

**Interfaces:**
- Produces: `resizeForUpload(file, { maxSide = 1400 } = {})` (default igual que hoy); `uploadCategoryImage(file: File) -> Promise<{ url: string|null, error: string|null }>` en `store/categories.js` (patrón `uploadSiteImage`: `ensureAdminAccess`, `resizeForUpload(file, { maxSide: 300 })`, bucket `site-content`, ruta `categorias/${Date.now()}-${safeName}`, `cacheControl: '31536000'`).
- Consumes: `updateCategory(id, { image_url })` existente.

- [ ] **Step 1: Test** en `test-resize-image.mjs`: extraer de `resizeForUpload` una pura `uploadTarget(file: {type, width, height}, { maxSide = 1400 } = {}) -> {width, height}` y probar que `uploadTarget({type:'image/jpeg',width:1200,height:1600},{maxSide:300})` → `{width:225,height:300}` y que sin opciones da 1050×1400. FAIL primero (la función no existe).
- [ ] **Step 2:** Implementar el parámetro y `uploadCategoryImage`.
- [ ] **Step 3:** UI: en cada renglón de `adminCategories.js`, a la izquierda del nombre, miniatura 40×40 `rounded-full` (imagen guardada, o local de `CIRCLE_IMAGES`, o inicial) que es un botón "Cambiar foto" con `<input type="file" accept="image/*" hidden>`; al elegir: `uploadCategoryImage` → `updateCategory` → `showToast('Foto actualizada','success')` → `renderList()`. Botón "Quitar foto" (pone `image_url: null`) solo si hay `image_url`. Errores con `showToast(…,'error')`.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS.
- [ ] **Step 5: Commit** `feat(admin): foto del circulo por categoria`.

### Task 5: Filtros — precio por rangos y categoría primero

**Files:**
- Create: `src/utils/priceRanges.js`, `scripts/test-price-ranges.mjs`
- Modify: `src/pages/catalog/catalog.js:133-170,500-600,770-780`, `scripts/test.mjs`

**Interfaces:**
- Produces: `priceRanges(prices: number[]) -> {label: string, min: number|null, max: number|null}[]` — con <6 precios distintos devuelve `[]` (no se muestra la sección); si no, cortes en terciles redondeados a $50 (`Math.round(x/50)*50`), rangos sin traslape para el filtro inclusivo: `{min:null,max:X-1}`, `{min:X,max:Y-1}`, `{min:Y,max:null}`; etiquetas `Menos de $X`, `$X a $Y`, `$Y o más` con `formatMoney`; cortes iguales se fusionan.

- [ ] **Step 1: Test que falla:**
```js
assert.deepEqual(priceRanges([195,195,275]), [])
const r = priceRanges([195,250,275,350,450,550,550,680,899])
assert.equal(r.length, 3)
assert.equal(r[0].min, null); assert.equal(r[2].max, null)
assert.ok(r[0].max % 50 === 0 && r[1].max % 50 === 0)
assert.ok(r[0].label.startsWith('Menos de $'))
// cada precio cae en un solo rango (el filtro es inclusivo en ambos extremos, catalogFilters.js:43-44)
for (const x of [195,250,275,350,450,550,680,899]) assert.equal(r.filter(g => (g.min == null || x >= g.min) && (g.max == null || x <= g.max)).length, 1)
```
- [ ] **Step 2:** Correr → FAIL. **Step 3:** Implementar.
- [ ] **Step 4:** En el panel: reemplazar las casillas Mín./Máx. por chips de `priceRanges(precios de los productos visibles antes del filtro de precio)`; un chip activo a la vez; siguen escribiendo los mismos `minPrice`/`maxPrice` del estado de filtros (los inputs pasan a `hidden`) para no tocar el filtrado, la URL ni "Limpiar". Aplica a celular y escritorio.
- [ ] **Step 5:** "Categoría primero": cuando no hay una sola categoría activa (vista "Ver todo" o marca con varias categorías), la hoja móvil muestra arriba una lista de categorías (las mismas de la fila de chips) y oculta Talla/Color/Precio con el texto "Elige una categoría para filtrar por talla y precio."; al elegir, se aplica la categoría (mismo camino que los chips) y aparecen los filtros. En escritorio: ocultar solo Talla en ese caso.
- [ ] **Step 6:** `npm test`, `npm run build` → PASS. Revisión manual: en Jeans aparecen solo cinturas y rangos; en "Ver todo" la hoja pide categoría.
- [ ] **Step 7: Commit** `feat(catalogo): precio por rangos y categoria primero en filtros`.

### Task 6: Página de producto — foto protagonista, visor con zoom, título limpio

**Files:**
- Modify: `src/utils/productCopy.js`, `src/pages/product/product.js:20-25,285-330,341,374-400,520-530,790-810`, `src/style.css` (o donde vivan `.gallery-stage`/`.pdp-gallery`), `scripts/test-product-copy.mjs`
- Create: `src/pages/product/lightbox.js`

**Interfaces:**
- Produces: `displayName(name: string) -> string` en `productCopy.js`: `productModel(name)` sin número final de 5+ dígitos ni punto final ("Oggi - Ragnar Vintage 2611139." → "Ragnar Vintage"; "Playera" → "Playera"; "Rusty - Playera" → "Playera"). `galleryDots(count: number) -> string` (`''` si `count < 2`). `openLightbox(images: string[], startIndex: number, alt: string) -> void` en `lightbox.js`.

- [ ] **Step 1: Test que falla** en `test-product-copy.mjs`: los tres ejemplos de `displayName`, más `'Oggi - Chinos 900'` → `'Chinos 900'` (3 dígitos se quedan) y `galleryDots(1) === ''`, `galleryDots(3)` contiene 3 `<i`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar.
- [ ] **Step 4:** Título: `<h1>` usa `splitName(escapeHtml(displayName(product.name)))` sin el punto final que agrega `splitName` (quitar el `.` de las tres ramas). Eyebrow: `${marca} · ${tipo}` con `productBrand(product.name)` en mayúsculas mono (sustituye `safeType` solo). El nombre completo con código se agrega como primera línea de "Detalles del producto": "Modelo: {productModel(name)}". `<title>`, JSON-LD, `alt` y el H1 prerenderizado (`prerender.mjs:830`) siguen con `product.name`; el H1 visible cambia al hidratar (aceptado).
- [ ] **Step 5:** Galería en `< md`: `.pdp-gallery` a sangre (`max-md:-mx-6` o lo que anule el padding del contenedor), `aspect-[4/5]`, sin bordes redondeados; ocultar en celular el chip "01 / 03" y la leyenda "Imagen 01 de 01"; añadir `galleryDots(images.length)` sincronizados con el índice actual (donde hoy se actualiza `#pdp-cur`). Perfumes conservan `!bg-white` y `object-contain`.
- [ ] **Step 6:** Visor (contenedor con `id="fs-viewer"` para que `startApp.js:367` lo retire al navegar): en `< md`, tocar el escenario (sin arrastre, respetando la bandera `swiped`) llama `openLightbox(images, current, product.name)`: overlay `fixed inset-0 z-[60] bg-ink`, swipe horizontal entre fotos, pellizco y doble toque para zoom (CSS `transform: scale()` + `touch-action: none`, sin dependencias), cerrar con botón ✕ (44px, `aria-label="Cerrar"`), tecla Esc o deslizar hacia abajo >100px; `lockScroll`/`unlockScroll` de `utils/dom.js`; foco atrapado como en `catalogModals.js` `trapModal`; `prefers-reduced-motion` sin animación.
- [ ] **Step 7:** Barra fija: en `< md` siempre visible (quitar la lógica que la oculta mientras se ve el botón principal, conservar `body.pdp-sticky-on` siempre en celular para el aviso de "agregado"), sigue encima de la barra inferior (`bottom-[calc(4rem+…)]`); agregar a la derecha un botón circular 44px de WhatsApp (`href` = el mismo de "Consultar por WhatsApp", `aria-label="Preguntar por WhatsApp"`, ícono verde). El enlace grande de WhatsApp (`product.js:394-397`, un solo `<a>` que es "Consultar" con stock y "avísenme" agotado) recibe `max-md:hidden` solo cuando `inStock`; agotado o en escritorio queda intacto. Se queda "¿No encuentras tu talla?".
- [ ] **Step 8:** `npm test`, `npm run build` → PASS. Revisión manual en 360/390px: producto con 1 foto, con 4 fotos, perfume, agotado.
- [ ] **Step 9: Commit** `feat(producto): foto protagonista, visor con zoom y titulo limpio`.

### Task 7: Bolsa nueva + ocultar barra inferior en bolsa y checkout

**Files:**
- Modify: `src/pages/cart/cart.js:100-140,195-345`, `src/components/layout.js:255`

**Interfaces:**
- Consumes: `trackFunnelStep` (Task 2).

- [ ] **Step 1:** Encabezado en `< md`: reemplazar el `<h1>` gigante por `<h1 class="font-display font-extrabold text-[24px]">Tu bolsa</h1>` + `N piezas` en mono; escritorio conserva el actual (`max-md:hidden` / `md:hidden`).
- [ ] **Step 2:** Barra de envío gratis (`#shipping-progress`) sube justo debajo del encabezado en celular con el texto "Te faltan {formatMoney(gap)} para el envío gratis" / "Tu envío es gratis".
- [ ] **Step 3:** Aviso bajo los renglones: "Sin pago en línea: confirmas y pagas por WhatsApp. Cambios en 8 días." Cupón: en celular la tarjeta de cupón va debajo de los renglones y antes del aviso.
- [ ] **Step 4:** Barra fija `md:hidden fixed inset-x-0 bottom-0 z-40 bg-paper border-t pb-safe` con "Subtotal {formatMoney(total)}" y botón `<a href="/checkout">Continuar · {total}</a>`; se actualiza con el mismo código que repinta el total; oculta si la bolsa está vacía; el contenido gana `pb` para no quedar tapado. El botón grande del resumen queda solo en `md:`.
- [ ] **Step 5:** `layout.js`: no pintar la barra inferior (`data-mnav` nav) cuando la ruta es `/cart` o `/checkout` (usar el mismo `currentPath` que ya calcula `isCartPath`); verificar que `pdp-sticky` y el aviso de agregado no dependan de esa barra en esas rutas.
- [ ] **Step 6:** Medición: al montar la bolsa con artículos, `trackFunnelStep('cart_view')`.
- [ ] **Step 7:** `npm run build` → PASS. Revisión manual: bolsa vacía, con 1 pieza, con cupón, sobre el mínimo de envío gratis.
- [ ] **Step 8: Commit** `feat(bolsa): bolsa compacta con boton fijo en celular`.

### Task 8: Checkout por pasos en celular

**Files:**
- Create: `src/pages/checkout/checkoutSteps.js`, `scripts/test-checkout-steps.mjs`
- Modify: `src/pages/checkout/checkoutView.js:60-240`, `src/pages/checkout/checkout.js:50-100,190-520,670-780`, `src/core/router.js:100-104`, `scripts/test.mjs`

**Interfaces:**
- Produces (`checkoutSteps.js`, puras):
  - `stepsFor(delivery: 'envio'|'recoger') -> number[]` → `[1,2,3]` / `[1,2]`.
  - `missingFields(step: number, v: {name, whatsapp, payment, delivery, email, street, numExt, neighborhood, city, zipCode, state, stateOther}) -> {field: string, label: string, message: string}[]` — usa las mismas reglas y textos de `nameError`, `whatsappError`, `emailError` y las validaciones de dirección actuales (mover esas funciones aquí y exportarlas; `checkout.js` las importa). **El correo sigue obligatorio con envío** (`checkout.js:552`), como hoy: el spec dice "no cambian de lógica".
  - `missingSummary(list) -> string` → `'Falta: WhatsApp, calle y número'` (etiquetas cortas unidas con comas y " y " final); `''` si vacío.
  - `clampStep(wanted: number, v: values) -> number` — paso a mostrar: no más allá del último de `stepsFor(v.delivery)` ni del primer paso con `missingFields` no vacío; mínimo 1. Lo usan el montaje, `checkout-step` y "Enviar".
  - `readDraft(storage) / writeDraft(storage, values) / clearDraft(storage)` con clave `gl_checkout_draft` (JSON; errores ignorados).
- Router: `onPopState(event)`; si `event.state?.coStep` y `getRoute() === lastRoute`, despacha `window.dispatchEvent(new CustomEvent('checkout-step', { detail: event.state.coStep }))` y no llama `notify`.
- Consumes: `trackFunnelStep`, `rotateFunnelSession` (Task 2).

- [ ] **Step 1: Test que falla** `test-checkout-steps.mjs`:
```js
assert.deepEqual(stepsFor('recoger'), [1,2])
assert.deepEqual(missingFields(1, { name: 'Ed', whatsapp: '' }).map(m => m.field), ['name','whatsapp'])
assert.equal(missingSummary([{label:'WhatsApp'},{label:'calle'},{label:'número'}]), 'Falta: WhatsApp, calle y número')
const ok12 = { name:'Eduardo', whatsapp:'3121234567', payment:'Transferencia', delivery:'recoger' }
assert.equal(clampStep(3, ok12), 2)                       // recoger no tiene paso 3
assert.equal(clampStep(3, { ...ok12, whatsapp:'' }), 1)   // adelante no salta validación
assert.equal(clampStep(2, { ...ok12, delivery:'envio' }), 2)
assert.deepEqual(missingFields(3, { delivery:'envio', email:'', street:'X', numExt:'1', neighborhood:'C', city:'Colima', zipCode:'28000', state:'Colima' }).map(m => m.field), ['email']) // correo obligatorio con envío, como hoy
assert.deepEqual(missingFields(3, { delivery:'envio', email:'a@b.co', street:'X', numExt:'1', neighborhood:'C', city:'Colima', zipCode:'28000', state:'Colima' }), [])
```
  y `readDraft`/`writeDraft` con un `Storage` falso.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar `checkoutSteps.js`.
- [ ] **Step 4:** Vista (`checkoutView.js`) en `< md`: quitar el `<h1>` gigante y el texto de "3 pasos" (escritorio igual); arriba barra de segmentos (2 o 3 según `stepsFor`) + "Paso N de M" mono; en los pasos 2 y 3, un botón "← Atrás" (44px) que llama `history.back()`; las tres `<section>` existentes (Contacto, Pago & entrega, Dirección) se vuelven pasos: `data-step="1|2|3"` y las no activas llevan la **clase** `max-md:hidden` (nunca el atributo `hidden`: el preflight de Tailwind 4 lo fuerza con `!important` y rompería escritorio). El paso 2 muestra el envío como "Precio según tu código postal"; el bloque de cotización (`shippingBlock.js`) y el resumen desplegable se muestran al final del paso 3 (o del 2 si es recoger). `#turnstile-box` y `#form-error` **no se mueven ni se remontan** (mover el iframe pierde el token): se quedan donde están (`checkoutView.js:207`) y llevan `max-md:hidden` salvo en el último paso.
- [ ] **Step 5:** Barra fija `md:hidden` abajo: botón negro "Siguiente" (`type="button"`) en pasos intermedios; en el último, el botón verde actual "Enviar pedido por WhatsApp" (`type="submit"`). En el handler `submit` (`checkout.js:512`): si en celular el paso actual no es el último, actuar como "Siguiente" y salir (cubre Enter/"Ir" del teclado); al enviar, correr `missingFields` de todos los pasos y, si falta algo, ir con `clampStep` al primer paso con faltantes. Encima del botón, `<p id="co-missing" class="text-[12px] text-bad text-center" aria-live="polite">` con `missingSummary`. Al tocar Siguiente/Enviar con faltantes: pintar errores por campo con `setFieldError`, mostrar el resumen y enfocar el primer campo; nunca deshabilitar el botón. Validación por campo en `blur`.
- [ ] **Step 6:** Historial: el checkout se reconstruye entero con `forceRebuild` (firma `cart|coupon|products.length`, `startApp.js:706,781`: pasa en toda recarga y al agregar un upsell), así que al montar el paso es `clampStep(history.state?.coStep ?? 1, valores)` y `replaceState({ coStep: 1 }, …)` solo si `history.state?.coStep` no existe. Avanzar hace `pushState({ coStep: n }, '', location.href)`; el listener de `checkout-step` también pasa por `clampStep`. Cambiar el router según la interfaz. Probar a mano: atrás desde paso 3 → paso 2 con datos; atrás desde paso 1 → bolsa; adelante funciona; recargar en paso 3 se queda en paso 3; agregar un upsell en paso 3 se queda en paso 3.
- [ ] **Step 7:** Borrador: `writeDraft` en cada `input`/`change` y al elegir tarjetas (debounce 300ms), `readDraft` al montar **antes** de calcular el paso; restaura inputs, `state`/`stateOther` y las tarjetas de pago y entrega con `.click()` sobre su `.choice` (no solo `select.value`); `clearDraft` cuando `saveOrder` tiene éxito.
- [ ] **Step 8:** Medición: `trackFunnelStep('checkout_step1')` al montar; `checkout_step2` al llegar y otra vez al salir del paso 2 con `{ delivery }` (el RPC actualiza la entrega); `checkout_step3` al llegar; tras pedido exitoso `trackFunnelStep('order_sent', { delivery })` y luego `rotateFunnelSession()`. En escritorio (`matchMedia('(min-width: 768px)')`) solo `checkout_step1` y `order_sent`.
- [ ] **Step 9:** `npm test`, `npm run build` → PASS. Recorrido manual en 390px: envío y recoger; error en WhatsApp; recarga en paso 3 conserva datos.
- [ ] **Step 10: Commit** `feat(checkout): checkout por pasos en celular`.

### Task 9: Embudo en Admin → Reportes

**Files:**
- Create: `src/utils/funnel.js`, `scripts/test-funnel.mjs`
- Modify: `src/pages/admin/adminReportes.js`, `src/store/metrics.js`, `scripts/test.mjs`

**Interfaces:**
- Consumes: RPC `checkout_funnel_report(p_days)` (Task 1).
- Produces: `getFunnelReport(days: number) -> Promise<{rows, since, error}>` en `store/metrics.js`; `funnelRows(raw: {step, delivery, sessions}[]) -> {rows: {label: string, sessions: number, pctOfCart: number}[], step3Base: number, abandoned: number}` en `utils/funnel.js` con etiquetas "Con bolsa", "Empezaron checkout", "Llegaron a cómo recibir", "Llegaron a dirección (envío)", "Enviaron pedido"; la base del paso 3 es `checkout_step2` con `delivery = 'envio'`; `abandoned = cart - order_sent`.

- [ ] **Step 1: Test que falla:** con `[{step:'cart_view',delivery:null,sessions:100},{step:'checkout_step1',delivery:null,sessions:40},{step:'checkout_step2',delivery:'envio',sessions:22},{step:'checkout_step2',delivery:'recoger',sessions:8},{step:'checkout_step3',delivery:'envio',sessions:20},{step:'order_sent',delivery:'envio',sessions:12},{step:'order_sent',delivery:'recoger',sessions:6}]` → filas en ese orden, "Llegaron a cómo recibir" = 30, `step3Base` = 22, "Enviaron pedido" = 18, `pctOfCart` de pedido = 18, `abandoned` = 82.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar.
- [ ] **Step 4:** UI: sección "Bolsas abandonadas" arriba en Reportes con selector 7/30 días, cifra grande "N de M bolsas no terminaron en pedido", y barras horizontales por paso (mismo estilo de las demás secciones de `adminReportes.js`); texto chico "Se mide desde el {since, en America/Mexico_City}." Estados: cargando, error, sin datos ("Todavía no hay visitas registradas").
- [ ] **Step 5:** `npm test`, `npm run build` → PASS.
- [ ] **Step 6: Commit** `feat(admin): embudo de bolsas abandonadas en reportes`.

### Task 9b: Colores sin mapa

**Files:** Modify `src/utils/colors.js`, `scripts/test-colors.mjs`

- [ ] **Step 1:** Con una consulta de solo lectura, listar los nombres de color reales de los productos (ver qué columna usa `catalogCard.js`).
- [ ] **Step 2: Test que falla** en `test-colors.mjs`: cada nombre de esa lista que hoy cae al gris por defecto tiene un hex propio.
- [ ] **Step 3:** Agregar los nombres al mapa. **Step 4:** `npm test` → PASS. **Step 5: Commit** `fix(colores): nombres de color sin mapa`.

### Task 10: Verificación completa y demo

- [ ] **Step 1:** Si el spec pide revisar desbordamiento horizontal: en Chrome con emulación de iPhone 12 (390) y Moto G (360) ejecutar en consola `document.documentElement.scrollWidth > innerWidth` en inicio, catálogo, producto, bolsa y checkout; si es `true`, encontrar el elemento y corregirlo.
- [ ] **Step 2:** Recorrido completo del spec ("Verificación antes del OK del dueño") en `npm run dev`, incluido un pedido de prueba real por la Edge Function (avisar al dueño antes: llegará como pedido; luego cancelarlo en admin), y comprobar `product_views` y el embudo en Reportes.
- [ ] **Step 3:** Escritorio 1440px: inicio, catálogo, producto, bolsa, checkout sin regresiones.
- [ ] **Step 4:** Revisión de toda la rama con Fable (diff `origin/main...rediseno-movil` + spec).
- [ ] **Step 5:** Demo al dueño en localhost; con su OK, y con un segundo OK explícito, vaciar `product_views` y `checkout_funnel` (la demo escribe en las tablas reales) y luego merge a `main` y push. Limpiar: detener el servidor de maquetas y el dev server.

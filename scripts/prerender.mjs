// Prerender de build: emite un HTML por ruta dentro de dist/ con el <head>
// correcto (title, description, canonical, OG, Twitter, JSON-LD) y un bloque
// de contenido rastreable. La SPA hidrata encima como siempre.
//
// Antes de esto, vercel.json reescribia TODA url a "/", asi que /catalog,
// /producto/:id y /categoria/:x servian el HTML de la home byte por byte:
// los crawlers y scrapers que no ejecutan JS (Bing, GPTBot, preview de
// WhatsApp) nunca veian el producto.
//
// Se ejecuta despues de `vite build`. Ver package.json.

import { parseFreeShippingMin } from '../supabase/functions/_shared/shipping.js'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { INSTAGRAM_URL, FACEBOOK_URL, STORE_PHONE, stores, heroSlides as defaultHeroSlides } from '../src/pages/home/homeData.js'
import { resolveHomeContent } from '../src/pages/home/homeContent.js'
import { heroLeftHtml, heroRightHtml, categoriesHtml, categoryCirclesHtml, statsHtml, manifestoHtml, slideCountHtml, reviewsHtml } from '../src/pages/home/homeSections.js'
import { reviews } from '../src/pages/home/homeData.js'
import {
  colorPhrase,
  productBrand,
  productDescription,
  fitNote,
  listPriceSpec,
  productAudience,
  productPath,
  sizeSummary,
  socialImage,
} from '../src/utils/productCopy.js'
import { isInStock } from '../src/utils/stock.js'
import { relatedProducts, relatedTitle } from '../src/utils/related.js'
import { brandIndex, brandIntro } from '../src/utils/brands.js'
import { isPerfumeCategory } from '../src/pages/admin/adminProductsData.js'
import { CATEGORY_ORDER_FALLBACK, sortByCategoryOrder } from '../src/utils/categoryOrder.js'

const BASE_URL = 'https://www.glboutique.com.mx'
const DIST = 'dist'
const DEFAULT_IMAGE = `${BASE_URL}/bannergl.webp`

// En Vercel las variables vienen del entorno; en local, de .env (que vite
// carga solo, pero este script corre fuera de vite).
if (!process.env.VITE_SUPABASE_URL && existsSync('.env')) {
  // split /\r?\n/ y no '\n': con CRLF el \r sobrante rompe el $ del regex
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/)
    if (match) process.env[match[1]] ??= match[2].trim().replace(/^["']|["']$/g, '')
  }
}

const SUPABASE_URL = process.env.VITE_SUPABASE_URL
const SUPABASE_KEY = process.env.VITE_SUPABASE_ANON_KEY

// Minimo de envio gratis (shipping_settings, via RPC). routeSeo e infoData lo leen
// de globalThis al cargarse, por eso se importan despues de fijarlo.
let FREE_SHIPPING_MIN = 1499
try {
  if (!SUPABASE_URL) throw new Error('sin VITE_SUPABASE_URL')
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/free_shipping_min`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(5000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  FREE_SHIPPING_MIN = parseFreeShippingMin(true, await res.json())
} catch (err) {
  console.warn(`[prerender] No pude leer free_shipping_min (${err.message}); uso 1499`)
}
globalThis.__FREE_SHIPPING_MIN__ = FREE_SHIPPING_MIN
const { categoryLabel, getSeoForRoute } = await import('../src/core/routeSeo.js')
const { infoPages } = await import('../src/pages/info/infoData.js')

// ── Utilidades ──────────────────────────────────────────────────────────────

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

// JSON dentro de <script>: solo hay que cortar la secuencia que cerraria el tag
const jsonLd = (data) =>
  `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`

const absolute = (path) => new URL(path, BASE_URL).toString()

// Las tarifas de envio se configuran en Merchant Center: el JSON-LD ya no lleva
// shippingDetails con costo fijo (el costo depende del codigo postal).
// No hay devoluciones con reembolso: solo cambios, dentro de 8 dias desde la
// entrega, con el envio a cargo del cliente (salvo error de talla nuestro,
// matiz que schema.org no sabe expresar).
const returnPolicy = {
  '@type': 'MerchantReturnPolicy',
  applicableCountry: 'MX',
  returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
  merchantReturnDays: 8,
  returnMethod: 'https://schema.org/ReturnByMail',
  refundType: 'https://schema.org/ExchangeRefund',
  returnFees: 'https://schema.org/ReturnFeesCustomerResponsibility',
}

// Google pide priceValidUntil en la oferta y avisa cuando falta. Un ano desde
// el build: cada despliegue lo renueva, asi que nunca se queda en el pasado
// mientras el sitio siga vivo. No promete el precio —eso lo dice la pagina—,
// dice hasta cuando este dato se considera fresco.
const PRICE_VALID_UNTIL = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
  .toISOString()
  .slice(0, 10)

async function supabaseSelect(table, query) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
  })
  if (!res.ok) throw new Error(`Supabase ${table}: ${res.status} ${await res.text()}`)
  return res.json()
}

// ── Plantilla ───────────────────────────────────────────────────────────────

// El monto de envio gratis del index.html base es solo respaldo: siempre se reescribe
const template = readFileSync(join(DIST, 'index.html'), 'utf8').replace(/\$1,?499\b/g, () => `$${FREE_SHIPPING_MIN.toLocaleString('es-MX')}`)

const APP_OPEN = '<div id="app" class="overflow-x-clip">'
const SHELL_END = '<!-- prerender:shell-end'

const appOpenAt = template.indexOf(APP_OPEN)
const shellEndAt = template.indexOf(SHELL_END)
if (appOpenAt === -1 || shellEndAt === -1) {
  throw new Error('No encuentro los limites del shell en dist/index.html — revisa index.html')
}

const headTemplate = template.slice(0, appOpenAt + APP_OPEN.length)
const homeShell = template.slice(appOpenAt + APP_OPEN.length, shellEndAt)
const tail = template.slice(shellEndAt)

const HERO_PRELOAD = /<!-- Preload the first hero image[\s\S]*?-->\s*<link\s+rel="preload"\s+as="image"[\s\S]*?\/>/
if (!HERO_PRELOAD.test(headTemplate)) {
  throw new Error('No encuentro el preload del hero en dist/index.html — revisa HERO_PRELOAD')
}

/** Reescribe el <head> de la plantilla con los metadatos de una ruta. */
function buildHead({ title, description, robots, canonical, image, images, extraLd, ogType, preloadImage, keepHeroPreload = false }) {
  let head = headTemplate

  // Ojo: el reemplazo va SIEMPRE como funcion. Con un string, JS expande `$&`,
  // `$'` y `$1` dentro del texto — y las urls de Lee y Wrangler llevan `$&`
  // literal (formato Scene7). Eso partia la url y duplicaba el meta tag.
  const sub = (pattern, text) => {
    head = head.replace(pattern, () => text)
  }

  // La foto del hero solo se ve en la home; en el resto competia en prioridad
  // alta con la foto que de verdad pinta la pagina.
  if (!keepHeroPreload) sub(HERO_PRELOAD, '')

  sub(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>`)

  // description y robots vienen multilinea en index.html
  sub(
    /<meta\s+name="description"[\s\S]*?\/>/,
    `<meta name="description" content="${escapeHtml(description)}" />`
  )
  sub(
    /<meta\s+name="robots"[^>]*\/>/,
    `<meta name="robots" content="${escapeHtml(robots)}" />`
  )

  sub(
    /<meta\s+property="og:type"[^>]*\/>/,
    `<meta property="og:type" content="${escapeHtml(ogType || 'website')}" />`
  )
  sub(
    /<meta\s+property="og:url"[^>]*\/>/,
    `<meta property="og:url" content="${escapeHtml(canonical)}" />`
  )
  sub(
    /<meta\s+property="og:title"[^>]*\/>/,
    `<meta property="og:title" content="${escapeHtml(title)}" />`
  )
  sub(
    /<meta\s+property="og:description"[\s\S]*?\/>/,
    `<meta property="og:description" content="${escapeHtml(description)}" />`
  )
  sub(
    /<meta\s+property="og:image"[^>]*\/>/,
    `<meta property="og:image" content="${escapeHtml(socialImage(images || image))}" />`
  )

  // El canonical ya no se calcula en runtime: cada ruta tiene su HTML propio.
  // El shell de la SPA (spa.html) es la excepcion: no representa una URL, asi
  // que se queda sin canonical en vez de declarar uno falso.
  sub(
    /<!-- Inline script: set canonical dynamically[\s\S]*?<\/script>/,
    canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}" />` : ''
  )

  // La foto del producto la descubre el navegador solo despues de parsear el JS
  // que pinta la ficha. Precargarla desde el <head> la pone en la cola desde el
  // primer byte: es la imagen que el comprador espera ver y la que deberia ganar
  // el LCP, que hoy se lo lleva el texto del marquee por pintarse antes.
  const preload = preloadImage
    ? `<link rel="preload" as="image" fetchpriority="high" href="${escapeHtml(preloadImage)}" />`
    : ''

  const social = [
    preload,
    `<meta property="og:site_name" content="G&amp;L" />`,
    `<meta property="og:locale" content="es_MX" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(socialImage(images || image))}" />`,
  ].join('\n    ')

  return head.replace('</head>', () => `    ${social}\n    ${extraLd || ''}\n  </head>`)
}

// Las páginas públicas (salvo la home) se cargan con import(): sin esto, quien entra
// directo a /producto/... bajaría el bundle y DESPUÉS el código de la ficha.
// modulepreload le dice al navegador que baje los dos a la vez.
const manifestFile = join(DIST, '.vite', 'manifest.json')
const manifest = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')) : {}
rmSync(join(DIST, '.vite'), { recursive: true, force: true }) // no publicar el manifest
function chunkFiles(src, acc = new Set()) {
  const c = manifest[src]
  if (!c || c.isEntry || acc.has(c.file)) return acc
  acc.add(c.file)
  ;(c.imports || []).forEach((i) => chunkFiles(i, acc))
  return acc
}
function pageModule(path) {
  if (path.startsWith('/producto/')) return 'src/pages/product/product.js'
  if (path === '/catalog' || path.startsWith('/categoria/') || path.startsWith('/marca/')) return 'src/pages/catalog/catalog.js'
  if (path === '/cart') return 'src/pages/cart/cart.js'
  if (path === '/checkout' || path === '/checkout/success') return 'src/pages/checkout/checkout.js'
  if (path === '/baja') return 'src/pages/unsubscribe/unsubscribe.js'
  if (path === '/confirmar') return 'src/pages/unsubscribe/confirm.js'
  if (infoPages[path]) return 'src/pages/info/info.js'
  return null
}
function modulePreloads(path, html) {
  const src = pageModule(path)
  if (src && !manifest[src]) throw new Error(`${path}: ${src} no está en el manifest de Vite (¿se renombró?)`)
  return src ? [...chunkFiles(src)].filter((f) => !html.includes(`/${f}"`)).map((f) => `<link rel="modulepreload" crossorigin href="/${f}">`).join('') : ''
}

function writeRoute(path, html) {
  const preloads = modulePreloads(path, html)
  if (preloads) html = html.replace('</head>', () => `${preloads}
</head>`)
  // El shell se concatena a mano dentro de un <div id="app"> ya abierto: si el
  // bloque no lo cierra, el HTML sale roto en las 240+ paginas de golpe.
  const open = (html.match(/<div\b/g) || []).length
  const close = (html.match(/<\/div>/g) || []).length
  if (open !== close) throw new Error(`${path}: divs desbalanceados (${open} abren, ${close} cierran)`)

  const file = path === '/' ? join(DIST, 'index.html') : join(DIST, path, 'index.html')
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, html)
}

/**
 * Pie de contacto. El telefono vivia solo en el JSON-LD y en el footer que
 * pinta el JS: un crawler sin JS no encontraba ni un telefono en todo el sitio,
 * que en un negocio con dos tiendas fisicas es la senal local mas barata.
 */
/**
 * Menu completo en el HTML servido. Sin esto, una categoria o marca solo se
 * enlazaba desde /catalog: el resto del sitio no le pasaba ni un enlace.
 */
const HELP_LINKS = [
  ['Sucursales', '/sucursales'], ['Envíos y pagos', '/envios'], ['Cambios', '/cambios'],
  ['Contacto', '/contacto'], ['Nosotros', '/nosotros'],
  ['Aviso de privacidad', '/privacidad'], ['Términos', '/terminos'],
]

function siteLinks() {
  const list = (title, links) => `
                <div>
                  <p class="mb-2 uppercase text-ink/45">${title}</p>
                  <ul class="space-y-1">${links.map(([label, href]) => `<li><a class="ul-link hover:text-ink" href="${href}">${escapeHtml(label)}</a></li>`).join('')}</ul>
                </div>`
  return `
              <nav aria-label="Secciones" class="grid grid-cols-2 md:grid-cols-3 gap-6 mb-8">${list('Categorías', categories.map((c) => [c, `/categoria/${encodeURIComponent(c)}`]))}${list('Marcas', brands.map((b) => [b.name, `/marca/${b.slug}`]))}${list('Ayuda', HELP_LINKS)}
              </nav>`
}

function contactFooter() {
  const tel = STORE_PHONE.replace(/[^+\d]/g, '')
  const sucursales = stores
    .map((store) => `<p>${escapeHtml(store.name)} — ${escapeHtml(store.address)}</p>`)
    .join('\n              ')
  return `
            <footer class="mt-16 pt-8 border-t border-ink/10 font-mono text-[12px] tracking-[0.06em] text-ink/60">${siteLinks()}
              <p class="mb-2">
                <a class="ul-link hover:text-ink" href="tel:${tel}">${escapeHtml(STORE_PHONE)}</a>
                <span class="mx-2 text-ink/30">/</span>
                <a class="ul-link hover:text-ink" href="https://wa.me/${tel.replace('+', '')}">WhatsApp</a>
              </p>
              ${sucursales}
            </footer>`
}

// Cuantas fotos de la parrilla se piden de inmediato. Las de mas abajo van
// lazy: solo importan las que caen sobre el pliegue.
const EAGER_GRID_IMAGES = 4

/**
 * Parrilla de producto, compartida por /catalog y /categoria/*.
 *
 * Las primeras van `eager` y con `fetchpriority="high"` a proposito: en movil
 * el elemento LCP del catalogo era una foto de esta parrilla con
 * `loading="lazy"` que ademas no estaba en el HTML —la pintaba el JS despues
 * de pedirsela a Supabase—, y eso costaba ~2,9 s de LCP. Con `width`/`height`
 * declarados, ademas, la tarjeta reserva su hueco y no empuja el layout.
 */
function productGrid(items) {
  const cards = items
    .map((p, i) => {
      const prioridad =
        i < EAGER_GRID_IMAGES ? 'fetchpriority="high"' : 'loading="lazy"'
      return `<li>
                <a href="${productPath(p)}" class="block">
                  <img src="${escapeHtml(p.images?.[0] || p.image_url || '/placeholder.webp')}" alt="${escapeHtml(p.name)}" width="600" height="800" ${prioridad} decoding="async" class="w-full h-auto rounded-xl object-cover">
                  <h2 class="mt-3 block text-[14px] font-medium">${escapeHtml(p.name)}</h2>
                  <span class="block font-mono text-[13px] text-ink/60">$${escapeHtml(p.price)} MXN</span>
                </a>
              </li>`
    })
    .join('\n              ')
  return `<ul class="grid grid-cols-2 md:grid-cols-4 gap-6">
              ${cards}
            </ul>`
}

/**
 * FAQPage a partir de las secciones que ya se ven en la pagina.
 *
 * Aviso para quien lea esto esperando estrellitas: desde agosto de 2023 Google
 * limita los rich results de FAQ a sitios de gobierno y salud, asi que una
 * tienda NO va a ver el desplegable en el buscador. Se pone igual porque el
 * valor real esta en otro lado: deja el contenido en forma de pregunta y
 * respuesta, que es como lo extraen las AI Overviews, ChatGPT y Perplexity.
 *
 * La pregunta del schema es literalmente el <h2> visible y la respuesta el
 * mismo parrafo o lista. Si dejan de coincidir, sobra el marcado.
 */
function faqLd(page) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: page.sections.map((sec) => ({
      '@type': 'Question',
      name: sec.h,
      acceptedAnswer: {
        '@type': 'Answer',
        text: sec.list ? sec.list.join(' ') : sec.body,
      },
    })),
  }
}

/**
 * Parrafo de entrada de una categoria, armado con lo que hay de verdad en la
 * base: marcas, rango de tallas y rango de precio.
 *
 * Antes cada categoria era una frase de trece palabras sobre una parrilla, sin
 * nada que un buscador —ni un motor de IA— pudiera citar como respuesta a
 * "camisas para hombre en Colima". Esto no sustituye una guia de compra escrita
 * por alguien que conoce la prenda; es el piso factual, y tiene la ventaja de
 * que se actualiza solo cuando entra marca o talla nueva.
 */
function categoryIntro(category, items) {
  const marcas = [...new Set(items.map((p) => productBrand(p.name)))].filter((m) => m !== 'G&L')
  // Ordenadas por el numero que llevan delante: sin esto salia
  // "Presentaciones de 100 ml, 85 ml", que se lee como descuido.
  const tallas = sizeSummary(
    [...new Set(items.flatMap((p) => p.sizes || []))].sort(
      (a, b) => (parseFloat(a) || 0) - (parseFloat(b) || 0)
    )
  )
  const precios = items.map((p) => Number(p.price)).filter(Number.isFinite)
  const min = Math.min(...precios)
  const max = Math.max(...precios)

  // Un perfume no tiene tallas ni es una "pieza de perfumes": la misma
  // distincion que ya hace la ficha de producto.
  const esPerfume = isPerfumeCategory(category)
  const nombre = esPerfume
    ? (items.length === 1 ? 'fragancia' : 'fragancias')
    : category === 'Pantalones' ? 'jeans y pantalones' : category.toLowerCase()
  const lista = marcas.slice(0, 5).map(escapeHtml)
  const deMarcas = !marcas.length
    ? ''
    : marcas.length > 5
      ? ` de ${lista.join(', ')} y más marcas`
      : ` de ${lista.length > 1 ? `${lista.slice(0, -1).join(', ')} y ${lista[lista.length - 1]}` : lista[0]}`
  const detalles = []
  if (tallas) {
    detalles.push(
      esPerfume
        ? `en presentaciones de ${escapeHtml(tallas.replace(/, ([^,]*)$/, ' y $1'))}`
        : tallas.includes(' a ')
          ? `en tallas de la ${escapeHtml(tallas.replace(' a ', ' a la '))}`
          : `en tallas ${escapeHtml(tallas)}`
    )
  }
  if (precios.length) {
    detalles.push(min === max ? `precio de $${min} MXN` : `precios de $${min} a $${max} MXN`)
  }
  const frases = [
    `Nuestro catálogo incluye ${items.length} ${nombre}${deMarcas}` +
      (detalles.length ? `, ${detalles.join(esPerfume ? ', y ' : ' y ')}.` : '.'),
    `Enviamos a todo México; recíbelo en 2 a 6 días hábiles. El costo se calcula con tu código postal y es gratis ` +
      `desde $${FREE_SHIPPING_MIN.toLocaleString('es-MX')}.`,
    esPerfume
      ? 'Si no sabes cuál elegir, con gusto te asesoramos por WhatsApp sobre el aroma de cada fragancia.'
      : 'Si la prenda no te queda, la cambiamos dentro de 8 días. Si tienes dudas sobre la talla, ' +
        'escríbenos por WhatsApp antes de tu compra.',
  ]
  return frases.join(' ')
}

/** ItemList que enumera exactamente lo que la pagina contiene. */
function itemListLd(items) {
  return {
    '@type': 'ItemList',
    numberOfItems: items.length,
    itemListElement: items.map((p, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: absolute(productPath(p)),
      name: p.name,
    })),
  }
}

/**
 * Bloque visible que la SPA reemplaza al hidratar. Estilado con las clases del sitio.
 * Cierra el <div id="app"> que abre headTemplate — igual que hace homeShell.
 */
function contentShell(inner) {
  // id="prerender-shell": startApp.js lo elimina al hidratar. Sin ese id el
  // bloque se queda en pantalla y la pagina real se dibuja debajo, duplicada.
  return `
      <div id="prerender-shell">
        <div class="min-h-dvh bg-paper text-ink">
          <div class="mx-auto w-full max-w-[1440px] px-6 lg:px-10 py-10">
            ${inner}
            ${contactFooter()}
          </div>
        </div>
      </div>
    </div>
    `
}

function breadcrumbNav(trail) {
  const links = trail
    .map((item, i) =>
      i === trail.length - 1
        ? `<span class="text-ink/60">${escapeHtml(item.name)}</span>`
        : `<a class="ul-link hover:text-ink" href="${escapeHtml(item.path)}">${escapeHtml(item.name)}</a>`
    )
    .join('<span class="mx-2 text-ink/30">/</span>')
  return `<nav class="font-mono text-[11px] tracking-[0.2em] uppercase text-ink/50 mb-8">${links}</nav>`
}

const breadcrumbLd = (trail) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: trail.map((item, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name: item.name,
    item: absolute(item.path),
  })),
})


// Las dos sucursales, generadas desde stores en vez de escritas a mano en el
// <head> de index.html. Van en todas las paginas.
//
// `url` apunta siempre a la pagina de la sucursal, no a la home: es su
// direccion canonica. Antes se emitia el mismo @id con url distinta segun la
// pagina, y eso deja al consumidor con dos versiones del mismo negocio.
function storeLd(store) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ClothingStore',
    '@id': `${BASE_URL}/#${store.schemaId}`,
    name: store.fullName,
    description: `Tienda de ropa para hombre de G&L en ${store.postal.addressLocality}: camisas, polos, jeans, zapatos y perfumes de marca.`,
    url: absolute(`/sucursales/${store.slug}`),
    logo: `${BASE_URL}/icon-512.png?v=2`,
    // Fotos del local antes que el icono: es lo que Google muestra y lo que
    // decide si alguien se mueve hasta la tienda. El icono queda de respaldo
    // por si una sucursal todavia no tiene fotos propias.
    image: store.photos?.length
      ? store.photos.map((f) => absolute(f.src))
      : `${BASE_URL}/icon-512.png?v=2`,
    telephone: STORE_PHONE,
    priceRange: '$$',
    currenciesAccepted: 'MXN',
    address: { '@type': 'PostalAddress', ...store.postal },
    geo: { '@type': 'GeoCoordinates', ...store.geo },
    hasMap: store.mapUrl,
    openingHoursSpecification: store.openingHours.map((h) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: h.days.length === 1 ? h.days[0] : h.days,
      opens: h.opens,
      closes: h.closes,
    })),
    branchOf: { '@id': `${BASE_URL}/#marca` },
  }
}

const allStoresLd = stores.map((store) => jsonLd(storeLd(store))).join('\n    ')

// ── Rutas ───────────────────────────────────────────────────────────────────

const CAMPOS = 'id,name,price,original_price,type,image_url,images,description,stock,sizes,colors,badge,created_at'

// updated_at se pide aparte y con red de seguridad: la columna se anade con
// supabase/add_updated_at.sql, y hasta que esa migracion no se corra pedirla
// devolveria un 42703 que tumbaria el build entero. Sin ella el sitemap sigue
// funcionando con created_at, como hasta ahora.
async function fetchProducts() {
  try {
    // Mismo orden que loadProducts() en el navegador: si no, la parrilla
    // prerenderizada y la del JS piden fotos distintas.
    return await supabaseSelect('products', `select=${CAMPOS},updated_at&order=created_at.desc`)
  } catch (err) {
    if (!String(err.message).includes('updated_at')) throw err
    console.warn('[prerender] Sin columna updated_at: el sitemap usa created_at. Corre supabase/add_updated_at.sql')
    return supabaseSelect('products', `select=${CAMPOS}&order=created_at.desc`)
  }
}

const products = SUPABASE_URL
  ? (await fetchProducts()).filter((p) => p.badge !== 'Borrador').map((p) => ({ ...p, sizes: [...new Set(p.sizes || [])] }))
  : []

if (!SUPABASE_URL) {
  console.warn('[prerender] Sin VITE_SUPABASE_URL: solo prerenderizo las rutas estaticas')
}

const categories = [...new Set(products.map((p) => p.type).filter(Boolean))].sort()

// Orden "Destacados" de /catalog, el mismo que aplica el JS (getCategoryOrder).
let categoryOrder = CATEGORY_ORDER_FALLBACK
let activeCategories = []
if (SUPABASE_URL) {
  try {
    const rows = await supabaseSelect('categories', 'select=name,image_url&active=eq.true&order=display_order.asc')
    if (rows.length) categoryOrder = rows.map((r) => r.name)
    activeCategories = rows
  } catch (err) {
    console.warn('[prerender] categories no disponible; /catalog usa el orden por defecto:', err.message)
  }
}

const routes = []

// Home: conserva su shell prerenderizado actual
// El pie de contacto tambien en la home: su shell es un snapshot y tampoco
// traia el telefono como texto. Va DENTRO de #prerender-shell —por eso se
// inyecta en el marcador y no se concatena al final—: la hidratacion elimina
// ese nodo entero, y colgado por fuera se quedaria duplicado bajo el footer
// real de la SPA.
const HOME_SHELL_MARK = '<!-- prerender-shell:end'
if (!homeShell.includes(HOME_SHELL_MARK)) {
  throw new Error(`No encuentro ${HOME_SHELL_MARK} en el shell de la home — revisa index.html`)
}
// Marcas con pagina propia. Se calcula aqui porque /catalog ya las enlaza.
const brands = brandIndex(products)

// La cifra "Piezas en catalogo" del shell se escribe con los productos de este
// build: el snapshot de index.html tiene un numero fijo que se quedaria viejo.
const homeShellCounted = products.length
  ? homeShell.replace(/(data-catalog-count[^>]*>)\d+</, (_, open) => `${open}${products.length}<`)
  : homeShell

// Contenido editable (admin → Contenido): se escribe en el shell con las mismas
// plantillas que usa home.js, para que Google y la vista previa de WhatsApp vean
// lo que ve el cliente. Con su propio try/catch: si site_content no responde, la
// home sale con el snapshot de index.html y el build sigue.
let homeShellContent = homeShellCounted
let patchHomeHead = (head) => head
try {
  const rows = SUPABASE_URL ? await supabaseSelect('site_content', 'select=*&order=section.asc,display_order.asc') : []
  const c = resolveHomeContent(rows, { marqueeDefault: '', optimize: true })
  const countByType = (type) => products.filter((p) => p.type === type).length
  const put = (shell, name, html) => {
    const re = new RegExp(`(<!--hc:${name}-->)[\\s\\S]*?(<!--/hc:${name}-->)`)
    if (!re.test(shell)) {
      console.warn(`[prerender] Falta el marcador hc:${name} en index.html: esa seccion queda como en el snapshot`)
      return shell
    }
    return shell.replace(re, (_, open, close) => `${open}${html}${close}`)
  }
  // Mismas filas que pide la tienda (mismo orden): en la primera visita home.js pinta con ellas
  // y no con los defaults, que cambiaban la foto del hero dos veces y retrasaban el LCP.
  if (rows.length) homeShellContent = `<script type="application/json" id="gl-site-content">${JSON.stringify(rows).replace(/</g, '\\' + 'u003c')}</script>
${homeShellContent}`
  homeShellContent = put(homeShellContent, 'hero-left', heroLeftHtml(c.heroSlides))
  homeShellContent = put(homeShellContent, 'hero-right', heroRightHtml(c.heroSlides))
  homeShellContent = put(homeShellContent, 'hero-count', slideCountHtml(c.heroSlides.length))
  homeShellContent = put(homeShellContent, 'stats', statsHtml(c.stats, products.length))
  homeShellContent = put(homeShellContent, 'circles', categoryCirclesHtml(activeCategories, (name) => products.find((p) => p.type === name)?.images?.[0] || null))
  homeShellContent = put(homeShellContent, 'tiles', categoriesHtml(c.categoryTiles, countByType))
  homeShellContent = put(homeShellContent, 'manifesto', manifestoHtml(c.manifesto))
  homeShellContent = put(homeShellContent, 'reviews', reviewsHtml(reviews))
  if (c.marquee) {
    homeShellContent = homeShellContent.replace(/(<span data-marquee[^>]*>)[\s\S]*?(<\/span>)/g, (_, open, close) => `${open}${c.marquee}&nbsp;&nbsp;${close}`)
  }
  // Si cambio la foto del primer slide, el preload del <head> debe apuntar a la nueva:
  // si no, cada visita bajaria la vieja de mas antes de pintar la buena.
  const first = c.heroSlides[0]
  if (first.image !== defaultHeroSlides[0].image) {
    const link = `<link rel="preload" as="image" fetchpriority="high" href="${escapeHtml(first.image)}"${first.srcset ? ` imagesrcset="${escapeHtml(first.srcset)}" imagesizes="(max-width: 1023px) 92vw, 40vw"` : ''} />`
    patchHomeHead = (head) => head.replace(/<link\s+rel="preload"\s+as="image"[\s\S]*?\/>/, () => link)
  }
} catch (err) {
  console.warn('[prerender] site_content no disponible; la home queda con el snapshot:', err.message)
}
// El marquee por defecto de index.html trae el monto fijo: siempre se actualiza
homeShellContent = homeShellContent.replace(/\$1499\b/g, () => `$${FREE_SHIPPING_MIN.toLocaleString('es-MX')}`)

routes.push({
  path: '/',
  patchHead: patchHomeHead,
  shell: homeShellContent.replace(HOME_SHELL_MARK, () => `${contactFooter()}\n      ${HOME_SHELL_MARK}`),
})

routes.push({
  path: '/catalog',
  shell: contentShell(`
            ${breadcrumbNav([{ name: 'Inicio', path: '/' }, { name: 'Tienda', path: '/catalog' }])}
            <h1 class="font-heading font-[800] text-[clamp(40px,7vw,88px)] leading-[0.9] tracking-[-0.03em] mb-6">Tienda</h1>
            <p class="text-[17px] text-ink/70 max-w-[560px] leading-relaxed mb-10">Contamos con ${products.length} piezas de ropa de marca para hombre: camisas, polos, jeans, playeras, zapatos y perfumes. Enviamos a todo México; recíbelo en 2 a 6 días hábiles.</p>
            <ul class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-12">
              ${categories.map((c) => `<li><a class="ul-link text-[15px] font-medium" href="/categoria/${encodeURIComponent(c)}">${escapeHtml(c)}</a></li>`).join('\n              ')}
            </ul>
            <p class="font-mono text-[11px] tracking-[0.28em] uppercase text-ink/55 mb-3">Por marca</p>
            <ul class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-12">
              ${brands.map((b) => `<li><a class="ul-link text-[15px] font-medium" href="/marca/${b.slug}">${escapeHtml(b.name)}</a></li>`).join('\n              ')}
            </ul>
            ${productGrid(sortByCategoryOrder(products, categoryOrder))}`),
  ld: [
    {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'Catálogo de ropa para hombre',
      url: absolute('/catalog'),
      isPartOf: { '@type': 'WebSite', '@id': `${BASE_URL}/#website` },
      // Enumera los 235: antes declaraba numberOfItems 235 con 100 ListItem
      // dentro, y ese desajuste lo reporta Search Console.
      mainEntity: itemListLd(products),
    },
    breadcrumbLd([{ name: 'Inicio', path: '/' }, { name: 'Tienda', path: '/catalog' }]),
  ],
})

for (const category of categories) {
  const path = `/categoria/${encodeURIComponent(category)}`
  const items = products.filter((p) => p.type === category)
  const trail = [
    { name: 'Inicio', path: '/' },
    { name: 'Tienda', path: '/catalog' },
    { name: category, path },
  ]
  routes.push({
    path: `/categoria/${category}`,
    canonicalPath: path,
    seoPath: path,
    image: items[0]?.image_url || DEFAULT_IMAGE,
    shell: contentShell(`
            ${breadcrumbNav(trail)}
            <h1 class="font-heading font-[800] text-[clamp(40px,7vw,88px)] leading-[0.9] tracking-[-0.03em] mb-6">${escapeHtml(category)}</h1>
            <p class="text-[17px] text-ink/70 max-w-[640px] leading-relaxed mb-10">${categoryIntro(category, items)}</p>
            ${productGrid(items)}`),
    ld: [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: categoryLabel(category),
        url: absolute(path),
        mainEntity: itemListLd(items),
      },
      breadcrumbLd(trail),
    ],
  })
}

// ── Paginas de marca ────────────────────────────────────────────────────────
// "Wrangler Colima" y similares no tenian ni una pagina donde aterrizar. Son
// consultas de marca mas ciudad: intencion alta y competencia baja en local.
// Solo ropa y solo con surtido suficiente; el porque esta en src/utils/brands.js.
for (const brand of brands) {
  const path = `/marca/${brand.slug}`
  const trail = [
    { name: 'Inicio', path: '/' },
    { name: 'Tienda', path: '/catalog' },
    { name: brand.name, path },
  ]
  routes.push({
    path,
    canonicalPath: path,
    seoPath: path,
    image: brand.items[0]?.image_url || DEFAULT_IMAGE,
    shell: contentShell(`
            ${breadcrumbNav(trail)}
            <h1 class="font-heading font-[800] text-[clamp(40px,7vw,88px)] leading-[0.9] tracking-[-0.03em] mb-6">${escapeHtml(brand.name)}</h1>
            <p class="text-[17px] text-ink/70 max-w-[640px] leading-relaxed mb-10">${escapeHtml(brandIntro(brand.name, brand.items))}</p>
            ${productGrid(sortByCategoryOrder(brand.items, categoryOrder))}`),
    ld: [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: `${brand.name} para hombre`,
        url: absolute(path),
        mainEntity: itemListLd(brand.items),
      },
      breadcrumbLd(trail),
    ],
  })
}

console.log(`[prerender] ${brands.length} paginas de marca: ${brands.map((b) => b.slug).join(', ')}`)

// La base no tiene concepto de grupo: 33 productos son la misma prenda en
// varios colores, con una fila y una URL cada uno, y el nombre repetido es lo
// unico que los une. Sin ProductGroup, Google los ve como 33 productos que
// compiten entre si en vez de un chino en cuatro colores.
//
// Solo agrupamos cuando el nombre se repite; un producto suelto no es grupo.
const variantGroups = new Map()
for (const product of products) {
  const key = product.name.trim()
  if (!variantGroups.has(key)) variantGroups.set(key, [])
  variantGroups.get(key).push(product)
}
for (const [key, group] of variantGroups) {
  if (group.length < 2) variantGroups.delete(key)
}

/**
 * El grupo debe contener la variante de esta pagina exactamente una vez: si no
 * esta, hasVariant se contradice con isVariantOf; si esta dos veces, el mismo
 * @id queda definido dos veces con datos distintos.
 */
function assertOneSelfReference(product, group) {
  const mine = group.filter((variant) => variant.id === product.id).length
  if (mine !== 1) {
    throw new Error(`Grupo "${product.name}": la variante ${product.id} aparece ${mine} veces`)
  }
  return group
}

/** Clave estable del grupo: Search Console rechaza el nombre crudo como productGroupID. */
const groupKey = (name) =>
  name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const groupId = (name) => `${BASE_URL}/#grupo-${groupKey(name)}`

console.log(
  `[prerender] ${variantGroups.size} grupos de variantes ` +
    `(${[...variantGroups.values()].reduce((n, g) => n + g.length, 0)} productos)`
)

/**
 * Bloque de relacionados. La ficha del navegador ya pinta 4 recomendados, pero
 * solo despues de hidratar: en el HTML servido cada ficha enlazaba unicamente a
 * la home, al catalogo y a su categoria — 239 hojas sin salida lateral. Usa el
 * mismo selector que la ficha (src/utils/related.js) para que un crawler que no
 * ejecuta JS y uno que si lo ejecuta vean los mismos enlaces.
 */
function brandLink(product) {
  const marca = brands.find((b) => b.items.some((p) => p.id === product.id))
  if (!marca) return ''
  return `
            <p class="mt-6 text-[15px]"><a class="ul-link font-medium" href="/marca/${marca.slug}">Ver las ${marca.items.length} piezas de ${escapeHtml(marca.name)}</a></p>`
}

function relatedSection(product) {
  const items = relatedProducts(product, products, 6)
  if (items.length === 0) return ''
  const titulo = relatedTitle(product, items)
  return `
            <section class="mt-12">
              <h2 class="font-heading font-[700] text-[22px] mb-4">${escapeHtml(titulo)}</h2>
              <ul class="grid grid-cols-2 md:grid-cols-3 gap-4 list-none p-0">
                ${items
                  .map(
                    (r) => `<li>
                  <a href="${escapeHtml(productPath(r))}" class="block">
                    <img src="${escapeHtml(r.image_url || '/placeholder.webp')}" alt="${escapeHtml(r.name)}" width="300" height="400" loading="lazy" decoding="async" class="w-full h-auto rounded-lg object-cover">
                    <span class="block mt-1 text-[14px]">${escapeHtml(r.name)}</span>
                    <span class="block font-mono text-[13px] text-ink/60">$${escapeHtml(r.price)} MXN</span>
                  </a>
                </li>`
                  )
                  .join('')}
              </ul>
            </section>`
}

for (const product of products) {
  const path = productPath(product)
  const image = product.image_url || product.images?.[0] || DEFAULT_IMAGE
  const group = variantGroups.get(product.name.trim())
  const trail = [
    { name: 'Inicio', path: '/' },
    { name: 'Tienda', path: '/catalog' },
    ...(product.type ? [{ name: product.type, path: `/categoria/${encodeURIComponent(product.type)}` }] : []),
    { name: product.name, path },
  ]
  const inStock = isInStock(product)

  routes.push({
    path,
    image,
    // Para la preview de WhatsApp: si la principal es un webp que no se puede
    // convertir, sirve la siguiente foto del producto. Y si todas son webp,
    // el logo — antes que una foto de otra prenda, que confunde al comprador.
    images: [product.image_url, ...(product.images || []), '/icon-512.png?v=2'],
    shell: contentShell(`
            ${breadcrumbNav(trail)}
            <div class="grid grid-cols-1 md:grid-cols-2 gap-10">
              <img src="${escapeHtml(image)}" alt="${escapeHtml(product.name)}" width="900" height="1200" fetchpriority="high" decoding="async" class="w-full h-auto rounded-2xl object-cover">
              <div>
                <h1 class="font-heading font-[800] text-[clamp(32px,5vw,64px)] leading-[0.95] tracking-[-0.03em] mb-4">${escapeHtml(product.name)}</h1>
                <p class="font-mono text-[20px] mb-6">$${escapeHtml(product.price)} MXN${product.original_price ? ` <s class="text-ink/40 text-[15px]">$${escapeHtml(product.original_price)}</s>` : ''}</p>
                <p class="text-[16px] text-ink/70 leading-relaxed mb-6">${escapeHtml(fitNote(product) || productDescription(product))}</p>
                ${product.sizes?.length ? `<p class="text-[14px] text-ink/60 mb-2">Tallas: ${escapeHtml(product.sizes.join(', '))}</p>` : ''}
                ${product.colors?.length ? `<p class="text-[14px] text-ink/60 mb-6">Colores: ${escapeHtml(product.colors.join(', '))}</p>` : ''}
                <p class="text-[14px] text-ink/60">${inStock ? 'Disponible' : 'Agotado'} · Envío a todo México, gratis desde $${FREE_SHIPPING_MIN.toLocaleString('es-MX')} · Recíbelo en 2 a 6 días hábiles · Cambios dentro de 8 días · 2 sucursales físicas</p>
              </div>
            </div>
            ${brandLink(product)}
            ${relatedSection(product)}`),
    ld: [
      {
        '@context': 'https://schema.org',
        '@type': 'Product',
        '@id': `${absolute(path)}#product`,
        name: product.name,
        description: productDescription(product),
        image: (product.images?.length ? product.images : [image]).filter(Boolean),
        sku: String(product.id),
        category: product.type || undefined,
        // Los nombres del catalogo vienen como "Marca - Modelo"; Google marca error
        // si le declaras la tienda como brand del producto.
        brand: { '@type': 'Brand', name: productBrand(product.name) },
        // Atributos que faltaban: sin color ni size, Google no sabe en que se
        // diferencia una variante de la siguiente.
        color: product.colors?.length ? colorPhrase(product.colors) : undefined,
        size: product.sizes?.length ? product.sizes : undefined,
        audience: productAudience(product),
        ...(group
          ? {
              inProductGroupWithID: groupKey(product.name),
              isVariantOf: { '@id': groupId(product.name) },
            }
          : {}),
        offers: {
          '@type': 'Offer',
          url: absolute(path),
          price: Number(product.price),
          priceCurrency: 'MXN',
          priceValidUntil: PRICE_VALID_UNTIL,
          priceSpecification: listPriceSpec(product),
          availability: `https://schema.org/${inStock ? 'InStock' : 'OutOfStock'}`,
          itemCondition: 'https://schema.org/NewCondition',
          seller: { '@id': `${BASE_URL}/#marca` },
          hasMerchantReturnPolicy: returnPolicy,
        },
      },
      // El grupo va en la pagina de cada variante, que es donde Google lo
      // espera: no hay una URL de grupo que sirva de canonical.
      ...(group
        ? [
            {
              '@context': 'https://schema.org',
              '@type': 'ProductGroup',
              '@id': groupId(product.name),
              name: product.name,
              productGroupID: groupKey(product.name),
              // Con los colores de todo el grupo, no solo los de esta variante.
              description: productDescription({ ...product, colors: [...new Set(group.flatMap((v) => v.colors || []))] }),
              category: product.type || undefined,
              brand: { '@type': 'Brand', name: productBrand(product.name) },
              // Solo el color: la base no guarda stock ni precio por talla, asi
              // que declarar la talla como eje seria inventar variantes.
              variesBy: ['https://schema.org/color'],
              // La variante de esta pagina va solo por referencia: ya esta
              // definida arriba y repetirla dejaria dos versiones del mismo
              // @id. Las otras llevan datos, para que la referencia resuelva
              // y Google pueda armar el selector de color.
              hasVariant: assertOneSelfReference(product, group).map((variant) => {
                const variantPath = productPath(variant)
                const variantId = `${absolute(variantPath)}#product`
                if (variant.id === product.id) return { '@id': variantId }
                // Los mismos datos que el Product principal: Google recorre
                // cada nodo anidado y avisa si a una variante le falta el
                // envio o la politica de cambios.
                return {
                  '@type': 'Product',
                  '@id': variantId,
                  name: variant.name,
                  description: productDescription(variant),
                  url: absolute(variantPath),
                  image: variant.image_url || DEFAULT_IMAGE,
                  sku: String(variant.id),
                  color: variant.colors?.length ? colorPhrase(variant.colors) : undefined,
                  size: variant.sizes?.length ? variant.sizes : undefined,
                  audience: productAudience(variant),
                  offers: {
                    '@type': 'Offer',
                    url: absolute(variantPath),
                    price: Number(variant.price),
                    priceCurrency: 'MXN',
                    priceValidUntil: PRICE_VALID_UNTIL,
                    priceSpecification: listPriceSpec(variant),
                    availability: `https://schema.org/${isInStock(variant) ? 'InStock' : 'OutOfStock'}`,
                    itemCondition: 'https://schema.org/NewCondition',
                    seller: { '@id': `${BASE_URL}/#marca` },
                    hasMerchantReturnPolicy: returnPolicy,
                  },
                }
              }),
            },
          ]
        : []),
      breadcrumbLd(trail),
    ],
  })
}

// Paginas de confianza: el copy vive en infoData.js, aqui se vuelca a HTML
// plano para el crawler que no ejecuta JS.
// Un dato legal sin llenar no puede salir publicado.
if (JSON.stringify(infoPages).includes('[[')) throw new Error('infoPages: quedan marcadores [[ sin llenar')
for (const [path, page] of Object.entries(infoPages)) {
  const trail = [
    { name: 'Inicio', path: '/' },
    ...(page.store ? [{ name: 'Sucursales', path: '/sucursales' }] : []),
    { name: page.eyebrow, path },
  ]
  const body = page.sections
    .map(
      (sec) =>
        `<h2 class="font-heading font-[800] text-[clamp(24px,3vw,34px)] tracking-[-0.02em] mt-10 mb-4">${sec.h}</h2>` +
        (sec.body
          ? `<p class="text-[16px] text-ink/75 max-w-[640px] leading-relaxed">${sec.body}</p>`
          : '') +
        (sec.list
          ? `<ul class="space-y-3 max-w-[640px] mt-4">${sec.list
              .map((i) => `<li class="text-[16px] text-ink/75 leading-relaxed">— ${i}</li>`)
              .join('')}</ul>`
          : '')
    )
    .join('\n              ')

  // Fotos del local en el HTML servido, no solo despues de hidratar: es
  // justo la senal que un crawler local necesita ver.
  const storePhotos = page.store ? stores.find((st) => st.slug === page.store)?.photos || [] : []
  const gallery = storePhotos.length
    ? `<h2 class="font-heading font-[800] text-[clamp(24px,3vw,34px)] tracking-[-0.02em] mt-10 mb-4">Así se ve la tienda</h2>
            <div class="grid grid-cols-2 md:grid-cols-3 gap-3">
              ${storePhotos
                .map(
                  (f, i) =>
                    `<img src="${escapeHtml(f.src)}" alt="${escapeHtml(f.alt)}" width="${f.w}" height="${f.h}" ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" class="w-full h-auto rounded-lg object-cover">`
                )
                .join('')}
            </div>`
    : ''

  routes.push({
    path,
    // La preview de WhatsApp de la sucursal: su foto principal, en la copia
    // jpg — socialImage() descarta los webp porque WhatsApp no los pinta.
    image: storePhotos[0]?.social ? absolute(storePhotos[0].social) : undefined,
    shell: contentShell(`
            ${breadcrumbNav(trail)}
            <h1 class="font-heading font-[800] text-[clamp(44px,7vw,92px)] leading-[0.92] tracking-[-0.035em] mb-6">${page.heading}</h1>
            <p class="text-[18px] text-ink/70 max-w-[640px] leading-relaxed">${page.lead}</p>
            ${gallery}
            ${body}`),
    ld: [
      breadcrumbLd(trail),
      // La pagina de una sucursal trata de esa sucursal. Sin esto, las dos
      // paginas sirven los dos ClothingStore sin decir cual es el tema de
      // cual, y en la de Villa el primer bloque del grafo es el del Centro.
      // Va por @id, no repitiendo el nodo: repetirlo dejaria dos versiones
      // del mismo negocio.
      ...(page.store
        ? [
            {
              '@context': 'https://schema.org',
              '@type': 'ClothingStore',
              '@id': `${BASE_URL}/#${stores.find((st) => st.slug === page.store).schemaId}`,
              mainEntityOfPage: absolute(path),
            },
          ]
        : []),
      ...(page.faq ? [faqLd(page)] : []),
    ],
  })
}

// Rutas de carrito/checkout: noindex, pero necesitan HTML propio para no
// depender del rewrite catch-all
for (const path of ['/cart', '/checkout', '/checkout/success', '/baja', '/confirmar']) {
  routes.push({ path, shell: contentShell('') })
}

// ── Escritura ───────────────────────────────────────────────────────────────

// La entidad de marca. Se referencia desde WebSite.publisher, de las dos
// ClothingStore por branchOf y de cada Offer por seller, pero hasta ahora solo
// se declaraba como stub de un campo (`name`) repetido en cada sitio. Sin url,
// logo ni sameAs no hay grafo de entidad: ni Knowledge Panel ni Merchant Center
// pueden confirmar que esas referencias hablan del mismo negocio.
const brandLd = jsonLd({
  '@context': 'https://schema.org',
  '@type': 'Organization',
  '@id': `${BASE_URL}/#marca`,
  name: 'G&L',
  alternateName: 'G&L Boutique',
  url: `${BASE_URL}/`,
  logo: {
    '@type': 'ImageObject',
    url: `${BASE_URL}/icon-512.png?v=2`,
    width: 512,
    height: 512,
  },
  image: `${BASE_URL}/icon-512.png?v=2`,
  description:
    'Boutique de ropa para hombre desde 1995. Camisas, polos, jeans, playeras, ' +
    'shorts, zapatos y perfumes de marca, con envio a todo Mexico, venta por WhatsApp ' +
    'y dos tiendas fisicas en Colima.',
  foundingDate: '1995',
  telephone: STORE_PHONE,
  areaServed: { '@type': 'Country', name: 'MX' },
  // Perfiles que confirman la entidad desde fuera. Solo los reales: un sameAs
  // inventado es peor que ninguno.
  sameAs: [INSTAGRAM_URL, FACEBOOK_URL, ...stores.map((store) => store.mapUrl)],
  contactPoint: {
    '@type': 'ContactPoint',
    contactType: 'customer service',
    telephone: STORE_PHONE,
    areaServed: 'MX',
    availableLanguage: ['es'],
  },
})

const websiteLd = jsonLd({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  '@id': `${BASE_URL}/#website`,
  url: `${BASE_URL}/`,
  name: 'G&L',
  inLanguage: 'es-MX',
  publisher: { '@id': `${BASE_URL}/#marca` },
  potentialAction: {
    '@type': 'SearchAction',
    target: { '@type': 'EntryPoint', urlTemplate: `${BASE_URL}/catalog?q={search_term_string}` },
    'query-input': 'required name=search_term_string',
  },
})

for (const route of routes) {
  const seoPath = route.seoPath || route.path
  const seo = getSeoForRoute(seoPath, seoPath, { products })
  const canonical = absolute(route.canonicalPath || seo.canonicalPath || route.path)
  const extraLd = [brandLd, websiteLd, allStoresLd, ...(route.ld || []).map(jsonLd)].join('\n    ')

  const head = buildHead({
    title: seo.title,
    description: seo.description,
    robots: seo.robots,
    canonical,
    image: route.image || DEFAULT_IMAGE,
    images: route.images,
    ogType: route.path.startsWith('/producto/') ? 'product' : 'website',
    // Solo en la ficha: es la unica plantilla con una imagen que manda sobre el
    // resto. En el catalogo, precargar una de 239 no ayuda a nadie.
    preloadImage: route.path.startsWith('/producto/') ? route.image : undefined,
    keepHeroPreload: route.path === '/',
    extraLd,
  })

  // Todas las rutas pasan por contactFooter(): si alguna sale sin el menu, se
  // perdieron los enlaces internos de golpe.
  const navHrefs = [...brands.map((b) => `href="/marca/${b.slug}"`), 'href="/envios"']
  if (!navHrefs.every((href) => route.shell.includes(href))) throw new Error(route.path + ': falta nav')

  writeRoute(route.path, (route.patchHead ? route.patchHead(head) : head) + route.shell + tail)
}

// 404 real: Vercel sirve dist/404.html cuando ninguna ruta hace match
writeFileSync(
  join(DIST, '404.html'),
  buildHead({
    title: 'Página no encontrada | G&L',
    description: 'La página que buscas no existe. Explora el catálogo de G&L.',
    robots: 'noindex,follow',
    canonical: absolute('/404'),
    image: DEFAULT_IMAGE,
    extraLd: [brandLd, websiteLd].join('\n    '),
  }) +
    contentShell(`
            <h1 class="font-heading font-[800] text-[clamp(40px,7vw,88px)] leading-[0.9] tracking-[-0.03em] mb-6">404</h1>
            <p class="text-[17px] text-ink/70 mb-8">La página que buscas no existe.</p>
            <a href="/catalog" class="inline-flex items-center h-14 px-7 rounded-full bg-ink text-paper text-[15px] font-semibold">Ir a la tienda</a>`) +
    tail
)

// Shell de la SPA para /producto/:id y /categoria/:name que no existen todavia
// en dist/.
//
// El caso real que sostiene: un producto dado de alta en el panel abre de
// inmediato porque la SPA lo resuelve contra Supabase, sin esperar al deploy,
// que es manual. Antes esos rewrites apuntaban a "/", asi que cualquier url
// inventada devolvia la home entera con 200, index,follow y canonical "/" —
// un espacio infinito de duplicados de la home.
//
// Este shell hace lo mismo para el usuario y nada para el indice: noindex y
// sin canonical. Si la SPA encuentra el producto, applySeo() pone en runtime
// el title, el canonical y el index,follow que le corresponden.
writeFileSync(
  join(DIST, 'spa.html'),
  buildHead({
    title: 'G&L Boutique | Tu fit perfecto',
    description: 'Ropa de marca para hombre con envío a todo México. Camisas, polos, jeans, zapatos y perfumes en G&L.',
    robots: 'noindex,follow',
    canonical: null,
    image: DEFAULT_IMAGE,
    extraLd: [brandLd, websiteLd].join('\n    '),
  }) +
    contentShell(`
            <p class="text-[17px] text-ink/70">Cargando…</p>`) +
    tail
)

// ── Sitemap ─────────────────────────────────────────────────────────────────

const today = new Date().toISOString().slice(0, 10)
// La fecha que le importa a un crawler es la del ultimo cambio, no la del alta.
const lastmodOf = (p) => (p.updated_at || p.created_at || '').slice(0, 10) || today
// Una categoria o marca cambia cuando cambia alguno de sus productos (fechas ISO: se comparan como texto)
const latestOf = (items) => items.map(lastmodOf).sort().pop() || today

const urls = [
  { loc: `${BASE_URL}/`, lastmod: today, changefreq: 'daily', priority: '1.0' },
  { loc: `${BASE_URL}/catalog`, lastmod: today, changefreq: 'daily', priority: '0.9' },
  ...categories.map((c) => ({
    loc: `${BASE_URL}/categoria/${encodeURIComponent(c)}`,
    lastmod: latestOf(products.filter((p) => p.type === c)),
    changefreq: 'weekly',
    priority: '0.8',
  })),
  ...brands.map((b) => ({
    loc: `${BASE_URL}/marca/${b.slug}`,
    lastmod: latestOf(b.items),
    changefreq: 'weekly',
    priority: '0.7',
  })),
  ...Object.keys(infoPages).map((path) => ({
    loc: `${BASE_URL}${path}`,
    lastmod: today,
    changefreq: 'monthly',
    priority: '0.6',
  })),
  ...products.map((p) => ({
    loc: `${BASE_URL}${productPath(p)}`,
    lastmod: lastmodOf(p),
    changefreq: 'weekly',
    priority: '0.7',
  })),
]

writeFileSync(
  join(DIST, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) =>
      `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
  )
  .join('\n')}
</urlset>\n`
)

// ── llms.txt ────────────────────────────────────────────────────────────────
//
// Convencion sin estandar formal: ningun motor la exige y publicarla no
// garantiza nada. Se genera igual porque cuesta cero y dice explicitamente que
// rutas son informativas y cuales transaccionales — hoy eso solo vive en el
// meta robots de cada ruta, que un LLM no siempre respeta.
//
// Se genera, no se escribe a mano: las categorias salen de la base y ya
// pasaron de 7 a 8 solas. Un archivo fijo se queda viejo sin que nadie lo note.

const llms = `# G&L — Boutique de ropa para hombre, desde 1995

> Boutique de ropa de marca para hombre desde 1995. Vende en línea con envío a
> todo México, confirma cada pedido por WhatsApp y atiende en dos sucursales
> físicas en Colima (Centro y Villa de Álvarez).
> ${products.length} prendas publicadas: ${categories.join(', ')}.
> No vende trajes, sacos ni smokings: lo más formal son camisas y pantalones de vestir.

## Páginas principales

- [Catálogo completo](${absolute('/catalog')}): las ${products.length} prendas disponibles
- [Nosotros](${absolute('/nosotros')}): historia de la tienda desde 1995 y cómo selecciona sus prendas
- [Sucursales](${absolute('/sucursales')}): las dos tiendas físicas, con direcciones y horarios
- [Envíos y formas de pago](${absolute('/envios')}): costos, tiempos y métodos de pago
- [Cambios](${absolute('/cambios')}): política de cambios — sin reembolso en efectivo, 8 días
- [Contacto](${absolute('/contacto')}): WhatsApp, Instagram y Facebook
- [Aviso de privacidad](${absolute('/privacidad')}) y [Términos de compra](${absolute('/terminos')})

## Categorías

${categories.map((c) => `- [${c}](${absolute(`/categoria/${encodeURIComponent(c)}`)})`).join('\n')}

## Marcas

${brands.map((b) => `- [${b.name}](${absolute(`/marca/${b.slug}`)})`).join('\n')}

## Sucursales

${stores
  .map(
    (store) =>
      `- ${store.fullName} — ${store.postal.streetAddress}, ${store.postal.addressLocality}, ` +
      `${store.postal.addressRegion}. ${absolute(`/sucursales/${store.slug}`)}`
  )
  .join('\n')}

Teléfono y WhatsApp: ${STORE_PHONE}
Instagram: ${INSTAGRAM_URL}
Facebook: ${FACEBOOK_URL}

## Datos que conviene citar bien

- Envío: a todo México, costo según tu código postal; gratis desde $${FREE_SHIPPING_MIN.toLocaleString('es-MX')} MXN. Recíbelo en 2 a 6 días hábiles.
- Recoger en tienda no cuesta nada.
- No hay reembolso en efectivo: solo cambio de prenda, dentro de 8 días desde
  la entrega y con etiquetas. Si el error fue de la tienda, el envío lo paga
  la tienda.
- Cada pedido se confirma por WhatsApp con una persona. No hay atención de pedidos por email;
  el correo glboutiquecolima@gmail.com es solo para temas de privacidad.
- Los precios y la disponibilidad cambian: tomar siempre el precio del schema
  Product de la página del producto, nunca un valor cacheado.

## No citar

Estas rutas son transaccionales o privadas, no informativas:
/admin, /api, /cart, /checkout, /checkout/success, /baja, /confirmar

Última generación: ${today}
`

writeFileSync(join(DIST, 'llms.txt'), llms)
// shortId -> ruta actual: la lee middleware.js para mandar con 308 las urls
// viejas (slug renombrado, uuid completo) en vez de caer en el shell noindex.
const productPaths = {}
for (const p of products) {
  const shortId = String(p.id).replace(/-/g, '').slice(0, 8)
  if (productPaths[shortId]) throw new Error(`[prerender] shortId repetido ${shortId}: ${productPaths[shortId]} y ${productPath(p)}`)
  productPaths[shortId] = productPath(p)
}
writeFileSync(join(DIST, 'producto-paths.json'), JSON.stringify(productPaths))
console.log(`[llms.txt] ${categories.length} categorias, ${stores.length} sucursales`)

console.log(
  `[prerender] ${routes.length} rutas (${products.length} productos, ${categories.length} categorias) + 404.html + sitemap con ${urls.length} urls`
)

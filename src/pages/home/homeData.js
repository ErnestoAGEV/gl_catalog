// Static data for the home page — v2 Bold redesign

export const heroSlides = [
  {
    headline: 'Tu fit,<br/><span class="text-brand">perfecto.</span>',
    body: 'Camisas, denim y fragancias de marca para el hombre que cuida su imagen, seleccionadas con criterio y a precios justos.',
    cta: { label: 'Comprar colección', href: '/catalog' },
    image: '/img/hero-1-1080.webp?v=2',
    w: 1080,
    h: 1350,
    srcset: '/img/hero-1-640.webp?v=2 640w, /img/hero-1-1080.webp?v=2 1080w, /img/hero-1-1600.webp?v=2 1600w',
    caption: 'Look 01 — Polo gris + khaki',
    captionClass: 'bg-ink/40 backdrop-blur',
  },
  {
    headline: 'Denim<br/><span class="outline-text">honesto.</span>',
    body: 'Jeans en mezclilla cruda y lavada que mejoran con el uso. Cortes slim, straight y relaxed para cualquier ocasión.',
    cta: { label: 'Ver denim', href: '/categoria/Pantalones' },
    image: '/img/hero-2-1080.webp',
    w: 1080,
    h: 1080,
    srcset: '/img/hero-2-640.webp 640w, /img/hero-2-1080.webp 1080w, /img/hero-2-1600.webp 1600w',
    caption: 'Look 02 — Jean crudo',
    captionClass: 'bg-ink/40 backdrop-blur',
  },
  {
    headline: '−10<span class="text-brand">%</span><br/>1ª compra.',
    body: '',
    couponBody: true,
    cta: { label: 'Copiar código', href: '#copy', isCopy: true },
    image: '/img/hero-3-1080.webp?v=2',
    w: 1080,
    h: 1350,
    srcset: '/img/hero-3-640.webp?v=2 640w, /img/hero-3-1080.webp?v=2 1080w, /img/hero-3-1600.webp?v=2 1600w',
    caption: 'Oferta · WELCOME10',
    captionClass: 'bg-brand',
  },
]

export const categoryTiles = [
  {
    name: 'Camisas',
    href: '/categoria/Camisas',
    categoryType: 'Camisas',
    span: 'col-span-12 md:col-span-8 row-span-2',
    eyebrow: '01 · Esenciales',
    subtitle: 'Oxford · lino · franela',
    image: '/img/cat-camisas.webp',
    srcset: '/img/cat-camisas-480.webp 480w, /img/cat-camisas-800.webp 800w, /img/cat-camisas.webp 1080w',
    w: 1080,
    h: 720,
    headingSize: 'text-[clamp(56px,7vw,120px)]',
    type: 'image',
  },
  {
    name: 'Jeans',
    href: '/categoria/Pantalones',
    categoryType: 'Pantalones',
    span: 'col-span-12 md:col-span-4 row-span-1',
    eyebrow: '02 · Denim',
    image: '/img/cat-jeans.webp',
    srcset: '/img/cat-jeans-480.webp 480w, /img/cat-jeans.webp 736w',
    w: 736,
    h: 920,
    headingSize: 'text-[40px]',
    type: 'image',
  },
  {
    name: 'Polos',
    href: '/categoria/Polos',
    categoryType: 'Polos',
    span: 'col-span-6 md:col-span-2 row-span-1',
    eyebrow: '03 · Pima',
    image: '/img/cat-polos.webp',
    srcset: '/img/cat-polos-480.webp 480w, /img/cat-polos.webp 800w',
    w: 800,
    h: 800,
    headingSize: 'text-[34px]',
    type: 'image-brand',
  },
  {
    name: 'Perfumes',
    href: '/categoria/Perfumes',
    categoryType: 'Perfumes',
    span: 'col-span-6 md:col-span-2 row-span-1',
    eyebrow: '04 · Fragancia',
    image: '/img/cat-perfumes.webp',
    srcset: '/img/cat-perfumes-480.webp 480w, /img/cat-perfumes.webp 736w',
    w: 736,
    h: 981,
    headingSize: 'text-[28px]',
    type: 'image-ink',
  },
]

// Texto del bloque azul (§7). El admin lo puede sobreescribir desde Contenido.
export const manifesto = {
  text: 'No llenamos el clóset por llenarlo. Cada temporada seleccionamos las marcas con criterio: la camisa que usas una y otra vez, los jeans que mejoran con el tiempo y la fragancia que no pasa desapercibida.',
  tail: 'Marcas seleccionadas, a precios justos. Desde 1995.',
  ctaLabel: 'Descubre nuestras marcas →',
  ctaHref: '/catalog',
}

export const stats = [
  { number: '31<span class="text-brand">.</span>', caption: 'Años de experiencia<span class="hidden md:inline"> · desde 1995</span>' },
  // Antes decia "2.4k clientes activos", un numero sin fuente. El de piezas sale del catalogo real.
  { catalogCount: true, caption: 'Piezas en catálogo' },
  // La valoracion es la de Google de las dos tiendas, ponderada por opiniones:
  // Centro 4.8 (84) y Villa de Alvarez 4.2 (12) -> (4.8*84 + 4.2*12) / 96 = 4.7.
  // Se enlaza a la seccion de opiniones, que muestra las dos fichas: un
  // numero sin fuente es solo marketing. En schema NO va — una valoracion
  // declarada por el propio negocio no da rich results y puede costar una
  // accion manual. reviewsLink lo resuelve home.js con el mapUrl de la tienda.
  { number: '4.7<span class="text-[0.56em] opacity-40">/5</span>', caption: '96 opiniones en Google', reviewsLink: true },
  { number: '02', caption: 'Sucursales físicas' },
]

// Opiniones copiadas a mano de las fichas de Maps el 24-oct-2026; solo se
// corrigieron mayusculas y comas, y el autor va con inicial. Sin fecha: "hace 4 meses" caduca en una pagina fija. Sin schema, por la
// misma razon que la valoracion de stats. Para cambiarlas, copiar otras de Maps.
export const reviews = {
  ratings: { 'colima-centro': { value: '4.8', count: 84 }, 'villa-de-alvarez': { value: '4.2', count: 12 } },
  items: [
    { text: 'Excelente servicio, una gran atención al cliente, super bonita toda la ropa y los perfumes, todo está muy limpio y ordenado, 10/10', author: 'Emily C.', store: 'colima-centro' },
    { text: 'Varios estilos de ropa, me gusta comprar, soy cliente desde hace 20 años... compraba en su tienda de Sears, del Centro, y ahora de que está en la Villa.', author: 'C. Vizcaíno', store: 'villa-de-alvarez' },
    { text: 'Ahí compro siempre mis básicos, excelente precio siempre!!', author: 'Nicolás V.', store: 'colima-centro' },
    { text: 'Una joya escondida. Buena ropa a muy buen precio.', author: 'Luis V.', store: 'villa-de-alvarez' },
    { text: 'Muy buena experiencia de compra. El lugar es fresco y la atención cálida.', author: 'Josué V.', store: 'colima-centro' },
    { text: 'Excelente servicio, no busquen en otro lado.', author: 'Francisco V.', store: 'villa-de-alvarez' },
  ],
}

// Fuente unica de las dos sucursales. Aparte de la home, la leen las paginas
// de /sucursales y scripts/prerender.mjs, que genera el JSON-LD de
// ClothingStore a partir de aqui — antes estaba escrito a mano en index.html
// y habia que acordarse de cambiar los dos sitios.
export const stores = [
  {
    id: '01',
    slug: 'colima-centro',
    name: 'Centro',
    fullName: 'G&L Colima Centro',
    headingPlace: 'el <span class="text-brand">Centro</span> de Colima',
    schemaId: 'tienda',
    pageCopy: {
      // Referencias dadas por el dueno (27-oct-2026). La de "media cuadra del
      // Jardin Libertad" era falsa: no reintroducirla.
      lead: 'En el Centro, en la esquina de Zaragoza y Álvaro Obregón. Es la más amplia de nuestras dos sucursales.',
      llegar:
        'Zaragoza 140, esquina con Álvaro Obregón, una cuadra arriba de la calle Madero. Está a un lado del estacionamiento Zaragoza, donde puedes dejar tu auto.',
      horario:
        'Toma en cuenta que esta sucursal cierra de 14:00 a 16:30 y vuelve a abrir por la tarde. Los domingos abrimos solo por la mañana. Si necesitas venir a mediodía, la sucursal de Villa de Álvarez tiene horario corrido.',
      surtido:
        'Es nuestra sucursal más amplia: secciones completas de Wrangler y Lee, la mesa de jeans Oggi y un pasillo entero de camisas de vestir. Además Branigans, Soul&Blues, Sherman Morgan, Oaktree y Bazzoto, pantalones de vestir de gabardina, zapatos Lobo Solo y Verde Tabaco, y perfumes.',
    },
    coords: '19.2424 N · 103.7254 W',
    address: 'Zaragoza #140, esq. Álvaro Obregón, Col. Centro, Colima. A un lado del estacionamiento Zaragoza.',
    hours: ['Lun—Sáb · 10:30—14:00 · 16:30—20:00', 'Dom · 10:30—14:00'],
    mapUrl: 'https://www.google.com/maps/place/G%26L+Colima/@19.2424015,-103.7280069,17z/data=!3m2!4b1!5s0x84255aab867046b3:0x293c46c0e72ef43a!4m6!3m5!1s0x84255aab8670a0bf:0x969da2ab885623e0!8m2!3d19.2424015!4d-103.725432!16s%2Fg%2F11c45qrg02?entry=ttu',
    postal: {
      streetAddress: 'Zaragoza 140, Col. Centro',
      addressLocality: 'Colima',
      addressRegion: 'Colima',
      postalCode: '28000',
      addressCountry: 'MX',
    },
    // Fotos propias de la tienda, tomadas por el dueno. Son la senal local que
    // mas barato se consigue: Google y quien llega de una busqueda "cerca de mi"
    // quieren ver el local antes de moverse. El alt lleva el NAP a proposito.
    photos: [
      { src: '/img/sucursales/gl-colima-centro-fachada.webp', social: '/img/sucursales/gl-colima-centro-fachada.jpg', w: 1360, h: 1020, alt: 'Fachada de G&L Colima Centro, Zaragoza 140, Col. Centro, Colima' },
      { src: '/img/sucursales/gl-colima-centro-wrangler-lee.webp', w: 1360, h: 1020, alt: 'Interior de G&L Colima Centro con las secciones de Wrangler y Lee' },
      { src: '/img/sucursales/gl-colima-centro-camisas.webp', w: 1360, h: 1020, alt: 'Camisas y playeras para hombre en G&L Colima Centro' },
      { src: '/img/sucursales/gl-colima-centro-jeans-oggi.webp', w: 765, h: 1020, alt: 'Mesa de jeans Oggi en G&L Colima Centro' },
      { src: '/img/sucursales/gl-colima-centro-wrangler-nfr.webp', w: 765, h: 1020, alt: 'Sección Wrangler en G&L Colima Centro' },
      { src: '/img/sucursales/gl-colima-centro-pasillo.webp', w: 765, h: 1020, alt: 'Pasillo de camisas de vestir en G&L Colima Centro' },
    ],
    geo: { latitude: 19.2424015, longitude: -103.725432 },
    openingHours: [
      { days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], opens: '10:30', closes: '14:00' },
      { days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], opens: '16:30', closes: '20:00' },
      { days: ['Sunday'], opens: '10:30', closes: '14:00' },
    ],
  },
  {
    id: '02',
    slug: 'villa-de-alvarez',
    name: 'Villa',
    fullName: 'G&L Villa de Álvarez',
    headingPlace: '<span class="text-brand">Villa de Álvarez</span>',
    schemaId: 'tienda-villa',
    pageCopy: {
      lead: 'Sobre la avenida María Ahumada de Gómez, con horario corrido. Es la opción más conveniente si tienes poco tiempo o solo puedes venir a mediodía.',
      llegar:
        'María Ahumada de Gómez 30, local 6, a una cuadra del Little Caesars de la misma avenida.',
      horario:
        'Horario corrido de lunes a sábado, de 9:00 a 20:00, sin cierre a mediodía, a diferencia de la sucursal del Centro. Los domingos abrimos solo por la mañana.',
      surtido:
        'Cuenta con el mismo surtido que la sucursal del Centro, en un espacio más reducido: Wrangler, Lee, Oggi, Branigans, Soul&Blues, Sherman Morgan, Oaktree y Bazzoto, camisas y pantalones de vestir, zapatos Lobo Solo y Verde Tabaco, perfumes, gorras y mochilas.',
    },
    coords: '19.2713 N · 103.7332 W',
    address: 'María Ahumada de Gómez #30, Local #6, Villa de Álvarez. A una cuadra del Little Caesars.',
    hours: ['Lun—Sáb · 09:00—20:00', 'Dom · 10:30—14:00'],
    mapUrl: 'https://www.google.com/maps/place/G%26L+Villa+de+%C3%81lvarez/@19.271313,-103.770113,17z/data=!3m1!4b1!4m6!3m5!1s0x842545c072adffd5:0xdfee853b24213661!8m2!3d19.2713167!4d-103.7332035!16s%2Fg%2F11h53ml_dy?entry=ttu',
    postal: {
      streetAddress: 'María Ahumada de Gómez 30, Local 6',
      addressLocality: 'Villa de Álvarez',
      addressRegion: 'Colima',
      postalCode: '28970',
      addressCountry: 'MX',
    },
    photos: [
      { src: '/img/sucursales/gl-villa-de-alvarez-interior.webp', social: '/img/sucursales/gl-villa-de-alvarez-mochilas-gorras.jpg', w: 1360, h: 763, alt: 'Interior de G&L Villa de Álvarez, María Ahumada de Gómez 30, local 6' },
      { src: '/img/sucursales/gl-villa-de-alvarez-mochilas-gorras.jpg', w: 1020, h: 572, alt: 'Mochilas, gorras y camisas en G&L Villa de Álvarez' },
      { src: '/img/sucursales/gl-villa-de-alvarez-exhibidor-lee.webp', w: 572, h: 1020, alt: 'Exhibidor de Lee en G&L Villa de Álvarez' },
    ],
    geo: { latitude: 19.2713167, longitude: -103.7332035 },
    openingHours: [
      { days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], opens: '09:00', closes: '20:00' },
      { days: ['Sunday'], opens: '10:30', closes: '14:00' },
    ],
  },
]

export const STORE_PHONE = '+52 312 101 8263'

// Perfiles sociales reales de la tienda. Los usan el footer y el `sameAs` de
// la entidad de marca en el JSON-LD: un sameAs inventado es peor que ninguno.
export const INSTAGRAM_URL = 'https://www.instagram.com/glboutiquecol/'
export const FACEBOOK_URL = 'https://www.facebook.com/GYLCOLIMA/'

// Slugs con foto local en public/img/cat-circle/<slug>.webp (ver CREDITOS.md). Agregar aqui al subir una nueva.
export const CIRCLE_IMAGES = new Set(['playeras', 'pantalones', 'zapatos', 'shorts', 'perfumes', 'camisas', 'polos', 'perfumes-dama', 'chamarras'])

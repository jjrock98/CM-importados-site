import Link from 'next/link';
import Image from 'next/image';
import type { CSSProperties } from 'react';
import { Suspense } from 'react';
import { env } from '@/env';
import { getSiteInfo } from '@/lib/siteInfo';
import { createAdminClient } from '@/lib/supabase/admin';
import { ProductCard } from '@/components/products/ProductCard';
import { IntentLink } from '@/components/common/IntentLink';
import { AnimateIn, StaggerGrid, StaggerItem } from '@/components/common/AnimateIn';
import { HeroDecor } from '@/components/home/HeroDecor';
import { CategoryShowcase } from '@/components/home/CategoryShowcase';
import { HowToBuy } from '@/components/home/HowToBuy';
import { buildCategoryTiles } from '@/lib/homeSections';
import { ScrollToAnchor } from '@/components/common/ScrollToAnchor';
import type { Product } from '@/types';
import type { Metadata } from 'next';
import { ShoppingBag, Truck, Shield, Star, ArrowRight, MessageCircle } from 'lucide-react';

export async function generateMetadata(): Promise<Metadata> {
  // El nombre del negocio sale del panel (Configuración → Sitio → Nombre de la tienda).
  const { tienda } = await getSiteInfo();
  const titulo = `🛍️ ${tienda} | Venta Mayorista de Indumentaria y Calzado`;

  return {
    title: 'Inicio – Venta mayorista por docena',
    description: 'Indumentaria, sandalias y zuecos importadas por docena cerrada. Talles y colores surtidos, envíos a todo el país.',
    openGraph: {
      siteName:    tienda,
      locale:      'es_AR',
      type:        'website',
      url:         env.APP_URL,
      title:       titulo,
      description: 'Venta por docena cerrada con talles y colores surtidos. El mejor precio por volumen en indumentaria, sandalias y zuecos. ¡Ingresá acá!',
      images: [{
        url:    `${env.APP_URL}/og-home.png?v=3`,
        width:  1200,
        height: 630,
        alt:    `${tienda} — Venta mayorista de indumentaria y calzado`,
      }],
    },
    twitter: {
      card:        'summary_large_image',
      title:       titulo,
      description: 'Venta por docena cerrada con talles y colores surtidos. El mejor precio por volumen en indumentaria, sandalias y zuecos.',
      images:      [`${env.APP_URL}/og-home.png?v=3`],
    },
  };
}

export const revalidate = 60;

/** Retraso de la entrada CSS del hero (ver .hero-in en globals.css). */
const heroDelay = (segundos: number) => ({ '--hero-delay': `${segundos}s` }) as CSSProperties;

export default async function HomePage() {
  const admin = createAdminClient();

  const [{ data: destacados }, { data: rawContact }, { data: categoryRows }] = await Promise.all([
    admin
      .from('products')
      .select('*')
      .eq('activo', true)
      .eq('venta_mayorista', true)
      .order('destacado', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(8),
    admin
      .from('contact_info')
      .select('email,telefono,direccion,horario,instagram,whatsapp')
      .limit(1)
      .single(),
    // Solo categoría + fotos (liviano): sirve para armar las baldosas de categorías.
    admin
      .from('products')
      .select('categoria, imagenes')
      .eq('activo', true)
      .eq('venta_mayorista', true)
      .order('destacado', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(80),
  ]);

  const productList = (destacados ?? []) as Product[];
  const categoryTiles = buildCategoryTiles((categoryRows ?? []) as { categoria: string | null; imagenes: string[] | null }[]);
  // Vitrina de la portada: fotos reales de lo que se vende, para que el visitante lo vea al instante.
  const vitrina = productList.filter((p) => p.imagenes?.[0]).slice(0, 5);
  // La sección trae primero los destacados y completa con los más nuevos hasta 8:
  // el título tiene que decir la verdad según lo que realmente muestra.
  const etiquetaSeccion = productList.every((p) => p.destacado)
    ? 'Destacados'
    : productList.some((p) => p.destacado)
      ? 'Destacados y novedades'
      : 'Novedades';
  const contactInfo = rawContact as import('@/types').ContactInfo | null;

  const appUrl  = env.APP_URL;
  const { tienda } = await getSiteInfo();
  const whatsapp = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER;

  // ── JSON-LD estructurado: LocalBusiness + WebSite ─────────────────────────
  // Ayuda a Google a mostrar rich snippets (horario, dirección, reseñas, etc.)
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': ['LocalBusiness', 'Store'],
    '@id': appUrl,
    name: tienda,
    url:  appUrl,
    description: `${tienda} — Venta de productos por packs. Media docena (6 uds) y Docena (12 uds). Envío a domicilio y retiro en local.`,
    ...(contactInfo?.email     && { email: contactInfo.email }),
    ...(contactInfo?.telefono  && { telephone: contactInfo.telefono }),
    // Dirección fija y única (la misma que figura en Google Merchant Center). Antes
    // salía de contact_info.direccion con otro código postal, y las direcciones
    // distintas entre el sitio y Merchant Center le restan confianza a Google.
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Dr. Carlos Voss 1835',
      addressLocality: 'Ingeniero Budge',
      addressRegion: 'Provincia de Buenos Aires',
      postalCode: 'B1827DAC',
      addressCountry: 'AR',
    },
    ...(contactInfo?.horario && { openingHours: contactInfo.horario }),
    ...(whatsapp && { sameAs: [`https://wa.me/${whatsapp}`] }),
    ...(contactInfo?.instagram && { sameAs: [contactInfo.instagram] }),
    priceRange: '$$',
    currenciesAccepted: 'ARS',
    paymentAccepted: 'Cash, Bank Transfer',
    image: `${appUrl}/og-default.png`,
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: 'Productos por pack',
    },
  };

  const webSiteJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: tienda,
    url: env.APP_URL,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${env.APP_URL}/buscar?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };

  return (
    <>
      {/* ✅ FIX: faltaba escapar '<' (riesgo de XSS si algún campo cargado
           desde /admin/configuracion llegara a contener '</script>') — mismo
           patrón ya usado en Breadcrumbs.tsx y productos/[slug]/page.tsx.
           Además, webSiteJsonLd estaba armado pero nunca se imprimía: sin
           esto, Google no puede ofrecer el buscador integrado (sitelinks
           searchbox) en los resultados de búsqueda. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(webSiteJsonLd).replace(/</g, '\\u003c') }} />

      {/* Soporte para links compartidos como /?scroll=catalogo — ver
          ScrollToAnchor.tsx para por qué hace falta esto además de
          href="#catalogo". Envuelto en <Suspense> porque ahora lee el
          query param del lado del cliente (useSearchParams) — así no
          fuerza a esta página a renderizarse dinámica en el servidor. */}
      <Suspense fallback={null}>
        <ScrollToAnchor />
      </Suspense>

      {/* Hero — navy de marca, con fondo animado atado al negocio real
          (sello de docena cerrada, chips de talles/colores) en vez de un
          bloque estático. Ver HeroVisual.tsx para el detalle.

          HeroSmoke agrega el efecto de humo animado (canvas + ruido,
          sin ningún archivo de imagen/video de por medio — ver
          HeroSmoke.tsx). */}
      <section className="relative overflow-hidden bg-brand-800 text-white">
        <HeroDecor hideBackgroundEffects />

        <div className="relative mx-auto max-w-7xl px-4 py-20 text-center sm:py-24">
          <div className="hero-in">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/5 px-3 py-1 text-xs font-medium tracking-wide text-white/70">
              Venta 100% mayorista · Envíos a toda Argentina
            </span>
          </div>

          {/* ✅ FIX LCP: este H1 es el elemento LCP de la home (confirmado
              en PageSpeed Insights). Antes vivía dentro de <AnimateIn>,
              un motion.div de framer-motion que arranca en opacity:0 y
              recién se hace visible cuando React hidrata y corre el
              whileInView — eso agregaba ~2.9s de "retraso de renderizado
              de elementos" al LCP porque el texto quedaba invisible
              hasta que corría JS. Se renderiza estático (sin animación
              de entrada) para que se pinte apenas llega el HTML.

              REGLA: nada del hero (subtítulo, botones, vitrina) puede ir
              dentro de un componente que parta de opacity:0 y dependa de JS.
              Su entrada usa la clase CSS .hero-in (globals.css), que corre
              desde el primer cuadro sin hidratar. Hay un test que lo cuida. */}
          <h1 className="mt-5 font-display text-3xl font-bold tracking-tight md:text-5xl">
            Calzado e indumentaria importada, por docena cerrada
          </h1>

          <div className="hero-in" style={heroDelay(0.12)}>
            <p className="mt-4 text-lg text-white/80 max-w-xl mx-auto">
              Sandalias, zuecos, pantalones y bermudas. Talles y colores surtidos, mejor precio por volumen.
            </p>
          </div>

          <div className="hero-in mt-8 flex flex-wrap items-center justify-center gap-3" style={heroDelay(0.2)}>
            <a
              href="#catalogo"
              className="group inline-flex items-center gap-2 rounded-lg bg-white px-6 py-2.5 font-semibold text-brand-800 transition-all hover:bg-white/90"
            >
              <ShoppingBag size={18} />
              Explorar catálogo
              <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
            </a>
            {whatsapp && (
              <a
                href={`https://wa.me/${whatsapp}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border-2 border-white/30 px-6 py-2.5 font-semibold text-white transition-colors hover:border-white hover:bg-white/10"
              >
                <MessageCircle size={18} /> Consultar por WhatsApp
              </a>
            )}
          </div>

          {vitrina.length > 0 && (
            <div className="hero-in mt-8" style={heroDelay(0.28)}>
              <p className="mb-3 text-xs font-medium uppercase tracking-wider text-white/60">
                Algunos de nuestros productos
              </p>
              <ul className="flex items-center justify-center gap-3">
                {vitrina.map((p, i) => (
                  <li key={p.id} className={i >= 4 ? 'hidden sm:block' : undefined}>
                    <IntentLink
                      href={`/productos/${p.slug}`}
                      aria-label={p.nombre}
                      title={p.nombre}
                      className="block overflow-hidden rounded-xl border border-white/20 transition hover:scale-105 hover:border-white/60"
                    >
                      <Image
                        src={p.imagenes[0]}
                        alt=""
                        width={64}
                        height={64}
                        sizes="64px"
                        className="h-14 w-14 object-cover sm:h-16 sm:w-16"
                      />
                    </IntentLink>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Divisor angular — corta el bloque navy plano en vez de un borde recto */}
        <svg className="relative block w-full text-surface" viewBox="0 0 1440 48" preserveAspectRatio="none" style={{ height: '32px' }} aria-hidden="true">
          <path d="M0 48L1440 0V48H0Z" fill="currentColor" />
        </svg>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-7xl px-4 py-12">
        <StaggerGrid className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            { icon: Truck,       title: 'Envíos a todo el país',  desc: 'Coordinamos el envío con vos' },
            { icon: Shield,      title: 'Compra segura',          desc: 'Transferencia, efectivo o pago contra entrega' },
            { icon: Star,        title: 'Calzado e indumentaria importada', desc: 'Buena relación precio-calidad' },
            { icon: ShoppingBag, title: 'Venta por docena',       desc: 'Talles y colores surtidos'  },
          ].map(({ icon: Icon, title, desc }) => (
            <StaggerItem key={title} className="group card-hover p-5 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-500 transition-colors group-hover:bg-brand-500 group-hover:text-white dark:bg-brand-900/40">
                <Icon size={20} />
              </div>
              <p className="mt-3 text-sm font-semibold">{title}</p>
              <p className="mt-1 text-xs text-muted">{desc}</p>
            </StaggerItem>
          ))}
        </StaggerGrid>
      </section>

      {/* Categorías con foto: llevan al catálogo ya filtrado. */}
      <CategoryShowcase items={categoryTiles} />

      {/* Vidriera — antes acá vivía el catálogo completo (búsqueda, filtros,
          paginación), duplicado casi 1:1 con /productos. Se dejó solo una
          muestra de destacados + link al catálogo completo, para no tener
          el mismo listado indexable en dos URLs distintas. */}
      <section id="catalogo" className="mx-auto max-w-7xl px-4 pb-20">
        <AnimateIn className="mb-6 flex items-end justify-between gap-4 flex-wrap">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wide text-accent-600 dark:text-accent-300">
              {etiquetaSeccion}
            </span>
            <h2 className="font-display text-3xl font-bold mt-1">Productos</h2>
          </div>
          <Link href="/productos" className="btn-secondary text-sm px-4 py-2 gap-1.5 shrink-0 inline-flex items-center">
            Ver catálogo completo <ArrowRight size={15} />
          </Link>
        </AnimateIn>

        {productList.length === 0 ? (
          <AnimateIn className="rounded-2xl border border-dashed border-border py-20 text-center text-muted">
            <ShoppingBag size={40} className="mx-auto mb-3 opacity-30" />
            <p>No hay productos disponibles aún.</p>
          </AnimateIn>
        ) : (
          <>
            <StaggerGrid className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {productList.map((p, i) => (
                <StaggerItem key={p.id}>
                  <ProductCard product={p} priority={i < 4} />
                </StaggerItem>
              ))}
            </StaggerGrid>

            <AnimateIn className="mt-10 text-center">
              <Link href="/productos" className="btn-primary text-sm px-6 py-2.5 gap-1.5 inline-flex items-center">
                Ver catálogo completo <ArrowRight size={15} />
              </Link>
            </AnimateIn>
          </>
        )}
      </section>

      {/* Cómo comprar — 3 pasos para quien llega por primera vez. */}
      <HowToBuy />
    </>
  );
}
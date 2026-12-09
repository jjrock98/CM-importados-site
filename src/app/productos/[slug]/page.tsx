import { createAdminClient } from '@/lib/supabase/admin';
import { notFound, permanentRedirect } from 'next/navigation';
import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { env } from '@/env';
import { RelatedProducts } from '@/components/products/RelatedProducts';
import { ProductPageClient } from '@/components/products/ProductPageClient';
import { ProductVideos } from '@/components/products/ProductVideos';
import { ProductModalTrigger } from '@/components/products/ProductModalTrigger';
import { VariantSelector } from '@/components/products/VariantSelector';
import { SimpleUnitBuyBox } from '@/components/products/SimpleUnitBuyBox';
import { MobileBuyBar } from '@/components/products/MobileBuyBar';
import { ProductWhatsAppButton } from '@/components/products/ProductWhatsAppButton';
import { ProductShareButton } from '@/components/products/ProductShareButton';
import { ProductReviews } from '@/components/products/ProductReviews';
import { ProductTrustRow } from '@/components/products/ProductTrustRow';
import { Breadcrumbs } from '@/components/common/Breadcrumbs';
import { formatPrice, cn } from '@/utils';
import { Package, PackageX, ArrowLeft, Star, BadgePercent, Factory } from 'lucide-react';
import { categoriaLabel } from '@/lib/categorias';
import type { Product, ProductReview } from '@/types';

interface Props { params: Promise<{ slug: string }> }

// ✅ FIX (lentitud al entrar a un producto): generateMetadata() y el
// componente de la página hacían CADA UNO su propia consulta a
// `products` por el mismo slug — dos viajes a la base de datos por la
// misma fila, uno atrás del otro, en toda carga de producto. React
// `cache()` memoiza la función durante UN mismo request: la primera vez
// que se llama (desde generateMetadata) hace la consulta real; la segunda
// vez (desde la página) devuelve el resultado ya resuelto, sin pegarle
// de nuevo a Supabase. No hace falta ningún otro cambio en las dos
// funciones de abajo — siguen llamando a getProduct(slug) igual que antes,
// solo que ahora comparten el resultado.
const getProduct = cache(async (slug: string) => {
  const admin = createAdminClient();
  const { data } = await admin
    .from('products').select('*').eq('slug', slug).eq('activo', true).single();
  return data as Product | null;
});

export async function generateStaticParams() {
  const admin = createAdminClient();
  const { data } = await admin.from('products').select('slug').eq('activo', true);
  return (data ?? []).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProduct(slug);

  if (!product) return { title: 'Producto no encontrado' };

  const description = product.descripcion_corta ?? product.descripcion ?? `Comprá ${product.nombre} en packs de media docena o docena.`;
  const image       = product.imagenes?.[0];
  const appUrl      = env.APP_URL;

  // ✅ FIX: la imagen "con marca" (/api/og) se genera al vuelo y necesita
  // bajar la foto del producto desde Supabase para componerla — si esa
  // descarga tarda o falla, la generación entera falla y WhatsApp/redes
  // se quedan sin imagen (preview solo texto, que es lo que reportaste).
  // Ahora la foto real del producto va PRIMERO como og:image — es un
  // archivo estático ya servido por el CDN de Supabase, no depende de
  // nada más, así que siempre está disponible. La versión con marca y
  // precio queda como segunda opción para las plataformas que soportan
  // varias imágenes candidatas.
  // ✅ FIX preview sin imagen en WhatsApp/Facebook: la foto original puede
  // pesar varios MB (WhatsApp descarta imágenes de vista previa de más de
  // ~300 KB) y /_next/image les devolvía AVIF, que esos rastreadores no
  // soportan (el Depurador de Meta lo marcaba como "tipo de contenido no
  // válido"). /api/og-photo devuelve siempre un JPEG de 1200 px y liviano.
  const ogPhoto = image
    ? `${appUrl}/api/og-photo?src=${encodeURIComponent(image)}&v=2&f=og.jpg`
    : null;
  // ✅ Solo la foto del producto como og:image (sin tarjeta con título/precio).
  // Si el producto no tiene foto, se usa la imagen de marca por defecto.
  const ogImages = ogPhoto
    ? [{ url: ogPhoto, type: 'image/jpeg', alt: product.nombre }]
    : [{ url: `${appUrl}/og-default.png?v=3`, width: 1200, height: 630, alt: product.nombre }];

  return {
    title:      product.nombre,
    description,
    alternates: { canonical: `${appUrl}/productos/${slug}`, languages: { 'es-AR': `${appUrl}/productos/${slug}`, 'x-default': `${appUrl}/productos/${slug}` } },
    openGraph: {
      title:       product.nombre,
      description,
      url:         `${appUrl}/productos/${slug}`,
      type:        'website',
      images:      ogImages,
    },
    twitter: {
      card:        'summary_large_image',
      title:       product.nombre,
      description,
      images: [ogPhoto ?? `${appUrl}/og-default.png?v=3`],
    },
  };
}

export const revalidate = 60;

export default async function ProductoPage({ params }: Props) {
  const { slug } = await params;
  const product = await getProduct(slug); // ✅ ya resuelto por generateMetadata, no vuelve a pegarle a Supabase

  if (!product) {
    // ✅ El slug pedido no existe hoy — puede ser que el producto se haya
    // renombrado. Antes de dar un 404 real, nos fijamos si hay un producto
    // que ANTES tuvo este slug (product_slug_redirects) y, si lo hay,
    // mandamos un 301 permanente a su slug actual. Esto es lo que evita
    // que una URL vieja indexada por Google (o compartida por WhatsApp,
    // etc.) termine en Soft 404 cada vez que se cambia un nombre.
    const admin = createAdminClient();
    const { data: redirectRow } = await admin
      .from('product_slug_redirects')
      .select('products(slug)')
      .eq('old_slug', slug)
      .maybeSingle();
    const currentSlug = (redirectRow as { products?: { slug?: string } } | null)?.products?.slug;
    if (currentSlug) permanentRedirect(`/productos/${currentSlug}`);
    notFound();
  }

  const p = product as Product;
  const admin = createAdminClient();

  // ✅ FIX (lentitud al entrar a un producto): variantes y reseñas no
  // dependen una de la otra, pero se pedían con dos `await` seguidos —
  // el segundo recién arrancaba cuando terminaba el primero. Con
  // Promise.all las dos consultas salen al mismo tiempo, así que lo que
  // tarda es la más lenta de las dos, no la suma de ambas.
  const [variantData, { data: reviewsData }] = await Promise.all([
    p.venta_minorista
      ? admin
          .from('product_variants')
          .select('*')
          .eq('product_id', p.id)
          .eq('activo', true)
          .order('talla').order('color')
          .then((r) => r.data)
      : Promise.resolve(null),
    admin
      .from('product_reviews')
      .select('*')
      .eq('product_id', p.id)
      .eq('aprobado', true)
      .order('created_at', { ascending: false }),
  ]);
  const variants: import('@/types').ProductVariant[] = variantData ?? [];

  const maxMediaDocena = Math.floor(p.stock_unidades / 6);
  const maxDocena      = Math.floor(p.stock_unidades / 12);

  // ✅ Google marca como "falta el campo description" cuando descripcion Y
  // descripcion_corta están vacíos en el admin — pasa seguido porque
  // cargar una descripción a mano por cada producto no escala. En vez de
  // depender de que siempre se complete a mano, si ambos están vacíos se
  // arma una descripción real (no inventada: son los mismos datos que ya
  // se muestran en la página) a partir de talles/colores/tipo de venta.
  const descripcionFallback = () => {
    const partes: string[] = [];
    if (p.talles?.length)  partes.push(`Talles ${p.talles.join(', ')}`);
    if (p.colores?.length) partes.push(`colores ${p.colores.join(', ')}`);
    const detalle = partes.length ? p.nombre + ' — ' + partes.join(', ') + '.' : `${p.nombre}.`;
    const venta = p.venta_mayorista
      ? ` Venta por pack: ${p.precio_media_docena != null ? 'media docena o docena.' : 'docena.'}`
      : ' Venta por unidad.';
    return detalle + venta;
  };
  const jsonLdDescription = p.descripcion ?? p.descripcion_corta ?? descripcionFallback();

  // ✅ Reseñas reales y aprobadas de este producto. Solo con esto en mano
  // se arma aggregateRating/review más abajo — nunca con datos inventados
  // (Google penaliza structured data falseado quitando TODOS los rich
  // results del sitio, no solo el de estrellas).
  const reviews = (reviewsData ?? []) as ProductReview[];
  const ratingPromedio = reviews.length
    ? reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length
    : 0;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type':    'Product',
    name:        p.nombre,
    description: jsonLdDescription,
    image:       p.imagenes,
    sku:         p.id,
    mpn:         p.id,
    // No manejamos GTIN (productos importados sin código de barras propio),
    // así que declaramos la marca de la tienda como identificador.
    brand: { '@type': 'Brand', name: process.env.NEXT_PUBLIC_TIENDA_NOMBRE ?? 'Mi Tienda' },
    // Solo se agregan si hay AL MENOS UNA reseña real aprobada — sin esto,
    // Google marca "falta aggregateRating/review" pero es una advertencia
    // opcional, no un error; declarar un promedio sin reseñas de verdad
    // sería structured data spam.
    ...(reviews.length > 0 ? {
      aggregateRating: {
        '@type':      'AggregateRating',
        ratingValue:  Number(ratingPromedio.toFixed(2)),
        reviewCount:  reviews.length,
      },
      review: reviews.map((r) => ({
        '@type': 'Review',
        author: { '@type': 'Person', name: r.nombre_cliente },
        datePublished: r.created_at,
        reviewBody: r.comentario,
        reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5, worstRating: 1 },
      })),
    } : {}),
    offers: [
      // Media docena es opcional: solo se agrega como offer si el producto la tiene cargada
      ...(p.precio_media_docena != null ? [{
        '@type':       'Offer',
        name:          'Media docena (6 unidades)',
        price:          p.precio_media_docena,
        priceCurrency: 'ARS',
        availability:  p.stock_unidades >= 6
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock',
        seller: { '@type': 'Organization', name: process.env.NEXT_PUBLIC_TIENDA_NOMBRE ?? 'Mi Tienda' },
        // Política real: cambios dentro de los 3 días de recibido. El
        // método de devolución es flexible (correo/transporte, en persona,
        // o retiro por cadete) — no hay un valor exacto de schema.org para
        // "retiro con cadete", así que se lo agrupa bajo ReturnByMail
        // (cualquier variante en la que el producto viaja de vuelta, sin
        // que el cliente vaya a un local). Los gastos de envío de la
        // devolución dependen del motivo: gratis si es defecto de fábrica,
        // a cargo del cliente si es cambio sin defecto — por eso se usan
        // los campos específicos por motivo en vez de un "returnFees"
        // único, que no podría representar esta diferencia.
        hasMerchantReturnPolicy: {
          '@type': 'MerchantReturnPolicy',
          returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
          merchantReturnDays: 3,
          applicableCountry: 'AR',
          refundType: 'https://schema.org/ExchangeRefund',
          returnMethod: ['https://schema.org/ReturnByMail', 'https://schema.org/ReturnInStore'],
          // returnFees = caso general (motivo del cliente, no defecto):
          // lo paga el cliente. itemDefectReturnFees lo sobreescribe a
          // gratis específicamente cuando el motivo es un defecto de
          // fábrica. Se declaran los tres porque el validador de Google
          // chequea "returnFees" de forma puntual y no lo da por cubierto
          // solo con los campos específicos por motivo.
          returnFees: 'https://schema.org/ReturnShippingFees',
          itemDefectReturnFees: 'https://schema.org/FreeReturn',
          customerRemorseReturnFees: 'https://schema.org/ReturnShippingFees',
        },
        // Sin shippingDetails: el envío se coordina manualmente (WhatsApp,
        // chat en vivo o personalmente) y su costo varía — declarar acá
        // "envío gratis" o un monto fijo sería inexacto para Google y
        // podría mostrar información engañosa en los resultados de
        // búsqueda.
      }] : []),
      {
        '@type':       'Offer',
        name:          'Docena (12 unidades)',
        price:          p.precio_docena,
        priceCurrency: 'ARS',
        availability:  p.stock_unidades >= 12
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock',
        seller: { '@type': 'Organization', name: process.env.NEXT_PUBLIC_TIENDA_NOMBRE ?? 'Mi Tienda' },
        hasMerchantReturnPolicy: {
          '@type': 'MerchantReturnPolicy',
          returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
          merchantReturnDays: 3,
          applicableCountry: 'AR',
          refundType: 'https://schema.org/ExchangeRefund',
          returnMethod: ['https://schema.org/ReturnByMail', 'https://schema.org/ReturnInStore'],
          returnFees: 'https://schema.org/ReturnShippingFees',
          itemDefectReturnFees: 'https://schema.org/FreeReturn',
          customerRemorseReturnFees: 'https://schema.org/ReturnShippingFees',
        },
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        // ✅ JSON.stringify ya escapa comillas/barras dentro de los valores
        // (nombres de producto con " o / no rompen el JSON). El .replace
        // adicional evita que un nombre que contenga literalmente
        // "</script>" corte la etiqueta antes de tiempo — hardening
        // estándar al inyectar JSON dentro de un <script> con
        // dangerouslySetInnerHTML.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />

      <div className="mx-auto max-w-6xl px-4 py-8">
        {/* Breadcrumb visual + JSON-LD BreadcrumbList estructurado */}
        <Breadcrumbs
          items={[
            { name: 'Inicio', url: '/' },
            { name: 'Productos', url: '/productos' },
            { name: p.nombre, url: `/productos/${p.slug}` },
          ]}
        />

        {/*
          grid-cols-1 es lo que arregla el desborde en el celular: sin columnas definidas, la
          columna de la grilla toma el ancho de su contenido, y la tira de miniaturas (que no
          se corta de línea) la ensanchaba más que la pantalla: título, descripción y foto
          quedaban cortados y la última foto inalcanzable. grid-cols-1 = minmax(0, 1fr), y
          min-w-0 en cada columna deja que la tira de miniaturas haga scroll en lugar de ensanchar.
        */}
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
          {/* Gallery */}
          <div className="min-w-0">
            <ProductPageClient images={p.imagenes} nombre={p.nombre} />
            <ProductVideos videos={p.videos ?? []} nombre={p.nombre} />
          </div>

          {/* Info */}
          <div className="min-w-0 space-y-6">
            {p.destacado && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-100 px-3 py-1 text-xs font-semibold text-brand-700 dark:bg-brand-950/40 dark:text-brand-400">
                <Star size={12} fill="currentColor" /> Producto destacado
              </span>
            )}

            <div className="space-y-1.5">
              {p.categoria && p.categoria !== 'otro' && (
                <Link
                  href={`/productos?categoria=${p.categoria}`}
                  className="text-xs font-semibold uppercase tracking-wide text-accent-600 hover:underline dark:text-accent-300"
                >
                  {categoriaLabel(p.categoria)}
                </Link>
              )}
              <h1 className="font-display text-3xl font-bold leading-tight">{p.nombre}</h1>
            </div>

            {p.descripcion_corta && (
              <p className="text-lg text-muted leading-relaxed">{p.descripcion_corta}</p>
            )}

            {/* Pack prices — solo si el producto vende por packs mayoristas.
                Media docena es opcional: solo se muestra si el producto la tiene cargada. */}
            {p.venta_mayorista && (
              <div className={cn('grid gap-3', p.precio_media_docena != null ? 'grid-cols-2' : 'grid-cols-1')}>
                {[
                  ...(p.precio_media_docena != null
                    ? [{ label: 'Media docena', unidades: 6, precio: p.precio_media_docena, maxPacks: maxMediaDocena }]
                    : []),
                  { label: 'Docena',       unidades: 12, precio: p.precio_docena,       maxPacks: maxDocena      },
                ].map(({ label, unidades, precio, maxPacks }) => (
                  <div key={label} className="card p-4 text-center">
                    <p className="text-sm font-semibold">{label}</p>
                    <p className="text-xs text-muted mb-2">{unidades} unidades</p>
                    <p className="text-xl font-bold text-brand-600">{formatPrice(precio)}</p>
                    {/* Mismo cálculo que la tarjeta del catálogo (precio del pack ÷ unidades). */}
                    <p className="text-xs text-muted">{formatPrice(Math.round(precio / unidades))} c/u</p>
                    <p className={cn('mt-1.5 inline-flex items-center justify-center gap-1 text-xs', maxPacks > 0 ? 'text-muted' : 'text-red-500')}>
                      {maxPacks > 0
                        ? `Hasta ${maxPacks} packs`
                        : <><PackageX size={13} aria-hidden="true" /> Sin stock</>}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* Precio escalonado por volumen */}
            {p.venta_mayorista && p.precio_tiers?.length > 0 && (
              <div className="rounded-xl border border-brand-200 dark:border-brand-800 bg-brand-50/40 dark:bg-brand-950/10 p-4">
                <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
                  <BadgePercent size={16} className="text-brand-600" aria-hidden="true" /> Precio por volumen
                </p>
                <div className="space-y-1">
                  {[...p.precio_tiers].sort((a, b) => a.min_docenas - b.min_docenas).map((t) => (
                    <div key={t.min_docenas} className="flex justify-between text-sm">
                      <span className="text-muted">{t.min_docenas}+ docenas</span>
                      <span className="font-semibold text-brand-600">{formatPrice(t.precio_docena)} c/u</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ✅ Selector interactivo de talla/color con stock real — solo
                 para venta minorista (elegir y comprar una unidad exacta).
                 Un producto mayorista puro no debe mostrar este selector aunque
                 tenga variantes cargadas: esas variantes solo alimentan la curva
                 automática del pack, no implican que el cliente pueda elegirlas. */}
            {/* Zona de compra: la barra fija del celular (MobileBuyBar) la usa
                como referencia para mostrarse/ocultarse y para llevar al cliente acá. */}
            <div id="comprar" className="scroll-mt-24 space-y-6">
              {p.venta_minorista && variants.length > 0 ? (
                <VariantSelector product={p} initialVariants={variants} />
              ) : p.venta_minorista ? (
                <SimpleUnitBuyBox product={p} />
              ) : null}

              {/* ✅ Fixed: usa ProductModalTrigger, no ProductModal */}
              {p.venta_mayorista && (
                <ProductModalTrigger product={p} triggerLabel="Elegir pack y agregar al carrito" />
              )}
            </div>

            {/* Garantías junto al botón de compra */}
            <ProductTrustRow />

            {/* Stock indicator — solo relevante para el flujo de packs (mayorista) */}
            {p.venta_mayorista && (
              <div className="flex items-center gap-3 text-sm">
                <Package size={16} className="text-muted" />
                <span className="text-muted">Stock disponible:</span>
                <span className={`font-semibold ${
                  p.stock_unidades === 0 ? 'text-red-500' :
                  p.stock_unidades < 12  ? 'text-yellow-600' : 'text-green-600'}`}>
                  {p.stock_unidades} unidades
                </span>
              </div>
            )}

            {/* ✅ Talles y colores orientativos — aplica a docena y media docena
                 por igual (es una sola composición de fábrica, no cambia según
                 el tamaño del pack). Se muestra siempre que el producto tenga
                 venta mayorista, independientemente de si además tiene variantes
                 cargadas para alimentar la curva automática: esta guía y el
                 selector de talle exacto (más abajo) cumplen roles distintos. */}
            {p.venta_mayorista && ((p.colores?.length ?? 0) > 0 || (p.talles?.length ?? 0) > 0) && (
              <div className="rounded-xl border border-border bg-surface-2/50 p-4">
                <p className="mb-1 flex items-center gap-1.5 text-sm font-semibold">
                  <Factory size={16} className="text-brand-600" aria-hidden="true" /> Así viene surtida de fábrica
                </p>
                <p className="text-xs text-muted mb-3">
                  Guía orientativa de los talles y colores que trae la docena y la curva de este producto.
                  La composición viene definida de fábrica — no se puede elegir combinación exacta al comprar por pack.
                </p>
                {(p.colores?.length ?? 0) > 0 && (
                  <div className="mb-3">
                    <p className="text-xs text-muted mb-1.5">Colores</p>
                    <div className="flex flex-wrap gap-2">
                      {p.colores!.map((c) => <span key={c} className="badge bg-surface text-sm px-3 py-1">{c}</span>)}
                    </div>
                  </div>
                )}
                {(p.talles?.length ?? 0) > 0 && (
                  <div>
                    <p className="text-xs text-muted mb-1.5">Talles</p>
                    <div className="flex flex-wrap gap-2">
                      {p.talles!.map((t) => <span key={t} className="badge bg-surface text-sm px-3 py-1">{t}</span>)}
                    </div>
                  </div>
                )}
              </div>
            )}

            <ProductWhatsAppButton
              productName={p.nombre}
              productUrl={`${env.APP_URL}/productos/${p.slug}`}
            />

            <ProductShareButton
              productName={p.nombre}
              productUrl={`${env.APP_URL}/productos/${p.slug}`}
            />

            {/* Description */}
            {p.descripcion && (
              <div className="border-t border-border pt-5">
                <p className="text-sm font-medium mb-2">Descripción</p>
                <p className="text-sm text-muted leading-relaxed whitespace-pre-line">{p.descripcion}</p>
              </div>
            )}

            <Link href="/productos" className="inline-flex items-center gap-2 text-sm text-muted hover:text-foreground transition-colors">
              <ArrowLeft size={14} /> Ver todos los productos
            </Link>
          </div>
        </div>

        {/* Reseñas reales de clientes con compra verificada */}
        <ProductReviews productId={p.id} initialReviews={reviews} />

        {(p.venta_mayorista || p.venta_minorista) && p.stock_unidades > 0 && (
          <MobileBuyBar
            targetId="comprar"
            eyebrow={p.venta_mayorista && p.precio_docena > 0 ? 'Docena (12)' : 'Precio por unidad'}
            price={
              p.venta_mayorista && p.precio_docena > 0
                ? formatPrice(p.precio_docena)
                : formatPrice(p.precio_unitario ?? 0)
            }
          />
        )}

        {/* Related products */}
        <RelatedProducts currentProductId={p.id} categoria={p.categoria} />
      </div>
    </>
  );
}
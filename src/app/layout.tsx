import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';
import { Inter, Playfair_Display } from 'next/font/google';
import { ThemeProvider } from '@/components/common/ThemeProvider';
import { THEME_INIT_SCRIPT } from '@/lib/themeInit';
import { Toaster } from 'react-hot-toast';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { CartDrawer } from '@/components/cart/CartDrawer';
import { WhatsAppButton } from '@/components/common/WhatsAppButton';
import { TawkTo } from '@/components/common/TawkTo';
import { CookieConsent } from '@/components/common/CookieConsent';
import { WhatsAppGroupPopup } from '@/components/common/WhatsAppGroupPopup';
import { FacebookPixelLoader } from '@/components/common/FacebookPixelLoader';
import { ClarityLoader } from '@/components/common/ClarityLoader';
import { GoogleAnalytics } from '@/components/common/GoogleAnalytics';
import { MotionProvider } from '@/components/common/MotionProvider';
import { PageProgress } from '@/components/common/PageProgress';
import { FacebookHashCleanup } from '@/components/common/FacebookHashCleanup';
import { EmailVerificationBanner } from '@/components/common/EmailVerificationBanner';
import { UserIdleTimer } from '@/components/common/UserIdleTimer';
import { VisitTracker } from '@/components/common/VisitTracker';
import { BackToTop } from '@/components/common/BackToTop';
import { createPublicClient } from '@/lib/supabase/public';
import { env } from '@/env';
import { getSiteInfo } from '@/lib/siteInfo';
import type { ContactInfo } from '@/types';
import './globals.css';

const inter    = Inter({ subsets: ['latin'], variable: '--font-body',    display: 'swap' });
const playfair = Playfair_Display({ subsets: ['latin'], variable: '--font-display', display: 'swap' });

// ✅ FIX: appUrl ahora sale de env.APP_URL (ya normalizado, sin barra
// final) en vez de leer process.env.NEXT_PUBLIC_APP_URL directo acá —
// ver el comentario en src/env.ts sobre el bug de doble barra que esto
// evita.
const appUrl = env.APP_URL || 'https://localhost:3000';
const fbAppId = process.env.NEXT_PUBLIC_FB_APP_ID;

export async function generateMetadata(): Promise<Metadata> {
  // Nombre de la tienda: se edita desde el panel (Configuración → Sitio).
  const { tienda } = await getSiteInfo();
  return {
  // ── Básico ────────────────────────────────────────────────────────────────
  title: {
    default:  tienda,
    template: `%s | ${tienda}`,
  },
  description: `${tienda} — Comprá nuestros productos en packs de media docena o docena. Envío a domicilio y retiro en local.`,
  metadataBase: new URL(appUrl),

  // ── Keywords ─────────────────────────────────────────────────────────────
  keywords: ['tienda online', 'comprar por pack', 'media docena', 'docena', 'envío a domicilio', tienda],

  // ── Canonical y alternates ────────────────────────────────────────────────
  // ✅ hreflang: refuerza para Google que el sitio es para audiencia
  // argentina (mismo idioma/región que openGraph.locale='es_AR' abajo).
  // Es puramente una señal de segmentación — no toca robots.ts, sitemaps
  // ni ninguna etiqueta de indexación/noindex existente.
  alternates: { canonical: appUrl, languages: { 'es-AR': appUrl, 'x-default': appUrl } },

  // ── Open Graph (Facebook + LinkedIn + WhatsApp preview) ──────────────────
  openGraph: {
    siteName:    tienda,
    locale:      'es_AR',
    type:        'website',
    url:         appUrl,
    title:       tienda,
    description: `${tienda} — Comprá por packs. Envíos y retiro en local.`,
    images: [{
      url:    `${appUrl}/og-default.png?v=3`,   // imagen estática de fallback
      width:  1200,
      height: 630,
      alt:    tienda,
    }],
    ...(fbAppId ? { appId: fbAppId } : {}),
  },

  // ── Twitter / X Card ─────────────────────────────────────────────────────
  twitter: {
    card:        'summary_large_image',
    title:       tienda,
    description: `${tienda} — Comprá por packs. Envíos y retiro en local.`,
    images:      [`${appUrl}/og-default.png?v=3`],
  },

  // ── Robots ────────────────────────────────────────────────────────────────
  robots: {
    index:           true,
    follow:          true,
    googleBot: {
      index:             true,
      follow:            true,
      'max-image-preview': 'large',
      'max-snippet':       -1,
    },
  },

  // ── Verificación de propiedad ─────────────────────────────────────────────
  // Completar estos valores en Vercel con los de cada servicio:
  verification: {
    google:  process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION,
    other: {
      // Facebook Domain Verification
      ...(process.env.NEXT_PUBLIC_FB_DOMAIN_VERIFICATION
        ? { 'facebook-domain-verification': [process.env.NEXT_PUBLIC_FB_DOMAIN_VERIFICATION] }
        : {}),
    },
  },

  // ── Manifest / icons ──────────────────────────────────────────────────────
  manifest:  '/manifest.json',
  icons: {
    icon:       [
      { url: '/icons/icon-32.png?v=2',  type: 'image/png', sizes: '32x32'  },
      { url: '/icons/icon-192.png?v=2', type: 'image/png', sizes: '192x192'},
    ],
    apple:      [{ url: '/icons/apple-touch-icon.png?v=2', sizes: '180x180' }],
    shortcut:   '/favicon.ico?v=2',
  },
};
}

export const viewport: Viewport = {
  width:           'device-width',
  initialScale:    1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)',  color: '#0f0f0f' },
  ],
};

// Se aisló la consulta a Supabase del contact_info en su propio componente
// async, envuelto en <Suspense> más abajo. Antes vivía directo en
// RootLayout (que era `async function`), lo que obligaba a Next.js a
// esperar esa consulta antes de poder mandar CUALQUIER parte del <head>
// o del <body> — incluida la etiqueta fb:app_id de más abajo, que por
// eso terminaba viajando solo en el chunk de hidratación por JS y nunca
// llegaba al HTML inicial que ven los rastreadores (Facebook no ejecuta
// JS). Con RootLayout sincrónico, todo el shell —meta tag incluido— se
// manda de una, y solo el contenido del Footer que depende de la DB se
// transmite (stream) por separado.
async function FooterWithContact() {
  let contactInfo: ContactInfo | null = null;
  try {
    const supabase = createPublicClient();
    const { data } = await supabase.from('contact_info').select('*').limit(1).single();
    contactInfo = data;
  } catch { /* Footer usa fallbacks de env vars */ }
  return <Footer contactInfo={contactInfo} />;
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning
      className={`${inter.variable} ${playfair.variable}`}>
      {/* ✅ FIX hidratación: se sacó el <head> manual que estaba acá. En
          Next.js App Router, declarar un <head> JSX propio en el layout
          raíz entra en conflicto con el <head> que Next.js ya arma solo a
          partir de `metadata` y `next/font` — dos mecanismos gestionando
          el mismo <head> a la vez es exactamente lo que produce el error
          "el servidor renderizó contenido en <head> que el cliente no
          tiene". El script del Pixel se movió a next/script, más abajo,
          que es el método soportado y seguro para hidratación con
          scripts de terceros (no se declara dentro de <head> a mano). */}
      <body className="min-h-screen bg-surface text-foreground antialiased">
        {/* Tema claro/oscuro antes de pintar (sin parpadeo). Script fijo: la CSP
            estricta lo permite por su hash (src/lib/themeInit.js), no por nonce. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {/* fb:app_id no es un campo soportado por openGraph en la Metadata
            API de Next.js (se descarta en silencio si se lo pone ahí).
            Un <meta> suelto acá se "eleva" solo al <head> del documento
            sin declarar un <head> JSX propio, así que no reintroduce el
            problema de hidratación que se documentó arriba. */}
        {fbAppId && <meta property="fb:app_id" content={fbAppId} />}
        <ThemeProvider>
          <MotionProvider>
            <PageProgress />
            <FacebookHashCleanup />
            <EmailVerificationBanner />
            <UserIdleTimer />
            <VisitTracker />
            <Navbar />
            <CartDrawer />
            <main id="print-root">{children}</main>
            <Suspense fallback={<Footer contactInfo={null} />}>
              <FooterWithContact />
            </Suspense>
            <WhatsAppButton />
            <TawkTo />
            <CookieConsent />
            <WhatsAppGroupPopup />
            <BackToTop />
            <Toaster position="top-center" toastOptions={{ duration: 4000 }} />
            <Analytics />
            <SpeedInsights />

            {/* ✅ FIX: antes este <Script> se cargaba siempre que hubiera
                NEXT_PUBLIC_FB_PIXEL_ID, sin mirar la elección del banner de
                cookies. Ahora vive en FacebookPixelLoader.tsx, que solo lo
                renderiza si el visitante aceptó cookies de marketing. */}
            <FacebookPixelLoader />
            <ClarityLoader />
            <GoogleAnalytics />
          </MotionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
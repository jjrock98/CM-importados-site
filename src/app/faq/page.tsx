import type { Metadata } from 'next';
import { env } from '@/env';
import { getSiteInfo } from '@/lib/siteInfo';
import { FaqAccordion } from './FaqAccordion';
import { FAQS } from './faqs-data';
import { PageHero } from '@/components/common/PageHero';

export async function generateMetadata(): Promise<Metadata> {
  // El nombre sale del panel (Configuración → Sitio → Nombre de la tienda).
  const { tienda } = await getSiteInfo();
  return {
  title: 'Preguntas frecuentes',
  description: 'Respondemos todas tus dudas sobre envíos, métodos de pago, packs y políticas de cambio.',
  alternates: { canonical: `${env.APP_URL}/faq`, languages: { 'es-AR': `${env.APP_URL}/faq`, 'x-default': `${env.APP_URL}/faq` } },
  openGraph: {
    siteName:    tienda,
    locale:      'es_AR',
    title:       `❓ Centro de Ayuda | ${tienda}`,
    description: 'Todo lo que necesitás saber antes de comprar: envíos por Andreani o Vía Cargo, mínimos por docena, pagos y descuentos.',
    url:         `${env.APP_URL}/faq`,
    type:        'website',
    images: [{
      url:    `${env.APP_URL}/og-faq.png?v=3`,
      width:  1200,
      height: 630,
      alt:    `Centro de Ayuda — ${tienda}`,
    }],
  },
  twitter: {
    card:        'summary_large_image',
    title:       `❓ Centro de Ayuda | ${tienda}`,
    description: 'Envíos, mínimos por docena, métodos de pago y descuentos. Todo lo que necesitás saber antes de comprar.',
    images:      [`${env.APP_URL}/og-faq.png?v=3`],
  },
};
}

export default function FAQPage() {
  // ✅ JSON-LD FAQPage para que Google (Rich Results + AI Overviews/Modo
  // IA) y otros motores puedan extraer cada pregunta con su respuesta de
  // forma estructurada. FAQS viene de ./faqs-data (sin 'use client'), no
  // del componente del acordeón — ver el comentario en ese archivo sobre
  // por qué importar datos desde un módulo 'use client' rompía el build.
  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQS.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };

  return (
    <>
      {/* Mismo patrón de escape ya usado en Breadcrumbs.tsx y
          productos/[slug]/page.tsx: JSON.stringify ya escapa comillas,
          y el .replace evita que un '<' corte la etiqueta <script>. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, '\\u003c') }}
      />
      <PageHero
        eyebrow="Centro de ayuda"
        title="Preguntas frecuentes"
        description="Todo lo que necesitás saber antes de comprar."
      />
      <div className="mx-auto max-w-3xl px-4 py-12">
        <FaqAccordion />
      </div>
    </>
  );
}
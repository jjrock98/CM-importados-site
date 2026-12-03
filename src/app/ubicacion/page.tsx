import { createAdminClient } from '@/lib/supabase/admin';
import { getYouTubeEmbedUrl } from '@/utils';
import { PageHero } from '@/components/common/PageHero';
import { AnimateIn } from '@/components/common/AnimateIn';
import { MapPin } from 'lucide-react';
import { preconnect, prefetchDNS } from 'react-dom';
import type { LocationInfo } from '@/types';
import type { Metadata } from 'next';
import { env } from '@/env';
import { getSiteInfo } from '@/lib/siteInfo';

export async function generateMetadata(): Promise<Metadata> {
  // Nombre, dirección y horario salen del panel (Configuración → Sitio / Contacto).
  const { tienda, direccion, horario } = await getSiteInfo();

  const dondeYCuando = [
    direccion ? `Visitanos en ${direccion}.` : null,
    horario   ? `Atendemos ${horario}.`      : null,
  ].filter(Boolean).join(' ');
  const description = (dondeYCuando
    ? `${dondeYCuando} ¡Mirá cómo llegar!`
    : 'Encontrá cómo llegar a nuestro local, horarios de atención y videos de la zona.'
  ).slice(0, 200);
  const title = `📍 Dónde Estamos | ${tienda}`;
  const imagen = `${env.APP_URL}/og-ubicacion.png?v=3`;

  return {
    title: 'Ubicación',
    description,
    alternates: { canonical: `${env.APP_URL}/ubicacion`, languages: { 'es-AR': `${env.APP_URL}/ubicacion`, 'x-default': `${env.APP_URL}/ubicacion` } },
    openGraph: {
      siteName: tienda,
      locale:   'es_AR',
      title,
      description,
      url:      `${env.APP_URL}/ubicacion`,
      type:     'website',
      images:   [{ url: imagen, width: 1200, height: 630, alt: `Cómo llegar — ${tienda}` }],
    },
    twitter: { card: 'summary_large_image', title, description, images: [imagen] },
  };
}
export const revalidate = 300;

export default async function UbicacionPage() {
  // El mapa es contenido principal de esta página: se abre la conexión a Google
  // desde el <head>, antes de que el navegador llegue al <iframe>.
  preconnect('https://www.google.com');
  prefetchDNS('https://maps.gstatic.com');

  const admin = createAdminClient();
  const { data } = await admin.from('location_info').select('*').single();
  const info = data as LocationInfo | null;

  return (
    <>
      <PageHero
        eyebrow="Visitanos"
        title="Ubicación"
        description={info?.descripcion}
        icon={<MapPin size={28} />}
      />
      <div className="mx-auto max-w-5xl px-4 py-12 space-y-14">
        {/* Map
            Sin <AnimateIn> y sin loading="lazy": es lo primero que se ve de la
            página. Con AnimateIn el mapa quedaba invisible (opacity:0) hasta que
            React terminaba de cargar, y con lazy el navegador demoraba en pedirlo.
            Así el <iframe> viene en el HTML y arranca a descargarse de inmediato. */}
        {info?.mapa_iframe_url && (
          <section>
            <h2 className="text-xl font-semibold mb-4">Cómo llegar</h2>
            <div className="video-container shadow-lg">
              <iframe
                src={info.mapa_iframe_url}
                allowFullScreen
                referrerPolicy="no-referrer-when-downgrade"
                title="Mapa de ubicación"
              />
            </div>
          </section>
        )}

        {/* Videos */}
        {(info?.video1_url || info?.video2_url) && (
          <AnimateIn delay={0.1}>
            <section>
              <h2 className="text-xl font-semibold mb-6">Videos del lugar</h2>
              <div className="grid gap-8 md:grid-cols-2">
                {info?.video1_url && (
                  <div>
                    {info.video1_titulo && <h3 className="font-medium mb-3">{info.video1_titulo}</h3>}
                    <div className="video-container shadow-md">
                      <iframe
                        src={getYouTubeEmbedUrl(info.video1_url)}

                        loading="lazy"
                        title={info.video1_titulo ?? 'Video 1'}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                  </div>
                )}
                {info?.video2_url && (
                  <div>
                    {info.video2_titulo && <h3 className="font-medium mb-3">{info.video2_titulo}</h3>}
                    <div className="video-container shadow-md">
                      <iframe
                        src={getYouTubeEmbedUrl(info.video2_url)}

                        loading="lazy"
                        title={info.video2_titulo ?? 'Video 2'}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                  </div>
                )}
              </div>
            </section>
          </AnimateIn>
        )}
      </div>
    </>
  );
}
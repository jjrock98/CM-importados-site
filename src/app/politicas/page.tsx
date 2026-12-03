import type { Metadata } from 'next';
import { env } from '@/env';
import { getSiteInfo } from '@/lib/siteInfo';
import { PageHero } from '@/components/common/PageHero';
export async function generateMetadata(): Promise<Metadata> {
  // El nombre sale del panel (Configuración → Sitio → Nombre de la tienda).
  const { tienda } = await getSiteInfo();
  return {
  title:       'Políticas de privacidad',
  description: 'Conocé cómo protegemos tus datos de registro, comprobantes de pago y el uso seguro de cookies esenciales en nuestra tienda.',
  alternates:  { canonical: `${env.APP_URL}/politicas`, languages: { 'es-AR': `${env.APP_URL}/politicas`, 'x-default': `${env.APP_URL}/politicas` } },
  openGraph: {
    siteName:    tienda,
    locale:      'es_AR',
    title:       `🔒 Políticas de Privacidad | ${tienda}`,
    description: 'Conocé cómo protegemos tus datos de registro, comprobantes de pago y el uso de cookies esenciales.',
    url:         `${env.APP_URL}/politicas`,
    type:        'website',
    images: [{
      url:    `${env.APP_URL}/og-politicas.png?v=3`,
      width:  1200,
      height: 630,
      alt:    `Políticas de Privacidad — ${tienda}`,
    }],
  },
  twitter: {
    card:        'summary_large_image',
    title:       `🔒 Políticas de Privacidad | ${tienda}`,
    description: 'Cómo protegemos tus datos de registro, comprobantes de pago y el uso de cookies.',
    images:      [`${env.APP_URL}/og-politicas.png?v=3`],
  },
};
}
export default function PoliticasPage() {
  return (
    <>
      <PageHero eyebrow="Legal" title="Política de privacidad" description="Última actualización: enero 2025." />
      <div className="mx-auto max-w-3xl px-4 py-12 prose prose-sm dark:prose-invert">
      <h2>Información que recopilamos</h2>
      <p>Recopilamos la información que nos proporcionás al registrarte: nombre, email y dirección de entrega. También procesamos el comprobante de transferencia que subís para confirmar tu pago.</p>
      <h2>Uso de la información</h2>
      <p>Utilizamos tus datos exclusivamente para procesar pedidos, enviarte actualizaciones sobre tu compra y mejorar nuestros servicios. No vendemos ni compartimos tu información con terceros salvo para completar tu compra (servicio de correo).</p>
      <h2>Seguridad de pagos</h2>
      <p>Los pagos por transferencia se validan manualmente por nuestro equipo a partir del comprobante que subís. Nunca te pedimos ni almacenamos datos de tarjetas de crédito o débito.</p>
      <h2 id="cookies">Cookies</h2>
      <p>Usamos cookies esenciales para que la tienda funcione: mantienen tu sesión iniciada, el carrito y la seguridad del sitio. No se pueden desactivar. También usamos Vercel Analytics, una medición de visitas anónima que no instala cookies.</p>
      <p>Solo con tu permiso activamos estas otras, que podés elegir por separado en el banner o desde &quot;Configurar cookies&quot; en el pie de la página:</p>
      <ul>
        <li><strong>Analítica:</strong> Google Analytics (mide las visitas) y Microsoft Clarity (mapas de calor y grabaciones anónimas de navegación). Nunca se activan en el carrito, el pago, tu cuenta ni el seguimiento de pedidos.</li>
        <li><strong>Marketing:</strong> píxel de Meta (Facebook/Instagram) para medir nuestros anuncios y Reseñas de Clientes de Google para invitarte a opinar sobre tu compra.</li>
        <li><strong>Chat en vivo:</strong> chat de Tawk.to, que instala un identificador de visitante para recordar tu conversación.</li>
      </ul>
      <p>Tu elección se guarda en tu navegador por 12 meses y después te la volvemos a preguntar. Podés cambiarla o retirarla en cualquier momento desde &quot;Configurar cookies&quot;: al retirar tu permiso borramos las cookies de esa categoría y dejan de cargarse esos servicios. Si no aceptás las opcionales, el sitio funciona igual.</p>
      <h2>Retención de datos</h2>
      <p>Conservamos tus datos de pedidos por el tiempo necesario para cumplir obligaciones legales y fiscales. Podés solicitar la eliminación de tu cuenta y datos personales en cualquier momento contactándonos.</p>
      <h2>Tus derechos</h2>
      <p>Tenés derecho a acceder, rectificar y eliminar tus datos personales. Para ejercer estos derechos, contactanos desde la sección <a href="/contacto">Contacto</a>.</p>
      </div>
    </>
  );
}
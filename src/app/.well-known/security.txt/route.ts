import { createAdminClient } from '@/lib/supabase/admin';

/**
 * /.well-known/security.txt (RFC 9116): dónde y cómo reportar una vulnerabilidad.
 * Lo buscan los investigadores y los escáneres de seguridad.
 *
 * Contacto, en este orden: SECURITY_CONTACT_EMAIL → email público de Configuración
 * → ADMIN_EMAIL → página de contacto. Así no hay un email escrito a mano en el
 * código: si cambia, se actualiza solo.
 * Expires se recalcula cada mes (siempre dentro de los ~11 meses que pide la RFC).
 */
export const revalidate = 86400;

export async function GET() {
  const base = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.mc-importados.shop').replace(/\/$/, '');

  let email = process.env.SECURITY_CONTACT_EMAIL?.trim() || '';
  if (!email) {
    try {
      const { data } = await createAdminClient().from('contact_info').select('email').limit(1).maybeSingle();
      email = (data?.email as string | null)?.trim() || '';
    } catch { /* se usa el siguiente */ }
  }
  if (!email) email = process.env.ADMIN_EMAIL?.trim() || '';

  const contact = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email) ? `mailto:${email}` : `${base}/contacto`;

  const now     = new Date();
  const expires = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) + 330 * 24 * 60 * 60 * 1000);

  const body = [
    `Contact: ${contact}`,
    `Expires: ${expires.toISOString()}`,
    'Preferred-Languages: es, en',
    `Canonical: ${base}/.well-known/security.txt`,
    '',
  ].join('\n');

  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
    },
  });
}
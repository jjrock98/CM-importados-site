import { cache } from 'react';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Datos del negocio que se editan desde /admin/configuracion y que se usan en
 * los textos de las páginas públicas (títulos, descripciones al compartir en
 * redes). Una sola consulta por request (cache de React), así la comparten
 * generateMetadata y la página.
 */
export const getSiteInfo = cache(async () => {
  const admin = createAdminClient();
  const [{ data: nombre }, { data: contacto }] = await Promise.all([
    admin.from('site_settings').select('valor').eq('clave', 'nombre_tienda').maybeSingle(),
    admin.from('contact_info').select('direccion,horario').limit(1).maybeSingle(),
  ]);

  return {
    tienda:    (nombre?.valor as string | null)?.trim() || process.env.NEXT_PUBLIC_TIENDA_NOMBRE || 'L&L importados',
    direccion: (contacto?.direccion as string | null)?.trim() || null,
    horario:   (contacto?.horario as string | null)?.trim() || null,
  };
});
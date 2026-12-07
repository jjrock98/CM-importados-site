import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * GET /api/bank-info
 *
 * Endpoint público (sin auth) que devuelve los datos bancarios cargados
 * por el admin en /admin/configuracion. Es información que de todos
 * modos hay que mostrarle a cualquier comprador que elija transferencia
 * — no expone nada sensible del negocio (es lo mismo que un cartel con
 * el CBU en un local físico).
 */
// Solo lo que se le muestra al comprador. Se piden las columnas una por una (y no
// `*`) porque este endpoint es público y usa el service role: si mañana se agrega
// a la tabla una columna interna (notas, datos de otra cuenta…), no se publica sola.
const BANK_INFO_PUBLIC_COLUMNS = 'titular, cbu, alias, banco, tipo_cuenta, cuit, instrucciones';

export async function GET() {
  const admin = createAdminClient();
  const { data } = await admin.from('bank_info').select(BANK_INFO_PUBLIC_COLUMNS).single();
  // ✅ Cambia poco (solo cuando el admin edita en /admin/configuracion).
  // Con esto, Vercel/el CDN puede servir la respuesta desde caché en
  // vez de invocar la función y consultar la DB en cada pedido — la
  // mejor defensa posible ante un flood: ni siquiera llega acá.
  return NextResponse.json({ data }, { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600' } });
}
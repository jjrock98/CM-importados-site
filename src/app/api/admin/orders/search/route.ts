import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import { createAdminClient } from '@/lib/supabase/admin';
import { normalizeOrderQuery, escapeLike, idPrefixRange } from '@/lib/orderSearch';

// Misma forma que la lista inicial de /admin/pedidos, para que la pantalla
// muestre estos pedidos igual que los demás.
const SELECT = '*, order_items(*, products(nombre))';
const PER_QUERY   = 25;
const MAX_RESULTS = 50;

type Row    = Record<string, unknown> & { id: string; created_at: string };
type Result = { data: Row[] | null; error: { message: string } | null };

/**
 * GET /api/admin/orders/search?q=texto
 *
 * Busca en TODOS los pedidos (no solo en los últimos 100 que carga el panel) por
 * nombre, email o código del pedido (los primeros caracteres del id).
 * Solo admin. Cada campo se consulta por separado con `.ilike()` / rango de id,
 * sin armar filtros a mano con el texto del usuario (`.or("…")`).
 */
export async function GET(req: NextRequest) {
  const adminUser = await verifyAdmin();
  if (!adminUser) return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

  const q = normalizeOrderQuery(req.nextUrl.searchParams.get('q'));
  if (!q) return NextResponse.json({ data: [] }, { headers: { 'Cache-Control': 'no-store' } });

  const admin = createAdminClient();
  const like  = `%${escapeLike(q)}%`;
  const base  = () => admin.from('orders').select(SELECT)
    .order('created_at', { ascending: false }).limit(PER_QUERY);

  const jobs: PromiseLike<Result>[] = [
    base().ilike('nombre', like) as unknown as PromiseLike<Result>,
    base().ilike('email',  like) as unknown as PromiseLike<Result>,
  ];
  const range = idPrefixRange(q);
  if (range) jobs.push(base().gte('id', range.lo).lte('id', range.hi) as unknown as PromiseLike<Result>);

  const results = await Promise.all(jobs);
  const failed  = results.find((r) => r.error);
  if (failed?.error) {
    // El detalle queda en los logs del servidor; al panel se le devuelve un mensaje genérico.
    console.error('[admin/orders/search]', failed.error.message);
    return NextResponse.json({ error: 'No se pudo buscar en los pedidos' }, { status: 500 });
  }

  const byId = new Map<string, Row>();
  for (const r of results) for (const o of r.data ?? []) byId.set(o.id, o);
  const data = [...byId.values()]
    .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0))
    .slice(0, MAX_RESULTS);

  return NextResponse.json({ data }, { headers: { 'Cache-Control': 'no-store' } });
}
/**
 * @jest-environment node
 *
 * El CSV de pedidos es para el contador: tiene que traer TODOS los pedidos, no
 * solo los primeros 1000 que entrega Supabase por consulta.
 */
import { NextRequest } from 'next/server';

type Pedido = Record<string, unknown>;
let pedidos: Pedido[] = [];
let fallo: { message: string } | null = null;
const rangos: Array<[number, number]> = [];

function builder() {
  const b: Record<string, unknown> = {};
  let rango: [number, number] = [0, 999];
  for (const m of ['select', 'order', 'eq', 'gte', 'lte']) b[m] = () => b;
  b.range = (from: number, to: number) => { rango = [from, to]; rangos.push(rango); return b; };
  b.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
    Promise.resolve(fallo ? { data: null, error: fallo } : { data: pedidos.slice(rango[0], rango[1] + 1), error: null }).then(res, rej);
  return b;
}

jest.mock('@/lib/auth/verifyAdmin', () => ({ checkAdmin: async () => ({ ok: true, user: { id: 'admin-1' } }) }));
jest.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => builder() }) }));

import { GET } from '@/app/api/admin/export-orders/route';

const pedido = (i: number): Pedido => ({
  id: `${String(i).padStart(8, '0')}-0000-0000-0000-000000000000`,
  created_at: '2026-12-01T10:00:00Z', nombre: `Cliente ${i}`, email: `c${i}@x.com`, telefono: null,
  estado: 'pagado', metodo_pago: 'transferencia', tipo_entrega: 'envio', tipo_venta: 'mayorista',
  subtotal: 1000, costo_envio: 0, total: 1000, direccion: 'Calle 1', ciudad: 'CABA', codigo_postal: '1000',
  order_items: [], notas: null, rejection_reason: null,
});

const pedirCsv = () => GET(new NextRequest('http://localhost/api/admin/export-orders'));
const filas = async (res: Response) => (await res.text()).split('\n').slice(1); // sin cabecera

beforeEach(() => { pedidos = []; fallo = null; rangos.length = 0; });

describe('GET /api/admin/export-orders', () => {
  it('incluye TODOS los pedidos aunque pasen de 1000', async () => {
    pedidos = Array.from({ length: 2300 }, (_, i) => pedido(i));
    const res = await pedirCsv();
    expect(res.status).toBe(200);
    const f = await filas(res);
    expect(f).toHaveLength(2300);
    expect(f[0]).toContain('Cliente 0');
    expect(f[2299]).toContain('Cliente 2299');
    expect(rangos).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it('con pocos pedidos hace una sola consulta', async () => {
    pedidos = Array.from({ length: 5 }, (_, i) => pedido(i));
    expect(await filas(await pedirCsv())).toHaveLength(5);
    expect(rangos).toEqual([[0, 999]]);
  });

  it('sin pedidos devuelve solo la cabecera', async () => {
    const res = await pedirCsv();
    expect(res.status).toBe(200);
    expect(await filas(res)).toEqual([]);
  });

  it('si la base falla: 500 con mensaje genérico (sin el detalle interno)', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    fallo = { message: 'relation "orders" detalle interno' };
    const res = await pedirCsv();
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain('detalle interno');
    spy.mockRestore();
  });
});
/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { tablaFalsa, type Fila } from './helpers/tablaFalsa';

let productos: Fila[] = [];
let fallo: { message: string } | null = null;
const rangos: Array<[number, number]> = [];

jest.mock('@/lib/auth/verifyAdmin', () => ({ verifyAdmin: async () => ({ id: 'admin-1' }) }));
jest.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (t: string) => t === 'products'
      ? tablaFalsa(productos, { error: fallo, rangos })
      : tablaFalsa([{ valor: 'Tienda Test' }]),
  }),
}));

import { GET } from '@/app/api/admin/price-list/route';

const producto = (i: number): Fila => ({
  nombre: `Producto ${String(i).padStart(4, '0')}`, precio_media_docena: null, precio_docena: 12000,
  precio_tiers: [], stock_unidades: 24, colores: [], talles: [],
});
const pedir = () => GET(new NextRequest('http://localhost/api/admin/price-list'));

beforeEach(() => { productos = []; fallo = null; rangos.length = 0; });

describe('GET /api/admin/price-list', () => {
  it('arma el PDF con TODOS los productos aunque pasen de 1000', async () => {
    productos = Array.from({ length: 1250 }, (_, i) => producto(i));
    const res = await pedir();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('pdf');
    expect(rangos).toEqual([[0, 999], [1000, 1999]]);
  });

  it('si la base falla: 500 con mensaje genérico (sin el detalle interno)', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    fallo = { message: 'relation "products" detalle interno' };
    const res = await pedir();
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain('detalle interno');
    spy.mockRestore();
  });
});
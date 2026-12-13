/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { tablaFalsa, type Fila } from './helpers/tablaFalsa';

let productos: Fila[] = [];
let fallo: { message: string } | null = null;

jest.mock('@/lib/cronAuth', () => ({ isAuthorizedCron: () => true }));
jest.mock('@/lib/merchant', () => ({
  ...jest.requireActual('@/lib/merchant'),
  getMerchantConfig: () => null, // solo se prueba el modo "dry" (no llama a Google)
}));
jest.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: () => tablaFalsa(productos, { error: fallo }) }),
}));

import { GET } from '@/app/api/cron/sync-merchant/route';

const producto = (i: number, activo = true): Fila => ({
  id: `id-${i}`, nombre: `Zueco ${i}`, slug: `zueco-${i}`, descripcion: 'Zueco liviano', descripcion_corta: 'Zueco',
  imagenes: ['https://x/foto.jpg'], stock_unidades: 24, precio_docena: 120000, precio_unitario: null,
  venta_minorista: false, categoria: 'calzado', colores: [], talles: [], activo,
});
const pedir = () => GET(new NextRequest('http://localhost/api/cron/sync-merchant?dry=1'));

beforeEach(() => { productos = []; fallo = null; });

describe('GET /api/cron/sync-merchant (dry)', () => {
  it('considera TODOS los productos aunque pasen de 1000', async () => {
    productos = [
      ...Array.from({ length: 1300 }, (_, i) => producto(i)),
      ...Array.from({ length: 50 }, (_, i) => producto(5000 + i, false)),
    ];
    const json = await (await pedir()).json();
    expect(json.aEnviar).toBe(1300);
    expect(json.aQuitar).toBe(50);
  });

  it('si no puede leer los productos: 500 y no sincroniza nada', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    fallo = { message: 'timeout' };
    const res = await pedir();
    expect(res.status).toBe(500);
    spy.mockRestore();
  });
});
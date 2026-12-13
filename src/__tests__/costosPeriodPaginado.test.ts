/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { tablaFalsa, type Fila } from './helpers/tablaFalsa';

let items: Fila[] = [];

jest.mock('@/lib/auth/verifyAdmin', () => ({ verifyAdmin: async () => ({ id: 'admin-1' }) }));
jest.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (t: string) => t === 'order_items' ? tablaFalsa(items) : tablaFalsa([{ docenas_estimadas: 10 }]),
  }),
}));

import { GET } from '@/app/api/admin/costos/period/route';

const pedir = () => GET(new NextRequest('http://localhost/api/admin/costos/period?periodo=2026-12'));

beforeEach(() => { items = []; });

describe('GET /api/admin/costos/period', () => {
  it('suma las docenas del mes anterior de TODOS los ítems, aunque pasen de 1000', async () => {
    items = [
      ...Array.from({ length: 1200 }, () => ({ tipo_pack: 'docena', cantidad_packs: 1 })),
      ...Array.from({ length: 400 }, () => ({ tipo_pack: 'media_docena', cantidad_packs: 1 })),
    ];
    const json = await (await pedir()).json();
    expect(json.docenas_sugeridas).toBe(1400); // 1200 docenas + 400 medias docenas (= 200)
    expect(json.docenas_estimadas).toBe(10);
  });

  it('sin ventas el mes anterior sugiere 0', async () => {
    expect((await (await pedir()).json()).docenas_sugeridas).toBe(0);
  });
});
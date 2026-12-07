/**
 * @jest-environment node
 *
 * /api/bank-info es público y usa el service role: tiene que pedir solo las
 * columnas que se le muestran al comprador, nunca `*`.
 */
const single = jest.fn().mockResolvedValue({ data: { titular: 'T', cbu: '1' } });
const select = jest.fn((_cols: string) => ({ single }));
const from   = jest.fn((_table: string) => ({ select }));

jest.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from }) }));

import { GET } from '@/app/api/bank-info/route';

describe('GET /api/bank-info', () => {
  beforeEach(() => jest.clearAllMocks());

  it('consulta bank_info con columnas explícitas (no "*")', async () => {
    await GET();
    expect(from).toHaveBeenCalledWith('bank_info');
    const cols = select.mock.calls[0][0];
    expect(cols).not.toContain('*');
  });

  it('expone solo los campos que muestra la página de transferencia', async () => {
    await GET();
    const cols = select.mock.calls[0][0].split(',').map((c) => c.trim()).sort();
    expect(cols).toEqual(['alias', 'banco', 'cbu', 'cuit', 'instrucciones', 'tipo_cuenta', 'titular']);
  });

  it('responde con data y caché pública corta', async () => {
    const res = await GET();
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=300');
    expect(await res.json()).toEqual({ data: { titular: 'T', cbu: '1' } });
  });
});
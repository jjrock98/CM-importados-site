/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';

type Call = [string, ...unknown[]];
let calls: Call[][] = [];
let results: Array<{ data: unknown[] | null; error: { message: string } | null }> = [];

const verifyAdmin = jest.fn();
jest.mock('@/lib/auth/verifyAdmin', () => ({ verifyAdmin: () => verifyAdmin() }));

const from = jest.fn((_table: string) => {
  const mine: Call[] = [];
  calls.push(mine);
  const result = results[calls.length - 1] ?? { data: [], error: null };
  const b: Record<string, unknown> = {};
  for (const m of ['select', 'order', 'limit', 'ilike', 'gte', 'lte']) {
    b[m] = (...args: unknown[]) => { mine.push([m, ...args]); return b; };
  }
  b.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej);
  return b;
});
jest.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from }) }));

import { GET } from '@/app/api/admin/orders/search/route';

const req = (q?: string) =>
  new NextRequest(`http://localhost/api/admin/orders/search${q === undefined ? '' : `?q=${encodeURIComponent(q)}`}`);

const flat = () => calls.flat();

beforeEach(() => {
  jest.clearAllMocks();
  calls = [];
  results = [];
  verifyAdmin.mockResolvedValue({ id: 'admin-1' });
});

describe('GET /api/admin/orders/search', () => {
  it('403 si no es admin y no consulta la base', async () => {
    verifyAdmin.mockResolvedValue(null);
    const res = await GET(req('juan'));
    expect(res.status).toBe(403);
    expect(from).not.toHaveBeenCalled();
  });

  it('texto vacío o muy corto: lista vacía, sin consultar la base', async () => {
    for (const q of [undefined, '', 'ab', '  a ']) {
      const res = await GET(req(q));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ data: [] });
    }
    expect(from).not.toHaveBeenCalled();
  });

  it('busca por nombre y por email con ILIKE (y no por id si no es hexadecimal)', async () => {
    await GET(req('juan'));
    expect(from).toHaveBeenCalledTimes(2);
    expect(flat()).toContainEqual(['ilike', 'nombre', '%juan%']);
    expect(flat()).toContainEqual(['ilike', 'email', '%juan%']);
    expect(flat().some(([m]) => m === 'gte' || m === 'lte')).toBe(false);
  });

  it('si parece un código de pedido, también busca por rango de id', async () => {
    await GET(req('2FDC2C51'));
    expect(from).toHaveBeenCalledTimes(3);
    expect(flat()).toContainEqual(['gte', 'id', '2fdc2c51-0000-0000-0000-000000000000']);
    expect(flat()).toContainEqual(['lte', 'id', '2fdc2c51-ffff-ffff-ffff-ffffffffffff']);
  });

  it('escapa % y _ del texto para que no actúen como comodines', async () => {
    await GET(req('50%_x'));
    expect(flat()).toContainEqual(['ilike', 'nombre', '%50\\%\\_x%']);
  });

  it('une los resultados sin repetir, del más nuevo al más viejo', async () => {
    results = [
      { data: [{ id: 'a', created_at: '2026-01-01T00:00:00Z' }, { id: 'b', created_at: '2026-03-01T00:00:00Z' }], error: null },
      { data: [{ id: 'b', created_at: '2026-03-01T00:00:00Z' }, { id: 'c', created_at: '2026-02-01T00:00:00Z' }], error: null },
    ];
    const res  = await GET(req('juan'));
    const json = await res.json();
    expect(json.data.map((o: { id: string }) => o.id)).toEqual(['b', 'c', 'a']);
  });

  it('tope de 50 resultados', async () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ id: `n${i}`, created_at: `2026-02-${String(i + 1).padStart(2, '0')}T00:00:00Z` }));
    const more = Array.from({ length: 25 }, (_, i) => ({ id: `e${i}`, created_at: `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00Z` }));
    results = [{ data: many, error: null }, { data: more, error: null }, { data: [{ id: 'x', created_at: '2025-01-01T00:00:00Z' }], error: null }];
    const res  = await GET(req('2fdc'));
    expect((await res.json()).data).toHaveLength(50);
  });

  it('si la base falla: 500 con mensaje genérico (sin el detalle interno)', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    results = [{ data: null, error: { message: 'relation "orders" secret detail' } }];
    const res  = await GET(req('juan'));
    const json = await res.json();
    expect(res.status).toBe(500);
    expect(JSON.stringify(json)).not.toContain('secret detail');
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('la respuesta no se guarda en caché', async () => {
    const res = await GET(req('juan'));
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });
});
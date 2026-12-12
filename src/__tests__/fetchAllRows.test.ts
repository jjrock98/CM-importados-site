import { fetchAllRows } from '@/lib/fetchAllRows';

/** Simula una tabla de `total` filas que, como Supabase, entrega a lo sumo lo que pide el rango. */
function tabla(total: number) {
  const pedidos: Array<[number, number]> = [];
  const pedir = async (from: number, to: number) => {
    pedidos.push([from, to]);
    const data = Array.from({ length: Math.max(0, Math.min(to + 1, total) - from) }, (_, i) => ({ n: from + i }));
    return { data, error: null };
  };
  return { pedir, pedidos };
}

describe('fetchAllRows', () => {
  it('con menos filas que una página hace un solo pedido', async () => {
    const t = tabla(37);
    const r = await fetchAllRows(t.pedir);
    expect(r.data).toHaveLength(37);
    expect(r.truncated).toBe(false);
    expect(r.error).toBeNull();
    expect(t.pedidos).toEqual([[0, 999]]);
  });

  it('trae las filas pasadas de la 1000 (el caso que antes se perdía en silencio)', async () => {
    const t = tabla(2350);
    const r = await fetchAllRows(t.pedir);
    expect(r.data).toHaveLength(2350);
    expect(r.data[1000]).toEqual({ n: 1000 });
    expect(r.data[2349]).toEqual({ n: 2349 });
    expect(r.truncated).toBe(false);
    expect(t.pedidos).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it('no repite ni saltea filas', async () => {
    const t = tabla(2500);
    const r = await fetchAllRows(t.pedir);
    expect(r.data.map((f) => f.n)).toEqual(Array.from({ length: 2500 }, (_, i) => i));
  });

  it('cuando el total es múltiplo exacto de la página, termina con una página vacía', async () => {
    const t = tabla(2000);
    const r = await fetchAllRows(t.pedir);
    expect(r.data).toHaveLength(2000);
    expect(t.pedidos).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it('tabla vacía o respuesta sin data: lista vacía, sin error', async () => {
    expect((await fetchAllRows(tabla(0).pedir)).data).toEqual([]);
    const r = await fetchAllRows(async () => ({ data: null, error: null }));
    expect(r).toEqual({ data: [], error: null, truncated: false });
  });

  it('si una página falla devuelve el error y NADA parcial', async () => {
    let llamadas = 0;
    const r = await fetchAllRows(async (from) => {
      llamadas++;
      if (llamadas === 2) return { data: null, error: { message: 'timeout' } };
      return { data: Array.from({ length: 1000 }, (_, i) => ({ n: from + i })), error: null };
    });
    expect(r.error).toEqual({ message: 'timeout' });
    expect(r.data).toEqual([]);
    expect(r.truncated).toBe(false);
  });

  it('marca truncated si llega al tope de páginas con filas todavía por traer', async () => {
    const t = tabla(10_000);
    const r = await fetchAllRows(t.pedir, { pageSize: 100, maxPages: 3 });
    expect(r.data).toHaveLength(300);
    expect(r.truncated).toBe(true);
  });

  it('respeta un pageSize distinto', async () => {
    const t = tabla(250);
    const r = await fetchAllRows(t.pedir, { pageSize: 100 });
    expect(r.data).toHaveLength(250);
    expect(t.pedidos).toEqual([[0, 99], [100, 199], [200, 299]]);
  });
});
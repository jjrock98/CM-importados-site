/**
 * @jest-environment node
 *
 * La limpieza de imágenes BORRA archivos del storage: solo puede hacerlo si está
 * segura de que nada más los usa. Supabase corta cada consulta en 1000 filas, así
 * que estas pruebas cubren el caso en que el uso aparece pasada la fila 1000.
 */
import { NextRequest } from 'next/server';

const BASE = 'https://proj.supabase.co';
const url = (name: string) => `${BASE}/storage/v1/object/public/products/${name}`;

type Fila = Record<string, unknown>;
type Tabla = (from: number, to: number) => { data: Fila[] | null; error: { message: string } | null };
let tablas: Record<string, Tabla> = {};
const remove = jest.fn().mockResolvedValue({ error: null });

function builder(tabla: string) {
  const b: Record<string, unknown> = {};
  let rango: [number, number] = [0, 999];
  for (const m of ['select', 'not', 'in', 'order']) b[m] = () => b;
  b.range = (from: number, to: number) => { rango = [from, to]; return b; };
  b.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
    Promise.resolve(tablas[tabla](rango[0], rango[1])).then(res, rej);
  return b;
}

jest.mock('@/lib/auth/verifyAdmin', () => ({ verifyAdmin: async () => ({ id: 'admin-1' }) }));
jest.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: (t: string) => builder(t), storage: { from: () => ({ remove }) } }),
}));

import { POST } from '@/app/api/admin/product-images/cleanup/route';

/** Tabla de `total` filas; la fila `conUso` (base 0) trae la imagen indicada. */
function tablaConUso(total: number, campo: string, conUso?: { fila: number; valor: unknown }): Tabla {
  return (from, to) => ({
    data: Array.from({ length: Math.max(0, Math.min(to + 1, total) - from) }, (_, i) => {
      const n = from + i;
      return conUso && n === conUso.fila ? { [campo]: conUso.valor } : { [campo]: campo === 'imagenes' ? [] : null };
    }),
    error: null,
  });
}

const vacia: Tabla = () => ({ data: [], error: null });
const llamar = (urls: string[]) =>
  POST(new NextRequest('http://localhost/api/admin/product-images/cleanup', { method: 'POST', body: JSON.stringify({ urls }) }));

beforeEach(() => {
  jest.clearAllMocks();
  process.env.NEXT_PUBLIC_SUPABASE_URL = BASE;
  tablas = { products: vacia, product_variants: vacia, order_items: vacia };
});

describe('POST /api/admin/product-images/cleanup', () => {
  it('borra una imagen que nadie usa', async () => {
    const res = await llamar([url('libre.jpg')]);
    expect(await res.json()).toEqual({ deleted: 1, kept: 0 });
    expect(remove).toHaveBeenCalledWith(['libre.jpg']);
  });

  it('conserva una imagen usada por un producto', async () => {
    tablas.products = tablaConUso(3, 'imagenes', { fila: 1, valor: [url('usada.jpg')] });
    const res = await llamar([url('usada.jpg')]);
    expect(await res.json()).toEqual({ deleted: 0, kept: 1 });
    expect(remove).not.toHaveBeenCalled();
  });

  it('conserva una imagen usada por una variante que está PASADA la fila 1000', async () => {
    tablas.product_variants = tablaConUso(2400, 'imagen_url', { fila: 1850, valor: url('variante.jpg') });
    const res = await llamar([url('variante.jpg')]);
    expect(await res.json()).toEqual({ deleted: 0, kept: 1 });
    expect(remove).not.toHaveBeenCalled();
  });

  it('conserva una imagen usada por un producto pasada la fila 1000', async () => {
    tablas.products = tablaConUso(1200, 'imagenes', { fila: 1100, valor: [url('lejos.jpg')] });
    const res = await llamar([url('lejos.jpg')]);
    expect(await res.json()).toEqual({ deleted: 0, kept: 1 });
    expect(remove).not.toHaveBeenCalled();
  });

  it('con varias imágenes, borra solo las libres', async () => {
    tablas.product_variants = tablaConUso(1500, 'imagen_url', { fila: 1400, valor: url('usada.jpg') });
    const res = await llamar([url('usada.jpg'), url('libre.jpg')]);
    expect(await res.json()).toEqual({ deleted: 1, kept: 1 });
    expect(remove).toHaveBeenCalledWith(['libre.jpg']);
  });

  it('si no puede verificar (error de la base), no borra nada', async () => {
    tablas.product_variants = () => ({ data: null, error: { message: 'timeout' } });
    const res = await llamar([url('libre.jpg')]);
    expect(res.status).toBe(500);
    expect(remove).not.toHaveBeenCalled();
  });

  it('si la lista de uso queda incompleta (demasiadas filas), no borra nada', async () => {
    // una tabla "infinita": cada página viene llena
    tablas.product_variants = (from, to) => ({
      data: Array.from({ length: to - from + 1 }, () => ({ imagen_url: null })), error: null,
    });
    const res = await llamar([url('libre.jpg')]);
    expect(res.status).toBe(500);
    expect(remove).not.toHaveBeenCalled();
  });
});
/**
 * @jest-environment node
 */
import { tablaFalsa, type Fila } from './helpers/tablaFalsa';

let productos: Fila[] = [];
let fallo: { message: string } | null = null;

jest.mock('@/env', () => ({ env: { APP_URL: 'https://tienda.test' } }));
jest.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: () => tablaFalsa(productos, { error: fallo }) }),
}));

import sitemap from '@/app/sitemap';

const producto = (i: number): Fila => ({ slug: `producto-${i}`, updated_at: '2026-12-01T10:00:00Z' });

beforeEach(() => { productos = []; fallo = null; });

describe('sitemap.xml', () => {
  it('incluye TODOS los productos activos aunque pasen de 1000', async () => {
    productos = Array.from({ length: 2300 }, (_, i) => producto(i));
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toContain('https://tienda.test/productos/producto-0');
    expect(urls).toContain('https://tienda.test/productos/producto-1500');
    expect(urls).toContain('https://tienda.test/productos/producto-2299');
    expect(urls.filter((u) => u.includes('/productos/'))).toHaveLength(2300);
  });

  it('siempre incluye las páginas fijas', async () => {
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toEqual(expect.arrayContaining(['https://tienda.test', 'https://tienda.test/faq', 'https://tienda.test/contacto']));
  });

  it('si la base falla igual devuelve las páginas fijas (y deja el error en el log)', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    fallo = { message: 'timeout' };
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls.some((u) => u.includes('/productos/'))).toBe(false);
    expect(urls).toContain('https://tienda.test/faq');
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
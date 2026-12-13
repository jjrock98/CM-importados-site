/**
 * @jest-environment node
 *
 * Las páginas "Pedido rápido" y "Productos" del panel le pasan la lista completa de
 * productos a un componente. Supabase corta cada consulta en 1000 filas, así que se
 * comprueba que la lista que llega sea la completa.
 */
import { tablaFalsa, type Fila } from './helpers/tablaFalsa';

let productos: Fila[] = [];

jest.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => tablaFalsa(productos) }) }));
jest.mock('@/lib/auth/requireAdminPage', () => ({ requireAdminPage: async () => undefined }));
jest.mock('@/components/products/QuickOrderTable', () => ({ QuickOrderTable: () => null }));
jest.mock('@/components/admin/AdminProductsClient', () => ({ AdminProductsClient: () => null }));

import PedidoRapidoPage from '@/app/pedido-rapido/page';
import AdminProductosPage from '@/app/admin/productos/page';

/** Busca, en el árbol de elementos que devuelve la página, la prop con ese nombre. */
function buscarProp(nodo: unknown, nombre: string): unknown {
  if (Array.isArray(nodo)) {
    for (const hijo of nodo) { const r = buscarProp(hijo, nombre); if (r !== undefined) return r; }
    return undefined;
  }
  if (!nodo || typeof nodo !== 'object') return undefined;
  const props = (nodo as { props?: Record<string, unknown> }).props;
  if (!props) return undefined;
  if (nombre in props) return props[nombre];
  return buscarProp(props.children, nombre);
}

beforeEach(() => {
  productos = Array.from({ length: 1700 }, (_, i) => ({ id: `id-${i}`, nombre: `Producto ${i}` }));
});

describe('páginas con lista completa de productos', () => {
  it('Pedido rápido recibe TODOS los productos, no solo 1000', async () => {
    const lista = buscarProp(await PedidoRapidoPage(), 'products') as Fila[];
    expect(lista).toHaveLength(1700);
    expect(lista[1699]).toEqual({ id: 'id-1699', nombre: 'Producto 1699' });
  });

  it('el panel de productos recibe TODOS los productos, no solo 1000', async () => {
    const jsx = await AdminProductosPage({ searchParams: Promise.resolve({}) });
    const lista = buscarProp(jsx, 'initialProducts') as Fila[];
    expect(lista).toHaveLength(1700);
    expect(lista[1699]).toEqual({ id: 'id-1699', nombre: 'Producto 1699' });
  });
});
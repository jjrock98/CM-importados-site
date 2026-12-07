import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Order } from '@/types';

jest.mock('@/hooks/useRealtimeOrders', () => ({ useRealtimeOrders: () => ({}) }));
jest.mock('react-hot-toast', () => {
  const toast = Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() });
  return { __esModule: true, default: toast };
});

import { AdminOrdersClient } from '@/components/admin/AdminOrdersClient';
import toast from 'react-hot-toast';

function order(over: Partial<Order>): Order {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    user_id: null, email: 'x@x.com', nombre: 'Cliente', telefono: null,
    direccion: 'Calle 1', ciudad: 'CABA', codigo_postal: '1000',
    estado: 'pendiente', metodo_pago: 'transferencia', tipo_entrega: 'envio', tipo_venta: 'minorista',
    codigo_retiro: null, comprobante_url: null, comprobante_revisado: false, rejection_reason: null,
    total: 1000, created_at: '2026-12-01T10:00:00Z', order_items: [],
    ...over,
  } as unknown as Order;
}

const reciente = order({ id: 'aaaaaaaa-0000-0000-0000-000000000001', nombre: 'Cliente Reciente', email: 'reciente@x.com' });
const antiguo  = order({ id: 'bbbbbbbb-0000-0000-0000-000000000002', nombre: 'Cliente Antiguo',  email: 'antiguo@x.com', created_at: '2026-01-05T10:00:00Z' });

const fetchMock = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: [antiguo] }) });
  global.fetch = fetchMock as unknown as typeof fetch;
});

const buscador = () => screen.getByPlaceholderText(/buscar por nombre/i);

describe('AdminOrdersClient: búsqueda en todos los pedidos', () => {
  it('con menos de 3 caracteres no consulta al servidor', async () => {
    render(<AdminOrdersClient initialOrders={[reciente]} />);
    await userEvent.type(buscador(), 'an');
    await new Promise((r) => setTimeout(r, 500));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('con 3 o más caracteres consulta al servidor y suma el pedido anterior a la lista', async () => {
    render(<AdminOrdersClient initialOrders={[reciente]} />);
    expect(screen.queryByText('Cliente Antiguo')).toBeNull();

    await userEvent.type(buscador(), 'ant');

    await waitFor(() => expect(screen.getByText('Cliente Antiguo')).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/admin/orders/search?q=ant');
    expect(screen.getByText('Se agregaron 1 pedido anterior a la lista.')).toBeInTheDocument();
  });

  it('al borrar la búsqueda, el pedido anterior sale de la lista', async () => {
    render(<AdminOrdersClient initialOrders={[reciente]} />);
    await userEvent.type(buscador(), 'ant');
    await waitFor(() => expect(screen.getByText('Cliente Antiguo')).toBeInTheDocument());

    await userEvent.clear(buscador());

    await waitFor(() => expect(screen.queryByText('Cliente Antiguo')).toBeNull());
    expect(screen.getByText('Cliente Reciente')).toBeInTheDocument();
  });

  it('si el servidor falla avisa y la lista local sigue funcionando', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: 'No se pudo buscar en los pedidos' }) });
    render(<AdminOrdersClient initialOrders={[reciente]} />);

    await userEvent.type(buscador(), 'rec');

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.getByText('Cliente Reciente')).toBeInTheDocument();
  });

  it('un pedido que ya estaba en la lista no se duplica', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: [reciente] }) });
    render(<AdminOrdersClient initialOrders={[reciente]} />);

    await userEvent.type(buscador(), 'rec');

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getAllByText('Cliente Reciente')).toHaveLength(1);
  });
});
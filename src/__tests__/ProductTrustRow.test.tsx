import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { ProductTrustRow } from '@/components/products/ProductTrustRow';

describe('<ProductTrustRow />', () => {
  it('muestra las 3 garantías de compra', () => {
    render(<ProductTrustRow />);
    const lista = within(screen.getByRole('list', { name: 'Condiciones de compra' }));
    expect(lista.getAllByRole('listitem')).toHaveLength(3);
    expect(lista.getByText('Envíos a todo el país')).toBeInTheDocument();
    expect(lista.getByText('Compra segura')).toBeInTheDocument();
    expect(lista.getByText('Retiro en el local')).toBeInTheDocument();
  });

  it('en "Compra segura" se aclaran las formas de pago (sin fijar el texto exacto, que se puede ajustar)', () => {
    render(<ProductTrustRow />);
    // Solo se exige que mencione transferencia y efectivo: el resto de la frase es libre.
    expect(screen.getByText(/^Transferencia, efectivo/)).toBeInTheDocument();
  });
});
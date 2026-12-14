import React from 'react';
import { render, screen, within } from '@testing-library/react';

jest.mock('next/image', () => ({
  __esModule: true,
  default: ({ alt }: { alt: string }) => React.createElement('img', { alt }),
}));
jest.mock('@/components/common/GuestOrderTrackingLink', () => ({
  GuestOrderTrackingLink: () => <li><a href="/seguimiento">Seguimiento de pedido</a></li>,
}));
jest.mock('@/components/common/CookieSettingsLink', () => ({
  CookieSettingsLink: () => <li><button type="button">Configurar cookies</button></li>,
}));

import { Footer } from '@/components/layout/Footer';
import type { ContactInfo } from '@/types';

const contacto = {
  email: 'hola@tienda.com',
  telefono: '+54 11 5555 0000',
  direccion: 'Arana Goiri 5001, Ingeniero Budge',
  horario: 'Lunes a sábado 6 a 13hs',
} as unknown as ContactInfo;

const columna = (titulo: string) => screen.getByRole('heading', { name: titulo }).parentElement as HTMLElement;

describe('<Footer />', () => {
  const ORIGINAL = process.env.NEXT_PUBLIC_TIENDA_NOMBRE;
  afterEach(() => { process.env.NEXT_PUBLIC_TIENDA_NOMBRE = ORIGINAL; });

  it('separa la navegación para comprar de la información legal', () => {
    render(<Footer contactInfo={contacto} />);

    const comprar = within(columna('Comprar'));
    expect(comprar.getByRole('link', { name: 'Catálogo completo' })).toHaveAttribute('href', '/productos');
    expect(comprar.getByRole('link', { name: 'Cómo comprar' })).toHaveAttribute('href', '/como-comprar');
    expect(comprar.getByRole('link', { name: 'Pedido rápido' })).toHaveAttribute('href', '/pedido-rapido');
    expect(comprar.getByRole('link', { name: 'Preguntas frecuentes' })).toHaveAttribute('href', '/faq');
    expect(comprar.getByRole('link', { name: 'Cómo llegar' })).toHaveAttribute('href', '/ubicacion');
    expect(comprar.getByRole('link', { name: 'Seguimiento de pedido' })).toBeInTheDocument();

    const info = within(columna('Información'));
    expect(info.getByRole('link', { name: 'Términos y condiciones' })).toHaveAttribute('href', '/terminos');
    expect(info.getByRole('link', { name: 'Política de privacidad' })).toHaveAttribute('href', '/politicas');
    expect(info.getByRole('link', { name: 'Eliminar mis datos' })).toHaveAttribute('href', '/eliminar-datos');
    expect(info.getByRole('button', { name: 'Configurar cookies' })).toBeInTheDocument();
    // y lo legal no quedó mezclado en la otra columna
    expect(comprar.queryByRole('link', { name: 'Términos y condiciones' })).toBeNull();
  });

  it('muestra las formas de pago', () => {
    render(<Footer contactInfo={contacto} />);
    const pagos = within(screen.getByRole('list', { name: 'Formas de pago' }));
    expect(pagos.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Transferencia', 'Efectivo', 'Cuenta corriente']);
  });

  it('la dirección abre el mapa', () => {
    render(<Footer contactInfo={contacto} />);
    const link = screen.getByRole('link', { name: /Arana Goiri 5001/ });
    expect(link.getAttribute('href')).toBe(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Arana Goiri 5001, Ingeniero Budge')}`,
    );
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('sin datos de contacto igual muestra la navegación', () => {
    render(<Footer contactInfo={null} />);
    expect(screen.getByRole('link', { name: 'Catálogo completo' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /maps/i })).toBeNull();
  });

  it('no repite "Un emprendimiento de…" cuando es el mismo nombre de la tienda', () => {
    process.env.NEXT_PUBLIC_TIENDA_NOMBRE = 'L&L importados';
    const { rerender } = render(<Footer contactInfo={contacto} />);
    expect(screen.queryByText(/Un emprendimiento de/)).toBeNull();

    process.env.NEXT_PUBLIC_TIENDA_NOMBRE = 'Otra Tienda';
    rerender(<Footer contactInfo={contacto} />);
    expect(screen.getByText(/Un emprendimiento de/)).toBeInTheDocument();
  });
});
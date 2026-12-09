import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

let mockPath = '/';
jest.mock('next/navigation', () => ({
  usePathname: () => mockPath,
  useRouter:   () => ({ prefetch: jest.fn(), push: jest.fn() }),
}));
jest.mock('next/image', () => ({
  __esModule: true,
  default: ({ alt }: { alt: string }) => React.createElement('img', { alt }),
}));
jest.mock('@/components/layout/SearchAutocomplete', () => ({ SearchAutocomplete: () => null }));
jest.mock('@/components/common/ThemeProvider', () => ({ useTheme: () => ({ theme: 'light', setTheme: jest.fn() }) }));
jest.mock('@/hooks/useCart', () => ({ useCartStore: (sel: (s: { itemCount: number }) => unknown) => sel({ itemCount: 0 }) }));
jest.mock('@/hooks/useCartDrawer', () => ({ useCartDrawerStore: (sel: (s: { open: () => void }) => unknown) => sel({ open: jest.fn() }) }));
jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: null, profile: null, isAdmin: false, signOut: jest.fn(), loading: false }),
}));

import { Navbar } from '@/components/layout/Navbar';

beforeEach(() => { mockPath = '/'; });

describe('<Navbar /> menú de navegación', () => {
  it('marca como página actual solo el link que corresponde', () => {
    mockPath = '/faq';
    render(<Navbar />);
    const actuales = screen.getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page');
    expect(actuales.map((a) => a.getAttribute('href'))).toEqual(['/faq']);
  });

  it('"Productos" sigue marcado dentro de la página de un producto', () => {
    mockPath = '/productos/zueco-baby';
    render(<Navbar />);
    const actual = screen.getAllByRole('link').find((a) => a.getAttribute('aria-current') === 'page');
    expect(actual).toHaveAttribute('href', '/productos');
  });
});

describe('<Navbar /> menú del celular', () => {
  it('el botón avisa si el menú está abierto y cambia su texto', async () => {
    render(<Navbar />);
    const boton = screen.getByRole('button', { name: 'Abrir menú' });
    expect(boton).toHaveAttribute('aria-expanded', 'false');
    expect(boton).toHaveAttribute('aria-controls', 'menu-movil');
    expect(document.getElementById('menu-movil')).toBeNull();

    await userEvent.click(boton);

    expect(screen.getByRole('button', { name: 'Cerrar menú' })).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById('menu-movil')).not.toBeNull();
  });

  it('Escape cierra el menú', async () => {
    render(<Navbar />);
    await userEvent.click(screen.getByRole('button', { name: 'Abrir menú' }));
    expect(document.getElementById('menu-movil')).not.toBeNull();

    await userEvent.keyboard('{Escape}');

    expect(document.getElementById('menu-movil')).toBeNull();
    expect(screen.getByRole('button', { name: 'Abrir menú' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('el link de la cuenta tiene nombre aunque solo se vea el ícono', () => {
    render(<Navbar />);
    expect(screen.getByRole('link', { name: 'Mi cuenta' })).toHaveAttribute('href', '/auth/login');
  });
});
import React from 'react';
import { render, screen } from '@testing-library/react';

jest.mock('next/image', () => ({
  __esModule: true,
  default: ({ src, alt }: { src: string; alt: string }) => React.createElement('img', { src, alt }),
}));

import { CategoryShowcase } from '@/components/home/CategoryShowcase';
import { HowToBuy } from '@/components/home/HowToBuy';

const tile = (value: string, label: string) => ({ value, label, image: `https://x/${value}.jpg` });

describe('<CategoryShowcase />', () => {
  it('muestra una baldosa por categoría y cada una lleva al catálogo filtrado', () => {
    render(<CategoryShowcase items={[tile('calzado', 'Calzado'), tile('pantalones', 'Pantalones'), tile('remeras', 'Remeras')]} />);
    expect(screen.getByRole('link', { name: 'Ver Calzado' })).toHaveAttribute('href', '/productos?categoria=calzado');
    expect(screen.getByRole('link', { name: 'Ver Pantalones' })).toHaveAttribute('href', '/productos?categoria=pantalones');
    expect(screen.getByRole('link', { name: 'Ver Remeras' })).toHaveAttribute('href', '/productos?categoria=remeras');
  });

  it('con menos de 2 categorías no muestra la sección', () => {
    const { container, rerender } = render(<CategoryShowcase items={[]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<CategoryShowcase items={[tile('calzado', 'Calzado')]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('ajusta las columnas de escritorio a la cantidad de categorías', () => {
    const { container, rerender } = render(<CategoryShowcase items={[tile('calzado', 'Calzado'), tile('remeras', 'Remeras')]} />);
    expect(container.querySelector('.md\\:grid-cols-2')).not.toBeNull();
    rerender(<CategoryShowcase items={[tile('calzado', 'C'), tile('pantalones', 'P'), tile('bermudas', 'B'), tile('remeras', 'R')]} />);
    expect(container.querySelector('.md\\:grid-cols-4')).not.toBeNull();
  });
});

describe('<CategoryShowcase /> en celular (cantidad impar)', () => {
  const link = (name: string) => screen.getByRole('link', { name });

  it('con 3 categorías, la última ocupa el ancho completo para no dejar un hueco', () => {
    render(<CategoryShowcase items={[tile('calzado', 'Calzado'), tile('pantalones', 'Pantalones'), tile('bermudas', 'Bermudas')]} />);
    // el contenedor animado de la última baldosa abarca las 2 columnas hasta `md`
    expect(link('Ver Bermudas').parentElement).toHaveClass('col-span-2', 'md:col-span-1');
    expect(link('Ver Bermudas')).toHaveClass('aspect-video', 'md:aspect-3/4');
    // las otras dos quedan como siempre
    expect(link('Ver Calzado').parentElement).not.toHaveClass('col-span-2');
    expect(link('Ver Calzado')).toHaveClass('aspect-3/4');
    expect(link('Ver Pantalones').parentElement).not.toHaveClass('col-span-2');
  });

  it('con cantidad par ninguna baldosa se ensancha', () => {
    render(<CategoryShowcase items={[tile('calzado', 'Calzado'), tile('pantalones', 'Pantalones'), tile('bermudas', 'Bermudas'), tile('remeras', 'Remeras')]} />);
    for (const n of ['Calzado', 'Pantalones', 'Bermudas', 'Remeras']) {
      expect(link(`Ver ${n}`).parentElement).not.toHaveClass('col-span-2');
      expect(link(`Ver ${n}`)).toHaveClass('aspect-3/4');
    }
  });
});

describe('<HowToBuy />', () => {
  it('muestra los 3 pasos y el link a preguntas frecuentes', () => {
    render(<HowToBuy />);
    expect(screen.getByRole('heading', { name: 'Comprar es simple' })).toBeInTheDocument();
    expect(screen.getByText('Elegí tu pack')).toBeInTheDocument();
    expect(screen.getByText('Pagá y confirmá')).toBeInTheDocument();
    expect(screen.getByText('Recibí o retirá')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /preguntas frecuentes/i })).toHaveAttribute('href', '/faq');
    expect(screen.getByRole('link', { name: /guía completa/i })).toHaveAttribute('href', '/como-comprar');
  });
});
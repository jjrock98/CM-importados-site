import { render, screen, fireEvent } from '@testing-library/react';

const mockPrefetch = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ prefetch: mockPrefetch }) }));
jest.mock('next/link', () => ({
  __esModule: true,
  // el <a> falso expone `prefetch` como atributo para poder comprobarlo
  default: ({ prefetch, children, ...rest }: { prefetch?: boolean; children: React.ReactNode }) => (
    <a data-prefetch={String(prefetch)} {...rest}>{children}</a>
  ),
}));

import { IntentLink } from '@/components/common/IntentLink';

describe('<IntentLink />', () => {
  beforeEach(() => mockPrefetch.mockReset());

  it('NO precarga la página solo por estar a la vista', () => {
    render(<IntentLink href="/carrito">Carrito</IntentLink>);
    expect(screen.getByText('Carrito')).toHaveAttribute('data-prefetch', 'false');
    expect(mockPrefetch).not.toHaveBeenCalled();
  });

  it('precarga al pasar el mouse, al tocar o al enfocar, pero UNA sola vez', () => {
    render(<IntentLink href="/auth/login">Mi Cuenta</IntentLink>);
    const a = screen.getByText('Mi Cuenta');
    fireEvent.pointerEnter(a);
    fireEvent.touchStart(a);
    fireEvent.focus(a);
    expect(mockPrefetch).toHaveBeenCalledTimes(1);
    expect(mockPrefetch).toHaveBeenCalledWith('/auth/login');
  });

  it('conserva los handlers y atributos que se le pasen', () => {
    const onPointerEnter = jest.fn();
    render(<IntentLink href="/x" onPointerEnter={onPointerEnter} aria-label="ir" className="c">X</IntentLink>);
    const a = screen.getByLabelText('ir');
    fireEvent.pointerEnter(a);
    expect(onPointerEnter).toHaveBeenCalledTimes(1);
    expect(a).toHaveClass('c');
  });
});
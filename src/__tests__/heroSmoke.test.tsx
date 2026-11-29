import { render } from '@testing-library/react';

jest.mock('framer-motion', () => ({ useReducedMotion: () => false }));

import { HeroSmoke } from '@/components/home/HeroSmoke';

const ctxFalso = {
  clearRect: jest.fn(), drawImage: jest.fn(), putImageData: jest.fn(),
  createImageData: () => ({ data: new Uint8ClampedArray(96 * 40 * 4) }),
  imageSmoothingEnabled: true,
};

function preparar(pantallaChica: boolean) {
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctxFalso as unknown as CanvasRenderingContext2D);
  window.matchMedia = jest.fn().mockImplementation((q: string) => ({ matches: pantallaChica && q.includes('max-width: 767px'), media: q, addEventListener() {}, removeEventListener() {} }));
  (global as unknown as { ResizeObserver: unknown }).ResizeObserver = class { observe() {} disconnect() {} };
  (global as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class { observe() {} disconnect() {} };
  const raf = jest.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
  const idle = jest.fn((cb: () => void) => { cb(); return 7; });
  (window as unknown as { requestIdleCallback: unknown }).requestIdleCallback = idle;
  (window as unknown as { cancelIdleCallback: unknown }).cancelIdleCallback = jest.fn();
  return { raf, idle };
}

describe('<HeroSmoke /> (trabajo del hilo principal)', () => {
  beforeEach(() => { Object.values(ctxFalso).forEach((f) => typeof f === 'function' && 'mockClear' in f && (f as jest.Mock).mockClear()); });
  afterEach(() => jest.restoreAllMocks());

  it('en pantallas chicas dibuja UN cuadro fijo y no arranca ninguna animación', () => {
    const { raf, idle } = preparar(true);
    render(<HeroSmoke />);
    expect(ctxFalso.drawImage).toHaveBeenCalledTimes(1);
    expect(idle).not.toHaveBeenCalled();
    expect(raf).not.toHaveBeenCalled();
  });

  it('en computadora dibuja un primer cuadro y anima recién cuando el navegador queda libre', () => {
    const { raf, idle } = preparar(false);
    render(<HeroSmoke />);
    expect(ctxFalso.drawImage).toHaveBeenCalledTimes(1);   // primer cuadro inmediato
    expect(idle).toHaveBeenCalledTimes(1);                 // la animación espera al "idle"
    expect(raf).toHaveBeenCalledTimes(1);                  // y ahí arranca el ciclo
  });

  it('al desmontar cancela la animación pendiente', () => {
    preparar(false);
    const cancel = jest.spyOn(window, 'cancelAnimationFrame');
    const { unmount } = render(<HeroSmoke />);
    unmount();
    expect(cancel).toHaveBeenCalled();
    expect((window as unknown as { cancelIdleCallback: jest.Mock }).cancelIdleCallback).toHaveBeenCalled();
  });
});
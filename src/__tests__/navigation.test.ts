import { isActiveLink } from '@/lib/navigation';

describe('isActiveLink', () => {
  it('"/" solo coincide con la portada', () => {
    expect(isActiveLink('/', '/')).toBe(true);
    expect(isActiveLink('/productos', '/')).toBe(false);
  });

  it('una sección coincide con su página y con lo que cuelga de ella', () => {
    expect(isActiveLink('/productos', '/productos')).toBe(true);
    expect(isActiveLink('/productos/zueco-baby', '/productos')).toBe(true);
  });

  it('no confunde rutas que solo empiezan parecido', () => {
    expect(isActiveLink('/productos-nuevos', '/productos')).toBe(false);
    expect(isActiveLink('/faq', '/productos')).toBe(false);
  });

  it('sin ruta conocida, nada está activo', () => {
    expect(isActiveLink(null, '/')).toBe(false);
    expect(isActiveLink(undefined, '/productos')).toBe(false);
  });
});
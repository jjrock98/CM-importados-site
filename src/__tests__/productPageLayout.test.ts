import fs from 'fs';
import path from 'path';

/**
 * Regresión: en el celular la página del producto se ensanchaba más que la pantalla
 * (título, descripción y foto cortados, última miniatura inalcanzable) porque la
 * grilla no definía columna para pantallas chicas. Estos controles evitan que vuelva.
 */
const raiz = path.resolve(__dirname, '..', '..');
const leer = (...p: string[]) => fs.readFileSync(path.join(raiz, ...p), 'utf8');

describe('página de producto: no se desborda en el celular', () => {
  const page = leer('src', 'app', 'productos', '[slug]', 'page.tsx');

  it('la grilla principal tiene una columna definida en pantallas chicas (grid-cols-1)', () => {
    const grilla = page.match(/<div className="([^"]*\bgrid\b[^"]*lg:grid-cols-2[^"]*)"/);
    expect(grilla).not.toBeNull();
    expect(grilla![1]).toMatch(/(^|\s)grid-cols-1(\s|$)/);
  });

  it('las dos columnas pueden encogerse (min-w-0), así la tira de miniaturas hace scroll', () => {
    expect(page).toMatch(/<div className="min-w-0">\s*<ProductPageClient/);
    expect(page).toMatch(/<div className="min-w-0 space-y-6">/);
  });

  it('la tira de miniaturas se desplaza en horizontal y sus miniaturas no se achican', () => {
    const galeria = leer('src', 'components', 'products', 'ProductPageClient.tsx');
    expect(galeria).toContain('flex gap-2 overflow-x-auto');
    expect(galeria).toContain('shrink-0');
  });
});
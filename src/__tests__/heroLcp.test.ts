/**
 * @jest-environment node
 *
 * Guarda el arreglo del LCP de la portada: el contenido del hero no puede
 * depender de JavaScript para verse (framer-motion lo deja con opacity:0 hasta
 * hidratar y retrasaba el LCP ~7 s en celulares).
 */
import fs from 'fs';
import path from 'path';

const raiz = path.resolve(__dirname, '..', '..');
const page = fs.readFileSync(path.join(raiz, 'src/app/page.tsx'), 'utf8');
const css = fs.readFileSync(path.join(raiz, 'src/app/globals.css'), 'utf8');
const inicio = page.indexOf('<section className="relative overflow-hidden bg-brand-800 text-white">');
const heroConComentarios = page.slice(inicio, page.indexOf('</section>', inicio));
// los comentarios JSX {/* ... */} pueden mencionar AnimateIn para explicar el arreglo
const hero = heroConComentarios.replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

describe('hero de la portada (LCP)', () => {
  it('no usa AnimateIn (framer-motion) dentro del hero', () => {
    expect(inicio).toBeGreaterThan(-1);
    expect(hero).not.toContain('AnimateIn');
  });
  it('usa la entrada CSS (.hero-in) en subtítulo, botones y vitrina', () => {
    expect((hero.match(/hero-in/g) ?? []).length).toBeGreaterThanOrEqual(4);
  });
  it('la animación CSS existe y respeta "reducir movimiento"', () => {
    expect(css).toContain('@keyframes hero-in');
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.hero-in \{ animation: none; \}/);
  });
});
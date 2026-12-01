/**
 * @jest-environment node
 *
 * Guarda la carga rápida del mapa de /ubicacion.
 */
import fs from 'fs';
import path from 'path';

const page = fs.readFileSync(path.resolve(__dirname, '..', 'app/ubicacion/page.tsx'), 'utf8');
const ini = page.indexOf('{info?.mapa_iframe_url && (');
const fin = page.indexOf('{/* Videos */}');
const mapa = page.slice(ini, fin);
const videos = page.slice(fin);

describe('página /ubicacion', () => {
  it('el mapa no depende de JavaScript para verse (sin AnimateIn) ni se carga de forma perezosa', () => {
    expect(ini).toBeGreaterThan(-1);
    expect(mapa).toContain('<iframe');
    expect(mapa).not.toContain('AnimateIn');
    expect(mapa).not.toContain('loading="lazy"');
  });
  it('abre la conexión a Google antes de llegar al iframe', () => {
    expect(page).toContain("preconnect('https://www.google.com')");
  });
  it('los videos de YouTube cargan de forma perezosa para no competir con el mapa', () => {
    expect((videos.match(/<iframe/g) ?? []).length).toBe(2);
    expect((videos.match(/loading="lazy"/g) ?? []).length).toBe(2);
  });
});
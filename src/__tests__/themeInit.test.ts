import { createHash } from 'crypto';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { THEME_INIT_SCRIPT, THEME_INIT_HASH, THEME_STORAGE_KEY } = require('@/lib/themeInit');
import { strictCsp, storefrontCsp } from '@/lib/csp';

describe('script de arranque del tema', () => {
  it('el hash declarado coincide con el script (si falla, recalcularlo)', () => {
    const real = `sha256-${createHash('sha256').update(THEME_INIT_SCRIPT, 'utf8').digest('base64')}`;
    expect(THEME_INIT_HASH).toBe(real);
  });

  it('la política estricta permite ese script por hash, además del nonce', () => {
    const scriptSrc = strictCsp('NONCE').split('; ').find((d: string) => d.startsWith('script-src '))!;
    expect(scriptSrc).toContain(`'${THEME_INIT_HASH}'`);
    expect(scriptSrc).toContain("'nonce-NONCE'");
    expect(scriptSrc).toContain("'strict-dynamic'");
    expect(scriptSrc).not.toContain("'unsafe-inline'");
  });

  it('usa la misma clave de localStorage que next-themes (se conserva la elección)', () => {
    expect(THEME_STORAGE_KEY).toBe('theme');
  });

  it('aplica la clase del tema y no falla sin localStorage', () => {
    const doc = { documentElement: { classList: { remove: jest.fn(), add: jest.fn() }, style: {} as Record<string, string> } };
    const run = (storage: unknown) =>
      new Function('document', 'localStorage', THEME_INIT_SCRIPT)(doc, storage);

    run({ getItem: () => 'dark' });
    expect(doc.documentElement.classList.add).toHaveBeenLastCalledWith('dark');
    expect(doc.documentElement.style.colorScheme).toBe('dark');

    run({ getItem: () => null });
    expect(doc.documentElement.classList.add).toHaveBeenLastCalledWith('light');

    expect(() => run({ getItem: () => { throw new Error('bloqueado'); } })).not.toThrow();
  });

  it('la política de la tienda no cambia en script-src (sigue siendo la pública)', () => {
    expect(storefrontCsp().split('; ').find((d: string) => d.startsWith('script-src '))).not.toContain('nonce-');
  });
});
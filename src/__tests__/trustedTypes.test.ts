import { assertAllowedScriptUrl, trustedScriptUrl } from '@/lib/trustedTypes';

describe('trustedTypes: scripts de terceros', () => {
  it('acepta https de los proveedores de la lista', () => {
    expect(trustedScriptUrl('https://embed.tawk.to/abc/def')).toBe('https://embed.tawk.to/abc/def');
    expect(trustedScriptUrl('https://challenges.cloudflare.com/turnstile/v0/api.js')).toContain('challenges.cloudflare.com');
    expect(trustedScriptUrl('https://apis.google.com/js/platform.js?onload=renderOptIn')).toContain('onload=renderOptIn');
  });

  it('rechaza otros dominios, http, javascript: y data:', () => {
    for (const bad of [
      'https://evil.example/x.js',
      'http://embed.tawk.to/x.js',
      'javascript:alert(1)',
      'data:text/javascript,alert(1)',
      'https://embed.tawk.to.evil.example/x.js',
    ]) {
      expect(() => assertAllowedScriptUrl(bad)).toThrow(TypeError);
      expect(() => trustedScriptUrl(bad)).toThrow(TypeError);
    }
  });
});
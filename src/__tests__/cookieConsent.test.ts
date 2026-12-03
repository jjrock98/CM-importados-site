import { CONSENT_MAX_AGE_MS, CONSENT_VERSION, isConsentExpired } from '@/hooks/useCookieConsent';
import { hardenCookieOptions } from '@/lib/supabase/cookieOptions';

describe('consentimiento de cookies: vencimiento', () => {
  const now = Date.UTC(2026, 11, 3);

  it('sin elección guardada no hay nada que vencer', () => {
    expect(isConsentExpired({ decided: false, decidedAt: null, version: CONSENT_VERSION }, now)).toBe(false);
  });

  it('una elección reciente y de la versión actual sigue vigente', () => {
    expect(isConsentExpired({ decided: true, decidedAt: now - 1000, version: CONSENT_VERSION }, now)).toBe(false);
  });

  it('vence a los 12 meses', () => {
    expect(isConsentExpired({ decided: true, decidedAt: now - CONSENT_MAX_AGE_MS - 1, version: CONSENT_VERSION }, now)).toBe(true);
  });

  it('vence si cambió la versión (se sumó un proveedor nuevo)', () => {
    expect(isConsentExpired({ decided: true, decidedAt: now - 1000, version: CONSENT_VERSION - 1 }, now)).toBe(true);
  });

  it('una elección sin fecha se considera inválida', () => {
    expect(isConsentExpired({ decided: true, decidedAt: null, version: CONSENT_VERSION }, now)).toBe(true);
  });
});

describe('cookies de sesión de Supabase', () => {
  const env = process.env as Record<string, string | undefined>;
  const original = env.NODE_ENV;
  afterEach(() => { env.NODE_ENV = original; });

  it('en producción fuerzan Secure y conservan el resto de las opciones', () => {
    env.NODE_ENV = 'production';
    expect(hardenCookieOptions({ maxAge: 100 })).toEqual({ maxAge: 100, path: '/', sameSite: 'lax', secure: true });
  });

  it('en desarrollo no fuerzan Secure (http://localhost)', () => {
    env.NODE_ENV = 'development';
    expect(hardenCookieOptions({}).secure).toBeUndefined();
  });
});
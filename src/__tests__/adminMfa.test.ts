/**
 * @jest-environment node
 *
 * Segundo factor (2FA) del panel de admin. Lo más importante: que la decisión de
 * "esta cuenta tiene 2FA" NO dependa de la cookie de sesión, que el usuario puede
 * editar (alguien con la contraseña de un admin podía borrar `factors` de su propia
 * cookie y entrar sin el código).
 */
type Usuario = { id: string; factors?: Array<{ status: string }> };
type Claims = { aal?: string; amr?: unknown[] } | null; // null = getClaims() falla

interface Escenario {
  user?: Usuario | null;
  rol?: string;
  /** lo que diría la cookie (alterable por el usuario) */
  cookieNextLevel?: 'aal1' | 'aal2';
  claims?: Claims;
}

let mockClient: unknown;

function fakeSupabase({ user = { id: 'u1', factors: [] }, rol = 'admin', cookieNextLevel = 'aal1', claims = { aal: 'aal1', amr: [] } }: Escenario = {}) {
  return {
    auth: {
      getUser: async () => ({ data: { user }, error: null }),
      getClaims: async () => (claims === null ? { data: null, error: { message: 'jwt inválido' } } : { data: { claims }, error: null }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({
          data: { currentLevel: 'aal1', nextLevel: cookieNextLevel, currentAuthenticationMethods: [] }, error: null,
        }),
      },
    },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { rol }, error: null }) }) }) }),
  };
}
const usar = (e?: Escenario) => { mockClient = fakeSupabase(e); };

jest.mock('@/lib/supabase/server', () => ({ createClient: async () => mockClient }));
jest.mock('next/navigation', () => ({
  redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); },
}));

import { checkAdmin } from '@/lib/auth/verifyAdmin';
import { checkAdminStepUp } from '@/lib/auth/adminStepUp';
import { requireAdminPage } from '@/lib/auth/requireAdminPage';

const CON_2FA = [{ status: 'verified' }];
const ahora = () => Math.floor(Date.now() / 1000);
const aal2 = (hace = 60) => ({ aal: 'aal2', amr: [{ method: 'totp', timestamp: ahora() - hace }, { method: 'password', timestamp: ahora() - 600 }] });

beforeEach(() => { delete process.env.ADMIN_REQUIRE_MFA; });

describe('checkAdmin', () => {
  it('sin sesión: 401', async () => {
    usar({ user: null });
    expect(await checkAdmin()).toMatchObject({ ok: false, status: 401 });
  });

  it('un usuario que no es admin: 403', async () => {
    usar({ rol: 'cliente' });
    expect(await checkAdmin()).toMatchObject({ ok: false, status: 403, error: 'No autorizado' });
  });

  it('admin con 2FA y sesión con el código (aal2): entra', async () => {
    usar({ user: { id: 'u1', factors: CON_2FA }, cookieNextLevel: 'aal2', claims: aal2() });
    const r = await checkAdmin();
    expect(r.ok).toBe(true);
  });

  it('admin con 2FA que solo puso la contraseña (aal1): se le exige el código', async () => {
    usar({ user: { id: 'u1', factors: CON_2FA }, cookieNextLevel: 'aal2', claims: { aal: 'aal1' } });
    expect(await checkAdmin()).toMatchObject({ ok: false, status: 403, error: 'Se requiere verificación en dos pasos' });
  });

  it('EL HUECO: aunque la cookie esté alterada (dice que no hay factores), el servidor manda: se exige el código', async () => {
    // cookie alterada → nextLevel 'aal1'; el servidor (getUser) sabe que SÍ hay un factor verificado
    usar({ user: { id: 'u1', factors: CON_2FA }, cookieNextLevel: 'aal1', claims: { aal: 'aal1' } });
    expect(await checkAdmin()).toMatchObject({ ok: false, status: 403, error: 'Se requiere verificación en dos pasos' });
  });

  it('si el servidor no informa factores pero la cookie dice que hay, también se exige (no se pierde la protección anterior)', async () => {
    usar({ user: { id: 'u1', factors: [] }, cookieNextLevel: 'aal2', claims: { aal: 'aal1' } });
    expect(await checkAdmin()).toMatchObject({ ok: false, status: 403 });
  });

  it('un factor sin verificar no cuenta como 2FA activado', async () => {
    usar({ user: { id: 'u1', factors: [{ status: 'unverified' }] }, claims: { aal: 'aal1' } });
    expect((await checkAdmin()).ok).toBe(true);
  });

  it('falla "cerrado": si no se pueden leer los claims del token, no deja pasar a quien tiene 2FA', async () => {
    usar({ user: { id: 'u1', factors: CON_2FA }, claims: null });
    expect(await checkAdmin()).toMatchObject({ ok: false, status: 403 });
  });

  it('admin que nunca activó 2FA: entra (mientras ADMIN_REQUIRE_MFA esté apagado)', async () => {
    usar({ claims: { aal: 'aal1' } });
    expect((await checkAdmin()).ok).toBe(true);
  });

  it('con ADMIN_REQUIRE_MFA=true, un admin sin 2FA queda afuera y uno con aal2 entra', async () => {
    process.env.ADMIN_REQUIRE_MFA = 'true';
    let modulo!: typeof import('@/lib/auth/verifyAdmin');
    jest.isolateModules(() => { modulo = require('@/lib/auth/verifyAdmin'); });

    usar({ claims: { aal: 'aal1' } });
    expect(await modulo.checkAdmin()).toMatchObject({ ok: false, status: 403, error: 'Activá la verificación en dos pasos para usar el panel' });

    usar({ user: { id: 'u1', factors: CON_2FA }, claims: aal2() });
    expect((await modulo.checkAdmin()).ok).toBe(true);
  });
});

describe('checkAdminStepUp (acciones críticas: datos bancarios)', () => {
  it('con el código ingresado hace poco: pasa', async () => {
    usar({ user: { id: 'u1', factors: CON_2FA }, claims: aal2(60) });
    expect((await checkAdminStepUp()).ok).toBe(true);
  });

  it('con el código de hace más de 5 minutos: pide confirmarlo de nuevo', async () => {
    usar({ user: { id: 'u1', factors: CON_2FA }, claims: aal2(6 * 60) });
    expect(await checkAdminStepUp()).toMatchObject({ ok: false, status: 403, code: 'STEP_UP_REQUIRED' });
  });

  it('entiende marcas de tiempo en milisegundos', async () => {
    usar({ user: { id: 'u1', factors: CON_2FA }, claims: { aal: 'aal2', amr: [{ method: 'totp', timestamp: (ahora() - 30) * 1000 }] } });
    expect((await checkAdminStepUp()).ok).toBe(true);
  });

  it('un admin sin 2FA no puede tocar los datos bancarios', async () => {
    usar({ claims: { aal: 'aal1' } });
    expect(await checkAdminStepUp()).toMatchObject({ ok: false, status: 403, code: 'MFA_NOT_ENABLED' });
  });

  it('con la cookie alterada tampoco: el servidor sabe que tiene 2FA y se le pide el código', async () => {
    usar({ user: { id: 'u1', factors: CON_2FA }, cookieNextLevel: 'aal1', claims: { aal: 'aal1' } });
    const r = await checkAdminStepUp();
    expect(r).toMatchObject({ ok: false, status: 403 });
  });

  it('una sesión aal2 sin ningún código TOTP registrado reciente no pasa', async () => {
    usar({ user: { id: 'u1', factors: CON_2FA }, claims: { aal: 'aal2', amr: [{ method: 'password', timestamp: ahora() }] } });
    expect(await checkAdminStepUp()).toMatchObject({ ok: false, code: 'STEP_UP_REQUIRED' });
  });
});

describe('requireAdminPage (páginas del panel)', () => {
  it('sin sesión: manda al login', async () => {
    usar({ user: null });
    await expect(requireAdminPage('/admin/pedidos')).rejects.toThrow('REDIRECT:/auth/login?redirect=%2Fadmin%2Fpedidos');
  });

  it('con 2FA y sin haber puesto el código: manda a /auth/mfa', async () => {
    usar({ user: { id: 'u1', factors: CON_2FA }, claims: { aal: 'aal1' } });
    await expect(requireAdminPage('/admin/pedidos')).rejects.toThrow('REDIRECT:/auth/mfa?redirect=%2Fadmin%2Fpedidos');
  });

  it('EL HUECO: con la cookie alterada también manda a /auth/mfa', async () => {
    usar({ user: { id: 'u1', factors: CON_2FA }, cookieNextLevel: 'aal1', claims: { aal: 'aal1' } });
    await expect(requireAdminPage('/admin')).rejects.toThrow('REDIRECT:/auth/mfa');
  });

  it('con el código ingresado deja pasar y devuelve el usuario', async () => {
    usar({ user: { id: 'u1', factors: CON_2FA }, claims: aal2() });
    await expect(requireAdminPage('/admin')).resolves.toMatchObject({ id: 'u1' });
  });

  it('con ADMIN_REQUIRE_MFA=true un admin sin 2FA va a configuración, y allí puede entrar a activarlo', async () => {
    process.env.ADMIN_REQUIRE_MFA = 'true';
    usar({ claims: { aal: 'aal1' } });
    await expect(requireAdminPage('/admin/pedidos')).rejects.toThrow('REDIRECT:/admin/configuracion');
    await expect(requireAdminPage('/admin/configuracion', { allowEnrollment: true })).resolves.toMatchObject({ id: 'u1' });
  });
});
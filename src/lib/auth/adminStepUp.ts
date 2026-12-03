import type { User } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { checkAdmin } from './verifyAdmin';

/**
 * Confirmación reciente del segundo factor ("step-up") para acciones críticas
 * como cambiar el CBU. No alcanza con tener la sesión abierta con 2FA: el
 * código de 6 dígitos tiene que haberse ingresado hace pocos minutos. Así, si
 * alguien se encuentra con tu navegador abierto (o roba la cookie de sesión),
 * igual no puede tocar los datos bancarios sin tu teléfono.
 */
export type StepUpResult =
  | { ok: true; user: User }
  | { ok: false; status: 401 | 403; error: string; code?: 'MFA_NOT_ENABLED' | 'STEP_UP_REQUIRED' };

export const STEP_UP_WINDOW_SECONDS = 5 * 60;

export async function checkAdminStepUp(maxAgeSeconds = STEP_UP_WINDOW_SECONDS): Promise<StepUpResult> {
  const base = await checkAdmin();
  if (!base.ok) return base;

  const supabase = await createClient();
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

  // nextLevel === 'aal2' solo si hay un factor verificado.
  if (aal?.nextLevel !== 'aal2') {
    return {
      ok: false, status: 403, code: 'MFA_NOT_ENABLED',
      error: 'Para modificar datos bancarios tenés que activar primero la verificación en dos pasos (2FA).',
    };
  }

  const now = Date.now() / 1000;

  // El SDK tipa currentAuthenticationMethods como (string | AMREntry)[]: solo las
  // entradas que son objetos traen la hora de verificación, así que se filtran.
  type EntradaTotp = { method: string; timestamp: number };
  const esEntradaTotp = (m: unknown): m is EntradaTotp =>
    typeof m === 'object' && m !== null &&
    (m as EntradaTotp).method === 'totp' &&
    typeof (m as EntradaTotp).timestamp === 'number';

  const ultimoTotp = Math.max(
    0,
    ...((aal.currentAuthenticationMethods ?? []) as unknown[])
      .filter(esEntradaTotp)
      .map((m) => (m.timestamp > 1e12 ? m.timestamp / 1000 : m.timestamp)),
  );

  if (aal.currentLevel !== 'aal2' || !ultimoTotp || now - ultimoTotp > maxAgeSeconds) {
    return {
      ok: false, status: 403, code: 'STEP_UP_REQUIRED',
      error: 'Confirmá tu código de 6 dígitos para guardar este cambio.',
    };
  }

  return { ok: true, user: base.user };
}
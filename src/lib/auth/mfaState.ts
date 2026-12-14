import type { SupabaseClient, User } from '@supabase/supabase-js';

/**
 * Estado del segundo factor (2FA) de una sesión, calculado SOLO con datos que el
 * cliente no puede alterar.
 *
 * Por qué existe: `supabase.auth.mfa.getAuthenticatorAssuranceLevel()` saca
 * `nextLevel` (¿la cuenta tiene un factor verificado?) del objeto `user` que viene
 * GUARDADO EN LA COOKIE de sesión, no del servidor. Esa cookie la controla quien
 * navega: alguien que sepa la contraseña de un admin puede iniciar sesión (aal1),
 * editar su propia cookie dejando `factors: []` y el chequeo concluye que "esa
 * cuenta no tiene 2FA" → deja pasar sin pedir el código. El propio SDK avisa que
 * ese objeto "no debe ser confiable" (es el aviso de `getSession()` que aparece
 * en los logs de Vercel).
 *
 * Acá cada dato sale de una fuente confiable:
 *  - ¿Tiene 2FA?  → `user.factors` del usuario que devolvió `getUser()`, que se
 *                    consulta al servidor de Auth con el token de la sesión.
 *                    Además se suma la señal de la cookie: si CUALQUIERA de las
 *                    dos dice que hay un factor, se exige 2FA (alterar la cookie
 *                    solo puede quitar esa señal, nunca la del servidor).
 *  - ¿Pasó el 2FA? → `aal` y `amr` del token, leídos con `getClaims()`, que
 *                    verifica la firma del JWT (no se puede falsificar).
 *
 * Ante cualquier duda falla "cerrado": si no se pueden leer los claims, se
 * considera que la sesión NO pasó el segundo factor.
 */
export interface MfaState {
  /** La cuenta tiene al menos un factor verificado. */
  hasSecondFactor: boolean;
  /** La sesión actual pasó el segundo factor (aal2). */
  passedSecondFactor: boolean;
  /** Última vez (segundos desde 1970) que se ingresó un código TOTP en esta sesión; 0 si ninguna. */
  lastTotpAt: number;
}

type EntradaTotp = { method: string; timestamp: number };
const esEntradaTotp = (m: unknown): m is EntradaTotp =>
  typeof m === 'object' && m !== null &&
  (m as EntradaTotp).method === 'totp' &&
  typeof (m as EntradaTotp).timestamp === 'number';

export async function getMfaState(supabase: SupabaseClient, user: User): Promise<MfaState> {
  // ¿Tiene 2FA? Dato del servidor (usuario devuelto por getUser) + señal de la cookie.
  const conFactorEnServidor = (user.factors ?? []).some((f) => f.status === 'verified');
  const { data: aalCookie } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const hasSecondFactor = conFactorEnServidor || aalCookie?.nextLevel === 'aal2';

  // ¿Pasó el 2FA? Claims del token con la firma verificada.
  const { data, error } = await supabase.auth.getClaims();
  const claims = error ? null : data?.claims ?? null;
  const passedSecondFactor = claims?.aal === 'aal2';

  // El SDK tipa amr como (string | AMREntry)[]: solo las entradas-objeto traen la hora.
  const amr = (claims?.amr ?? []) as unknown[];
  const lastTotpAt = Math.max(
    0,
    ...amr.filter(esEntradaTotp).map((m) => (m.timestamp > 1e12 ? m.timestamp / 1000 : m.timestamp)),
  );

  return { hasSecondFactor, passedSecondFactor, lastTotpAt };
}
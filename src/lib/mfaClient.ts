import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Utilidades del segundo factor (2FA/TOTP) para las pantallas del navegador.
 *
 * Una cuenta puede tener VARIOS dispositivos registrados (por ejemplo el teléfono
 * y uno de respaldo). Antes las pantallas usaban siempre el primero de la lista,
 * así que un código del segundo dispositivo nunca servía: tener un respaldo no
 * resolvía nada. Estas funciones prueban el código contra cada dispositivo
 * verificado de la cuenta.
 */
export interface DispositivoTotp {
  id: string;
  friendly_name?: string;
}

/** Evita que una promesa del SDK que se cuelga deje un botón en "Verificando…" para siempre. */
export function withTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); },
    );
  });
}

/** Dispositivos TOTP ya verificados: los únicos que sirven para dar un código. */
export async function listarDispositivosTotp(
  supabase: SupabaseClient,
): Promise<{ dispositivos: DispositivoTotp[]; error: boolean }> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error || !data) return { dispositivos: [], error: true };
  return {
    dispositivos: data.totp
      .filter((f) => f.status === 'verified')
      .map((f) => ({ id: f.id, friendly_name: f.friendly_name })),
    error: false,
  };
}

export type ResultadoVerificacion =
  | { ok: true; factorId: string }
  | { ok: false; motivo: 'sin_dispositivos' | 'desafio' | 'codigo' };

/** Verifica un código de 6 dígitos contra UN dispositivo. */
export async function verificarCodigo(
  supabase: SupabaseClient,
  factorId: string,
  code: string,
  timeoutMs = 15_000,
): Promise<ResultadoVerificacion> {
  const { data: desafio, error: errorDesafio } =
    await withTimeout(supabase.auth.mfa.challenge({ factorId }), timeoutMs);
  if (errorDesafio || !desafio) return { ok: false, motivo: 'desafio' };

  const { error: errorVerificacion } =
    await withTimeout(supabase.auth.mfa.verify({ factorId, challengeId: desafio.id, code }), timeoutMs);
  if (errorVerificacion) return { ok: false, motivo: 'codigo' };

  return { ok: true, factorId };
}

/**
 * Prueba el código contra cada dispositivo, en orden, hasta que uno lo acepte.
 * Si ninguno lo acepta, el motivo es 'codigo' (código incorrecto) salvo que no se
 * haya podido ni iniciar la verificación en ninguno ('desafio').
 */
export async function verificarConAlgunDispositivo(
  supabase: SupabaseClient,
  dispositivos: DispositivoTotp[],
  code: string,
  timeoutMs = 15_000,
): Promise<ResultadoVerificacion> {
  if (dispositivos.length === 0) return { ok: false, motivo: 'sin_dispositivos' };

  let huboCodigoIncorrecto = false;
  for (const d of dispositivos) {
    const r = await verificarCodigo(supabase, d.id, code, timeoutMs);
    if (r.ok) return r;
    if (r.motivo === 'codigo') huboCodigoIncorrecto = true;
  }
  return { ok: false, motivo: huboCodigoIncorrecto ? 'codigo' : 'desafio' };
}
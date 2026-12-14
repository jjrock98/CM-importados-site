import type { SupabaseClient } from '@supabase/supabase-js';
import { listarDispositivosTotp, verificarCodigo, verificarConAlgunDispositivo, withTimeout } from '@/lib/mfaClient';

/** Cliente falso: cada dispositivo acepta solo SU código. */
function fakeSupabase({
  factores = [] as Array<{ id: string; status: string; friendly_name?: string }>,
  codigos = {} as Record<string, string>,
  falloElDesafio = false,
  falloElListado = false,
} = {}) {
  const verify = jest.fn(async ({ factorId, code }: { factorId: string; challengeId: string; code: string }) =>
    codigos[factorId] === code ? { data: {}, error: null } : { data: null, error: { message: 'código inválido' } });
  const challenge = jest.fn(async ({ factorId }: { factorId: string }) =>
    falloElDesafio ? { data: null, error: { message: 'x' } } : { data: { id: `ch-${factorId}` }, error: null });
  const supabase = {
    auth: { mfa: {
      listFactors: async () => falloElListado
        ? { data: null, error: { message: 'x' } }
        : { data: { totp: factores, all: factores }, error: null },
      challenge, verify,
    } },
  } as unknown as SupabaseClient;
  return { supabase, verify, challenge };
}

describe('listarDispositivosTotp', () => {
  it('devuelve solo los dispositivos verificados', async () => {
    const { supabase } = fakeSupabase({ factores: [
      { id: 'a', status: 'verified', friendly_name: 'Teléfono' },
      { id: 'b', status: 'unverified' },
      { id: 'c', status: 'verified' },
    ] });
    expect(await listarDispositivosTotp(supabase)).toEqual({
      dispositivos: [{ id: 'a', friendly_name: 'Teléfono' }, { id: 'c', friendly_name: undefined }],
      error: false,
    });
  });

  it('si el listado falla, lo informa', async () => {
    const { supabase } = fakeSupabase({ falloElListado: true });
    expect(await listarDispositivosTotp(supabase)).toEqual({ dispositivos: [], error: true });
  });
});

describe('verificarConAlgunDispositivo', () => {
  const dispositivos = [{ id: 'principal' }, { id: 'respaldo' }];

  it('acepta el código del dispositivo principal', async () => {
    const { supabase } = fakeSupabase({ codigos: { principal: '111111', respaldo: '222222' } });
    expect(await verificarConAlgunDispositivo(supabase, dispositivos, '111111')).toEqual({ ok: true, factorId: 'principal' });
  });

  it('acepta el código del dispositivo de RESPALDO (antes solo se probaba el primero)', async () => {
    const { supabase } = fakeSupabase({ codigos: { principal: '111111', respaldo: '222222' } });
    expect(await verificarConAlgunDispositivo(supabase, dispositivos, '222222')).toEqual({ ok: true, factorId: 'respaldo' });
  });

  it('un código que no es de ningún dispositivo: código incorrecto', async () => {
    const { supabase, verify } = fakeSupabase({ codigos: { principal: '111111', respaldo: '222222' } });
    expect(await verificarConAlgunDispositivo(supabase, dispositivos, '999999')).toEqual({ ok: false, motivo: 'codigo' });
    expect(verify).toHaveBeenCalledTimes(2);
  });

  it('si el primero acierta, no sigue probando los demás', async () => {
    const { supabase, verify } = fakeSupabase({ codigos: { principal: '111111', respaldo: '222222' } });
    await verificarConAlgunDispositivo(supabase, dispositivos, '111111');
    expect(verify).toHaveBeenCalledTimes(1);
  });

  it('si no se puede iniciar la verificación en ninguno: motivo "desafio"', async () => {
    const { supabase } = fakeSupabase({ falloElDesafio: true });
    expect(await verificarConAlgunDispositivo(supabase, dispositivos, '111111')).toEqual({ ok: false, motivo: 'desafio' });
  });

  it('sin dispositivos: no hay nada contra qué verificar', async () => {
    const { supabase } = fakeSupabase();
    expect(await verificarConAlgunDispositivo(supabase, [], '111111')).toEqual({ ok: false, motivo: 'sin_dispositivos' });
  });
});

describe('verificarCodigo / withTimeout', () => {
  it('verifica contra un dispositivo puntual', async () => {
    const { supabase } = fakeSupabase({ codigos: { x: '123456' } });
    expect(await verificarCodigo(supabase, 'x', '123456')).toEqual({ ok: true, factorId: 'x' });
    expect(await verificarCodigo(supabase, 'x', '000000')).toEqual({ ok: false, motivo: 'codigo' });
  });

  it('una promesa colgada falla al vencer el plazo', async () => {
    await expect(withTimeout(new Promise(() => {}), 20)).rejects.toThrow('timeout');
  });
});
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

type Factor = { id: string; status: string };
let factores: Factor[] = [];
let codigosValidos: Record<string, string> = {};
const replace = jest.fn();

const verify    = jest.fn(async ({ factorId, code }: { factorId: string; code: string }) =>
  codigosValidos[factorId] === code ? { data: {}, error: null } : { data: null, error: { message: 'inválido' } });
const challenge = jest.fn(async ({ factorId }: { factorId: string }) => ({ data: { id: `ch-${factorId}` }, error: null }));

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams('redirect=/admin/pedidos'),
}));
jest.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: { mfa: { listFactors: async () => ({ data: { totp: factores, all: factores }, error: null }), challenge, verify } },
  }),
}));
jest.mock('react-hot-toast', () => {
  const toast = Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() });
  return { __esModule: true, default: toast };
});

import MfaChallengePage from '@/app/auth/mfa/page';
import toast from 'react-hot-toast';

beforeEach(() => {
  jest.clearAllMocks();
  // jsdom no implementa la navegación: se silencia su aviso (la prueba mira las llamadas al SDK).
  jest.spyOn(console, 'error').mockImplementation(() => {});
  factores = [{ id: 'principal', status: 'verified' }, { id: 'respaldo', status: 'verified' }];
  codigosValidos = { principal: '111111', respaldo: '222222' };
});
afterEach(() => jest.restoreAllMocks());

async function escribirCodigo(codigo: string) {
  await userEvent.type(await screen.findByPlaceholderText('000000'), codigo);
  await userEvent.click(screen.getByRole('button', { name: 'Verificar' }));
}

describe('/auth/mfa', () => {
  it('acepta el código del dispositivo principal', async () => {
    render(<MfaChallengePage />);
    await escribirCodigo('111111');
    await waitFor(() => expect(verify).toHaveBeenCalledTimes(1));
    expect(verify.mock.calls[0][0]).toMatchObject({ factorId: 'principal', code: '111111' });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('acepta el código del dispositivo de RESPALDO', async () => {
    render(<MfaChallengePage />);
    await escribirCodigo('222222');
    await waitFor(() => expect(verify).toHaveBeenCalledTimes(2));
    expect(verify.mock.calls[1][0]).toMatchObject({ factorId: 'respaldo', code: '222222' });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('un código incorrecto muestra el error y no avanza', async () => {
    render(<MfaChallengePage />);
    await escribirCodigo('999999');
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Código incorrecto. Revisá tu app de autenticación.'));
  });

  it('sin dispositivos verificados no deja a nadie trabado: vuelve a la página de destino', async () => {
    factores = [];
    render(<MfaChallengePage />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/admin/pedidos'));
  });
});
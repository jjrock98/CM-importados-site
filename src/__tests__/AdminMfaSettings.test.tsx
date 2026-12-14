import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

type Factor = { id: string; status: string; factor_type?: string; friendly_name?: string };
let factores: Factor[] = [];
let codigosValidos: Record<string, string> = {};

const enroll    = jest.fn();
const unenroll  = jest.fn(async () => ({ error: null }));
const verify    = jest.fn(async ({ factorId, code }: { factorId: string; code: string }) =>
  codigosValidos[factorId] === code ? { data: {}, error: null } : { data: null, error: { message: 'inválido' } });
const challenge = jest.fn(async ({ factorId }: { factorId: string }) => ({ data: { id: `ch-${factorId}` }, error: null }));

jest.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: { mfa: {
      listFactors: async () => ({
        data: {
          totp: factores.filter((f) => f.status === 'verified'),
          all:  factores.map((f) => ({ factor_type: 'totp', ...f })),
        },
        error: null,
      }),
      enroll, unenroll, challenge, verify,
    } },
  }),
}));
jest.mock('react-hot-toast', () => {
  const toast = Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() });
  return { __esModule: true, default: toast };
});

import { AdminMfaSettings } from '@/components/admin/AdminMfaSettings';
import toast from 'react-hot-toast';

beforeEach(() => {
  jest.clearAllMocks();
  factores = [];
  codigosValidos = {};
  enroll.mockResolvedValue({ data: { id: 'nuevo', totp: { qr_code: 'data:image/svg+xml;utf-8,<svg/>', secret: 'SECRETO' } }, error: null });
});

describe('<AdminMfaSettings /> sin 2FA', () => {
  it('ofrece activarlo y pide un nombre único para el dispositivo', async () => {
    render(<AdminMfaSettings />);
    await userEvent.click(await screen.findByRole('button', { name: 'Activar verificación en dos pasos' }));

    await waitFor(() => expect(enroll).toHaveBeenCalled());
    expect(enroll.mock.calls[0][0]).toMatchObject({ factorType: 'totp', friendlyName: expect.stringMatching(/^Admin \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/) });
    expect(await screen.findByAltText('Código QR para verificación en dos pasos')).toBeInTheDocument();
  });

  it('confirma el alta con el código de la app', async () => {
    codigosValidos = { nuevo: '123456' };
    render(<AdminMfaSettings />);
    await userEvent.click(await screen.findByRole('button', { name: 'Activar verificación en dos pasos' }));
    await userEvent.type(await screen.findByLabelText(/Código de 6 dígitos/), '123456');
    factores = [{ id: 'nuevo', status: 'verified' }]; // tras verificar, el servidor lo lista como verificado
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar y activar' }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('¡Verificación en dos pasos activada!'));
    expect(await screen.findByText(/Activada/)).toBeInTheDocument();
  });
});

describe('<AdminMfaSettings /> con 2FA activado', () => {
  beforeEach(() => {
    factores = [{ id: 'principal', status: 'verified' }];
    codigosValidos = { principal: '111111' };
  });

  it('lista los dispositivos y deja agregar otro de respaldo', async () => {
    render(<AdminMfaSettings />);
    const lista = within(await screen.findByRole('list', { name: 'Dispositivos registrados' }));
    expect(lista.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Agregar otro dispositivo' })).toBeEnabled();
    expect(screen.getByText(/Recomendado: registrá un segundo dispositivo/)).toBeInTheDocument();
  });

  it('agregar un segundo dispositivo muestra los dos', async () => {
    codigosValidos = { principal: '111111', nuevo: '222222' };
    render(<AdminMfaSettings />);
    await userEvent.click(await screen.findByRole('button', { name: 'Agregar otro dispositivo' }));
    await userEvent.type(await screen.findByLabelText(/Código de 6 dígitos/), '222222');
    factores = [{ id: 'principal', status: 'verified' }, { id: 'nuevo', status: 'verified' }];
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar y agregar' }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Dispositivo agregado.'));
    const lista = within(await screen.findByRole('list', { name: 'Dispositivos registrados' }));
    await waitFor(() => expect(lista.getAllByRole('listitem')).toHaveLength(2));
    expect(screen.queryByText(/Recomendado: registrá un segundo dispositivo/)).toBeNull();
  });

  it('quitar un dispositivo EXIGE un código vigente: sin él no se quita nada', async () => {
    render(<AdminMfaSettings />);
    await userEvent.click(await screen.findByRole('button', { name: 'Quitar dispositivo 1' }));

    // el formulario pide el código y el botón sigue bloqueado hasta completarlo
    expect(screen.getByRole('button', { name: 'Confirmar y quitar' })).toBeDisabled();
    expect(unenroll).not.toHaveBeenCalled();
  });

  it('con un código incorrecto no se quita', async () => {
    render(<AdminMfaSettings />);
    await userEvent.click(await screen.findByRole('button', { name: 'Quitar dispositivo 1' }));
    await userEvent.type(screen.getByLabelText('Código de 6 dígitos'), '999999');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar y quitar' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Código incorrecto. No se quitó el dispositivo.'));
    expect(unenroll).not.toHaveBeenCalled();
  });

  it('con el código correcto se quita el dispositivo y queda sin 2FA si era el único', async () => {
    render(<AdminMfaSettings />);
    await userEvent.click(await screen.findByRole('button', { name: 'Quitar dispositivo 1' }));
    expect(screen.getByText(/Es tu único dispositivo/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Código de 6 dígitos'), '111111');
    factores = []; // el servidor ya no lo lista
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar y quitar' }));

    await waitFor(() => expect(unenroll).toHaveBeenCalledWith({ factorId: 'principal' }));
    expect(toast.success).toHaveBeenCalledWith('Verificación en dos pasos desactivada.');
    expect(await screen.findByRole('button', { name: 'Activar verificación en dos pasos' })).toBeInTheDocument();
  });

  it('con dos dispositivos, el código de CUALQUIERA autoriza quitar uno', async () => {
    factores = [{ id: 'principal', status: 'verified' }, { id: 'respaldo', status: 'verified' }];
    codigosValidos = { principal: '111111', respaldo: '222222' };
    render(<AdminMfaSettings />);
    await userEvent.click(await screen.findByRole('button', { name: 'Quitar dispositivo 1' }));
    await userEvent.type(screen.getByLabelText('Código de 6 dígitos'), '222222'); // código del respaldo
    factores = [{ id: 'respaldo', status: 'verified' }];
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar y quitar' }));

    await waitFor(() => expect(unenroll).toHaveBeenCalledWith({ factorId: 'principal' }));
    expect(toast.success).toHaveBeenCalledWith('Dispositivo quitado.');
  });
});
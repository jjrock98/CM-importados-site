import { createHash } from 'crypto';
import { isPasswordBreached } from '@/lib/passwordBreach';

const sha1 = (s: string) => createHash('sha1').update(s).digest('hex').toUpperCase();

describe('contraseñas filtradas (HIBP, k-anonymity)', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; });

  it('manda solo los 5 primeros caracteres del hash y detecta una contraseña filtrada', async () => {
    const pwd = 'password1234';
    const h = sha1(pwd);
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      text: async () => `0000000000000000000000000000000000A:0\r\n${h.slice(5)}:4521\r\n`,
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(isPasswordBreached(pwd)).resolves.toBe(true);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`);
    expect(url).not.toContain(h.slice(5)); // el resto del hash nunca sale del servidor
  });

  it('una contraseña que no figura (o solo como relleno con 0) no se rechaza', async () => {
    const pwd = 'una-frase-larga-y-poco-comun-7391';
    const h = sha1(pwd);
    global.fetch = jest.fn().mockResolvedValue({ ok: true, text: async () => `${h.slice(5)}:0\r\nABCDEF:12\r\n` }) as unknown as typeof fetch;
    await expect(isPasswordBreached(pwd)).resolves.toBe(false);
  });

  it('si HIBP falla o no responde, no impide registrarse (fail-open)', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('red caída')) as unknown as typeof fetch;
    await expect(isPasswordBreached('cualquiera-12345')).resolves.toBe(false);
    global.fetch = jest.fn().mockResolvedValue({ ok: false, text: async () => '' }) as unknown as typeof fetch;
    await expect(isPasswordBreached('cualquiera-12345')).resolves.toBe(false);
  });
});
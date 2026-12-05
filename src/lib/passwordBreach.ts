import { createHash } from 'crypto';

/**
 * ¿La contraseña apareció en filtraciones de datos conocidas? (Have I Been Pwned)
 *
 * Usa el modelo k-anonymity: solo se manda a HIBP los primeros 5 caracteres del
 * hash SHA-1; la contraseña (ni su hash completo) nunca sale del servidor.
 * NIST SP 800-63B-4 pide rechazar contraseñas que figuran en listas de
 * credenciales comprometidas.
 *
 * Si HIBP no responde a tiempo se deja pasar (fail-open): un servicio externo
 * caído no puede impedir que alguien se registre.
 */
export async function isPasswordBreached(password: string, timeoutMs = 2500): Promise<boolean> {
  const hash   = createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);

  const ctrl  = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'Add-Padding': 'true' }, // respuesta con relleno: no revela cuántos hashes hay
      signal: ctrl.signal,
      cache: 'no-store',
    });
    if (!res.ok) return false;
    const text = await res.text();
    return text.split('\n').some((line) => {
      const [s, count] = line.trim().split(':');
      return s === suffix && Number(count) > 0; // con padding, las entradas de relleno traen 0
    });
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
/**
 * Trusted Types: defensa contra XSS basado en DOM.
 *
 * Con `require-trusted-types-for 'script'` (ver src/lib/csp.js) el navegador
 * rechaza asignar un string común a un "sink" peligroso (script.src,
 * innerHTML, eval…): hay que pasar por una política que lo valide. Así, aunque
 * un atacante logre meter un texto en el DOM, no puede convertirlo en código.
 *
 * Este módulo cubre lo único que el código propio hace de ese tipo: cargar
 * scripts de terceros con document.createElement('script'). La política solo
 * acepta URLs https de proveedores de una lista cerrada. La validación corre
 * también en navegadores sin Trusted Types (defensa en profundidad).
 */
const ALLOWED_SCRIPT_HOSTS = new Set([
  'embed.tawk.to',
  'challenges.cloudflare.com',
  'apis.google.com',
  'www.gstatic.com',
  'www.googletagmanager.com',
  'www.clarity.ms',
  'sdk.mercadopago.com',
]);

/** Devuelve la URL solo si es https y de un proveedor permitido; si no, lanza. */
export function assertAllowedScriptUrl(raw: string, base = 'https://invalid.invalid'): string {
  const u = new URL(raw, base);
  if (u.protocol !== 'https:' || !ALLOWED_SCRIPT_HOSTS.has(u.hostname)) {
    throw new TypeError(`Script no permitido: ${u.origin}`);
  }
  return u.toString();
}

interface TTPolicy { createScriptURL(input: string): unknown }
interface TTFactory { createPolicy(name: string, rules: { createScriptURL(input: string): string }): TTPolicy }

let policy: TTPolicy | null | undefined;

function getPolicy(): TTPolicy | null {
  if (policy !== undefined) return policy;
  const tt = typeof window !== 'undefined'
    ? (window as unknown as { trustedTypes?: TTFactory }).trustedTypes
    : undefined;
  try {
    policy = tt ? tt.createPolicy('ll-scripts', { createScriptURL: (s) => assertAllowedScriptUrl(s) }) : null;
  } catch {
    policy = null; // nombre de política ya tomado o no permitido por la CSP
  }
  return policy;
}

/**
 * Para usar en `script.src = trustedScriptUrl(url)`. Si el navegador soporta
 * Trusted Types devuelve un TrustedScriptURL (tipado como string porque el
 * DOM de TypeScript todavía no lo contempla); si no, el string ya validado.
 */
export function trustedScriptUrl(url: string): string {
  const p = getPolicy();
  if (p) return p.createScriptURL(url) as unknown as string;
  return assertAllowedScriptUrl(url, typeof window !== 'undefined' ? window.location.origin : undefined);
}
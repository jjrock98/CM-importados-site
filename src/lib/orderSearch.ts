/**
 * Búsqueda de pedidos desde el servidor (panel de admin).
 *
 * El panel carga solo los últimos 100 pedidos; para encontrar uno más viejo se
 * consulta /api/admin/orders/search. Estas funciones preparan el texto que
 * escribe el admin para usarlo en esa consulta de forma segura.
 */

export const MIN_SEARCH_LENGTH = 3;
export const MAX_SEARCH_LENGTH = 80;

/**
 * Limpia el texto de búsqueda: sin caracteres de control ni `*` (que PostgREST
 * toma como comodín), con espacios simples y largo acotado. Devuelve null si
 * quedó demasiado corto como para buscar.
 */
export function normalizeOrderQuery(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const q = raw.replace(/[*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_SEARCH_LENGTH);
  return q.length >= MIN_SEARCH_LENGTH ? q : null;
}

/** Escapa `\`, `%` y `_` para que se busquen como texto literal dentro de un ILIKE. */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

function toUuid(hex32: string): string {
  return `${hex32.slice(0, 8)}-${hex32.slice(8, 12)}-${hex32.slice(12, 16)}-${hex32.slice(16, 20)}-${hex32.slice(20)}`;
}

/**
 * El código corto del pedido (#2FDC2C51) son los primeros 8 caracteres del id.
 * Si el texto es un comienzo válido (3 a 8 dígitos hexadecimales), devuelve el
 * rango de UUID que empiezan así; si no, null.
 */
export function idPrefixRange(q: string): { lo: string; hi: string } | null {
  const p = q.replace(/^#/, '').toLowerCase();
  if (!/^[0-9a-f]{3,8}$/.test(p)) return null;
  return { lo: toUuid(p.padEnd(32, '0')), hi: toUuid(p.padEnd(32, 'f')) };
}
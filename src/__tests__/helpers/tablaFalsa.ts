/**
 * Consulta de Supabase falsa para las pruebas: acepta cualquier cadena de métodos
 * (`.select().eq().order()…`) y, al esperarla, se comporta como el servidor real:
 * entrega como máximo 1000 filas por consulta (sin avisar) y, si antes se llamó
 * `.range(from, to)`, solo esa porción. Así una consulta que NO pagina se ve
 * cortada en 1000, igual que en producción.
 */
export const MAX_FILAS = 1000;

export type Fila = Record<string, unknown>;

export function tablaFalsa(
  filas: Fila[],
  { error = null, rangos = [] }: { error?: { message: string } | null; rangos?: Array<[number, number]> } = {},
) {
  let rango: [number, number] | null = null;
  const proxy: object = new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') {
        return (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
          Promise.resolve(
            error
              ? { data: null, error }
              : {
                  data: rango
                    ? filas.slice(rango[0], Math.min(rango[1] + 1, rango[0] + MAX_FILAS))
                    : filas.slice(0, MAX_FILAS),
                  error: null,
                },
          ).then(res, rej);
      }
      if (prop === 'range') {
        return (from: number, to: number) => { rango = [from, to]; rangos.push([from, to]); return proxy; };
      }
      if (prop === 'single' || prop === 'maybeSingle') {
        return () => Promise.resolve({ data: filas[0] ?? null, error: null });
      }
      return () => proxy;
    },
  });
  return proxy;
}
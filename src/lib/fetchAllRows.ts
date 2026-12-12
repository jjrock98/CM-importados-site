/**
 * Trae TODAS las filas de una consulta de Supabase, de a páginas.
 *
 * Por qué existe: Supabase corta cada consulta en 1000 filas (límite del
 * servidor) y lo hace EN SILENCIO: no da error ni avisa, simplemente devuelve
 * las primeras 1000. Con pocos datos no se nota, pero apenas una tabla supera
 * ese número los totales, los exports y los chequeos de "¿se usa todavía?"
 * quedan mal sin que nadie se entere.
 *
 * Uso — la consulta se arma de nuevo en cada página y se le pide el rango:
 *
 *   const { data, error, truncated } = await fetchAllRows((from, to) =>
 *     admin.from('orders').select('id, total').order('created_at').order('id').range(from, to),
 *   );
 *
 * ⚠️ La consulta TIENE que terminar con un `.order(...)` que desempate (por
 * ejemplo `.order('id')`): sin un orden estable, entre página y página pueden
 * repetirse o saltearse filas.
 *
 * Supuesto: el servidor devuelve hasta `pageSize` filas por pedido (1000 es el
 * valor por defecto de Supabase). Si se cambió "Max rows" en el proyecto a un
 * número menor, hay que pasar ese número en `pageSize`.
 */

export const PAGE_SIZE = 1000;
/** Tope de seguridad: 100 páginas = 100.000 filas. Más que eso no es un caso normal. */
export const MAX_PAGES = 100;

type Pagina<T> = { data: T[] | null; error: { message: string } | null };

export interface TodasLasFilas<T> {
  data: T[];
  error: { message: string } | null;
  /** true si se llegó al tope de páginas y todavía había más filas: el resultado está incompleto. */
  truncated: boolean;
}

export async function fetchAllRows<T>(
  pedirPagina: (from: number, to: number) => PromiseLike<Pagina<T>>,
  opciones: { pageSize?: number; maxPages?: number } = {},
): Promise<TodasLasFilas<T>> {
  const pageSize = opciones.pageSize ?? PAGE_SIZE;
  const maxPages = opciones.maxPages ?? MAX_PAGES;
  const todas: T[] = [];

  for (let i = 0; i < maxPages; i++) {
    const from = i * pageSize;
    const { data, error } = await pedirPagina(from, from + pageSize - 1);
    // Ante un error no se devuelve un resultado a medias: quien llama decide qué hacer.
    if (error) return { data: [], error, truncated: false };
    const filas = data ?? [];
    todas.push(...filas);
    if (filas.length < pageSize) return { data: todas, error: null, truncated: false };
  }
  return { data: todas, error: null, truncated: true };
}
import { CATEGORIAS } from '@/lib/categorias';

export interface CategoryTile {
  value: string;
  label: string;
  image: string;
}

export interface CategoryImageRow {
  categoria: string | null;
  imagenes:  string[] | null;
}

/**
 * Una foto por categoría para las baldosas de la portada (CategoryShowcase).
 *
 * Recibe productos ya ordenados como los muestra la tienda (destacados primero
 * y después los más nuevos): la foto de cada categoría es la del primer
 * producto de esa categoría que tenga imagen. Si una foto no queda bien en la
 * baldosa, alcanza con destacar otro producto de esa categoría.
 *
 * La categoría "otro" no se muestra (es un cajón de sastre, no una vidriera) y
 * las categorías sin productos con foto se omiten. El resultado sigue el orden
 * de CATEGORIAS.
 */
export function buildCategoryTiles(rows: CategoryImageRow[]): CategoryTile[] {
  const firstImage = new Map<string, string>();
  for (const r of rows) {
    const img = r.imagenes?.find((u) => typeof u === 'string' && u.length > 0);
    if (r.categoria && img && !firstImage.has(r.categoria)) firstImage.set(r.categoria, img);
  }
  return CATEGORIAS
    .filter((c) => c.value !== 'otro' && firstImage.has(c.value))
    .map((c) => ({ value: c.value, label: c.label, image: firstImage.get(c.value) as string }));
}
import Link from 'next/link';
import Image from 'next/image';
import { AnimateIn, StaggerGrid, StaggerItem } from '@/components/common/AnimateIn';
import { cn } from '@/utils';

interface CategoryTile {
  value: string;
  label: string;
  image: string;
}

/**
 * Vidriera de categorías con foto grande (estilo "lookbook"), en vez de los
 * badges de texto que había antes. Cada tarjeta usa la foto de un producto
 * real de esa categoría (elegida en page.tsx) y linkea al catálogo
 * filtrado por esa categoría.
 *
 * Es Server Component a propósito — no necesita interactividad, así que no
 * suma JS al bundle del cliente (a diferencia de, por ejemplo, el video
 * autoplay que se evitó acá: ver el comentario largo en la auditoría sobre
 * por qué no conviene copiar el hero en video de Prestysh tal cual).
 */
// Columnas en escritorio según la cantidad de categorías con foto (las clases de
// Tailwind tienen que estar escritas completas para que se generen).
const COLUMNAS_MD: Record<number, string> = { 2: 'md:grid-cols-2', 3: 'md:grid-cols-3', 4: 'md:grid-cols-4' };

export function CategoryShowcase({ items }: { items: CategoryTile[] }) {
  // Con una sola categoría no hay nada que explorar: no se muestra la sección.
  if (items.length < 2) return null;

  // En celular la grilla es de 2 columnas: con una cantidad impar la última
  // baldosa quedaba sola y dejaba un hueco al lado. Esa última pasa a ocupar el
  // ancho completo (como un banner) hasta el breakpoint `md`, donde la grilla
  // pasa a tener una columna por categoría y todas vuelven a ser iguales.
  const hayHueco = items.length % 2 === 1;

  return (
    <section className="mx-auto max-w-7xl px-4 pb-10 pt-2">
      <AnimateIn className="mb-6">
        <span className="text-xs font-semibold uppercase tracking-wide text-accent-600 dark:text-accent-300">
          Explorá por tipo
        </span>
        <h2 className="font-display text-3xl font-bold mt-1">Categorías</h2>
      </AnimateIn>

      <StaggerGrid className={cn('grid grid-cols-2 gap-3 sm:gap-4', COLUMNAS_MD[Math.min(items.length, 4)])}>
        {items.map((cat, i) => {
          const ancha = hayHueco && i === items.length - 1;
          return (
            <StaggerItem key={cat.value} className={cn(ancha && 'col-span-2 md:col-span-1')}>
              <Link
                href={`/productos?categoria=${cat.value}`}
                className={cn(
                  'group relative block overflow-hidden rounded-2xl bg-surface-2',
                  ancha ? 'aspect-video md:aspect-3/4' : 'aspect-3/4',
                )}
                aria-label={`Ver ${cat.label}`}
              >
                <Image
                  src={cat.image}
                  alt={cat.label}
                  fill
                  loading="lazy"
                  className="object-cover transition-transform duration-500 group-hover:scale-105"
                  sizes={
                    ancha
                      ? '(max-width: 767px) 100vw, 33vw'
                      : '(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 20vw'
                  }
                />
                {/* Scrim de abajo hacia arriba — asegura contraste del label
                    sin importar cuán clara o cargada sea la foto de fondo (las
                    fotos de proveedor suelen traer carteles y texto propio).
                    Cubre la mitad inferior y se oscurece más donde va el nombre. */}
                <div className="absolute inset-0 bg-linear-to-t from-black/85 via-black/35 via-45% to-transparent" />
                <span className="absolute inset-x-3 bottom-3 font-display text-lg font-bold leading-tight text-white [text-shadow:0_1px_8px_rgb(0_0_0/0.7)] sm:text-xl">
                  {cat.label}
                </span>
              </Link>
            </StaggerItem>
          );
        })}
      </StaggerGrid>
    </section>
  );
}
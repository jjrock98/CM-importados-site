'use client';

import { useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ComponentProps } from 'react';

type Props = Omit<ComponentProps<typeof Link>, 'href' | 'prefetch'> & { href: string };

/**
 * <Link> que NO precarga la página al aparecer en pantalla.
 *
 * Next precarga por defecto todo enlace visible. En el encabezado eso hacía
 * que cada visita bajara el JavaScript de /carrito y /auth/login (~70 KiB
 * gzip cada una, con el cliente de Supabase adentro) aunque nadie las abriera:
 * PageSpeed lo marcaba como "JavaScript sin usar" (casi 100% sin ejecutar).
 *
 * Acá la precarga se hace recién cuando la persona muestra intención de entrar
 * (mouse encima, toque o foco del teclado), una sola vez, así que la
 * navegación sigue sintiéndose rápida.
 */
export function IntentLink({ href, onPointerEnter, onTouchStart, onFocus, ...rest }: Props) {
  const router = useRouter();
  const yaPrecargado = useRef(false);

  const precargar = () => {
    if (yaPrecargado.current) return;
    yaPrecargado.current = true;
    router.prefetch(href);
  };

  return (
    <Link
      href={href}
      prefetch={false}
      onPointerEnter={(e) => { precargar(); onPointerEnter?.(e); }}
      onTouchStart={(e) => { precargar(); onTouchStart?.(e); }}
      onFocus={(e) => { precargar(); onFocus?.(e); }}
      {...rest}
    />
  );
}
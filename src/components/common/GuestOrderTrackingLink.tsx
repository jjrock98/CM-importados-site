'use client';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';

/**
 * Enlace "Seguimiento de pedido" para quien NO tiene sesión iniciada.
 * Quien tiene cuenta ya ve sus pedidos en /mis-pedidos, así que a él no se le
 * muestra. Mientras se comprueba la sesión no se muestra nada (evita que el
 * enlace aparezca y desaparezca). Se renderiza como <li> para usarlo dentro
 * de la lista de enlaces del pie de página.
 */
export function GuestOrderTrackingLink() {
  const { user, loading } = useAuth();
  if (loading || user) return null;

  return (
    <li>
      <Link
        href="/seguimiento"
        className="group inline-flex items-center gap-1.5 text-white/60 transition-colors hover:text-accent-300"
      >
        <span className="h-1 w-1 rounded-full bg-accent-500/0 transition-colors group-hover:bg-accent-500" />
        Seguimiento de pedido
      </Link>
    </li>
  );
}
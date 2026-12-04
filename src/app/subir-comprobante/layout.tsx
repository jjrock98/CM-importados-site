// Esta sección está protegida con la CSP estricta con nonce (ver STRICT_ROUTES en
// src/lib/csp.js). El nonce es único por visita, así que la página se renderiza
// en cada pedido en lugar de servirse prearmada: es el costo de que un script
// inyectado por un XSS no se pueda ejecutar. Son pantallas chicas y de poco tráfico.
export const dynamic = 'force-dynamic';

export default function SubirComprobanteLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
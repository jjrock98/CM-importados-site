/**
 * ¿El link del menú corresponde a la página donde estás?
 *
 * "/" solo coincide con la portada; el resto coincide con su propia página y con
 * todo lo que cuelga de ella (por ejemplo "Productos" sigue marcado dentro de
 * /productos/algun-producto). El chequeo con "/" al final evita que
 * "/productos" marque también "/productos-algo".
 */
export function isActiveLink(pathname: string | null | undefined, href: string): boolean {
  if (!pathname) return false;
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}
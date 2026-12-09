'use client';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useState, useEffect } from 'react';
import { SearchAutocomplete } from '@/components/layout/SearchAutocomplete';
import { ShoppingCart, Heart, Menu, X, User, Sun, Moon } from 'lucide-react';
import { useTheme } from '@/components/common/ThemeProvider';
import { useCartStore } from '@/hooks/useCart';
import { useCartDrawerStore } from '@/hooks/useCartDrawer';
import { isMobileOrTabletViewport } from '@/lib/viewport';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/utils';
import { isActiveLink } from '@/lib/navigation';
import { BrandWordmark } from '@/components/common/BrandWordmark';
import { IntentLink } from '@/components/common/IntentLink';

const LINKS = [
  { href: '/',              label: 'Inicio'       },
  { href: '/productos',     label: 'Productos'    },
  { href: '/pedido-rapido', label: 'Pedido rápido' },
  // Canal minorista desactivado (venta solo mayorista) — se quita del menú
  // pero la página /minorista sigue en el código por si se reactiva.
  { href: '/faq',        label: 'FAQ'       },
  { href: '/contacto',   label: 'Contacto'  },
  { href: '/ubicacion',  label: 'Ubicación' },
];

export function Navbar() {
  const pathname     = usePathname();
  const [open,       setOpen]      = useState(false);
  const [userMenu,   setUserMenu]  = useState(false);
  const { theme, setTheme } = useTheme();
  // ✅ FIX hidratación: `theme` es `undefined` en el primer render (SSR y
  // primer paint del cliente) hasta que next-themes lee localStorage en un
  // useEffect. Si renderizamos el ícono directamente en base a `theme`,
  // el servidor siempre pinta <Moon /> y el cliente puede repintar <Sun />
  // apenas monta, lo que genera el mismatch. Con `mounted` retrasamos el
  // render del ícono real hasta después del montaje, cuando servidor y
  // cliente ya están sincronizados.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // Escape cierra el menú del celular y el menú de la cuenta (teclado y lectores de pantalla).
  useEffect(() => {
    if (!open && !userMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); setUserMenu(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, userMenu]);
  const itemCount = useCartStore((s) => s.itemCount);
  const openCartDrawer = useCartDrawerStore((s) => s.open);
  const { user, profile, isAdmin, signOut, loading } = useAuth({ revalidateOnNavigate: true });

  // "Seguimiento de pedido" solo para invitados: quien tiene cuenta ve sus
  // pedidos en /mis-pedidos (menú de usuario).
  const links = !loading && !user
    ? [...LINKS, { href: '/seguimiento', label: 'Seguimiento de pedido' }]
    : LINKS;

  return (
    <header className="sticky top-0 z-50 bg-surface">
      {/* ── Barra superior — fondo claro/oscuro según el tema (igual que el
          resto del sitio), con el navy de marca solo como acento en el
          logo, el botón de buscar y el botón "Mi Cuenta" — así queda fiel
          a la referencia visual (header blanco, navy como detalle, no de
          fondo). ── */}
      <div className="border-b border-border">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
          {/* Logo */}
          <Link href="/" className="flex items-center gap-2 shrink-0">
            <Image
              src="/logo-ll.png"
              alt={process.env.NEXT_PUBLIC_TIENDA_NOMBRE ?? 'L&L importados'}
              width={40}
              height={40}
              className="rounded-full object-contain"
              priority
            />
            <BrandWordmark
              name={process.env.NEXT_PUBLIC_TIENDA_NOMBRE ?? 'L&L importados'}
              className="hidden sm:inline-flex"
            />
          </Link>

          {/* Search — pill claro con borde, botón de buscar en navy sólido */}
          <div className="hidden md:block flex-1 max-w-md">
            <SearchAutocomplete variant="desktop" />
          </div>

          <div className="flex-1 md:hidden" />

          {/* Actions — en escritorio el buscador tiene max-w-md, así que en
              pantallas anchas sobra espacio horizontal después de él. Con
              md:ml-auto forzamos que este grupo (sol, carrito, mi cuenta)
              quede siempre pegado a la esquina derecha del header, sin
              afectar el layout mobile (que ya usa el spacer de arriba). */}
          <div className="flex items-center gap-1 shrink-0 md:ml-auto">
            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="rounded-lg p-2 text-muted hover:bg-surface-2 transition-colors"
              aria-label="Cambiar tema"
            >
              {mounted ? (
                theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />
              ) : (
                <span className="block h-4.5 w-4.5" aria-hidden="true" />
              )}
            </button>

            {user && (
              <Link href="/wishlist" className="rounded-lg p-2 text-muted hover:bg-surface-2 transition-colors" aria-label="Favoritos">
                <Heart size={18} />
              </Link>
            )}

            {/* Carrito — badge navy con cantidad de packs.
                En mobile/tablet (<768px) abre el panel en vez de navegar
                directo a /carrito; en desktop se comporta como siempre. */}
            <IntentLink
              href="/carrito"
              onClick={(e) => {
                if (isMobileOrTabletViewport()) {
                  e.preventDefault();
                  openCartDrawer();
                }
              }}
              className="relative flex items-center gap-1.5 rounded-lg px-2 py-2 text-muted hover:bg-surface-2 transition-colors"
              aria-label="Carrito"
            >
              <ShoppingCart size={18} />
              <span className="hidden lg:inline text-xs font-medium">
                {itemCount > 0 ? `${itemCount} ${itemCount === 1 ? 'Pack' : 'Packs'}` : 'Carrito'}
              </span>
              {itemCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-brand-600 text-[10px] font-bold text-white lg:hidden">
                  {itemCount > 9 ? '9+' : itemCount}
                </span>
              )}
            </IntentLink>

            {/* User */}
            {user ? (
              <div className="relative">
                <button
                  onClick={() => setUserMenu(!userMenu)}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-muted hover:bg-surface-2 transition-colors"
                  aria-label="Mi cuenta"
                  aria-haspopup="menu"
                  aria-expanded={userMenu}
                >
                  <User size={16} />
                  <span className="hidden md:block max-w-20 truncate">
                    {profile?.nombre?.split(' ')[0] ?? 'Mi cuenta'}
                  </span>
                </button>
                {userMenu && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setUserMenu(false)} />
                    <div className="absolute right-0 top-full mt-1 z-20 w-44 rounded-xl border border-border bg-surface text-foreground shadow-lg">
                      <Link href="/perfil"       className="block px-4 py-2.5 text-sm hover:bg-surface-2" onClick={() => setUserMenu(false)}>Mi perfil</Link>
                      <Link href="/mis-pedidos"  className="block px-4 py-2.5 text-sm hover:bg-surface-2" onClick={() => setUserMenu(false)}>Mis pedidos</Link>
                      <Link href="/wishlist"     className="block px-4 py-2.5 text-sm hover:bg-surface-2" onClick={() => setUserMenu(false)}>Favoritos</Link>
                      {isAdmin && (
                        <Link href="/admin" className="block px-4 py-2.5 text-sm text-brand-600 font-medium hover:bg-surface-2" onClick={() => setUserMenu(false)}>
                          Panel Admin
                        </Link>
                      )}
                      <div className="border-t border-border" />
                      <button onClick={() => { signOut(); setUserMenu(false); }}
                        className="w-full px-4 py-2.5 text-left text-sm text-red-500 hover:bg-surface-2">
                        Cerrar sesión
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <IntentLink href="/auth/login" aria-label="Mi cuenta" className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-muted hover:bg-surface-2 transition-colors">
                <User size={14} aria-hidden="true" />
                <span className="hidden min-[380px]:inline">Mi Cuenta</span>
              </IntentLink>
            )}

            {/* Mobile menu toggle */}
            <button
              className="rounded-lg p-2 text-muted hover:bg-surface-2 transition-colors md:hidden"
              onClick={() => setOpen(!open)}
              aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
              aria-expanded={open}
              aria-controls="menu-movil"
            >
              {open ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </div>

      {/* ── Fila de navegación ── */}
      <nav className="hidden md:block border-b border-border bg-surface-2/60">
        <ul className="mx-auto flex max-w-7xl items-center gap-6 px-4 py-2.5">
          {links.map(({ href, label }) => {
            const activo = isActiveLink(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={activo ? 'page' : undefined}
                  className={cn(
                    'relative text-sm font-medium transition-colors hover:text-brand-600',
                    // Barrita bajo el link activo (apoyada sobre el borde de la fila).
                    'after:absolute after:inset-x-0 after:-bottom-2.5 after:h-0.5 after:rounded-full after:bg-brand-600 after:transition-opacity',
                    activo ? 'text-brand-600 after:opacity-100' : 'text-muted after:opacity-0 hover:after:opacity-40',
                  )}
                >
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Mobile menu */}
      {open && (
        <div id="menu-movil" className="border-t border-border bg-surface px-4 pb-4 md:hidden animate-fade-in">
          <div className="mt-3">
            <SearchAutocomplete variant="mobile" onNavigate={() => setOpen(false)} />
          </div>

          <ul className="mt-3 space-y-1">
            {links.map(({ href, label }) => {
              const activo = isActiveLink(pathname, href);
              return (
                <li key={href}>
                  <Link href={href}
                    aria-current={activo ? 'page' : undefined}
                    className={cn(
                      'block rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-surface-2',
                      activo && 'bg-surface-2 text-brand-600',
                    )}
                    onClick={() => setOpen(false)}>
                    {label}
                  </Link>
                </li>
              );
            })}
            {user && (
              <>
                <li><Link href="/perfil"      className="block rounded-lg px-3 py-2.5 text-sm hover:bg-surface-2" onClick={() => setOpen(false)}>Mi perfil</Link></li>
                <li><Link href="/mis-pedidos" className="block rounded-lg px-3 py-2.5 text-sm hover:bg-surface-2" onClick={() => setOpen(false)}>Mis pedidos</Link></li>
              </>
            )}
          </ul>
        </div>
      )}
    </header>
  );
}
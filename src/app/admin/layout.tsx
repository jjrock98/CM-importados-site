import { createClient } from '@/lib/supabase/server';
import { getMfaState } from '@/lib/auth/mfaState';
import { redirect } from 'next/navigation';
import { AdminSidebar } from '@/components/admin/AdminSidebar';
import { AdminMobileNav } from '@/components/admin/AdminMobileNav';
import { AdminNotifications } from '@/components/admin/AdminNotifications';
import { AdminIdleTimer } from '@/components/admin/AdminIdleTimer';

export const metadata = { title: 'Panel de administración' };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/auth/login?redirect=/admin');

  const { data: profile } = await supabase
    .from('profiles').select('rol').eq('id', user.id).single();
  if (profile?.rol !== 'admin') redirect('/');

  // Ver comentario en middleware.ts — mismo chequeo de 2FA como defensa en
  // profundidad, por si algún día se renderiza este layout sin pasar por
  // el middleware (edge runtime distinto, testing, etc.).
  const { hasSecondFactor, passedSecondFactor } = await getMfaState(supabase, user);
  if (hasSecondFactor && !passedSecondFactor) {
    redirect('/auth/mfa?redirect=/admin');
  }

  return (
    <div className="flex min-h-screen">
      {/* Logout automático por inactividad (30 min) con aviso previo */}
      <AdminIdleTimer />
      <AdminSidebar />

      <div className="flex flex-1 min-w-0 flex-col">
        {/* Mobile nav */}
        <AdminMobileNav />

        {/*
          Barra con las notificaciones: visible en celular Y en desktop.
          Antes tenía "hidden md:flex" y en el celular no existía el botón
          para activar el push, así que ese dispositivo nunca se suscribía.
          Se monta UNA sola instancia (no una por tamaño de pantalla):
          dos instancias abrían dos canales Realtime con el mismo nombre
          y duplicaban los avisos.
        */}
        <div className="flex items-center justify-end gap-2 border-b border-border bg-surface px-4 py-2 md:px-6">
          <AdminNotifications />
        </div>

        {/*
          pb-20 en mobile: deja una franja vacía al final del contenido
          para que el botón fixed "volver arriba" (BackToTop, esquina
          inferior derecha) nunca quede flotando sobre la última fila de
          una tabla (ej. Productos) ni tape sus íconos de editar/borrar.
          En desktop no hace falta (BackToTop usa un tamaño/posición
          distintos ahí y el sidebar ya separa el contenido del borde).
        */}
        <main className="flex-1 overflow-auto bg-surface-2 p-4 pb-20 md:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
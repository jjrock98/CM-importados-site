'use client';
import { useEffect, useRef, useState } from 'react';
import { Cookie, X } from 'lucide-react';
import Link from 'next/link';
import { useCookieConsentStore, type ConsentChoices } from '@/hooks/useCookieConsent';

/**
 * Banner y panel de configuración de cookies.
 *
 *  · Banner: "Aceptar todo" y "Solo esenciales" con el mismo peso visual
 *    (rechazar tiene que ser tan fácil como aceptar) y "Configurar".
 *  · Panel: una opción por categoría; las esenciales no se pueden apagar.
 *  · Se vuelve a abrir desde el pie ("Configurar cookies") para cambiar o
 *    retirar el consentimiento cuando se quiera.
 *  · Se monta una sola vez en el layout y es quien hidrata la elección
 *    guardada (ver useCookieConsent.ts).
 */
const CATEGORIES: { key: keyof ConsentChoices; title: string; detail: string }[] = [
  { key: 'analytics', title: 'Analítica',
    detail: 'Google Analytics y Microsoft Clarity: miden las visitas y muestran cómo se usa el sitio (mapas de calor y grabaciones anónimas). Nunca se activan en el carrito, el pago, tu cuenta ni el seguimiento de pedidos.' },
  { key: 'marketing', title: 'Marketing',
    detail: 'Píxel de Meta (Facebook/Instagram) para medir nuestros anuncios, y Reseñas de Clientes de Google para invitarte a opinar sobre tu compra.' },
  { key: 'chat', title: 'Chat en vivo',
    detail: 'Chat de Tawk.to. Instala un identificador de visitante para recordar tu conversación. Si lo desactivás, podés escribirnos por WhatsApp.' },
];

export function CookieConsent() {
  const ready        = useCookieConsentStore((s) => s.ready);
  const decided      = useCookieConsentStore((s) => s.decided);
  const settingsOpen = useCookieConsentStore((s) => s.settingsOpen);
  // Tres selectores primitivos (un objeto nuevo en cada render haría un bucle en zustand 5).
  const analytics   = useCookieConsentStore((s) => s.analytics);
  const marketing   = useCookieConsentStore((s) => s.marketing);
  const chat        = useCookieConsentStore((s) => s.chat);
  const { hydrate, acceptAll, rejectAll, save, openSettings, closeSettings } = useCookieConsentStore.getState();

  useEffect(() => { hydrate(); }, [hydrate]);

  if (!ready) return null;

  if (settingsOpen) {
    return (
      <SettingsDialog
        initial={{ analytics, marketing, chat }}
        onSave={save}
        onAcceptAll={acceptAll}
        onRejectAll={rejectAll}
        onClose={closeSettings}
      />
    );
  }

  if (decided) return null;

  return (
    <div
      role="dialog"
      aria-label="Consentimiento de cookies"
      className="fixed bottom-4 left-4 right-4 z-50 md:left-auto md:right-6 md:max-w-sm animate-slide-up"
    >
      <div className="card border border-border shadow-2xl p-5">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <Cookie size={18} className="text-brand-500 shrink-0" />
            <p className="text-sm font-semibold">Cookies y privacidad</p>
          </div>
          <button onClick={rejectAll} className="text-muted hover:text-foreground transition-colors shrink-0" aria-label="Cerrar y usar solo cookies esenciales">
            <X size={16} />
          </button>
        </div>

        <p className="text-xs text-muted leading-relaxed mb-4">
          Usamos cookies esenciales para la sesión y el carrito. Con tu permiso, también cookies de
          analítica, marketing y chat de terceros. Podés elegir cuáles y cambiarlo cuando quieras desde
          el pie de la página.{' '}
          <Link href="/politicas#cookies" className="text-brand-600 hover:underline">Ver política de cookies</Link>.
        </p>

        <div className="flex gap-2">
          <button onClick={acceptAll} className="btn-primary flex-1 py-2 text-xs">Aceptar todo</button>
          <button onClick={rejectAll} className="btn-primary flex-1 py-2 text-xs">Solo esenciales</button>
        </div>
        <button onClick={openSettings} className="mt-3 w-full text-center text-xs font-medium text-brand-600 hover:underline">
          Configurar
        </button>
      </div>
    </div>
  );
}

function SettingsDialog({
  initial, onSave, onAcceptAll, onRejectAll, onClose,
}: {
  initial: ConsentChoices;
  onSave: (c: ConsentChoices) => void;
  onAcceptAll: () => void;
  onRejectAll: () => void;
  onClose: () => void;
}) {
  const [choices, setChoices] = useState<ConsentChoices>(initial);
  const firstRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    firstRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-120 flex items-end justify-center bg-black/60 p-4 sm:items-center" onClick={onClose}>
      <div
        role="dialog" aria-modal="true" aria-labelledby="cookie-settings-title"
        className="card w-full max-w-lg max-h-[90vh] overflow-y-auto border border-border p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-1">
          <h2 id="cookie-settings-title" className="text-base font-semibold">Configurar cookies</h2>
          <button ref={firstRef} onClick={onClose} className="text-muted hover:text-foreground" aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>
        <p className="text-xs text-muted mb-4">
          Elegí qué cookies permitís. Podés cambiar esta elección cuando quieras desde &quot;Configurar cookies&quot; en el pie de la página.
        </p>

        <ul className="space-y-3">
          <li className="rounded-xl border border-border p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold">Esenciales</p>
              <span className="text-xs font-medium text-muted">Siempre activas</span>
            </div>
            <p className="mt-1 text-xs text-muted leading-relaxed">
              Mantienen tu sesión iniciada, el carrito y la seguridad del sitio. Sin ellas la tienda no funciona.
            </p>
          </li>

          {CATEGORIES.map(({ key, title, detail }) => (
            <li key={key} className="rounded-xl border border-border p-4">
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <span className="text-sm font-semibold">{title}</span>
                <input
                  type="checkbox" role="switch"
                  checked={choices[key]}
                  onChange={(e) => setChoices((c) => ({ ...c, [key]: e.target.checked }))}
                  className="h-5 w-5 accent-brand-600"
                />
              </label>
              <p className="mt-1 text-xs text-muted leading-relaxed">{detail}</p>
            </li>
          ))}
        </ul>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <button onClick={() => onSave(choices)} className="btn-primary flex-1 py-2.5 text-xs">Guardar mi selección</button>
          <button onClick={onAcceptAll} className="btn-primary flex-1 py-2.5 text-xs">Aceptar todo</button>
          <button onClick={onRejectAll} className="btn-primary flex-1 py-2.5 text-xs">Rechazar todo</button>
        </div>
        <p className="mt-3 text-center text-[11px] text-muted">
          <Link href="/politicas#cookies" className="hover:underline" onClick={onClose}>Más información en la política de cookies</Link>
        </p>
      </div>
    </div>
  );
}
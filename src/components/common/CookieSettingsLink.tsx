'use client';
import { useCookieConsentStore } from '@/hooks/useCookieConsent';

/**
 * Enlace "Configurar cookies" del pie de página: reabre el panel para cambiar
 * o retirar el consentimiento (retirarlo tiene que ser tan fácil como darlo).
 * Se renderiza como <li> para usarlo dentro de la lista de enlaces del pie.
 */
export function CookieSettingsLink() {
  const openSettings = useCookieConsentStore((s) => s.openSettings);
  return (
    <li>
      <button
        type="button"
        onClick={openSettings}
        className="group inline-flex items-center gap-1.5 text-white/60 transition-colors hover:text-accent-300"
      >
        <span className="h-1 w-1 rounded-full bg-accent-500/0 transition-colors group-hover:bg-accent-500" />
        Configurar cookies
      </button>
    </li>
  );
}
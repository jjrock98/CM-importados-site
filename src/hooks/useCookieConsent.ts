import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { purgeCookies, type ConsentCategory } from '@/lib/cookiePurge';

/**
 * Consentimiento de cookies por categoría, persistido en localStorage.
 *
 *  · essential → siempre activas (sesión, carrito, seguridad). No se pueden apagar.
 *  · analytics → Google Analytics y Microsoft Clarity.
 *  · marketing → Píxel de Meta y Reseñas de Clientes de Google.
 *  · chat      → chat de Tawk.to (instala un identificador de visitante).
 *
 * Reglas que cumple:
 *  · Nada de lo opcional se carga hasta que el visitante elige.
 *  · Se puede cambiar o retirar en cualquier momento (enlace "Configurar
 *    cookies" en el pie). Al retirar, se borran las cookies de esa categoría
 *    y se recarga la página para que el script deje de ejecutarse.
 *  · La elección vence a los 12 meses, o antes si cambia CONSENT_VERSION
 *    (hay que subirla al sumar un proveedor nuevo): ahí se vuelve a preguntar.
 *  · Se lee localStorage recién después de hidratar (flag `ready`): así el
 *    banner no parpadea ni hay diferencias entre servidor y navegador.
 */
export const CONSENT_VERSION = 3;
export const CONSENT_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

export type ConsentChoices = Record<ConsentCategory, boolean>;

const ALL_OFF: ConsentChoices = { analytics: false, marketing: false, chat: false };
const ALL_ON:  ConsentChoices = { analytics: true,  marketing: true,  chat: true  };
const CATEGORIES: ConsentCategory[] = ['analytics', 'marketing', 'chat'];

interface CookieConsentStore extends ConsentChoices {
  /** Ya se leyó la elección guardada (antes de eso no se muestra ni se carga nada). */
  ready: boolean;
  /** El visitante ya eligió (aceptar, rechazar o guardar su selección). */
  decided: boolean;
  decidedAt: number | null;
  version: number;
  /** Panel "Configurar cookies" abierto. No se persiste. */
  settingsOpen: boolean;

  hydrate: () => Promise<void>;
  acceptAll: () => void;
  rejectAll: () => void;
  save: (choices: ConsentChoices) => void;
  openSettings: () => void;
  closeSettings: () => void;
}

export function isConsentExpired(
  s: { decided: boolean; decidedAt: number | null; version: number },
  now = Date.now(),
): boolean {
  if (!s.decided) return false;
  return s.version !== CONSENT_VERSION || !s.decidedAt || now - s.decidedAt > CONSENT_MAX_AGE_MS;
}

export const useCookieConsentStore = create<CookieConsentStore>()(
  persist(
    (set, get) => {
      const apply = (next: ConsentChoices) => {
        const prev = get();
        const revoked = CATEGORIES.filter((c) => prev[c] && !next[c]);
        set({ ...next, decided: true, decidedAt: Date.now(), version: CONSENT_VERSION, settingsOpen: false });
        if (revoked.length > 0 && typeof window !== 'undefined') {
          purgeCookies(revoked);
          // Los scripts ya cargados siguen vivos hasta que se recarga la página.
          window.location.reload();
        }
      };

      return {
        ...ALL_OFF,
        ready: false,
        decided: false,
        decidedAt: null,
        version: CONSENT_VERSION,
        settingsOpen: false,

        hydrate: async () => {
          await useCookieConsentStore.persist.rehydrate();
          const s = get();
          if (isConsentExpired(s)) {
            set({ ...ALL_OFF, decided: false, decidedAt: null, version: CONSENT_VERSION });
          }
          // Claves de versiones anteriores del banner: ya no se usan.
          try {
            localStorage.removeItem('cookie-consent');
            localStorage.removeItem('cookie-consent-v2');
          } catch { /* ignorar */ }
          set({ ready: true });
        },

        acceptAll:  () => apply(ALL_ON),
        rejectAll:  () => apply(ALL_OFF),
        save:       (choices) => apply({ analytics: !!choices.analytics, marketing: !!choices.marketing, chat: !!choices.chat }),
        openSettings:  () => set({ settingsOpen: true }),
        closeSettings: () => set({ settingsOpen: false }),
      };
    },
    {
      name: 'cookie-consent-v3',
      skipHydration: true, // se hidrata a mano en hydrate() (ver CookieConsent.tsx)
      partialize: (s) => ({
        analytics: s.analytics, marketing: s.marketing, chat: s.chat,
        decided: s.decided, decidedAt: s.decidedAt, version: s.version,
      }),
    },
  ),
);
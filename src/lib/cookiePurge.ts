/**
 * Borrado de cookies de terceros cuando el visitante retira su consentimiento.
 *
 * Un script ya cargado no se puede "descargar", pero sus cookies sí se pueden
 * borrar, y al recargar la página el script deja de cargarse (los componentes
 * solo lo montan con consentimiento). Solo se pueden borrar las cookies del
 * propio dominio (las de facebook.com, google.com, etc. las maneja cada
 * proveedor y se limpian desde el navegador).
 */
export type ConsentCategory = 'analytics' | 'marketing' | 'chat';

const COOKIE_PATTERNS: Record<ConsentCategory, RegExp[]> = {
  // Google Analytics 4 y Microsoft Clarity
  analytics: [/^_ga($|_)/, /^_gid$/, /^_gat/, /^_gcl_/, /^_clck$/, /^_clsk$/, /^CLID$/, /^MUID$/, /^ANONCHK$/, /^SM$/, /^MR$/],
  // Píxel de Meta y Reseñas de Clientes de Google
  marketing: [/^_fbp$/, /^_fbc$/, /^__gads$/, /^__gpi$/],
  // Tawk.to (chat)
  chat: [/^__tawk/i, /^tawk/i, /^TawkConnectionTime$/i],
};

// Claves de localStorage/sessionStorage que dejan estos proveedores.
const STORAGE_PATTERNS: Record<ConsentCategory, RegExp[]> = {
  analytics: [/^_clck/, /^_clsk/, /^clarity/i],
  marketing: [],
  chat: [/^tawk/i, /^__tawk/i],
};

/** Dominios candidatos: host, .host y cada dominio padre (a.b.com → b.com). */
function candidateDomains(hostname: string): string[] {
  const parts = hostname.split('.');
  const out = new Set<string>([hostname, `.${hostname}`]);
  for (let i = 1; i < parts.length - 1; i++) {
    const d = parts.slice(i).join('.');
    out.add(d);
    out.add(`.${d}`);
  }
  return [...out];
}

function expire(name: string) {
  const base = `${encodeURIComponent(name)}=; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  document.cookie = base;
  for (const domain of candidateDomains(window.location.hostname)) {
    document.cookie = `${base}; domain=${domain}`;
  }
}

export function purgeCookies(categories: ConsentCategory[]): void {
  if (typeof document === 'undefined') return;

  const names = document.cookie
    .split(';')
    .map((c) => decodeURIComponent(c.split('=')[0].trim()))
    .filter(Boolean);

  for (const cat of categories) {
    for (const name of names) {
      if (COOKIE_PATTERNS[cat].some((re) => re.test(name))) expire(name);
    }
    for (const store of [window.localStorage, window.sessionStorage]) {
      try {
        for (const key of Object.keys(store)) {
          if (STORAGE_PATTERNS[cat].some((re) => re.test(key))) store.removeItem(key);
        }
      } catch { /* storage bloqueado: no pasa nada */ }
    }
  }
}
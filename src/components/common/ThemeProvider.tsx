'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { THEME_STORAGE_KEY } from '@/lib/themeInit';

/**
 * Tema claro/oscuro sin librerías ni scripts inline sin control.
 *
 * Reemplaza a `next-themes`, cuyo script de arranque no llevaba nonce y la CSP
 * estricta lo bloqueaba (aparecía en los reportes como script-src-elem | inline).
 * El script de arranque ahora es fijo y está en src/lib/themeInit.js; acá solo
 * se lee el tema que dejó puesto y se expone la misma interfaz de siempre:
 * useTheme() → { theme, setTheme }. `theme` es undefined hasta que el cliente
 * hidrata (igual que con next-themes), así que el Navbar no cambia.
 */
export type Theme = 'light' | 'dark';

interface ThemeContextValue {
  theme: Theme | undefined;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({ theme: undefined, setTheme: () => {} });

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.remove('light', 'dark');
  root.classList.add(theme);
  root.style.colorScheme = theme;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme | undefined>(undefined);

  useEffect(() => {
    // El script de arranque ya puso la clase correcta antes de pintar.
    setThemeState(document.documentElement.classList.contains('dark') ? 'dark' : 'light');

    // Si se cambia el tema en otra pestaña, esta se actualiza sola.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== THEME_STORAGE_KEY) return;
      const next: Theme = e.newValue === 'dark' ? 'dark' : 'light';
      applyTheme(next);
      setThemeState(next);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setTheme = useCallback((next: Theme) => {
    applyTheme(next);
    setThemeState(next);
    try { localStorage.setItem(THEME_STORAGE_KEY, next); } catch { /* modo privado: no se guarda */ }
  }, []);

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
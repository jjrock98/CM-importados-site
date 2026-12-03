import type { CookieOptions } from '@supabase/ssr';

/**
 * Endurece las cookies de sesión de Supabase (sb-*-auth-token).
 *
 * Por defecto la librería no marca la cookie como Secure: en producción
 * (HTTPS) conviene que el navegador nunca la mande por una conexión sin
 * cifrar. HttpOnly no se puede activar en estas cookies: el cliente de
 * Supabase en el navegador las necesita leer para refrescar la sesión (por eso
 * la sesión se protege además con CSP, rotación de tokens y 2FA del admin).
 * Las cookies de actividad (user_last_activity / admin_last_activity) sí son
 * HttpOnly, Secure y SameSite=Lax (ver proxy.ts).
 */
export function hardenCookieOptions(options?: CookieOptions): CookieOptions {
  return {
    ...options,
    path:     options?.path ?? '/',
    sameSite: options?.sameSite ?? 'lax',
    secure:   process.env.NODE_ENV === 'production' ? true : options?.secure,
  };
}
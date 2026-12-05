-- ════════════════════════════════════════════════════════════════════
--  is_admin(): exigir el segundo factor (2FA) también en la base
--
--  PROBLEMA
--  Tu API (/api/admin/*) y el proxy (/admin) exigen 2FA, pero is_admin() solo
--  miraba profiles.rol = 'admin'. Alguien con la contraseña de un admin podía
--  entrar con una sesión de solo contraseña (aal1) y llamar DIRECTO a Supabase
--  con la anon key (pedidos, perfiles, mensajes, imágenes de productos…),
--  salteándose la verificación en dos pasos.
--
--  QUÉ HACE
--  is_admin() devuelve true solo si:
--    1) el usuario tiene rol 'admin', Y
--    2) la sesión pasó el segundo factor (JWT con aal = 'aal2'), O el usuario
--       NO tiene ningún factor verificado (mismo criterio que verifyAdmin.ts:
--       "si tiene 2FA activado, la sesión tiene que estar en aal2").
--
--  QUÉ NO CAMBIA
--  - Un admin SIN 2FA activado sigue entrando como hasta ahora.
--  - El service role (la API del servidor) no usa is_admin(): sin cambios.
--  - Los permisos de ejecución de la función se conservan (CREATE OR REPLACE).
--
--  CÓMO USARLO (en este orden)
--  1) Antes: tené abierta una sesión de admin YA con 2FA verificado en otra
--     pestaña, por las dudas.
--  2) Corré ESTE archivo en el SQL Editor de Supabase.
--  3) Corré 2026-12-05_is_admin_exige_2fa_prueba.sql (no guarda nada).
--  4) Probá el panel (ver pasos en el mensaje de entrega).
--  5) Si algo falla: corré 2026-12-05_is_admin_exige_2fa_deshacer.sql.
--
--  Idempotente: se puede correr las veces que haga falta. No toca datos.
-- ════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND rol = 'admin'
    )
    AND (
      COALESCE(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      OR NOT EXISTS (
        SELECT 1 FROM auth.mfa_factors
        WHERE user_id = auth.uid() AND status = 'verified'
      )
    );
$$;
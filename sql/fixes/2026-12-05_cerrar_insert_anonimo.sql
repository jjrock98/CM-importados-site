-- ════════════════════════════════════════════════════════════════════
--  contact_messages / stock_notifications: cerrar el INSERT anónimo
--
--  Los formularios pasan por /api/contact y /api/stock-notify, que tienen
--  Turnstile y/o límite de intentos y escriben con el service role (ignora
--  RLS). Pero estas dos policies dejaban que CUALQUIERA con la anon key
--  (que está en el navegador) insertara filas directo en PostgREST, sin
--  captcha, sin límite y sin tope de largo.
--
--  Quitándolas, el único camino de escritura pública queda en esas dos
--  rutas. No cambia nada para el panel de admin: sigue leyendo y editando
--  con sus propias policies (contact_messages_admin / contact_messages_update).
--
--  Idempotente y sin tocar datos: se puede correr las veces que haga falta
--  en el SQL Editor de Supabase.
-- ════════════════════════════════════════════════════════════════════

DROP POLICY IF EXISTS "contact_messages_insert" ON contact_messages;
DROP POLICY IF EXISTS "Anyone can subscribe to stock notifications" ON stock_notifications;

-- Verificación: no tiene que devolver ninguna fila con cmd = 'INSERT'
-- para anon / authenticated / public.
SELECT tablename, policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('contact_messages', 'stock_notifications')
ORDER BY tablename, policyname;

-- Para deshacerlo (no recomendado):
--   CREATE POLICY "contact_messages_insert" ON contact_messages FOR INSERT WITH CHECK (TRUE);
--   CREATE POLICY "Anyone can subscribe to stock notifications"
--     ON stock_notifications FOR INSERT TO anon, authenticated WITH CHECK (true);
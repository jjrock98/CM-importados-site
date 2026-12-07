-- ════════════════════════════════════════════════════════════════════
--  admin_audit_log: registro de cambios de configuración del admin
--
--  /api/admin/settings escribe una fila acá ANTES de guardar cualquier cambio
--  en los datos bancarios. Si la fila no se puede escribir, el cambio se
--  rechaza a propósito ("No se pudo registrar el cambio. No se guardó nada.").
--  Si esta tabla no existe en tu base, los datos de transferencia nunca se
--  van a poder guardar.
--
--  Es solo el paso 1 del parche "config_admin_lockdown" que está dentro de
--  sql/schema.sql (sección "PARCHE: sql/fixes/2026-12-02_config_admin_lockdown.sql").
--  NO incluye los pasos 2 a 4 de ese parche (en especial el paso 4, que vuelve
--  a poner el nombre de la tienda en "L&L importados").
--
--  Sin políticas: solo el service role (la API del servidor) puede leerla y
--  escribirla; anon y authenticated no.
--
--  Idempotente: si la tabla ya existe no cambia nada. No toca datos.
-- ════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  admin_id    UUID,
  admin_email TEXT,
  ip          TEXT,
  tabla       TEXT NOT NULL,
  accion      TEXT NOT NULL,
  cambios     JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_log_created ON admin_audit_log (created_at DESC);
ALTER TABLE admin_audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON admin_audit_log FROM anon, authenticated;

-- Verificación: tiene que devolver una fila con la tabla y rls_activo = true.
SELECT tablename, rowsecurity AS rls_activo
FROM pg_tables
WHERE schemaname = 'public' AND tablename = 'admin_audit_log';
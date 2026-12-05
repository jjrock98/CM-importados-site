-- ══════════════════════════════════════════════════════════════════════
-- Cuenta corriente: control de cupo ATÓMICO al crear un pedido
-- ══════════════════════════════════════════════════════════════════════
-- Problema: /api/orders leía el saldo, comparaba contra el límite y recién
-- después sumaba el cargo. Dos pedidos simultáneos del mismo cliente leían el
-- mismo saldo, los dos pasaban el control y la deuda terminaba por encima del
-- límite. Además, si el RPC fallaba, el código hacía un update directo sin
-- ningún control de cupo.
--
-- Solución: esta función bloquea la fila del cliente (FOR UPDATE), valida
-- activo + límite + cupo y suma el cargo con su movimiento en UNA transacción.
-- Los pedidos concurrentes del mismo cliente quedan en fila: el segundo ve el
-- saldo ya actualizado por el primero.
--
-- NO reemplaza a sumar_saldo_cuenta_corriente: esa se sigue usando para revertir
-- cargos (cancelar un pedido, monto negativo) desde /api/admin/orders.
--
-- ⚠️ Correr ANTES de desplegar el código nuevo de /api/orders (si no, los
-- pedidos por cuenta corriente fallan y se cancelan solos).
-- Idempotente: seguro de correr las veces que haga falta.
-- ══════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION cargar_cuenta_corriente_con_cupo(
  p_profile_id UUID,
  p_monto      NUMERIC,
  p_order_id   UUID DEFAULT NULL,
  p_concepto   TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_cliente     clientes_mayoristas%ROWTYPE;
  v_nuevo_saldo NUMERIC;
BEGIN
  IF p_monto IS NULL OR p_monto <= 0 THEN
    RETURN jsonb_build_object('success', false, 'code', 'MONTO_INVALIDO',
                              'error', 'El monto del cargo debe ser mayor a cero');
  END IF;

  -- Bloquea la fila: cualquier otro cargo del mismo cliente espera acá.
  SELECT * INTO v_cliente
    FROM clientes_mayoristas
   WHERE profile_id = p_profile_id
   FOR UPDATE;

  IF NOT FOUND OR NOT v_cliente.activo OR v_cliente.limite_cuenta_corriente <= 0 THEN
    RETURN jsonb_build_object('success', false, 'code', 'SIN_CUENTA_CORRIENTE',
                              'error', 'No tenés cuenta corriente habilitada');
  END IF;

  IF v_cliente.saldo_cuenta_corriente + p_monto > v_cliente.limite_cuenta_corriente THEN
    RETURN jsonb_build_object(
      'success',    false,
      'code',       'CUPO_INSUFICIENTE',
      'error',      'Cupo de cuenta corriente insuficiente',
      'disponible', GREATEST(0, v_cliente.limite_cuenta_corriente - v_cliente.saldo_cuenta_corriente)
    );
  END IF;

  UPDATE clientes_mayoristas
     SET saldo_cuenta_corriente = saldo_cuenta_corriente + p_monto,
         updated_at = NOW()
   WHERE id = v_cliente.id
  RETURNING saldo_cuenta_corriente INTO v_nuevo_saldo;

  INSERT INTO movimientos_cuenta_corriente
    (profile_id, tipo, monto, saldo_resultante, concepto, order_id)
  VALUES
    (p_profile_id, 'cargo', p_monto, v_nuevo_saldo,
     COALESCE(p_concepto, 'Compra por cuenta corriente'), p_order_id);

  RETURN jsonb_build_object('success', true, 'saldo', v_nuevo_saldo);
END;
$$;

-- Solo el backend (service_role) puede ejecutarla: igual que el resto de las
-- funciones internas (ver 2026-10-16_hardening.sql, punto 5).
REVOKE EXECUTE ON FUNCTION cargar_cuenta_corriente_con_cupo(UUID, NUMERIC, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION cargar_cuenta_corriente_con_cupo(UUID, NUMERIC, UUID, TEXT)
  TO service_role;

-- Verificación (debería listar solo service_role / postgres):
-- SELECT grantee, privilege_type
--   FROM information_schema.routine_privileges
--  WHERE routine_name = 'cargar_cuenta_corriente_con_cupo';
/*
  auditoria_acciones es de solo inserción: el historial de cambios de un límite
  (HU-17, CP-048) no se puede corregir ni borrar después.

  El trigger ya existía en las bases en uso, pero no estaba en ninguna
  migración del repo: una base nueva (la del CI) nacía sin él. Se deja aquí,
  idempotente, para que toda base lo tenga.
*/
CREATE OR REPLACE FUNCTION fn_proteger_auditoria()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'La tabla auditoria_acciones es inmutable. No se permiten UPDATE ni DELETE.';
END;
$$;

DROP TRIGGER IF EXISTS trg_proteger_auditoria ON auditoria_acciones;

CREATE TRIGGER trg_proteger_auditoria
BEFORE UPDATE OR DELETE ON auditoria_acciones
FOR EACH ROW EXECUTE FUNCTION fn_proteger_auditoria();

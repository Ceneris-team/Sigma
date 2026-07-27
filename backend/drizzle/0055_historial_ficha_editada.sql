-- El revisor (gabinete/líder) puede corregir una ficha antes de aprobarla; esa
-- edición queda registrada en historial_ficha con accion = 'editada' para dejar
-- trazabilidad de quién modificó los datos del monitorista.
ALTER TABLE historial_ficha DROP CONSTRAINT IF EXISTS historial_ficha_accion_check;
--> statement-breakpoint
ALTER TABLE historial_ficha ADD CONSTRAINT historial_ficha_accion_check
  CHECK (accion IN ('aprobada', 'observada', 'anulada', 'enviada', 'editada'));

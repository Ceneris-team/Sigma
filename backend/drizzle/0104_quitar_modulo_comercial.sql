/*
  Se retira del catálogo el módulo `comercial` (pipeline de oportunidades y
  alcance de servicio), que la plataforma ya no ofrece.

  - Se borra de `modulos`; sus filas en programa_modulos,
    programa_rol_modulos y modulo_dependencias caen por ON DELETE CASCADE.
  - NO se tocan las tablas de datos (oportunidades, alcances): el historial
    queda intacto y el retiro es reversible con el .down.sql.

  Idempotente.
*/

DELETE FROM modulos WHERE clave = 'comercial';
--> statement-breakpoint

DO $$
DECLARE
  restantes integer;
BEGIN
  SELECT COUNT(*) INTO restantes
    FROM (
      SELECT clave FROM modulos WHERE clave = 'comercial'
      UNION ALL
      SELECT modulo_clave FROM programa_modulos WHERE modulo_clave = 'comercial'
    ) x;
  IF restantes > 0 THEN
    RAISE EXCEPTION 'Quedaron % fila(s) del modulo comercial.', restantes;
  END IF;
  RAISE NOTICE 'Modulo comercial retirado.';
END $$;

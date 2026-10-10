/*
  Se retiran del catálogo tres módulos que la plataforma ya no ofrece:
  `emergencias`, `horas_extra` y `ausencias` (solicitudes de ausencia).

  - Se borran de `modulos`; sus filas en programa_modulos,
    programa_rol_modulos y modulo_dependencias caen por ON DELETE CASCADE.
  - NO se tocan las tablas de datos (ausencias, horas extra, etc.): el
    historial queda intacto y el retiro es reversible con el .down.sql.
  - Los módulos `personal` y `cronograma` siguen leyendo las ausencias ya
    registradas para sus calendarios.

  Idempotente.
*/

DELETE FROM modulos WHERE clave IN ('emergencias', 'horas_extra', 'ausencias');
--> statement-breakpoint

DO $$
DECLARE
  restantes integer;
BEGIN
  SELECT COUNT(*) INTO restantes
    FROM (
      SELECT clave FROM modulos WHERE clave IN ('emergencias', 'horas_extra', 'ausencias')
      UNION ALL
      SELECT modulo_clave FROM programa_modulos WHERE modulo_clave IN ('emergencias', 'horas_extra', 'ausencias')
    ) x;
  IF restantes > 0 THEN
    RAISE EXCEPTION 'Quedaron % fila(s) de los modulos retirados.', restantes;
  END IF;
  RAISE NOTICE 'Modulos emergencias, horas_extra y ausencias retirados.';
END $$;

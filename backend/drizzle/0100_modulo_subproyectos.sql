/*
  Fase 3b, tarea 4: `subproyectos` pasa a ser un módulo que el owner puede
  apagar. No todos los clientes trabajan con subproyectos.

  - Fila en `modulos`. `ruta_base` NULL: no es una pantalla de la app sino una
    sección del panel (/espacios/[codigo]/admin/subproyectos); 'subproyectos'
    es además un segmento reservado (0097), así que no podría ser su ruta.
  - Encendido en TODOS los programas existentes: hoy todos tienen la pestaña,
    y nada cambia hasta que el owner lo apague.
  - Dependencias: los módulos que crean o administran subproyectos no
    funcionan sin él.
      · cronograma      → es la gestión de subproyectos (fechas, personal…).
      · metas_monitoreo → metas de puntos POR subproyecto.
      · comercial       → convertir una cotización crea un subproyecto.
    `campo` NO depende: el flujo de plantilla Excel crea su propio proyecto
    interno y un programa sin subproyectos sigue llenando fichas.

  ADITIVA e idempotente.
*/

INSERT INTO modulos (clave, etiqueta, descripcion, icono, ruta_base, orden, es_core) VALUES
  ('subproyectos', 'Subproyectos', 'Alta y edición de los subproyectos del espacio, con su código.', 'folder_open', NULL, 15, FALSE)
ON CONFLICT (clave) DO NOTHING;
--> statement-breakpoint

INSERT INTO programa_modulos (programa_id, modulo_clave, activo)
SELECT p.id, 'subproyectos', TRUE
  FROM programas p
ON CONFLICT (programa_id, modulo_clave) DO NOTHING;
--> statement-breakpoint

INSERT INTO modulo_dependencias (modulo_clave, requiere_clave) VALUES
  ('cronograma',      'subproyectos'),
  ('metas_monitoreo', 'subproyectos'),
  ('comercial',       'subproyectos')
ON CONFLICT (modulo_clave, requiere_clave) DO NOTHING;
--> statement-breakpoint

DO $$
DECLARE
  sin_fila integer;
BEGIN
  SELECT COUNT(*) INTO sin_fila
    FROM programas p
   WHERE NOT EXISTS (SELECT 1 FROM programa_modulos pm
                      WHERE pm.programa_id = p.id AND pm.modulo_clave = 'subproyectos');
  IF sin_fila > 0 THEN
    RAISE EXCEPTION 'Quedaron % programa(s) sin fila de subproyectos.', sin_fila;
  END IF;
  RAISE NOTICE 'Modulo subproyectos listo.';
END $$;

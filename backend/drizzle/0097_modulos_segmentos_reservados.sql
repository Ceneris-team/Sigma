/*
  Fase 3, tarea 3: la app de cada espacio vive en /espacios/[codigo]/[ruta_base]
  y su panel en /espacios/[codigo]/admin. Un módulo con ruta_base 'admin' se
  comería el panel, que es justo desde donde se arreglaría. Las secciones del
  panel (configuracion, detalles…) también quedan reservadas: en esa posición
  son su URL de antes y el proxy las redirige a admin/.

  La lista es la de src/modules/configuracion-espacio/segmentos-reservados.ts
  (que tiene un test que la compara con esta y con la del frontend).

  - admin_monitoristas pasa de 'admin/monitoristas' a 'monitoristas': era el
    único módulo dentro del segmento reservado.
  - CHECK en modulos.ruta_base: ni el primer segmento puede ser reservado. Los
    módulos solo se dan de alta por migración, así que aquí es donde se valida
    "al crear o editar un módulo".

  Idempotente.
*/

UPDATE modulos SET ruta_base = 'monitoristas'
 WHERE clave = 'admin_monitoristas' AND ruta_base = 'admin/monitoristas';
--> statement-breakpoint

DO $$
DECLARE
  invasores text;
BEGIN
  SELECT string_agg(clave || ' (' || ruta_base || ')', ', ') INTO invasores
    FROM modulos
   WHERE lower(split_part(ruta_base, '/', 1)) IN
         ('admin', 'configuracion', 'detalles', 'monitoristas-lideres', 'notificaciones', 'subproyectos', 'usuarios');
  IF invasores IS NOT NULL THEN
    RAISE EXCEPTION 'Módulos con ruta_base en un segmento reservado: %', invasores;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'modulos_ruta_base_no_reservada') THEN
    ALTER TABLE modulos ADD CONSTRAINT modulos_ruta_base_no_reservada CHECK (
      ruta_base IS NULL OR lower(split_part(ruta_base, '/', 1)) NOT IN
        ('admin', 'configuracion', 'detalles', 'monitoristas-lideres', 'notificaciones', 'subproyectos', 'usuarios')
    );
  END IF;
END $$;
--> statement-breakpoint

COMMENT ON CONSTRAINT modulos_ruta_base_no_reservada ON modulos IS
  'Segmentos fijos de /espacios/[codigo] que no son de un módulo. Lista: src/modules/configuracion-espacio/segmentos-reservados.ts';

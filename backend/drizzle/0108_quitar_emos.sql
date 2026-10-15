/*
  Se retiran los EMOs de SIGMA: pertenecen a otra plataforma. SIGMA solo maneja
  personal / trabajadores; ni la ficha del trabajador ni la asignación a un
  proyecto dependen ya de un EMO.

  - Tablas: emos, emos_staging, emos_sync_log y alertas_emo (con su trigger
    trg_emo_unico_vigente, que cae con la tabla emos).
  - Funciones: fn_emo_unico_vigente() y fn_calcular_estado_emo().
  - Tipos: estado_emo, fuente_emo, estado_sync y estado_aptitud (solo los
    usaban esas tablas).
  - Permisos emos.ver y emos.sincronizar y sus asignaciones a roles.

  IRREVERSIBLE: borra los datos de esas tablas. Si hiciera falta conservarlos,
  respaldarlos antes de aplicar:
    pg_dump --data-only -t emos -t emos_staging -t emos_sync_log -t alertas_emo "$DATABASE_URL" > emos-respaldo.sql

  Idempotente.
*/

DELETE FROM roles_permisos
WHERE permiso_id IN (SELECT id FROM permisos WHERE modulo = 'emos');
--> statement-breakpoint

DELETE FROM permisos WHERE modulo = 'emos';
--> statement-breakpoint

DROP TABLE IF EXISTS emos;
--> statement-breakpoint

DROP TABLE IF EXISTS emos_staging;
--> statement-breakpoint

DROP TABLE IF EXISTS emos_sync_log;
--> statement-breakpoint

DROP TABLE IF EXISTS alertas_emo;
--> statement-breakpoint

DROP FUNCTION IF EXISTS fn_emo_unico_vigente();
--> statement-breakpoint

DROP FUNCTION IF EXISTS fn_calcular_estado_emo();
--> statement-breakpoint

DROP TYPE IF EXISTS estado_emo;
--> statement-breakpoint

DROP TYPE IF EXISTS fuente_emo;
--> statement-breakpoint

DROP TYPE IF EXISTS estado_sync;
--> statement-breakpoint

DROP TYPE IF EXISTS estado_aptitud;

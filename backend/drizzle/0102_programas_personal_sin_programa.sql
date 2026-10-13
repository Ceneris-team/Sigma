/*
  Fase 3b, tarea 7: el dueño de la planilla histórica de personal pasa a ser
  un dato.

  `personal.programa_origen_id` NULL no significa "compartido": es la planilla
  que entró por Excel antes de que existieran los programas, y pertenece a un
  programa concreto. El muro de personal lo resolvía buscando ese programa por
  su código, cableado en el servicio. Ahora lo marca una columna:

  - `programas.personal_sin_programa`: TRUE en el programa dueño de ese
    personal. A lo sumo uno (índice único parcial). Ningún programa nuevo lo
    hereda: nace en FALSE.

  Valor inicial: exactamente el programa que el código buscaba hasta hoy
  (código 'SM'; aquí es un dato de la migración, no código). Si no existe,
  ninguno: el comportamiento es el mismo que cuando el código no lo
  encontraba. No se toca ninguna fila de `personal`.

  ADITIVA e idempotente.
*/

ALTER TABLE programas
  ADD COLUMN IF NOT EXISTS personal_sin_programa boolean NOT NULL DEFAULT FALSE;
--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS programas_personal_sin_programa_unico
  ON programas (personal_sin_programa) WHERE personal_sin_programa = TRUE;
--> statement-breakpoint

COMMENT ON COLUMN programas.personal_sin_programa IS
  'Dueño del personal con programa_origen_id NULL (planilla historica anterior a los programas). A lo sumo uno.';
--> statement-breakpoint

UPDATE programas
   SET personal_sin_programa = TRUE
 WHERE codigo = 'SM'
   AND NOT EXISTS (SELECT 1 FROM programas WHERE personal_sin_programa = TRUE);
--> statement-breakpoint

DO $$
DECLARE
  dueno text;
BEGIN
  SELECT codigo INTO dueno FROM programas WHERE personal_sin_programa = TRUE;
  RAISE NOTICE 'Dueño del personal sin programa: %', COALESCE(dueno, '(ninguno)');
END $$;

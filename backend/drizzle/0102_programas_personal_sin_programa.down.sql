/*
  Revierte 0102. El código anterior vuelve a buscar el dueño de la planilla
  histórica por su código; no se pierde ningún dato de personal.
*/

DROP INDEX IF EXISTS programas_personal_sin_programa_unico;
--> statement-breakpoint

ALTER TABLE programas DROP COLUMN IF EXISTS personal_sin_programa;

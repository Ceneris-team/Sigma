/*
  Revierte 0093. Borra el preset y los datos visuales de los programas.

  PIERDE DATOS si alguien ya cambió desde la UI el icono, el color, la portada
  o el estado de un espacio, o si se creó un programa real cuyo preset solo
  vive aquí (un MINSUR no tiene plantilla_codigo de la que deducirlo).
  Exporta `SELECT codigo, preset_ficha, icono, color_rgb, imagen_url, estado
  FROM programas` antes de ejecutarlo.
*/

ALTER TABLE programas
  DROP COLUMN IF EXISTS preset_ficha,
  DROP COLUMN IF EXISTS icono,
  DROP COLUMN IF EXISTS color_rgb,
  DROP COLUMN IF EXISTS imagen_url,
  DROP COLUMN IF EXISTS estado;
--> statement-breakpoint

DROP TYPE IF EXISTS preset_ficha;
--> statement-breakpoint

DROP TYPE IF EXISTS estado_espacio;

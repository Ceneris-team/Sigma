/*
  Revierte 0099. Borra el contador y la plantilla de código.

  El CHECK viejo solo se repone si TODOS los códigos existentes lo cumplen: un
  programa que ya creó subproyectos con su propio prefijo los tendría fuera
  del patrón y el ALTER fallaría. En ese caso se avisa y se deja sin CHECK
  (los datos no se tocan). Exporta antes:
    SELECT codigo FROM proyectos WHERE codigo IS NOT NULL;
*/

DROP TABLE IF EXISTS contadores_codigo_proyecto;
--> statement-breakpoint

ALTER TABLE programas DROP CONSTRAINT IF EXISTS programas_formato_codigo_proyecto_check;
--> statement-breakpoint

ALTER TABLE programas DROP COLUMN IF EXISTS formato_codigo_proyecto;
--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM proyectos WHERE codigo IS NOT NULL AND codigo !~ '^SM-[0-9]{4}$') THEN
    RAISE WARNING 'Hay codigos de proyecto fuera de ^SM-[0-9]{4}$: el CHECK viejo no se repone.';
  ELSIF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proyectos_codigo_sm_format_check') THEN
    ALTER TABLE proyectos ADD CONSTRAINT proyectos_codigo_sm_format_check
      CHECK (codigo IS NULL OR codigo ~ '^SM-[0-9]{4}$');
  END IF;
END $$;

/*
  Revierte 0098: vuelve a poner `programas.preset_ficha` como enum y borra la
  tabla de presets.

  PIERDE DATOS si se creó un preset nuevo (fila distinta de 'sm' y 'cv') o un
  programa con él: el enum solo admite esos dos valores y los demás quedan en
  NULL. Exporta antes:
    SELECT g.codigo, p.clave FROM programas g LEFT JOIN presets_ficha p ON p.id = g.preset_ficha_id;
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'preset_ficha') THEN
    CREATE TYPE preset_ficha AS ENUM ('SM', 'CV');
  END IF;
END $$;
--> statement-breakpoint

/* El texto viejo se recalcula desde la FK por si un programa nuevo solo la tiene a ella. */
UPDATE programas g
   SET preset_ficha = upper(p.clave)
  FROM presets_ficha p
 WHERE p.id = g.preset_ficha_id
   AND upper(p.clave) IN ('SM', 'CV');
--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_name = 'programas' AND column_name = 'preset_ficha'
                AND data_type <> 'USER-DEFINED') THEN
    ALTER TABLE programas ALTER COLUMN preset_ficha TYPE preset_ficha
      USING (CASE WHEN preset_ficha IN ('SM', 'CV') THEN preset_ficha END)::preset_ficha;
  END IF;
END $$;
--> statement-breakpoint

ALTER TABLE programas DROP COLUMN IF EXISTS preset_ficha_id;
--> statement-breakpoint

DROP TABLE IF EXISTS presets_ficha;
--> statement-breakpoint

DROP TYPE IF EXISTS motor_export;

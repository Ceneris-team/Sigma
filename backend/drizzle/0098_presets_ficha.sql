/*
  Fase 3b, tarea 2: el preset de ficha deja de ser un enum de Postgres con
  nombres de cliente y pasa a ser una tabla.

  `programas.preset_ficha` (0093) era un enum ('SM', 'CV'): agregar un preset
  exigía ALTER TYPE y tocar código. Ahora:

  - `motor_export` SÍ es un enum, y legítimo: describe un motor técnico de
    exportación, no un cliente.
      · pdf_descriptor  → el PDF se dibuja por código.
      · excel_plantilla → se rellena una plantilla Excel (+ PDF derivado).
  - `presets_ficha`: una fila por preset. `clave` es un dato ('sm', 'cv', los
    que vengan), no un literal que el código compare.
      · firma_final: el programa con este preset tiene la firma final del
        aprobador sobre las cadenas aprobadas (tarea 5). Es capacidad del
        preset, no del nombre del rol.
      · programa_base_id: programa del que POST /programas copia los
        catálogos de referencia (agentes, tipos de equipo, opciones) al crear
        un programa con este preset. NULL = el programa nace sin catálogos.
  - `programas.preset_ficha_id`: FK a la tabla, rellenada desde el enum.

  La columna vieja NO se borra (se borra en la fase de limpieza, tras
  verificar en producción), pero deja de ser enum: pasa a varchar con los
  mismos valores y el tipo `preset_ficha` desaparece. Así ningún tipo de la BD
  lleva un nombre de cliente. Ningún dato se pierde: el USING copia el texto.

  ADITIVA salvo ese cambio de tipo, que conserva los valores. Idempotente:
  cada bloque comprueba su estado.
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_name = 'programas' AND column_name = 'preset_ficha') THEN
    RAISE EXCEPTION 'Falta programas.preset_ficha. Aplica antes 0093.';
  END IF;
  RAISE NOTICE 'Verificacion previa OK.';
END $$;
--> statement-breakpoint

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'motor_export') THEN
    CREATE TYPE motor_export AS ENUM ('pdf_descriptor', 'excel_plantilla');
  END IF;
END $$;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS presets_ficha (
  id               uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  clave            varchar(40)  NOT NULL UNIQUE,
  etiqueta         varchar(120) NOT NULL,
  motor_export     motor_export NOT NULL,
  firma_final      boolean      NOT NULL DEFAULT FALSE,
  programa_base_id uuid         REFERENCES programas(id) ON DELETE SET NULL,
  activo           boolean      NOT NULL DEFAULT TRUE,
  orden            smallint     NOT NULL DEFAULT 0,
  created_at       timestamptz  NOT NULL DEFAULT now()
);
--> statement-breakpoint

COMMENT ON TABLE presets_ficha IS
  'Familia de fichas y exportacion de un programa. Insertar una fila activa basta para ofrecerla en el panel.';
--> statement-breakpoint

COMMENT ON COLUMN presets_ficha.motor_export IS
  'pdf_descriptor: PDF dibujado por codigo. excel_plantilla: plantilla Excel + PDF derivado.';
--> statement-breakpoint

COMMENT ON COLUMN presets_ficha.firma_final IS
  'Los programas con este preset tienen firma final del aprobador sobre las cadenas aprobadas.';
--> statement-breakpoint

COMMENT ON COLUMN presets_ficha.programa_base_id IS
  'Programa del que se copian los catalogos de referencia al crear un programa con este preset.';
--> statement-breakpoint

/*
  Filas iniciales. El programa base de cada una es el programa NO demo que hoy
  usa ese valor del enum (el más antiguo, si hubiera varios).
*/
INSERT INTO presets_ficha (clave, etiqueta, motor_export, firma_final, programa_base_id, orden)
SELECT v.clave, v.etiqueta, v.motor::motor_export, v.firma_final,
       (SELECT g.id FROM programas g
         WHERE g.es_demo = FALSE AND lower(g.preset_ficha::text) = v.clave
         ORDER BY g.created_at LIMIT 1),
       v.orden
  FROM (VALUES
          ('sm', 'Fichas con PDF por descriptor', 'pdf_descriptor',  FALSE, 10),
          ('cv', 'Fichas con plantilla Excel',    'excel_plantilla', TRUE,  20)
       ) AS v(clave, etiqueta, motor, firma_final, orden)
ON CONFLICT (clave) DO NOTHING;
--> statement-breakpoint

ALTER TABLE programas
  ADD COLUMN IF NOT EXISTS preset_ficha_id uuid REFERENCES presets_ficha(id);
--> statement-breakpoint

UPDATE programas g
   SET preset_ficha_id = p.id
  FROM presets_ficha p
 WHERE g.preset_ficha_id IS NULL
   AND g.preset_ficha IS NOT NULL
   AND p.clave = lower(g.preset_ficha::text);
--> statement-breakpoint

COMMENT ON COLUMN programas.preset_ficha_id IS
  'Preset de ficha del programa (presets_ficha). Sustituye a preset_ficha.';
--> statement-breakpoint

/* La columna vieja deja de ser enum: mismo texto, sin tipo con nombre de cliente. */
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_name = 'programas' AND column_name = 'preset_ficha'
                AND data_type = 'USER-DEFINED') THEN
    ALTER TABLE programas ALTER COLUMN preset_ficha TYPE varchar(20) USING preset_ficha::text;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'preset_ficha') THEN
    DROP TYPE preset_ficha;
  END IF;
END $$;
--> statement-breakpoint

COMMENT ON COLUMN programas.preset_ficha IS
  'DEPRECADA (0098): usar preset_ficha_id. Se conserva hasta la fase de limpieza; el codigo ya no la lee.';
--> statement-breakpoint

DO $$
DECLARE
  sin_preset integer;
  detalle    text;
BEGIN
  SELECT COUNT(*), string_agg(codigo, ', ') INTO sin_preset, detalle
    FROM programas
   WHERE preset_ficha IS NOT NULL AND preset_ficha_id IS NULL;
  IF sin_preset > 0 THEN
    RAISE EXCEPTION 'Quedaron % programa(s) sin preset_ficha_id: %.', sin_preset, detalle;
  END IF;
  RAISE NOTICE 'Presets de ficha listos.';
END $$;

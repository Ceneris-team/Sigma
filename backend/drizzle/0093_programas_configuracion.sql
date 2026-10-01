/*
  Fase 2, tareas 6 y 7: preset de ficha y datos visuales del espacio en
  `programas`.

  - preset_ficha ('SM' | 'CV'): qué familia de fichas y de exportación usa el
    programa. Regla dura: SM exporta PDF; CV exporta Excel (+ PDF derivado del
    Excel). El backend la aplica en `formatoExportPermitido` y la Fase 5 la
    engancha a los endpoints de export.
  - icono, color_rgb, imagen_url y estado: vivían en el localStorage del
    navegador (`sigma:espacios:v2`), así que cada equipo veía una portada y un
    estado distintos. Pasan a la BD. Los valores del localStorage NO se
    importan (decisión del plan): SM y CV reciben los de su seed, y los demos
    los que les habría dado el mock.

  `preset_ficha` queda NULLABLE a propósito. Si fuera NOT NULL, entre aplicar
  esta migración y desplegar el código nuevo, el `crearDemo` viejo (que no lo
  manda) fallaría al crear un demo. El servicio trata NULL como error.

  `estado` no sustituye a `programas.activo`: `activo = false` lo saca del
  listado; `estado` es la etiqueta de la tarjeta (activo, completado, inactivo,
  en construcción).

  ADITIVA: dos tipos y cinco columnas nuevas. No borra ni cambia nada.
*/

DO $$
DECLARE
  sin_base integer;
  detalle  text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_name = 'programas' AND column_name = 'plantilla_codigo') THEN
    RAISE EXCEPTION 'Falta programas.plantilla_codigo. Aplica antes 0073.';
  END IF;

  SELECT COUNT(*), string_agg(codigo, ', ')
    INTO sin_base, detalle
    FROM programas
   WHERE COALESCE(plantilla_codigo, codigo) NOT IN ('SM', 'CV');

  IF sin_base > 0 THEN
    RAISE EXCEPTION
      'Hay % programa(s) sin plantilla SM/CV de la que deducir el preset: %. Decide su preset a mano antes de aplicar.',
      sin_base, detalle;
  END IF;

  RAISE NOTICE 'Verificacion previa OK: todos los programas tienen base SM o CV.';
END $$;
--> statement-breakpoint

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'preset_ficha') THEN
    CREATE TYPE preset_ficha AS ENUM ('SM', 'CV');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'estado_espacio') THEN
    CREATE TYPE estado_espacio AS ENUM ('activo', 'completado', 'inactivo', 'en_construccion');
  END IF;
END $$;
--> statement-breakpoint

ALTER TABLE programas
  ADD COLUMN IF NOT EXISTS preset_ficha preset_ficha,
  ADD COLUMN IF NOT EXISTS icono        varchar(40)    NOT NULL DEFAULT 'corporate_fare',
  ADD COLUMN IF NOT EXISTS color_rgb    varchar(20)    NOT NULL DEFAULT '0, 220, 229',
  ADD COLUMN IF NOT EXISTS imagen_url   varchar(500),
  ADD COLUMN IF NOT EXISTS estado       estado_espacio NOT NULL DEFAULT 'activo';
--> statement-breakpoint

COMMENT ON COLUMN programas.preset_ficha IS
  'Familia de fichas y exportacion. SM: PDF. CV: Excel + PDF derivado. La combinacion cruzada se rechaza con 422.';
--> statement-breakpoint

COMMENT ON COLUMN programas.color_rgb IS
  'Acento del espacio como "r, g, b", para usar en rgba(...).';
--> statement-breakpoint

COMMENT ON COLUMN programas.imagen_url IS
  'Portada de la tarjeta. /espacios/... es un archivo del frontend; /uploads/portadas/... lo sirve el backend.';
--> statement-breakpoint

UPDATE programas
   SET preset_ficha = COALESCE(plantilla_codigo, codigo)::preset_ficha
 WHERE preset_ficha IS NULL;
--> statement-breakpoint

UPDATE programas
   SET icono = 'location_city', color_rgb = '232, 179, 255', imagen_url = '/espacios/san-martin.jpg'
 WHERE codigo = 'SM' AND imagen_url IS NULL;
--> statement-breakpoint

UPDATE programas
   SET icono = 'park', color_rgb = '255, 225, 108', imagen_url = '/espacios/cerro-verde.jpg'
 WHERE codigo = 'CV' AND imagen_url IS NULL;
--> statement-breakpoint

/*
  Demos: el mock les daba el icono de su plantilla, un color de la paleta neón
  según su posición y el estado 'en_construccion'. Solo se tocan los que
  siguen con los valores por defecto, así que una segunda pasada no hace nada.
*/
WITH demos AS (
  SELECT id, plantilla_codigo,
         (ROW_NUMBER() OVER (ORDER BY created_at) + 1) % 4 AS i
    FROM programas
   WHERE es_demo = TRUE
)
UPDATE programas p
   SET icono     = CASE d.plantilla_codigo WHEN 'CV' THEN 'park' ELSE 'location_city' END,
       color_rgb = (ARRAY['0, 220, 229', '232, 179, 255', '255, 225, 108', '255, 180, 171'])[d.i + 1],
       estado    = 'en_construccion'
  FROM demos d
 WHERE p.id = d.id
   AND p.icono = 'corporate_fare'
   AND p.estado = 'activo';
--> statement-breakpoint

DO $$
DECLARE
  sin_preset integer;
BEGIN
  SELECT COUNT(*) INTO sin_preset FROM programas WHERE preset_ficha IS NULL;
  IF sin_preset > 0 THEN
    RAISE EXCEPTION 'Quedaron % programa(s) sin preset_ficha.', sin_preset;
  END IF;
  RAISE NOTICE 'Configuracion de programas lista.';
END $$;

-- "Análisis de datos" (Cerro Verde): lecturas de detectores de gases (Blackline)
-- importadas desde el Excel de exportación, agregadas hora a hora en SQL.
--
-- Cada fila lleva `programa_id` con el programa REAL del espacio (CV o el demo
-- que lo replica), resuelto con `codigoProgramaEfectivo('CV')`: un demo solo ve
-- lo que importó él mismo y CV solo lo suyo.
--
-- `fecha_local` guarda la hora tal como viene en el export (wall-clock de
-- `zona_horaria`, sin convertir a UTC): las horas del análisis son las horas
-- del reloj del detector, que es lo que el ingeniero quiere mirar.
CREATE TABLE IF NOT EXISTS gas_importaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programa_id uuid NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  nombre_archivo varchar(300) NOT NULL,
  filas_total integer NOT NULL DEFAULT 0,
  filas_importadas integer NOT NULL DEFAULT 0,
  filas_duplicadas integer NOT NULL DEFAULT 0,
  filas_omitidas integer NOT NULL DEFAULT 0,
  desde timestamp,
  hasta timestamp,
  creado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_gas_importaciones_programa ON gas_importaciones (programa_id, created_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS gas_lecturas (
  id bigserial PRIMARY KEY,
  programa_id uuid NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  importacion_id uuid NOT NULL REFERENCES gas_importaciones(id) ON DELETE CASCADE,
  gas varchar(20) NOT NULL,
  equipo varchar(60) NOT NULL,
  usuario varchar(200),
  organizacion varchar(200),
  grupo varchar(200),
  zona varchar(200),
  fecha_local timestamp NOT NULL,
  zona_horaria varchar(60),
  modo varchar(80),
  bomba varchar(20),
  valor numeric(12, 4) NOT NULL,
  unidad varchar(20) NOT NULL,
  longitud numeric(10, 5),
  latitud numeric(10, 5),
  -- sha1 de los campos que identifican la lectura: re-importar el mismo
  -- archivo no duplica filas.
  hash char(40) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS gas_lecturas_programa_hash_key ON gas_lecturas (programa_id, hash);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_gas_lecturas_serie ON gas_lecturas (programa_id, equipo, gas, fecha_local);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_gas_lecturas_importacion ON gas_lecturas (importacion_id);
--> statement-breakpoint
-- Límites por gas, editables desde la pantalla (no fijos en el código). Se
-- siembran con valores de referencia la primera vez que un gas aparece en una
-- importación; a partir de ahí manda lo que edite el ingeniero.
CREATE TABLE IF NOT EXISTS gas_umbrales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programa_id uuid NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  gas varchar(20) NOT NULL,
  unidad varchar(20) NOT NULL,
  limite_inferior numeric(12, 4),
  limite_superior numeric(12, 4),
  stel numeric(12, 4),
  twa numeric(12, 4),
  -- cambio (en unidades del gas) entre el promedio de una hora y el de la
  -- anterior a partir del cual la hora se marca como punto de inflexión.
  umbral_cambio numeric(12, 4) NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (programa_id, gas)
);

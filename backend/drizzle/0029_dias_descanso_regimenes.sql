-- HU-19: Días de descanso por régimen laboral

-- 1. Columna dias_descanso en proyectos (count sincronizado)
ALTER TABLE proyectos
  ADD COLUMN IF NOT EXISTS dias_descanso smallint DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'proyectos_dias_descanso_check'
  ) THEN
    ALTER TABLE proyectos
      ADD CONSTRAINT proyectos_dias_descanso_check
      CHECK (dias_descanso IS NULL OR dias_descanso >= 0);
  END IF;
END$$;

-- 2. Tabla de catálogo de regimenes laborales
CREATE TABLE IF NOT EXISTS regimenes_laborales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo varchar(20) NOT NULL,
  nombre varchar(100) NOT NULL,
  dias_trabajo smallint NOT NULL,
  dias_descanso smallint NOT NULL,
  descripcion text,
  activo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT regimenes_laborales_codigo_key UNIQUE (codigo),
  CONSTRAINT regimenes_laborales_codigo_check CHECK (codigo ~ '^[0-9]+x[0-9]+$' OR codigo = 'manual'),
  CONSTRAINT regimenes_laborales_dias_trabajo_check CHECK (dias_trabajo >= 0),
  CONSTRAINT regimenes_laborales_dias_descanso_check CHECK (dias_descanso >= 0)
);

CREATE INDEX IF NOT EXISTS idx_regimenes_laborales_activo
  ON regimenes_laborales (activo);

-- 3. Seed del catálogo de regimenes (idempotente)
INSERT INTO regimenes_laborales (codigo, nombre, dias_trabajo, dias_descanso, descripcion, activo) VALUES
  ('14x7',
   'Régimen 14x7',
   14, 7,
   'Trabajo 14 días consecutivos (turnos de 12 horas diarias), seguidos de 7 días completos de descanso. Uno de los más exigentes y comunes en minas de tajo abierto o subterráneas.',
   true),
  ('4x3',
   'Régimen 4x3',
   4, 3,
   'Jornadas diarias de 12 horas durante 4 días, con un descanso continuo de 3 días.',
   true),
  ('14x14',
   'Régimen 14x14',
   14, 14,
   '14 días seguidos de trabajo (generalmente 12 horas al día) y luego un descanso prolongado de 14 días. Ideal para minas muy alejadas; facilita la descompresión y el tiempo familiar.',
   true),
  ('7x7',
   'Régimen 7x7',
   7, 7,
   'Trabajo 7 días seguidos (turnos de 12 horas) y descanso exactamente la misma cantidad de días.',
   true),
  ('10x5',
   'Régimen 10x5',
   10, 5,
   '10 días consecutivos de trabajo y 5 días continuos de descanso.',
   true),
  ('21x7',
   'Régimen 21x7',
   21, 7,
   'Régimen clásico: 21 días de trabajo (turnos de 12 horas) y 7 días de descanso. Común en faenas de larga estadía.',
   true),
  ('21x14',
   'Régimen 21x14',
   21, 14,
   '21 días de trabajo continuo y 14 días de descanso prolongado. Usado en campamentos remotos.',
   true),
  ('28x14',
   'Régimen 28x14',
   28, 14,
   'Régimen extendido: 28 días de trabajo y 14 días de descanso. Común en operaciones en zonas aisladas.',
   true),
  ('11x9',
   'Régimen 11x9',
   11, 9,
   '11 días de trabajo y 9 días de descanso. Régimen intermedio usado en algunas faenas.',
   true),
  ('5x2',
   'Régimen 5x2',
   5, 2,
   '5 días de trabajo y 2 de descanso (fin de semana largo). Común en operaciones de superficie.',
   true),
  ('6x1',
   'Régimen 6x1',
   6, 1,
   '6 días de trabajo y 1 de descanso. Típico de faenas intensivas con solo 1 día libre semanal.',
   true),
  ('manual',
   'Manual / Sin régimen establecido',
   0, 0,
   'Días registrados manualmente sin un régimen recurrente. Para personal eventual o casos especiales.',
   true)
ON CONFLICT (codigo) DO UPDATE SET
  nombre = EXCLUDED.nombre,
  dias_trabajo = EXCLUDED.dias_trabajo,
  dias_descanso = EXCLUDED.dias_descanso,
  descripcion = EXCLUDED.descripcion,
  activo = EXCLUDED.activo,
  updated_at = now();

-- 4. Columna regimen_id en cronograma_dias (opcional, para asociar el día a un régimen)
ALTER TABLE cronograma_dias
  ADD COLUMN IF NOT EXISTS regimen_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'cronograma_dias_regimen_id_fkey'
  ) THEN
    ALTER TABLE cronograma_dias
      ADD CONSTRAINT cronograma_dias_regimen_id_fkey
      FOREIGN KEY (regimen_id) REFERENCES regimenes_laborales(id) ON DELETE SET NULL;
  END IF;
END$$;

CREATE INDEX IF NOT EXISTS idx_cronograma_dias_regimen
  ON cronograma_dias (regimen_id) WHERE regimen_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS gas_detectores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programa_id uuid NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  serie varchar(60) NOT NULL CHECK (btrim(serie) <> ''),
  marca varchar(100),
  modelo varchar(150),
  fecha_calibracion date,
  fecha_vencimiento date,
  ultimo_bump timestamp,
  ultima_calibracion_evento timestamp,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (fecha_vencimiento IS NULL OR fecha_calibracion IS NULL OR fecha_vencimiento >= fecha_calibracion)
);
CREATE UNIQUE INDEX IF NOT EXISTS gas_detectores_programa_serie_key
  ON gas_detectores(programa_id, lower(btrim(serie)));

-- Conserva la identidad y eventos ya importados sin inventar marca, modelo ni vigencia.
INSERT INTO gas_detectores(programa_id, serie, ultimo_bump, ultima_calibracion_evento)
SELECT programa_id, MIN(btrim(equipo)),
  MAX(fecha_local) FILTER (WHERE EXISTS (SELECT 1 FROM unnest(eventos) e
    WHERE translate(lower(btrim(e)), 'áéíóú', 'aeiou') IN ('gas bump','bump test','bump','calibration','calibracion','gas calibration','cal check'))),
  MAX(fecha_local) FILTER (WHERE EXISTS (SELECT 1 FROM unnest(eventos) e
    WHERE translate(lower(btrim(e)), 'áéíóú', 'aeiou') IN ('calibration','calibracion','gas calibration')))
FROM gas_lecturas WHERE btrim(equipo) <> ''
GROUP BY programa_id, lower(btrim(equipo))
ON CONFLICT (programa_id, (lower(btrim(serie)))) DO UPDATE SET
  ultimo_bump = GREATEST(gas_detectores.ultimo_bump, EXCLUDED.ultimo_bump),
  ultima_calibracion_evento = GREATEST(gas_detectores.ultima_calibracion_evento, EXCLUDED.ultima_calibracion_evento);

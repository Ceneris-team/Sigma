-- Limpieza: elimina fichas demo HU (no deben aparecer en Carga de data).
-- Excel de prueba: backend/fixtures/equipos-descarga/45678912-cristina-legon-sanchez/

DELETE FROM ficha_archivos_equipo
WHERE ficha_id IN (
  SELECT id FROM fichas_monitoreo WHERE notas_campo LIKE 'Ficha demo HU%'
);

DELETE FROM fichas_monitoreo
WHERE notas_campo LIKE 'Ficha demo HU%';

-- ── Personal ───────────────────────────────────────────────────────────────
INSERT INTO personal (dni, nombres, apellidos, cargo, disponibilidad, activo)
VALUES (
  '45678912',
  'CRISTINA JULIA',
  'LEGON SANCHEZ',
  'Técnico de monitoreo',
  'disponible',
  TRUE
)
ON CONFLICT (dni) DO UPDATE SET
  nombres = EXCLUDED.nombres,
  apellidos = EXCLUDED.apellidos,
  cargo = EXCLUDED.cargo,
  activo = TRUE;

-- ── Tipo y equipo dosímetro de prueba ────────────────────────────────────────
INSERT INTO tipos_equipo (nombre, descripcion, activo)
VALUES ('Dosímetro', 'Equipo para medición de exposición personal al ruido.', TRUE)
ON CONFLICT (nombre) DO NOTHING;

DROP TABLE IF EXISTS tmp_cristina_personal;
CREATE TEMP TABLE tmp_cristina_personal AS
SELECT id FROM personal WHERE dni = '45678912' LIMIT 1;

DROP TABLE IF EXISTS tmp_cristina_tipo;
CREATE TEMP TABLE tmp_cristina_tipo AS
SELECT id FROM tipos_equipo WHERE nombre = 'Dosímetro' LIMIT 1;

INSERT INTO equipos (
  tipo_equipo_id,
  numero_serie,
  nombre_modelo,
  marca,
  estado_calibracion,
  estado_operatividad,
  ubicacion,
  activo
)
SELECT
  t.id,
  'ESN05-01',
  'CR-162C',
  'Casella',
  'vigente',
  'operativo',
  'OFICINA',
  TRUE
FROM tmp_cristina_tipo t
WHERE NOT EXISTS (
  SELECT 1 FROM equipos e WHERE e.numero_serie = 'ESN05-01'
);

DROP TABLE IF EXISTS tmp_cristina_equipo;
CREATE TEMP TABLE tmp_cristina_equipo AS
SELECT id FROM equipos WHERE numero_serie = 'ESN05-01' LIMIT 1;

INSERT INTO certificados_calibracion (
  equipo_id,
  numero_certificado,
  laboratorio,
  fecha_emision,
  fecha_vencimiento,
  archivo_pdf_url,
  archivo_pdf_nombre,
  vigente
)
SELECT
  e.id,
  'CERT-ESN05-01-2026',
  'Laboratorio SIGMA Demo',
  CURRENT_DATE - INTERVAL '6 months',
  CURRENT_DATE + INTERVAL '18 months',
  '/uploads/demo/cert-esn05-01-2026.pdf',
  'cert-esn05-01-2026.pdf',
  TRUE
FROM tmp_cristina_equipo e
WHERE NOT EXISTS (
  SELECT 1 FROM certificados_calibracion c
  WHERE c.equipo_id = e.id AND c.vigente = TRUE
);

-- ── Agente y proyecto activo ─────────────────────────────────────────────────
INSERT INTO agentes_monitoreo (nombre, descripcion, meta_puntos_por_dia, activo)
VALUES ('Dosimetría', 'Ficha de campo — dosimetría', 5, TRUE)
ON CONFLICT (nombre) DO UPDATE SET activo = TRUE;

DROP TABLE IF EXISTS tmp_cristina_agente;
CREATE TEMP TABLE tmp_cristina_agente AS
SELECT id FROM agentes_monitoreo WHERE nombre = 'Dosimetría' LIMIT 1;

-- ── Resumen: fichas reales de Cristina (sin demo HU) ─────────────────────────
SELECT
  f.id AS ficha_id,
  f.fecha_campo,
  f.nombre_evaluado,
  f.dni_evaluado,
  f.punto_monitoreo,
  e.numero_serie,
  f.notas_campo
FROM fichas_monitoreo f
JOIN equipos e ON e.id = f.equipo_id
WHERE f.dni_evaluado = '45678912'
  AND (f.notas_campo IS NULL OR f.notas_campo NOT LIKE 'Ficha demo HU%')
ORDER BY f.fecha_campo DESC;

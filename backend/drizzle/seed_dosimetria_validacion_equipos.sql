-- Datos de prueba: validación dosímetro / calibrador en ficha Dosimetría
-- Ejecutar: npm run db:migrate -- seed_dosimetria_validacion_equipos.sql
-- (o pegar en cliente SQL)

-- Tipos
INSERT INTO tipos_equipo (nombre, descripcion, activo)
VALUES
  ('Dosimetro prueba', 'Dosímetro sin acento para tests legacy', TRUE),
  ('Calibrador acústico', 'Calibrador de referencia para dosimetría/sonometría', TRUE)
ON CONFLICT (nombre) DO NOTHING;

-- Dosímetro OK (vigente + asignado a SM-0009)
INSERT INTO equipos (tipo_equipo_id, numero_serie, nombre_modelo, marca, estado_calibracion, estado_operatividad, ubicacion, activo)
SELECT te.id, 'DOS-TEST-OK', 'CR-162C', 'Casella', 'vigente', 'operativo', 'CAMPO', TRUE
FROM tipos_equipo te WHERE te.nombre = 'Dosímetro'
ON CONFLICT (numero_serie) DO UPDATE SET
  estado_calibracion = 'vigente', marca = 'Casella', nombre_modelo = 'CR-162C', activo = TRUE;

-- Dosímetro calibración vencida
INSERT INTO equipos (tipo_equipo_id, numero_serie, nombre_modelo, marca, estado_calibracion, estado_operatividad, ubicacion, activo)
SELECT te.id, 'DOS-TEST-VENC', 'CR-110A', 'Casella', 'vencida', 'operativo', 'OFICINA', TRUE
FROM tipos_equipo te WHERE te.nombre = 'Dosímetro'
ON CONFLICT (numero_serie) DO UPDATE SET estado_calibracion = 'vencida', activo = TRUE;

-- Dosímetro sin certificado
INSERT INTO equipos (tipo_equipo_id, numero_serie, nombre_modelo, marca, estado_calibracion, estado_operatividad, ubicacion, activo)
SELECT te.id, 'DOS-TEST-SIN-CERT', 'doseBadge', '3M', 'sin_certificado', 'operativo', 'OFICINA', TRUE
FROM tipos_equipo te WHERE te.nombre = 'Dosímetro'
ON CONFLICT (numero_serie) DO UPDATE SET estado_calibracion = 'sin_certificado', activo = TRUE;

-- Calibrador OK
INSERT INTO equipos (tipo_equipo_id, numero_serie, nombre_modelo, marca, estado_calibracion, estado_operatividad, ubicacion, activo)
SELECT te.id, 'CAL-TEST-OK', 'CAL-200', 'CESVA', 'vigente', 'operativo', 'OFICINA', TRUE
FROM tipos_equipo te WHERE te.nombre = 'Calibrador acústico'
ON CONFLICT (numero_serie) DO UPDATE SET estado_calibracion = 'vigente', marca = 'CESVA', nombre_modelo = 'CAL-200', activo = TRUE;

-- Certificado vigente calibrador OK
INSERT INTO certificados_calibracion (equipo_id, numero_certificado, laboratorio, fecha_emision, fecha_vencimiento, archivo_pdf_url, archivo_pdf_nombre, vigente)
SELECT e.id, 'CERT-CAL-TEST-OK', 'Lab SIGMA Demo', CURRENT_DATE - INTERVAL '3 months', CURRENT_DATE + INTERVAL '21 months', '/uploads/demo/cert-cal-test.pdf', 'cert-cal-test.pdf', TRUE
FROM equipos e WHERE e.numero_serie = 'CAL-TEST-OK'
  AND NOT EXISTS (
    SELECT 1 FROM certificados_calibracion c WHERE c.equipo_id = e.id AND c.vigente = TRUE
  );

-- Asignar DOS-TEST-OK y CAL-TEST-OK al proyecto SM-0009 (Monitoreo San Proyecto)
INSERT INTO proyecto_equipos (proyecto_id, equipo_id, fecha_asignacion)
SELECT p.id, e.id, CURRENT_DATE
FROM proyectos p, equipos e
WHERE p.codigo = 'SM-0009' AND e.numero_serie = 'DOS-TEST-OK'
  AND NOT EXISTS (
    SELECT 1 FROM proyecto_equipos pe
    WHERE pe.proyecto_id = p.id AND pe.equipo_id = e.id AND pe.fecha_devolucion IS NULL
  );

INSERT INTO proyecto_equipos (proyecto_id, equipo_id, fecha_asignacion)
SELECT p.id, e.id, CURRENT_DATE
FROM proyectos p, equipos e
WHERE p.codigo = 'SM-0009' AND e.numero_serie = 'CAL-TEST-OK'
  AND NOT EXISTS (
    SELECT 1 FROM proyecto_equipos pe
    WHERE pe.proyecto_id = p.id AND pe.equipo_id = e.id AND pe.fecha_devolucion IS NULL
  );

-- DOS-TEST-VENC y DOS-TEST-SIN-CERT: en inventario pero SIN asignar a SM-0009 (probar "no asignado")
-- CRIST-LEGON-01 ya está asignado solo a SM-0009

SELECT e.numero_serie, te.nombre AS tipo, e.marca, e.nombre_modelo, e.estado_calibracion,
       p.codigo AS proyecto_asignado
FROM equipos e
JOIN tipos_equipo te ON te.id = e.tipo_equipo_id
LEFT JOIN proyecto_equipos pe ON pe.equipo_id = e.id AND pe.fecha_devolucion IS NULL
LEFT JOIN proyectos p ON p.id = pe.proyecto_id
WHERE e.numero_serie IN ('CRIST-LEGON-01','DOS-TEST-OK','DOS-TEST-VENC','DOS-TEST-SIN-CERT','CAL-TEST-OK','CA-2025-01','SON-2026-001','SN-2025')
ORDER BY e.numero_serie;

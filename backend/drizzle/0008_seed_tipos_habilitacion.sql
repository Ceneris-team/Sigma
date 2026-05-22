-- HU-08: catálogo de tipos de habilitación por sede minera (idempotente)
-- Anexo 4 solo en la primera sede activa (alfabética) para escenarios de prueba A/B.

--> statement-breakpoint
INSERT INTO tipos_habilitacion (sede_minera_id, nombre, descripcion, dias_validez, obligatorio, activo)
SELECT s.id, v.nombre, v.descripcion, v.dias_validez, v.obligatorio, TRUE
FROM sedes_mineras s
CROSS JOIN (
  VALUES
    ('SCTR', 'Seguro Complementario de Trabajo de Riesgo', 365::smallint, TRUE),
    ('Inducción SOMA', 'Inducción de seguridad y medio ambiente', 365::smallint, TRUE),
    ('Licencia de Conducir — Categoría A-IIb', 'Habilitación para operar vehículos en faena', 730::smallint, FALSE)
) AS v(nombre, descripcion, dias_validez, obligatorio)
WHERE s.activa = TRUE
ON CONFLICT (sede_minera_id, nombre) DO NOTHING;

--> statement-breakpoint
INSERT INTO tipos_habilitacion (sede_minera_id, nombre, descripcion, dias_validez, obligatorio, activo)
SELECT s.id,
       'Anexo 4 - Certificado de Aptitud',
       'Certificado médico ocupacional exigido por el cliente en garita',
       365::smallint,
       TRUE,
       TRUE
FROM sedes_mineras s
WHERE s.activa = TRUE
ON CONFLICT (sede_minera_id, nombre) DO NOTHING;

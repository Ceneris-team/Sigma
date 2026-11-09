-- SIG-413 · HU-23: datos sintéticos en MINSUR (sigma_qa_local). Prefijo QA-HU23.
\set ON_ERROR_STOP on
BEGIN;
WITH p AS (SELECT id FROM programas WHERE codigo='MINSUR'),
c AS (INSERT INTO clientes (razon_social, programa_id) SELECT 'QA-HU23 Cliente', id FROM p RETURNING id),
s AS (INSERT INTO sedes_mineras (nombre, programa_id) SELECT 'QA-HU23 Sede', id FROM p RETURNING id),
a AS (INSERT INTO agentes_monitoreo (nombre, clave, programa_id) SELECT 'QA-HU23 Agente', 'qa_hu23', id FROM p RETURNING id),
pa AS (INSERT INTO proyectos (nombre, programa_id, cliente_id, sede_minera_id, fecha_inicio, fecha_fin)
       SELECT 'QA-HU23 Proyecto A (auditoría)', p.id, c.id, s.id, '2020-01-01', '2026-12-31' FROM p, c, s RETURNING id),
pb AS (INSERT INTO proyectos (nombre, programa_id, cliente_id, sede_minera_id, fecha_inicio, fecha_fin)
       SELECT 'QA-HU23 Proyecto B', p.id, c.id, s.id, '2020-01-01', '2026-12-31' FROM p, c, s RETURNING id),
fa AS (INSERT INTO fichas_monitoreo (proyecto_id, agente_id, fecha_campo, hora_inicio, hora_fin, unidad, codigo_cadena, created_at)
       SELECT pa.id, a.id, '2020-01-10', '08:00', '09:00', 'ppm', 'QA-HU23-FICHA-A-VIEJA', '2020-01-10T12:00:00Z' FROM pa, a RETURNING id, proyecto_id),
fb AS (INSERT INTO fichas_monitoreo (proyecto_id, agente_id, fecha_campo, hora_inicio, hora_fin, unidad, codigo_cadena, created_at)
       SELECT pb.id, a.id, '2020-01-10', '08:00', '09:00', 'ppm', 'QA-HU23-FICHA-B-VIEJA', '2020-01-10T12:00:00Z' FROM pb, a RETURNING id, proyecto_id),
fr AS (INSERT INTO fichas_monitoreo (proyecto_id, agente_id, fecha_campo, hora_inicio, hora_fin, unidad, codigo_cadena)
       SELECT pb.id, a.id, CURRENT_DATE, '08:00', '09:00', 'ppm', 'QA-HU23-FICHA-B-RECIENTE' FROM pb, a RETURNING id),
oa AS (INSERT INTO ficha_fotos (proyecto_id, ficha_id, fecha_campo, foto_url, foto_nombre, created_at)
       SELECT proyecto_id, id, '2020-01-10', '/uploads/qa-hu23-no-existe-a.txt', 'QA-HU23-FOTO-A-VIEJA', '2020-01-10T12:00:00Z' FROM fa RETURNING id),
ob AS (INSERT INTO ficha_fotos (proyecto_id, ficha_id, fecha_campo, foto_url, foto_nombre, created_at)
       SELECT proyecto_id, id, '2020-01-10', '/uploads/qa-hu23-no-existe-b.txt', 'QA-HU23-FOTO-B-VIEJA', '2020-01-10T12:00:00Z' FROM fb RETURNING id)
SELECT (SELECT id FROM pa) proyecto_a, (SELECT id FROM pb) proyecto_b;
COMMIT;
SELECT tipo, fuente, nombre, fecha_base::date, eliminado_en FROM retencion_recursos ORDER BY nombre;

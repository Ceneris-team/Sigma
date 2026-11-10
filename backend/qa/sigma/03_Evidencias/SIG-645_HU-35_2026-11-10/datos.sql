-- SIG-645 · HU-35: datos sintéticos en MINSUR (entorno local). Repetible: borra y recrea solo lo marcado QA-SIG645.
BEGIN;
DELETE FROM exportacion_columnas_agente WHERE agente_id IN (SELECT id FROM agentes_monitoreo WHERE clave LIKE 'qa_sig645_%');
DELETE FROM fichas_monitoreo WHERE proyecto_id IN (SELECT id FROM proyectos WHERE nombre LIKE 'QA-SIG645%');
DELETE FROM proyectos WHERE nombre LIKE 'QA-SIG645%';
DELETE FROM sedes_mineras WHERE nombre LIKE 'QA-SIG645%';

INSERT INTO sedes_mineras (nombre, programa_id) VALUES
  ('QA-SIG645 Sede Norte', 'be693524-66db-4d6a-b003-4207339cd023'),
  ('QA-SIG645 Sede Sur',   'be693524-66db-4d6a-b003-4207339cd023');

INSERT INTO agentes_monitoreo (nombre, clave, programa_id)
SELECT v.nombre, v.clave, 'be693524-66db-4d6a-b003-4207339cd023' FROM (VALUES
  ('Dosimetría', 'qa_sig645_dosimetria'), ('Vibración Cuerpo Completo', 'qa_sig645_vcc')) v(nombre, clave)
WHERE NOT EXISTS (SELECT 1 FROM agentes_monitoreo a WHERE a.programa_id = 'be693524-66db-4d6a-b003-4207339cd023' AND a.nombre = v.nombre);

INSERT INTO proyectos (nombre, cliente_id, sede_minera_id, programa_id, fecha_inicio, fecha_fin)
SELECT 'QA-SIG645 Proyecto ' || s.etiqueta, p.cliente_id, sm.id, p.programa_id, '2026-10-01', '2026-12-31'
FROM (VALUES ('Norte', 'QA-SIG645 Sede Norte'), ('Sur', 'QA-SIG645 Sede Sur')) s(etiqueta, sede)
JOIN sedes_mineras sm ON sm.nombre = s.sede
CROSS JOIN (SELECT cliente_id, programa_id FROM proyectos WHERE nombre = 'QA-HU23 Proyecto B') p;

-- 8 fichas de Dosimetría y 2 de Vibración: combinan fecha, estado, sede y monitorista.
INSERT INTO fichas_monitoreo (proyecto_id, agente_id, fecha_campo, hora_inicio, hora_fin, unidad, estado, nombre_evaluado, puesto_evaluado, area_evaluado, dni_evaluado, datos_agente)
SELECT pr.id, ag.id, f.fecha::date, '08:00', '16:00', f.unidad, f.estado::estado_ficha, f.trabajador, 'Operador QA', 'Mina QA', f.dni,
       jsonb_build_object('responsableEvaluacion', f.monitorista)
FROM (VALUES
  ('Norte', 'Dosimetría', '2026-10-06', 'aprobada',  'QA Juan Quispe',     '70000001', 'Luis Pérez',  'dB(A)'),
  ('Norte', 'Dosimetría', '2026-10-20', 'aprobada',  'QA Carlos Ramos',    '70000002', 'Luis Pérez',  'dB(A)'),
  ('Norte', 'Dosimetría', '2026-11-03', 'observado', 'QA Miguel Sánchez',  '70000003', 'LUIS PEREZ',  'dB(A)'),
  ('Norte', 'Dosimetría', '2026-10-27', 'aprobada',  'QA Ana Torres',      '70000004', 'María Gómez', 'dB(A)'),
  ('Norte', 'Dosimetría', '2026-10-28', 'borrador',  'QA Elena Paredes',   '70000005', 'Luis Pérez',  'dB(A)'),
  ('Sur',   'Dosimetría', '2026-10-15', 'aprobada',  'QA Pedro Condori',   '70000006', 'Luis Pérez',  'dB(A)'),
  ('Sur',   'Dosimetría', '2026-10-22', 'observado', 'QA Rosa Huamán',     '70000007', 'María Gómez', 'dB(A)'),
  ('Sur',   'Dosimetría', '2026-11-05', 'aprobada',  'QA Jorge Mamani',    '70000008', 'Luis Pérez',  'dB(A)'),
  ('Norte', 'Vibración Cuerpo Completo', '2026-10-20', 'aprobada', 'QA Raúl Vega', '70000009', 'Luis Pérez', 'm/s2'),
  ('Sur',   'Vibración Cuerpo Completo', '2026-10-21', 'aprobada', 'QA Lucía Rojas', '70000010', 'María Gómez', 'm/s2')
) f(sede, agente, fecha, estado, trabajador, dni, monitorista, unidad)
JOIN proyectos pr ON pr.nombre = 'QA-SIG645 Proyecto ' || f.sede
JOIN agentes_monitoreo ag ON ag.nombre = f.agente AND ag.programa_id = 'be693524-66db-4d6a-b003-4207339cd023';
COMMIT;

SELECT a.nombre, s.nombre sede, f.fecha_campo, f.estado, f.nombre_evaluado, f.datos_agente->>'responsableEvaluacion' monitorista
FROM fichas_monitoreo f JOIN proyectos p ON p.id = f.proyecto_id JOIN sedes_mineras s ON s.id = p.sede_minera_id JOIN agentes_monitoreo a ON a.id = f.agente_id
WHERE p.nombre LIKE 'QA-SIG645%' ORDER BY a.nombre, f.fecha_campo;

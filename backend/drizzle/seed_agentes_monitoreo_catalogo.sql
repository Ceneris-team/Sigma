-- Catálogo oficial de agentes de higiene (agentes_monitoreo)
-- Ejecutar desde backend/: psql $DATABASE_URL -f drizzle/seed_agentes_monitoreo_catalogo.sql

INSERT INTO agentes_monitoreo (id, nombre, meta_puntos_por_dia, activo)
VALUES
  ('0c7ad889-7351-4b5a-9ae1-2909252900c6', 'Ergonomía - Carga Física', 3.00, TRUE),
  ('0ccf5fa3-2c4b-48ca-9745-7e1874972dd0', 'Vibración Mano-Brazo', 4.00, TRUE),
  ('14b7aab0-3507-4a18-ae53-99757189d3bf', 'Temperatura (WBGT)', 5.00, TRUE),
  ('1867ca86-d8f5-4807-930a-148b68305746', 'Campos Electromagnéticos', 4.00, TRUE),
  ('44837c30-dee5-4069-8c5b-ca040f56bec4', 'Agentes Biológicos', 3.00, TRUE),
  ('4a959c96-3acc-4761-875c-991a5eef88e3', 'Gases y Vapores', 4.00, TRUE),
  ('59b1e7fb-f5aa-49f9-8783-2a3c82420d5b', 'Iluminación', 6.00, TRUE),
  ('5a247dcc-e588-4736-b608-4586bd6426e8', 'Radiación Infrarroja', 4.00, TRUE),
  ('616dc18e-ea55-44a3-b8b1-8b4575c61d5d', 'Polvo Inhalable Total', 5.00, TRUE),
  ('6d266f93-0d43-477b-9088-e1dc6f605f97', 'Sílice', 5.00, TRUE),
  ('787bd1c5-df42-477a-a7b3-fd62f81db62a', 'Sonometría', 5.00, TRUE),
  ('7add373e-5ad1-4567-9f64-5c5ba926c632', 'Vibración Cuerpo Completo', 4.00, TRUE),
  ('8ce7f1cd-6cc2-470b-8bf5-b61a36840618', 'Radiación UV Natural', 5.00, TRUE),
  ('8d760e39-b2a3-4e6f-866d-6b8ccd4d267c', 'Radiación UV Artificial', 5.00, TRUE),
  ('97c0cc0d-51ee-498d-bab4-55dda9bebdeb', 'Estrés Térmico por Calor', 4.00, TRUE),
  ('9fd0fc94-4583-477a-b9d9-8f3f3c4158d1', 'Dosimetría', 5.00, TRUE),
  ('eb0fe41a-dc02-4cb4-83ab-1bd3f83daaa2', 'Humos Metálicos', 4.00, TRUE),
  ('f301a001-0001-4a5b-9c01-000000000001', 'Arsenio', 4.00, TRUE),
  ('f301a001-0002-4a5b-9c01-000000000002', 'Plomo', 4.00, TRUE),
  ('f301a001-0003-4a5b-9c01-000000000003', 'Neblina ácida', 4.00, TRUE),
  ('f301a001-0004-4a5b-9c01-000000000004', 'Gases VOC Blackline', 4.00, TRUE),
  ('f301a001-0005-4a5b-9c01-000000000005', 'Borradores ocupacionales', 4.00, TRUE),
  ('f301a001-0006-4a5b-9c01-000000000006', 'Partículas Respirables', 5.00, TRUE),
  ('f301a001-0007-4a5b-9c01-000000000007', 'Compuestos Mecánicos Volátiles', 4.00, TRUE),
  ('f301a001-0008-4a5b-9c01-000000000008', 'Partículas Inhalables', 5.00, TRUE)
ON CONFLICT (nombre) DO UPDATE SET
  meta_puntos_por_dia = EXCLUDED.meta_puntos_por_dia,
  activo = EXCLUDED.activo;

-- Ocultar del selector agentes fuera del catálogo (no borra fichas existentes)
UPDATE agentes_monitoreo
SET activo = FALSE
WHERE nombre NOT IN (
  'Ergonomía - Carga Física',
  'Vibración Mano-Brazo',
  'Temperatura (WBGT)',
  'Campos Electromagnéticos',
  'Agentes Biológicos',
  'Gases y Vapores',
  'Iluminación',
  'Radiación Infrarroja',
  'Polvo Inhalable Total',
  'Sílice',
  'Sonometría',
  'Vibración Cuerpo Completo',
  'Radiación UV Natural',
  'Radiación UV Artificial',
  'Estrés Térmico por Calor',
  'Dosimetría',
  'Humos Metálicos',
  'Arsenio',
  'Plomo',
  'Neblina ácida',
  'Gases VOC Blackline',
  'Borradores ocupacionales',
  'Partículas Respirables',
  'Compuestos Mecánicos Volátiles',
  'Partículas Inhalables'
);

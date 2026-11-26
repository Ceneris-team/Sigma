-- SS-33 (HT-16) · QA · datos ficticios para una base existente simulada.
-- San Martín: 8 sedes del catálogo + 1 sede propia; 4 proyectos vigentes y 1
-- cerrado, todos en la sede propia. Sirve para medir filas antes/después y
-- para ver si la 0025b mueve proyectos al repetirse.
DO $$
DECLARE
  sm uuid;
  propia uuid;
  cli uuid;
  i int;
BEGIN
  SELECT id INTO STRICT sm FROM programas WHERE nombre = 'San Martín';
  INSERT INTO sedes_mineras (nombre, activa, programa_id, tenant_id)
  SELECT n, TRUE, sm, sm
  FROM unnest(ARRAY['Atocongo','Pucara','Tarma','Tembladera','CRDC','Shougang','Sede Central','La Tapada']) n;
  INSERT INTO sedes_mineras (nombre, activa, programa_id, tenant_id)
  VALUES ('QA Sede propia SS-33', TRUE, sm, sm) RETURNING id INTO propia;
  INSERT INTO clientes (razon_social, programa_id, tenant_id)
  VALUES ('QA Cliente SS-33', sm, sm) RETURNING id INTO cli;
  FOR i IN 1..5 LOOP
    INSERT INTO proyectos (nombre, cliente_id, sede_minera_id, fecha_inicio, fecha_fin,
                           programa_id, tenant_id, estado)
    VALUES ('QA Proyecto SS-33 #' || i, cli, propia, DATE '2026-11-01', DATE '2026-12-31',
            sm, sm,
            (ARRAY['activo','en_planificacion','reprogramado','activo','cerrado'])[i]::estado_proyecto);
  END LOOP;
END$$;

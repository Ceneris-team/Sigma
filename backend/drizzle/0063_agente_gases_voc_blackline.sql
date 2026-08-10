-- Cerro Verde: agente real para la ficha de "Gases VOC Blackline".
--
-- Es el mismo analito que COV (compuestos orgánicos volátiles) pero con equipo
-- de lectura directa Blackline, y el cliente lo reporta por separado: lleva su
-- propia ficha de campo (/inicioCV/gases-voc-blackline) y su propio bloque en
-- Informes y en Firmas, donde el frontend ya lo busca por este nombre exacto
-- (ver InformesTabContent.tsx y FirmasTabContent.tsx). Sin esta fila, guardar
-- la ficha fallaba con "agente no encontrado" — mismo motivo que 0058.
--
-- `tipo_referencia = 'puesto'`: se evalúa por colaborador, igual que COV.
INSERT INTO agentes_monitoreo (nombre, tipo_referencia) VALUES
  ('Gases VOC Blackline', 'puesto')
ON CONFLICT (nombre) DO NOTHING;

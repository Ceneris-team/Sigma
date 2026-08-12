-- Cerro Verde: agente real para la ficha de "Gases SO2 y H2S".
--
-- Pedido por el monitorista de Ceneris (Jeysson): SO2 y H2S se miden juntos en
-- una sola cadena con equipo de lectura directa (detector portátil Blackline),
-- distinto de Gases VOC (compuestos orgánicos volátiles, muestreo con bomba y
-- cassette de carbón activado). Lleva su propia ficha de campo
-- (/inicioCV/gases-so2-h2s). Sin esta fila, guardar la ficha falla con
-- "agente no encontrado" — mismo motivo que 0058/0063.
--
-- `tipo_referencia = 'puesto'`: se evalúa por colaborador, igual que los demás
-- agentes de esta familia.
INSERT INTO agentes_monitoreo (nombre, tipo_referencia) VALUES
  ('Gases SO2 y H2S', 'puesto')
ON CONFLICT (nombre) DO NOTHING;

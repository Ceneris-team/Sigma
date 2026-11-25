-- Cerro Verde: agente real para la ficha de "Ácido Inorgánico Volátil".
--
-- Agente nuevo (no mapeado antes): mide gases ácidos volátiles (HCl, HBr,
-- HNO3) por muestreo activo con bomba y cassette de cuarzo, distinto de
-- Ácido Sulfúrico (Neblinas Ácidas) — cada uno lleva su propia ficha
-- (/inicioCV/acido-inorganico-volatil). Sin esta fila, guardar la ficha
-- falla con "agente no encontrado" — mismo motivo que 0058/0063/0066.
--
-- `tipo_referencia = 'puesto'`: se evalúa por colaborador, igual que el
-- resto de agentes de esta familia.
INSERT INTO agentes_monitoreo (nombre, tipo_referencia) VALUES
  ('Ácido Inorgánico Volátil', 'puesto')
ON CONFLICT (nombre) DO NOTHING;

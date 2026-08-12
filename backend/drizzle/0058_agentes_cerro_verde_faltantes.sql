-- Cerro Verde: agentes que ya tienen pantalla de ficha construida (polvo,
-- arsénico, plomo, neblina ácida, metales pesados) pero nunca tuvieron su fila
-- real en agentes_monitoreo — el frontend busca el agente por nombre exacto
-- (`agentes.find(a => a.nombre === '...')`) y, sin esta fila, guardar la ficha
-- fallaba con "agente no encontrado".
--
-- Los nombres son los oficiales confirmados por el cliente (taxonomía de
-- "Tipos de Monitoreo y sus Agentes Evaluados"). `tipo_referencia = 'puesto'`
-- porque, igual que Dosimetría/Vibración/Humos Metálicos, se evalúan por
-- colaborador (comparten el mismo patrón de formulario, ver
-- components/cerro-verde/BloqueEstadoEquipo.tsx).
--
-- Alcance: solo Cerro Verde. Los agentes ya compartidos con San Martín
-- (Dosimetría, Sonometría, Iluminación, Vibración, Humos Metálicos) no se
-- tocan aquí — decisión explícita del cliente.
INSERT INTO agentes_monitoreo (nombre, tipo_referencia) VALUES
  ('Polvo Respirable y Sílice', 'puesto'),
  ('Arsénico', 'puesto'),
  ('Plomo', 'puesto'),
  ('Ácido Sulfúrico (Neblinas Ácidas)', 'puesto'),
  ('Metales Pesados', 'puesto')
ON CONFLICT (nombre) DO NOTHING;

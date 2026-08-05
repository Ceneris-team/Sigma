-- Catálogo de "Clima" para el paso previo "Condiciones ambientales" (Cerro
-- Verde), que se muestra al pulsar "Continuar" desde el selector de agente
-- (ver CondicionesAmbientalesModal.tsx). Sin prefijo de agente: es el mismo
-- desplegable para cualquier agente que consuma ese paso (hoy Dosimetría y
-- Vibración, mismo patrón que 'cv_control_implementado').
--
-- Lista de partida razonable, no verificada contra un documento del cliente
-- (a diferencia de otros catálogos de este proyecto) — es admin-editable
-- desde /inicioCV/catalogos, así que el cliente la puede ajustar sin tocar código.
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('cv_condiciones_ambientales_clima', 'Soleado', 1),
  ('cv_condiciones_ambientales_clima', 'Nublado', 2),
  ('cv_condiciones_ambientales_clima', 'Parcialmente nublado', 3),
  ('cv_condiciones_ambientales_clima', 'Lluvioso', 4),
  ('cv_condiciones_ambientales_clima', 'Neblina', 5),
  ('cv_condiciones_ambientales_clima', 'Ventoso', 6)
ON CONFLICT (campo, valor) DO NOTHING;

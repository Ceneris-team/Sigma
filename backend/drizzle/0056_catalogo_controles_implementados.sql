-- Catálogo de "Verificación de controles implementados" (Cerro Verde).
--
-- El bloque de la esquina inferior derecha de la cadena CEN.DS cambia de
-- encabezado según si el colaborador opera equipo:
--   * opera equipo  -> "ESTADO DEL EQUIPO LINEA AMARILLA O PESADO"  (sello de
--     puerta, gomas, ventilación, láminas: partes fijas de la cabina)
--   * no opera      -> "VERIFICACIÓN DE CONTROLES IMPLEMENTADOS"    (controles
--     de ingeniería del área: colectores de polvo, conectores de agua, etc.)
-- Verificado contra los 3 Excel emitidos: DOS-01 (con equipo) trae el primero;
-- DOS-05 y DOS.MC-09 (sin equipo) traen el segundo.
--
-- A diferencia del resto de catálogos, este NO lleva prefijo de agente: la misma
-- lista aplica a todos los agentes CV (dosimetría, polvo, arsénico, plomo, humos
-- metálicos, neblina ácida, metales pesados). Vibración queda fuera porque su
-- ficha no tiene este bloque.
--
-- La lista es solo un punto de partida: el monitorista puede escribir un control
-- que no esté aquí, y desde /inicioCV/catalogos se pueden agregar más.
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('cv_control_implementado', 'Colectores de polvo', 1),
  ('cv_control_implementado', 'Conectores de agua en fajas', 2),
  ('cv_control_implementado', 'Sistema de supresión de polvo', 3),
  ('cv_control_implementado', 'Campanas extractoras', 4),
  ('cv_control_implementado', 'Sistema de ventilación forzada', 5),
  ('cv_control_implementado', 'Encapsulamiento de equipos', 6),
  ('cv_control_implementado', 'Aislamiento acústico', 7),
  ('cv_control_implementado', 'Cabina insonorizada', 8)
ON CONFLICT (campo, valor) DO NOTHING;

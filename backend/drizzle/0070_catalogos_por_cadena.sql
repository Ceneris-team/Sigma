-- Catálogos de Cerro Verde: reorganización por cadena + campos generales.
--
-- Hasta ahora solo Dosimetría tenía sus <select> en BD (migración 0052); las
-- otras 13 cadenas los llevaban como arrays fijos en su `page.tsx`, así que no
-- había forma de editarlos sin tocar código. Esta migración:
--
--  1. RENOMBRA a `cv_*` los catálogos de Dosimetría que en realidad son
--     conceptos COMPARTIDOS por varias cadenas (jornada, régimen, periodo,
--     estatus, estrategia, estado del equipo, supervisor, responsable de la
--     revisión). Es un simple cambio de la columna `campo`: los valores
--     cargados por el cliente se conservan tal cual, y ninguna ficha guardada
--     se ve afectada porque las fichas almacenan el TEXTO elegido, nunca el id
--     ni la clave del catálogo.
--  2. SIEMBRA los catálogos nuevos (generales y por cadena) con exactamente
--     los valores que hoy están hardcodeados en cada `page.tsx`, para que
--     ningún desplegable quede vacío tras el cambio.
--
-- Los catálogos que son de UNA sola cadena conservan su prefijo de agente
-- (`dosimetria_*`, `vibracion_*`, `sonometria_*`, ...). `cv_control_implementado`
-- y `cv_condiciones_ambientales_clima` ya eran generales y no se tocan.
--
-- ⚠ Al ser la unión de listas que cada cadena mantenía por su cuenta, algunos
-- catálogos generales quedan con variantes de un mismo valor ('8 horas' y
-- '8 Horas', '5x5' y '5X5') y con textos truncados que ya venían mal desde
-- 0052 ('Campanas como Sistema de extracción con colect...'). No se corrigen
-- aquí a propósito: ahora que el supervisor puede editar y borrar opciones
-- desde /inicioCV/catalogos, limpiarlas es trabajo suyo y no una decisión que
-- deba tomar una migración.
--> statement-breakpoint
UPDATE catalogo_opciones SET campo = 'cv_jornada_laboral' WHERE campo = 'dosimetria_jornada_laboral';
--> statement-breakpoint
UPDATE catalogo_opciones SET campo = 'cv_regimen' WHERE campo = 'dosimetria_regimen';
--> statement-breakpoint
UPDATE catalogo_opciones SET campo = 'cv_periodo_evaluacion' WHERE campo = 'dosimetria_periodo_evaluacion';
--> statement-breakpoint
UPDATE catalogo_opciones SET campo = 'cv_estatus_operacion' WHERE campo = 'dosimetria_estatus_operacion';
--> statement-breakpoint
UPDATE catalogo_opciones SET campo = 'cv_estrategia_muestreo' WHERE campo = 'dosimetria_estrategia_muestreo';
--> statement-breakpoint
UPDATE catalogo_opciones SET campo = 'cv_estado_equipo' WHERE campo = 'dosimetria_estado_equipo';
--> statement-breakpoint
--> statement-breakpoint
UPDATE catalogo_opciones SET campo = 'cv_supervisor_responsable' WHERE campo = 'dosimetria_supervisor_responsable';
--> statement-breakpoint
UPDATE catalogo_opciones SET campo = 'cv_responsable_revision' WHERE campo = 'dosimetria_responsable_revision';
--> statement-breakpoint
-- cv_jornada_laboral (union de JORNADA_OPTS en todas las cadenas que lo usaban)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('cv_jornada_laboral', '8 horas', 1),
  ('cv_jornada_laboral', '12 horas', 2),
  ('cv_jornada_laboral', '8 Horas', 3),
  ('cv_jornada_laboral', '12 Horas', 4)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- cv_regimen (union de REGIMEN_OPTS en todas las cadenas que lo usaban)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('cv_regimen', '5x5', 1),
  ('cv_regimen', '5x2', 2),
  ('cv_regimen', '4x3', 3),
  ('cv_regimen', 'No aplica', 4),
  ('cv_regimen', '14x7', 5),
  ('cv_regimen', '10x10', 6),
  ('cv_regimen', 'Otro', 7),
  ('cv_regimen', '5X5', 8)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- cv_protector_tipo (union de TIPO_PROTECTOR_OPTS en todas las cadenas que lo usaban)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('cv_protector_tipo', 'Descartable', 1),
  ('cv_protector_tipo', 'Silicona media cara', 2),
  ('cv_protector_tipo', 'Full Face', 3),
  ('cv_protector_tipo', 'No aplica', 4),
  ('cv_protector_tipo', 'No Aplica', 5),
  ('cv_protector_tipo', 'Silicona de Media Cara', 6)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- cv_protector_marca_modelo (union de MARCA_MODELO_PROTECTOR_OPTS en todas las cadenas que lo usaban)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('cv_protector_marca_modelo', '3M/8511', 1),
  ('cv_protector_marca_modelo', '3M/8576', 2),
  ('cv_protector_marca_modelo', '3M/8577', 3),
  ('cv_protector_marca_modelo', '3M/7502', 4),
  ('cv_protector_marca_modelo', '3M/6300', 5),
  ('cv_protector_marca_modelo', '3M/6800', 6),
  ('cv_protector_marca_modelo', 'No aplica', 7),
  ('cv_protector_marca_modelo', '3M / 8511', 8),
  ('cv_protector_marca_modelo', '3M / 8576', 9),
  ('cv_protector_marca_modelo', '3M / 8577', 10),
  ('cv_protector_marca_modelo', '3M / 7502', 11),
  ('cv_protector_marca_modelo', '3M / 6300', 12),
  ('cv_protector_marca_modelo', '3M / 6800', 13),
  ('cv_protector_marca_modelo', 'No Aplica', 14)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- cv_filtros_usados (union de FILTROS_USADOS_OPTS en todas las cadenas que lo usaban)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('cv_filtros_usados', '3M/6003', 1),
  ('cv_filtros_usados', '3M/6003 con 3M/7093', 2),
  ('cv_filtros_usados', '3M/2097', 3),
  ('cv_filtros_usados', '3M/7093', 4),
  ('cv_filtros_usados', '3M/6003 con paños retenedores', 5),
  ('cv_filtros_usados', '3M/2078', 6),
  ('cv_filtros_usados', 'No aplica', 7),
  ('cv_filtros_usados', '3M / 6003', 8),
  ('cv_filtros_usados', '3M / 6003 con 3M / 7093', 9),
  ('cv_filtros_usados', '3M / 2097', 10),
  ('cv_filtros_usados', '3M / 7093', 11),
  ('cv_filtros_usados', '3M / 6003 con paños retenedores de partículas', 12),
  ('cv_filtros_usados', '3M / 2078', 13),
  ('cv_filtros_usados', 'No Aplica', 14),
  ('cv_filtros_usados', '3M / 6003 con paños retenedores de polvo', 15)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- cv_bomba (union de BOMBA_OPTS en todas las cadenas que lo usaban)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('cv_bomba', 'XR 5000', 1),
  ('cv_bomba', 'AirChek Touch', 2),
  ('cv_bomba', 'Otro', 3)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- cv_calibrador (union de CALIBRADOR_OPTS en todas las cadenas que lo usaban)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('cv_calibrador', 'SKC / Chek-mate / 22553582', 1),
  ('cv_calibrador', 'Mesa Labs / Defender 520-M / 164815', 2),
  ('cv_calibrador', 'SKC / Check-mate / 16537682', 3),
  ('cv_calibrador', 'SKC / Chek-mate / 22553582 con rotám.', 4),
  ('cv_calibrador', 'SKC / Check-mate / 16537682 con rotám.', 5),
  ('cv_calibrador', 'SKC / Chek - mate/22553582', 6),
  ('cv_calibrador', 'SKC / Chek - mate/16537682', 7),
  ('cv_calibrador', 'SKC / Chek - mate/22553582 con rotámetro', 8),
  ('cv_calibrador', 'SKC / Chek - mate/16537682 con rotámetro', 9),
  ('cv_calibrador', 'Mesa Labs / Defender 510 / 142827', 10)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- cv_ciclon (union de CICLON_OPTS en todas las cadenas que lo usaban)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('cv_ciclon', 'Ciclón de aluminio', 1),
  ('cv_ciclon', 'No aplica', 2),
  ('cv_ciclon', 'No Aplica', 3),
  ('cv_ciclon', 'SKC Aluminum Cyclone', 4),
  ('cv_ciclon', 'Otro', 5),
  ('cv_ciclon', 'N/A', 6)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- cv_periodo_evaluacion (union de PERIODO_EVALUACION_OPTS en todas las cadenas que lo usaban)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('cv_periodo_evaluacion', 'Tiempo Completo', 1),
  ('cv_periodo_evaluacion', 'Tiempo Parcial', 2)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- cv_estatus_operacion (union de ESTATUS_OPERACION_OPTS en todas las cadenas que lo usaban)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('cv_estatus_operacion', 'Capacidad Total', 1),
  ('cv_estatus_operacion', 'Capacidad Parcial', 2),
  ('cv_estatus_operacion', 'Mantenimiento', 3),
  ('cv_estatus_operacion', 'Parada', 4),
  ('cv_estatus_operacion', 'Construcción', 5)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- cv_estrategia_muestreo (union de ESTRATEGIA_MUESTREO_OPTS en todas las cadenas que lo usaban)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('cv_estrategia_muestreo', 'Típica', 1),
  ('cv_estrategia_muestreo', 'Peor de los casos', 2),
  ('cv_estrategia_muestreo', 'Queja', 3),
  ('cv_estrategia_muestreo', 'Conformidad', 4)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- cv_estado_equipo (union de ESTADO_EQUIPO_OPTS en todas las cadenas que lo usaban)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('cv_estado_equipo', 'Estado del sello de puerta', 1),
  ('cv_estado_equipo', 'Estado de gomas de puerta', 2),
  ('cv_estado_equipo', 'Funcionamiento sistema de ventilación', 3),
  ('cv_estado_equipo', 'Estado de láminas', 4),
  ('cv_estado_equipo', 'Colectores de Polvo', 5),
  ('cv_estado_equipo', 'Aspersores de Agua en Fajas', 6),
  ('cv_estado_equipo', 'Chancadora con paneles acústicos (CR-013 y CR-...)', 7),
  ('cv_estado_equipo', 'Presurizador de aire', 8),
  ('cv_estado_equipo', 'Gomas en puertas y ventanas', 9),
  ('cv_estado_equipo', 'Doble puerta', 10),
  ('cv_estado_equipo', 'Aire acondicionado', 11),
  ('cv_estado_equipo', 'Aspersores de Agua en Dump Pocket', 12),
  ('cv_estado_equipo', 'Campanas como Sistema de extracción con colect...', 13),
  ('cv_estado_equipo', 'En el sector 5 - sistema de extracción para ácidos', 14),
  ('cv_estado_equipo', 'Mangas de extracción de polvo', 15),
  ('cv_estado_equipo', 'Caja acústica para equipos de rotapeo, chancado...', 16),
  ('cv_estado_equipo', 'Uso de reactivo tenso activo, FC-1100 que puede...', 17),
  ('cv_estado_equipo', 'Esfera de polipropileno sobre las celdas', 18),
  ('cv_estado_equipo', 'Mantas Nomad', 19),
  ('cv_estado_equipo', 'Uso de adaptador silenciador en pistola Snap On', 20),
  ('cv_estado_equipo', 'Uso de máscara Full Face con PAPR para sopleteo...', 21),
  ('cv_estado_equipo', 'Uso de pistola para sopleteo marca Silvent', 22),
  ('cv_estado_equipo', 'Uso de panel view', 23),
  ('cv_estado_equipo', 'Cámara de corte', 24),
  ('cv_estado_equipo', 'Chancadora con paneles acústicos (CR-01)', 25),
  ('cv_estado_equipo', 'Campanas como Sistema de extracción', 26),
  ('cv_estado_equipo', 'En el sector 5 - sistema de extracción para polvo', 27),
  ('cv_estado_equipo', 'Caja acústica para equipos de rotapeo', 28),
  ('cv_estado_equipo', 'Uso de reactivo tenso activo, FC-1100', 29),
  ('cv_estado_equipo', 'Uso de adaptador silenciador en pistola', 30),
  ('cv_estado_equipo', 'Uso de máscara Full Face con PAPR', 31),
  ('cv_estado_equipo', 'Uso de pistola para sopleteo marca Silver', 32)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- cv_detalles_adicionales (union de DETALLES_ADICIONALES_OPTS en todas las cadenas que lo usaban)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('cv_detalles_adicionales', 'Verificado visualmente por Monitorista', 1),
  ('cv_detalles_adicionales', 'Indicado por el Operador', 2)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- cv_condiciones_ambientales_clima (union de CLIMA_OPTS en todas las cadenas que lo usaban)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('cv_condiciones_ambientales_clima', 'Soleado', 1),
  ('cv_condiciones_ambientales_clima', 'Nublado', 2),
  ('cv_condiciones_ambientales_clima', 'Lluvioso', 3),
  ('cv_condiciones_ambientales_clima', 'Ventoso', 4)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- vibracion_sistema_amortiguacion (SISTEMA_AMORTIGUACION_OPTS de vibracion)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('vibracion_sistema_amortiguacion', 'Mecánico', 1),
  ('vibracion_sistema_amortiguacion', 'Hidráulico', 2),
  ('vibracion_sistema_amortiguacion', 'No aplica', 3)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- vibracion_estado_asiento (ESTADO_ASIENTO_OPTS de vibracion)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('vibracion_estado_asiento', 'Sin Irregularidades', 1),
  ('vibracion_estado_asiento', 'Con Irregularidades', 2),
  ('vibracion_estado_asiento', 'No aplica', 3)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- plomo_metodologia (METODOLOGIA_OPTS de plomo)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('plomo_metodologia', 'NIOSH 7303', 1),
  ('plomo_metodologia', 'NIOSH 7082', 2),
  ('plomo_metodologia', 'Otro', 3)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- plomo_medio_muestreo (MEDIO_MUESTREO_OPTS de plomo)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('plomo_medio_muestreo', 'Cassette with cellulose ester membrane filter 0.8 μm pore size, 37 mm diameter', 1),
  ('plomo_medio_muestreo', 'Otro', 2)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- neblina_acida_metodologia (METODOLOGIA_OPTS de neblina-acida)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('neblina_acida_metodologia', 'NIOSH 7908', 1),
  ('neblina_acida_metodologia', 'NIOSH 7903', 2),
  ('neblina_acida_metodologia', 'OSHA ID-165SG', 3),
  ('neblina_acida_metodologia', 'Otro', 4)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- metales_pesados_metodologia (METODOLOGIA_OPTS de metales-pesados)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('metales_pesados_metodologia', 'NIOSH 7303', 1),
  ('metales_pesados_metodologia', 'NIOSH 7082', 2),
  ('metales_pesados_metodologia', 'Otro', 3)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- metales_pesados_medio_muestreo (MEDIO_MUESTREO_OPTS de metales-pesados)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('metales_pesados_medio_muestreo', 'Cassette with cellulose ester membrane filter 0.8 μm pore size, 37 mm diameter', 1),
  ('metales_pesados_medio_muestreo', 'Otro', 2)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- acido_inorganico_volatil_metodologia (METODOLOGIA_OPTS de acido-inorganico-volatil)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('acido_inorganico_volatil_metodologia', 'NIOSH 7907', 1),
  ('acido_inorganico_volatil_metodologia', 'Otro', 2)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- gases_voc_blackline_modelo (MODELO_BLACKLINE_OPTS de gases-voc-blackline)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('gases_voc_blackline_modelo', 'G7C-NA2', 1)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- iluminacion_rango_lux (RANGO_LUX_OPTS de iluminacion)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('iluminacion_rango_lux', '2000', 1),
  ('iluminacion_rango_lux', '20000', 2),
  ('iluminacion_rango_lux', '50000', 3)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- iluminacion_tipo_luminaria (TIPO_LUMINARIA_OPTS de iluminacion)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('iluminacion_tipo_luminaria', 'FLUORESCENTE', 1),
  ('iluminacion_tipo_luminaria', 'INCANDESCENTES', 2),
  ('iluminacion_tipo_luminaria', 'BAJO CONSUMO', 3),
  ('iluminacion_tipo_luminaria', 'REFLECTORES', 4),
  ('iluminacion_tipo_luminaria', 'LEDS', 5),
  ('iluminacion_tipo_luminaria', 'OTROS (ESPECIFICAR)', 6)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- sonometria_respuesta (RESPUESTA_OPTS de sonometria)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('sonometria_respuesta', 'Slow', 1),
  ('sonometria_respuesta', 'Fast', 2),
  ('sonometria_respuesta', 'Impulse', 3)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- sonometria_tasa_cambio (TASA_CAMBIO_OPTS de sonometria)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('sonometria_tasa_cambio', '3', 1),
  ('sonometria_tasa_cambio', '5', 2)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- sonometria_ponderacion (PONDERACION_OPTS de sonometria)
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('sonometria_ponderacion', 'A', 1),
  ('sonometria_ponderacion', 'C', 2),
  ('sonometria_ponderacion', 'Z', 3)
ON CONFLICT (campo, valor) DO NOTHING;

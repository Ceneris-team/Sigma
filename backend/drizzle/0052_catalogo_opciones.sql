-- Catálogo de opciones editable para los <select> de Dosimetría (Cerro Verde).
-- Antes eran arrays fijos en el frontend; ahora viven en BD y son
-- administrables desde /inicioCV/catalogos por monitorista/gabinete/lider_proyecto/administrador.
CREATE TABLE IF NOT EXISTS catalogo_opciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campo varchar(100) NOT NULL,
  valor varchar(300) NOT NULL,
  orden integer NOT NULL DEFAULT 0,
  activo boolean NOT NULL DEFAULT true,
  creado_por uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT catalogo_opciones_campo_valor_key UNIQUE (campo, valor)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS catalogo_opciones_campo_idx ON catalogo_opciones (campo);
--> statement-breakpoint
-- Semilla inicial de dosimetria_jornada_laboral (paridad con la lista fija que tenía el formulario).
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('dosimetria_jornada_laboral', '8 horas', 1),
  ('dosimetria_jornada_laboral', '12 horas', 2)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- Semilla inicial de dosimetria_regimen (paridad con la lista fija que tenía el formulario).
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('dosimetria_regimen', '5x5', 1),
  ('dosimetria_regimen', '5x2', 2),
  ('dosimetria_regimen', '4x3', 3),
  ('dosimetria_regimen', 'No aplica', 4)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- Semilla inicial de dosimetria_obs_epp (paridad con la lista fija que tenía el formulario).
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('dosimetria_obs_epp', 'El trabajador, solo utiliza protección auditiva cuando realiza actividad en campo.', 1),
  ('dosimetria_obs_epp', 'El trabajador, durante su jornada, no utiliza protección auditivia.', 2)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- Semilla inicial de dosimetria_orejeras_marca_modelo (paridad con la lista fija que tenía el formulario).
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('dosimetria_orejeras_marca_modelo', 'MSA / HPE', 1),
  ('dosimetria_orejeras_marca_modelo', '3M / Peltor X4P51E', 2),
  ('dosimetria_orejeras_marca_modelo', '3M / Peltor X4P5', 3),
  ('dosimetria_orejeras_marca_modelo', '3M / Peltor X4A/37273', 4),
  ('dosimetria_orejeras_marca_modelo', '3M / ProTac XPI', 5),
  ('dosimetria_orejeras_marca_modelo', 'MSA / Left-Right', 6),
  ('dosimetria_orejeras_marca_modelo', 'Honeywell / VS130DH', 7),
  ('dosimetria_orejeras_marca_modelo', '3M / Pro-Grade 90565-4DC-PS', 8),
  ('dosimetria_orejeras_marca_modelo', '3M / ProTac III (Slim)', 9),
  ('dosimetria_orejeras_marca_modelo', '3M / ProTac III', 10),
  ('dosimetria_orejeras_marca_modelo', '3M / ProTac III (Slim) tipo vincha', 11),
  ('dosimetria_orejeras_marca_modelo', '3M / ProTac III tipo vincha', 12),
  ('dosimetria_orejeras_marca_modelo', '3M / Peltor WS ProTac XPI', 13),
  ('dosimetria_orejeras_marca_modelo', 'No Aplica', 14)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- Semilla inicial de dosimetria_tapones_marca_modelo (paridad con la lista fija que tenía el formulario).
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('dosimetria_tapones_marca_modelo', '3M / 1270', 1),
  ('dosimetria_tapones_marca_modelo', '3M / 1110', 2),
  ('dosimetria_tapones_marca_modelo', 'Moldex / Meteors', 3),
  ('dosimetria_tapones_marca_modelo', 'No Aplica', 4)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- Semilla inicial de dosimetria_modelo_calibrador (paridad con la lista fija que tenía el formulario).
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('dosimetria_modelo_calibrador', 'CAL 150', 1),
  ('dosimetria_modelo_calibrador', '3M/AC-300', 2)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- Semilla inicial de dosimetria_numero_serie_calibrador (paridad con la lista fija que tenía el formulario).
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('dosimetria_numero_serie_calibrador', '6014', 1),
  ('dosimetria_numero_serie_calibrador', '6447', 2),
  ('dosimetria_numero_serie_calibrador', 'AC300001505', 3),
  ('dosimetria_numero_serie_calibrador', '6446', 4),
  ('dosimetria_numero_serie_calibrador', '3723', 5),
  ('dosimetria_numero_serie_calibrador', '4893', 6),
  ('dosimetria_numero_serie_calibrador', '7033', 7)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- Semilla inicial de dosimetria_periodo_evaluacion (paridad con la lista fija que tenía el formulario).
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('dosimetria_periodo_evaluacion', 'Tiempo Completo', 1),
  ('dosimetria_periodo_evaluacion', 'Tiempo Parcial', 2)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- Semilla inicial de dosimetria_estatus_operacion (paridad con la lista fija que tenía el formulario).
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('dosimetria_estatus_operacion', 'Capacidad Parcial', 1),
  ('dosimetria_estatus_operacion', 'Mantenimiento', 2),
  ('dosimetria_estatus_operacion', 'Parada', 3),
  ('dosimetria_estatus_operacion', 'Construcción', 4),
  ('dosimetria_estatus_operacion', 'Demolición', 5),
  ('dosimetria_estatus_operacion', 'Capacidad Total', 6)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- Semilla inicial de dosimetria_estrategia_muestreo (paridad con la lista fija que tenía el formulario).
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('dosimetria_estrategia_muestreo', 'Típica', 1),
  ('dosimetria_estrategia_muestreo', 'Peor de los casos', 2),
  ('dosimetria_estrategia_muestreo', 'Queja', 3),
  ('dosimetria_estrategia_muestreo', 'Conformidad', 4)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- Semilla inicial de dosimetria_supervisor_responsable (paridad con la lista fija que tenía el formulario).
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('dosimetria_supervisor_responsable', 'Christopher Begazo', 1),
  ('dosimetria_supervisor_responsable', 'Jeysson Solís', 2),
  ('dosimetria_supervisor_responsable', 'Victor Quiñones', 3),
  ('dosimetria_supervisor_responsable', 'Marjorie Costa', 4),
  ('dosimetria_supervisor_responsable', 'Daniel Otazú', 5),
  ('dosimetria_supervisor_responsable', 'Andreina Cornejo', 6),
  ('dosimetria_supervisor_responsable', 'Henry Cerpa', 7),
  ('dosimetria_supervisor_responsable', 'Ronald Cornejo', 8),
  ('dosimetria_supervisor_responsable', 'Paolo Linares', 9)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- Semilla inicial de dosimetria_responsable_revision (paridad con la lista fija que tenía el formulario).
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('dosimetria_responsable_revision', 'Christopher Begazo', 1),
  ('dosimetria_responsable_revision', 'Jeysson Solís', 2),
  ('dosimetria_responsable_revision', 'Victor Quiñones', 3),
  ('dosimetria_responsable_revision', 'Marjorie Costa', 4),
  ('dosimetria_responsable_revision', 'Daniel Otazú', 5),
  ('dosimetria_responsable_revision', 'Andreina Cornejo', 6),
  ('dosimetria_responsable_revision', 'Henry Cerpa', 7),
  ('dosimetria_responsable_revision', 'Ronald Cornejo', 8),
  ('dosimetria_responsable_revision', 'Paolo Linares', 9)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- Semilla inicial de dosimetria_estado_equipo (paridad con la lista fija que tenía el formulario).
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('dosimetria_estado_equipo', 'Estado del sello de puerta', 1),
  ('dosimetria_estado_equipo', 'Estado de gomas de puerta', 2),
  ('dosimetria_estado_equipo', 'Funcionamiento sistema de ventilación', 3),
  ('dosimetria_estado_equipo', 'Estado de láminas', 4),
  ('dosimetria_estado_equipo', 'Colectores de Polvo', 5),
  ('dosimetria_estado_equipo', 'Aspersores de Agua en Fajas', 6),
  ('dosimetria_estado_equipo', 'Chancadora con paneles acústicos (CR-013 y CR-...)', 7),
  ('dosimetria_estado_equipo', 'Presurizador de aire', 8),
  ('dosimetria_estado_equipo', 'Gomas en puertas y ventanas', 9),
  ('dosimetria_estado_equipo', 'Doble puerta', 10),
  ('dosimetria_estado_equipo', 'Aire acondicionado', 11),
  ('dosimetria_estado_equipo', 'Aspersores de Agua en Dump Pocket', 12),
  ('dosimetria_estado_equipo', 'Campanas como Sistema de extracción con colect...', 13),
  ('dosimetria_estado_equipo', 'En el sector 5 - sistema de extracción para ácidos', 14),
  ('dosimetria_estado_equipo', 'Mangas de extracción de polvo', 15),
  ('dosimetria_estado_equipo', 'Caja acústica para equipos de rotapeo, chancado...', 16),
  ('dosimetria_estado_equipo', 'Uso de reactivo tenso activo, FC-1100 que puede...', 17),
  ('dosimetria_estado_equipo', 'Esfera de polipropileno sobre las celdas', 18),
  ('dosimetria_estado_equipo', 'Mantas Nomad', 19),
  ('dosimetria_estado_equipo', 'Uso de adaptador silenciador en pistola Snap On', 20),
  ('dosimetria_estado_equipo', 'Uso de máscara Full Face con PAPR para sopleteo...', 21),
  ('dosimetria_estado_equipo', 'Uso de pistola para sopleteo marca Silvent', 22),
  ('dosimetria_estado_equipo', 'Uso de panel view', 23),
  ('dosimetria_estado_equipo', 'Cámara de corte', 24)
ON CONFLICT (campo, valor) DO NOTHING;
--> statement-breakpoint
-- Semilla inicial de dosimetria_fuente_ruido (paridad con la lista fija que tenía el formulario).
INSERT INTO catalogo_opciones (campo, valor, orden) VALUES
  ('dosimetria_fuente_ruido', 'Radio musical', 1),
  ('dosimetria_fuente_ruido', 'Radio de comunicación motorola portátil. Cantidad: 1', 2),
  ('dosimetria_fuente_ruido', 'Radio de comunicación motorola Base. Cantidad: 1', 3),
  ('dosimetria_fuente_ruido', 'Aire acondicionado', 4),
  ('dosimetria_fuente_ruido', 'Tránsito de equipo liviano', 5),
  ('dosimetria_fuente_ruido', 'Tránsito de equipo pesado y/o línea amarilla', 6),
  ('dosimetria_fuente_ruido', 'Funcionamiento de circuito de Área seca', 7),
  ('dosimetria_fuente_ruido', 'Funcionamiento de circuito de Área Húmeda', 8),
  ('dosimetria_fuente_ruido', 'Funcionamiento de motor de equipos móviles', 9),
  ('dosimetria_fuente_ruido', 'Ventana cerrada', 10),
  ('dosimetria_fuente_ruido', 'Ventana abierta', 11),
  ('dosimetria_fuente_ruido', 'Manipulación de herramientas manuales', 12),
  ('dosimetria_fuente_ruido', 'Manipulación de herramientas de poder o neumáticas', 13),
  ('dosimetria_fuente_ruido', 'Alarma de retroceso de equipos móviles', 14),
  ('dosimetria_fuente_ruido', 'Alarma de Puente Grúa e Izajes', 15),
  ('dosimetria_fuente_ruido', 'Funcionamiento de equipos mecánicos en laboratorio', 16),
  ('dosimetria_fuente_ruido', 'Carga, Descarga y transporte de material en circuito de área húmeda', 17),
  ('dosimetria_fuente_ruido', 'Carga, Descarga y transporte de material en circuito de área Seca', 18),
  ('dosimetria_fuente_ruido', 'Trabajos en soldaduras (Arc - air) próximos al punto de evaluación', 19),
  ('dosimetria_fuente_ruido', 'Funcionamiento del motor del equipo pesado y/o Línea amarilla', 20),
  ('dosimetria_fuente_ruido', 'Pruebas de arranque del motor del equipo pesado y/o Línea amarilla', 21),
  ('dosimetria_fuente_ruido', 'Traslado de material y/o herramientas en carretas', 22),
  ('dosimetria_fuente_ruido', 'Levantamiento de tolva del equipo pesado', 23),
  ('dosimetria_fuente_ruido', 'Bocina de retroceso de equipo pesado y/o línea amarilla', 24),
  ('dosimetria_fuente_ruido', 'Funcionamiento de campanas extractoras en Laboratorio', 25),
  ('dosimetria_fuente_ruido', 'Manipulación de muestras', 26),
  ('dosimetria_fuente_ruido', 'Carga y descarga de material en piso de las Palas', 27)
ON CONFLICT (campo, valor) DO NOTHING;

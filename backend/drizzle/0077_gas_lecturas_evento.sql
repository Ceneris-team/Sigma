-- "Análisis de datos" (Cerro Verde): el export de Blackline no es una malla de
-- 5 min. El detector transmite cada ~5 min en operación normal y baja a 10 s
-- cuando hay alarma o rastreo GPS de alta frecuencia, y además emite filas de
-- evento ("High threshold detected", "Peak reading", "Gas bump"). Esta
-- migración guarda ese contexto, que antes se perdía:
--
--   evento      -- Event Type del export ancho (DeviceLog / Device Report).
--   es_prueba   -- fila de calibración (Gas bump): NO es exposición del
--                  trabajador y queda fuera de KPIs, TWA, STEL y alertas.
--   stel_equipo -- STEL Reading que calculó el propio detector.
--   twa_equipo  -- TWA Reading acumulado por el propio detector (el valor
--                  final de la jornada es la última fila del export).
ALTER TABLE gas_lecturas ADD COLUMN IF NOT EXISTS evento varchar(60);
--> statement-breakpoint
ALTER TABLE gas_lecturas ADD COLUMN IF NOT EXISTS es_prueba boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE gas_lecturas ADD COLUMN IF NOT EXISTS stel_equipo numeric(12,4);
--> statement-breakpoint
ALTER TABLE gas_lecturas ADD COLUMN IF NOT EXISTS twa_equipo numeric(12,4);
--> statement-breakpoint
-- 'Location' es el evento de rutina (202 de 216 filas del DeviceLog): no
-- aporta nada al gráfico, así que el índice solo cubre lo que sí se marca.
CREATE INDEX IF NOT EXISTS idx_gas_lecturas_evento
  ON gas_lecturas (programa_id, equipo, gas, fecha_local)
  WHERE evento IS NOT NULL AND evento <> 'Location';
--> statement-breakpoint
-- Jornada legal sobre la que se normaliza el TWA (8 o 12 h según lo programado
-- para el grupo). La medición real puede durar otra cosa: 12 h 48 min en el
-- export del 2026-08-24.
ALTER TABLE gas_importaciones ADD COLUMN IF NOT EXISTS jornada_horas smallint NOT NULL DEFAULT 8;

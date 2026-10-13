-- Límites que trae el propio export de Blackline, guardados aparte de los que
-- configura el ingeniero. Son dos cosas distintas: las columnas "Low/High
-- Limit" del export son límites de exposición mal etiquetados (el "High" es
-- idéntico al "TWA Limit") y aplicarlos como setpoints de alarma le pondría a
-- O₂ un mínimo de 25 %vol, marcando toda la jornada como excedencia. Se
-- guardan para poder mostrarlos junto a los vigentes y que el ingeniero decida
-- cuál adopta.
ALTER TABLE gas_umbrales ADD COLUMN IF NOT EXISTS limite_inferior_equipo numeric(12,4);
--> statement-breakpoint
ALTER TABLE gas_umbrales ADD COLUMN IF NOT EXISTS limite_superior_equipo numeric(12,4);
--> statement-breakpoint
ALTER TABLE gas_umbrales ADD COLUMN IF NOT EXISTS stel_equipo numeric(12,4);
--> statement-breakpoint
ALTER TABLE gas_umbrales ADD COLUMN IF NOT EXISTS twa_equipo numeric(12,4);
--> statement-breakpoint
ALTER TABLE gas_umbrales ADD COLUMN IF NOT EXISTS sobre_limite_equipo numeric(12,4);
--> statement-breakpoint
ALTER TABLE gas_umbrales ADD COLUMN IF NOT EXISTS fuente_equipo varchar(300);
--> statement-breakpoint
ALTER TABLE gas_umbrales ADD COLUMN IF NOT EXISTS equipo_visto_en timestamptz;

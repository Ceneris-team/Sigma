-- "Análisis de datos" (Cerro Verde): origen del export de cada importación y
-- lectura ('blackline' = Excel de Blackline, 'crowcon' = CSV de Crowcon).
-- Todo lo importado antes de esta migración venía de Blackline.
ALTER TABLE gas_importaciones ADD COLUMN IF NOT EXISTS origen varchar(20) NOT NULL DEFAULT 'blackline';
--> statement-breakpoint
ALTER TABLE gas_lecturas ADD COLUMN IF NOT EXISTS origen varchar(20) NOT NULL DEFAULT 'blackline';

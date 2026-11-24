-- HU-03 / SIG-275: estructura de límites, sin asignar normas a otros clientes.
-- Las bases que ya aplicaron 0079 conservan sus valores y su historial.
ALTER TABLE gas_umbrales ADD COLUMN IF NOT EXISTS evacuacion numeric(12,4);
--> statement-breakpoint
ALTER TABLE gas_umbrales ADD COLUMN IF NOT EXISTS holgura numeric(12,4);
--> statement-breakpoint
ALTER TABLE gas_umbrales ADD COLUMN IF NOT EXISTS fuente_norma varchar(120);
--> statement-breakpoint

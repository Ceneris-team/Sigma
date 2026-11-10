-- HU-12: tolerancia de la deriva de cero por gas.
--
-- Un sensor de gas tóxico no puede medir menos de cero: una lectura negativa es
-- el cero corrido, no gas. La pantalla de Configuración marca como deriva las
-- lecturas por debajo de -tolerancia_deriva, en la unidad del gas. Con 0, que
-- es el valor inicial, cualquier lectura negativa cuenta. La edita quien tiene
-- campo:gases_configurar y queda auditada con los demás límites del gas
-- (gas_umbral.actualizar).
ALTER TABLE gas_umbrales ADD COLUMN IF NOT EXISTS tolerancia_deriva numeric(12, 4) NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE gas_umbrales DROP CONSTRAINT IF EXISTS gas_umbrales_tolerancia_deriva_check;
--> statement-breakpoint
ALTER TABLE gas_umbrales ADD CONSTRAINT gas_umbrales_tolerancia_deriva_check CHECK (tolerancia_deriva >= 0);

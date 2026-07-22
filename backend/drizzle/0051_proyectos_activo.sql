-- Permite "eliminar" (soft-delete) un proyecto sin perder su historial,
-- fichas, personal o equipos asociados. Mismo patrón que equipos.activo /
-- personal.activo: los listados dejan de mostrarlo, nada se borra.
ALTER TABLE proyectos ADD COLUMN IF NOT EXISTS activo boolean NOT NULL DEFAULT true;
--> statement-breakpoint
-- Repara bases donde 0033_hu49_reprogramaciones.sql quedó marcada como
-- aplicada sin llegar a agregar estos dos valores (mismo tipo de drift que
-- 0050 reparó para snapshot_original).
ALTER TYPE tipo_cambio_proyecto ADD VALUE IF NOT EXISTS 'cambio_estado';
--> statement-breakpoint
ALTER TYPE tipo_cambio_proyecto ADD VALUE IF NOT EXISTS 'reactivacion';
--> statement-breakpoint
ALTER TYPE tipo_cambio_proyecto ADD VALUE IF NOT EXISTS 'eliminacion';

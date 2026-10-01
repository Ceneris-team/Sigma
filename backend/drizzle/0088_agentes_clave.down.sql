-- Revierte 0088: quita `agentes_monitoreo.clave` y devuelve los índices a la
-- forma parcial que tenían tras 0073.
--
-- ⚠ Si 0089 ya está aplicada, revierte ESA PRIMERO. 0089 crea las copias de los
-- 7 agentes compartidos para Cerro Verde y las distingue de las de San Martín
-- por `programa_id`, no por nombre; volver aquí sin deshacerla deja dos filas
-- con el mismo nombre, lo que el índice parcial `..._nombre_compartido_key`
-- no impide (solo mira las filas con programa_id NULL) pero sí confunde a la
-- resolución por nombre de los formularios de CV.
--
-- ⚠ Al volver a los índices parciales, los nombres duplicados entre programas
-- dejan de estar prohibidos. Eso es lo que había antes de 0088.

DROP INDEX IF EXISTS agentes_monitoreo_programa_clave_key;

--> statement-breakpoint
DROP INDEX IF EXISTS agentes_monitoreo_programa_nombre_key;

--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS agentes_monitoreo_nombre_compartido_key
  ON agentes_monitoreo (nombre) WHERE programa_id IS NULL;

--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS agentes_monitoreo_nombre_programa_key
  ON agentes_monitoreo (programa_id, nombre) WHERE programa_id IS NOT NULL;

--> statement-breakpoint
ALTER TABLE agentes_monitoreo DROP COLUMN IF EXISTS clave;

--> statement-breakpoint
COMMENT ON COLUMN agentes_monitoreo.catalogo_san_martin IS NULL;

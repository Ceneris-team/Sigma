-- Entornos DEMO: programas de prueba que replican la ESTRUCTURA de San Martín o
-- Cerro Verde (módulos, formularios, catálogos) pero viven en una isla de datos.
--
-- Regla de aislamiento ("los demos son islas"):
--   * Las filas históricas de los catálogos compartidos quedan con
--     `programa_id IS NULL` = compartidas por San Martín y Cerro Verde, tal como
--     hoy. SM y CV NO cambian de comportamiento con esta migración.
--   * Un programa demo solo ve las filas con `programa_id = <su id>`, y todo lo
--     que crea nace con ese id. Nada de lo que haga aparece en SM/CV ni al revés.
--   * Los programas normales (SM/CV/owner sin programa) excluyen cualquier fila
--     cuyo programa sea demo. Ver `backend/src/common/programa-contexto.ts`.
--
-- Los UNIQUE de los catálogos pasan a ser "por programa": el mismo nombre puede
-- existir en el catálogo compartido y, además, una vez por cada demo. Postgres
-- trata los NULL como distintos en un UNIQUE compuesto, así que se usan dos
-- índices parciales en vez de UNIQUE (programa_id, nombre).
ALTER TABLE programas
  ADD COLUMN IF NOT EXISTS es_demo boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE programas
  ADD COLUMN IF NOT EXISTS plantilla_codigo varchar(20);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_programas_es_demo ON programas (es_demo) WHERE es_demo = TRUE;

-- ── agentes_monitoreo ────────────────────────────────────────────────────────
--> statement-breakpoint
ALTER TABLE agentes_monitoreo
  ADD COLUMN IF NOT EXISTS programa_id uuid REFERENCES programas(id) ON DELETE CASCADE;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_agentes_monitoreo_programa ON agentes_monitoreo (programa_id);
--> statement-breakpoint
ALTER TABLE agentes_monitoreo DROP CONSTRAINT IF EXISTS agentes_monitoreo_nombre_key;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS agentes_monitoreo_nombre_compartido_key
  ON agentes_monitoreo (nombre) WHERE programa_id IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS agentes_monitoreo_nombre_programa_key
  ON agentes_monitoreo (programa_id, nombre) WHERE programa_id IS NOT NULL;

-- ── tipos_equipo ─────────────────────────────────────────────────────────────
--> statement-breakpoint
ALTER TABLE tipos_equipo
  ADD COLUMN IF NOT EXISTS programa_id uuid REFERENCES programas(id) ON DELETE CASCADE;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_tipos_equipo_programa ON tipos_equipo (programa_id);
--> statement-breakpoint
ALTER TABLE tipos_equipo DROP CONSTRAINT IF EXISTS tipos_equipo_nombre_key;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS tipos_equipo_nombre_compartido_key
  ON tipos_equipo (nombre) WHERE programa_id IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS tipos_equipo_nombre_programa_key
  ON tipos_equipo (programa_id, nombre) WHERE programa_id IS NOT NULL;

-- ── equipos ──────────────────────────────────────────────────────────────────
--> statement-breakpoint
ALTER TABLE equipos
  ADD COLUMN IF NOT EXISTS programa_id uuid REFERENCES programas(id) ON DELETE CASCADE;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_equipos_programa ON equipos (programa_id);
--> statement-breakpoint
ALTER TABLE equipos DROP CONSTRAINT IF EXISTS equipos_numero_serie_key;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS equipos_numero_serie_compartido_key
  ON equipos (numero_serie) WHERE programa_id IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS equipos_numero_serie_programa_key
  ON equipos (programa_id, numero_serie) WHERE programa_id IS NOT NULL;

-- ── clientes ─────────────────────────────────────────────────────────────────
--> statement-breakpoint
ALTER TABLE clientes
  ADD COLUMN IF NOT EXISTS programa_id uuid REFERENCES programas(id) ON DELETE CASCADE;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_clientes_programa ON clientes (programa_id);
--> statement-breakpoint
ALTER TABLE clientes DROP CONSTRAINT IF EXISTS clientes_ruc_key;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS clientes_ruc_compartido_key
  ON clientes (ruc) WHERE programa_id IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS clientes_ruc_programa_key
  ON clientes (programa_id, ruc) WHERE programa_id IS NOT NULL;

-- ── sedes_mineras ────────────────────────────────────────────────────────────
--> statement-breakpoint
ALTER TABLE sedes_mineras
  ADD COLUMN IF NOT EXISTS programa_id uuid REFERENCES programas(id) ON DELETE CASCADE;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_sedes_mineras_programa ON sedes_mineras (programa_id);
--> statement-breakpoint
ALTER TABLE sedes_mineras DROP CONSTRAINT IF EXISTS sedes_mineras_nombre_key;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS sedes_mineras_nombre_compartido_key
  ON sedes_mineras (nombre) WHERE programa_id IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS sedes_mineras_nombre_programa_key
  ON sedes_mineras (programa_id, nombre) WHERE programa_id IS NOT NULL;

-- ── catalogo_opciones ────────────────────────────────────────────────────────
--> statement-breakpoint
ALTER TABLE catalogo_opciones
  ADD COLUMN IF NOT EXISTS programa_id uuid REFERENCES programas(id) ON DELETE CASCADE;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_catalogo_opciones_programa ON catalogo_opciones (programa_id);
--> statement-breakpoint
ALTER TABLE catalogo_opciones DROP CONSTRAINT IF EXISTS catalogo_opciones_campo_valor_key;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS catalogo_opciones_campo_valor_compartido_key
  ON catalogo_opciones (campo, valor) WHERE programa_id IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS catalogo_opciones_campo_valor_programa_key
  ON catalogo_opciones (programa_id, campo, valor) WHERE programa_id IS NOT NULL;

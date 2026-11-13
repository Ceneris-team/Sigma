-- HU-29: revisiones inmutables por espacio/agente y snapshot por PDF.
CREATE TABLE IF NOT EXISTS plantillas_entregables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES organizaciones(id),
  programa_id uuid NOT NULL,
  agente_id uuid,
  ambito varchar(36) NOT NULL,
  tipo varchar(10) NOT NULL CHECK (tipo IN ('informe', 'cadena')),
  version integer NOT NULL CHECK (version > 0),
  ajustes jsonb NOT NULL,
  creado_por uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_plantillas_entregables_id_tenant UNIQUE (id, tenant_id),
  CONSTRAINT uq_plantilla_revision UNIQUE (programa_id, tipo, ambito, version),
  CONSTRAINT fk_plantillas_entregables_programa_id_tenant FOREIGN KEY (programa_id, tenant_id) REFERENCES programas(id, tenant_id) ON DELETE CASCADE,
  CONSTRAINT fk_plantillas_entregables_agente_id_tenant FOREIGN KEY (agente_id, tenant_id) REFERENCES agentes_monitoreo(id, tenant_id),
  CONSTRAINT plantilla_ambito_check CHECK ((agente_id IS NULL AND ambito = 'base') OR (agente_id IS NOT NULL AND ambito = agente_id::text))
);
CREATE INDEX IF NOT EXISTS idx_plantillas_entregables_tenant ON plantillas_entregables(tenant_id);
CREATE INDEX IF NOT EXISTS idx_plantilla_busqueda ON plantillas_entregables(programa_id, tipo, ambito);
ALTER TABLE informe_versiones ADD COLUMN IF NOT EXISTS plantilla_snapshot jsonb;
ALTER TABLE cadenas_custodia ADD COLUMN IF NOT EXISTS plantilla_snapshot jsonb;

CREATE OR REPLACE FUNCTION proteger_revision_plantilla() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- La eliminación autorizada del espacio demo debe poder completar su cascada.
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM programas WHERE id = OLD.programa_id) THEN RETURN OLD; END IF;
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Una revisión de plantilla es inmutable; cree una nueva versión';
  END IF;
  IF NEW.agente_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM agentes_monitoreo WHERE id = NEW.agente_id AND programa_id = NEW.programa_id AND tenant_id = NEW.tenant_id
  ) THEN RAISE EXCEPTION 'El agente no pertenece al espacio de la plantilla'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_revision_plantilla ON plantillas_entregables;
CREATE TRIGGER trg_revision_plantilla BEFORE INSERT OR UPDATE OR DELETE ON plantillas_entregables FOR EACH ROW EXECUTE FUNCTION proteger_revision_plantilla();

CREATE OR REPLACE FUNCTION proteger_snapshot_plantilla() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.plantilla_snapshot IS NOT NULL AND NEW.plantilla_snapshot IS DISTINCT FROM OLD.plantilla_snapshot THEN
    RAISE EXCEPTION 'No se puede cambiar la plantilla de un documento emitido';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_snapshot_plantilla ON informe_versiones;
CREATE TRIGGER trg_snapshot_plantilla BEFORE UPDATE ON informe_versiones FOR EACH ROW EXECUTE FUNCTION proteger_snapshot_plantilla();
DROP TRIGGER IF EXISTS trg_snapshot_plantilla ON cadenas_custodia;
CREATE TRIGGER trg_snapshot_plantilla BEFORE UPDATE ON cadenas_custodia FOR EACH ROW EXECUTE FUNCTION proteger_snapshot_plantilla();

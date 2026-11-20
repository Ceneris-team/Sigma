ALTER TABLE public.fichas_monitoreo
  ADD COLUMN IF NOT EXISTS version_edicion integer NOT NULL DEFAULT 1
    CONSTRAINT fichas_monitoreo_version_edicion_check CHECK (version_edicion > 0);

CREATE OR REPLACE FUNCTION public.sigma_version_edicion_ficha()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- El estado del flujo y la marca de origen se gestionan aparte de los datos editables.
  NEW.version_edicion := OLD.version_edicion;
  IF (to_jsonb(NEW) - ARRAY['updated_at', 'pendiente_offline', 'estado', 'version_edicion'])
     IS DISTINCT FROM
     (to_jsonb(OLD) - ARRAY['updated_at', 'pendiente_offline', 'estado', 'version_edicion'])
     OR (NEW.estado IN ('aprobada', 'anulado')) IS DISTINCT FROM (OLD.estado IN ('aprobada', 'anulado')) THEN
    NEW.version_edicion := OLD.version_edicion + 1;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_ficha_version_edicion ON public.fichas_monitoreo;
CREATE TRIGGER trg_ficha_version_edicion
  BEFORE UPDATE ON public.fichas_monitoreo
  FOR EACH ROW EXECUTE FUNCTION public.sigma_version_edicion_ficha();

CREATE TABLE IF NOT EXISTS public.ficha_conflictos_sync (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.organizaciones(id) ON DELETE RESTRICT,
  ficha_id uuid NOT NULL,
  intento_id uuid NOT NULL,
  version_base integer NOT NULL,
  version_detectada integer NOT NULL,
  propuesta jsonb NOT NULL,
  fecha timestamptz NOT NULL DEFAULT now(),
  decision text CONSTRAINT ficha_conflictos_sync_decision_check CHECK (decision IN ('servidor', 'dispositivo')),
  version_resuelta integer,
  fecha_resolucion timestamptz,
  CONSTRAINT uq_ficha_conflictos_sync_intento UNIQUE (tenant_id, intento_id),
  CONSTRAINT fk_ficha_conflictos_sync_ficha_id_tenant
    FOREIGN KEY (ficha_id, tenant_id) REFERENCES public.fichas_monitoreo(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_ficha_conflictos_sync_tenant ON public.ficha_conflictos_sync(tenant_id);

DO $rls$
BEGIN
  IF to_regprocedure('public.sigma_tenant_permitido(uuid)') IS NOT NULL THEN
    ALTER TABLE public.ficha_conflictos_sync ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_aislamiento ON public.ficha_conflictos_sync;
    CREATE POLICY tenant_aislamiento ON public.ficha_conflictos_sync FOR ALL TO PUBLIC
      USING (sigma_tenant_permitido(tenant_id)) WITH CHECK (sigma_tenant_permitido(tenant_id));
    DROP POLICY IF EXISTS plataforma_total ON public.ficha_conflictos_sync;
    CREATE POLICY plataforma_total ON public.ficha_conflictos_sync FOR ALL TO sigma_plataforma
      USING (true) WITH CHECK (true);
    GRANT SELECT, INSERT, UPDATE ON public.ficha_conflictos_sync TO sigma_app, sigma_plataforma;
  END IF;
END $rls$;

CREATE TABLE IF NOT EXISTS public.plantillas_extraccion_pdf (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.organizaciones(id) ON DELETE RESTRICT,
  agente_id uuid NOT NULL,
  marca text NOT NULL,
  modelo text NOT NULL,
  identificadores jsonb NOT NULL,
  separador_decimal text NOT NULL DEFAULT '.',
  reglas jsonb NOT NULL,
  activa boolean NOT NULL DEFAULT true,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_plantillas_extraccion_pdf_id_tenant UNIQUE (id, tenant_id),
  CONSTRAINT fk_plantillas_extraccion_pdf_agente_id_tenant
    FOREIGN KEY (agente_id, tenant_id) REFERENCES public.agentes_monitoreo(id, tenant_id)
);

CREATE INDEX IF NOT EXISTS idx_plantillas_extraccion_pdf_tenant ON public.plantillas_extraccion_pdf(tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_plantillas_extraccion_pdf_modelo
  ON public.plantillas_extraccion_pdf(tenant_id, agente_id, lower(marca), lower(modelo));

DO $rls$
BEGIN
  IF to_regprocedure('public.sigma_tenant_permitido(uuid)') IS NOT NULL THEN
    ALTER TABLE public.plantillas_extraccion_pdf ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_aislamiento ON public.plantillas_extraccion_pdf;
    CREATE POLICY tenant_aislamiento ON public.plantillas_extraccion_pdf FOR ALL TO PUBLIC
      USING (sigma_tenant_permitido(tenant_id)) WITH CHECK (sigma_tenant_permitido(tenant_id));
    DROP POLICY IF EXISTS plataforma_total ON public.plantillas_extraccion_pdf;
    CREATE POLICY plataforma_total ON public.plantillas_extraccion_pdf FOR ALL TO sigma_plataforma
      USING (true) WITH CHECK (true);
    GRANT SELECT, INSERT, UPDATE ON public.plantillas_extraccion_pdf TO sigma_app, sigma_plataforma;
  END IF;
END $rls$;

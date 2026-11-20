-- HT-21: tablas añadidas o aplicadas después de 0127/0128 también deben aislarse.
-- Conserva las políticas existentes; completa las ausentes y activa RLS.
DO $rls$
DECLARE
  tabla text;
BEGIN
  FOR tabla IN
    SELECT c.relname FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
    WHERE c.relkind IN ('r', 'p')
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tabla);
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                   AND tablename = tabla AND policyname = 'tenant_aislamiento') THEN
      EXECUTE format('CREATE POLICY tenant_aislamiento ON public.%I FOR ALL TO PUBLIC '
        'USING (sigma_tenant_permitido(tenant_id)) WITH CHECK (sigma_tenant_permitido(tenant_id))', tabla);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                   AND tablename = tabla AND policyname = 'plataforma_total') THEN
      EXECUTE format('CREATE POLICY plataforma_total ON public.%I FOR ALL TO sigma_plataforma '
        'USING (true) WITH CHECK (true)', tabla);
    END IF;
  END LOOP;
END $rls$;

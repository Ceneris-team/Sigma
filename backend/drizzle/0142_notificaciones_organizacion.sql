CREATE TABLE IF NOT EXISTS public.notificacion_reglas (
  tenant_id uuid NOT NULL REFERENCES public.organizaciones(id) ON DELETE RESTRICT,
  evento text NOT NULL CONSTRAINT ck_notificacion_reglas_evento CHECK (evento IN ('calibracion','emo','ficha_observada','ficha_aprobada')),
  regla jsonb NOT NULL,
  CONSTRAINT uq_notificacion_reglas_evento UNIQUE (tenant_id, evento)
);

CREATE TABLE IF NOT EXISTS public.notificacion_preferencias (
  tenant_id uuid NOT NULL REFERENCES public.organizaciones(id) ON DELETE RESTRICT,
  usuario_id uuid NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
  evento text NOT NULL CONSTRAINT ck_notificacion_preferencias_evento CHECK (evento IN ('calibracion','emo','ficha_observada','ficha_aprobada')),
  canales jsonb NOT NULL,
  CONSTRAINT uq_notificacion_preferencias_usuario_evento UNIQUE (tenant_id, usuario_id, evento)
);

CREATE TABLE IF NOT EXISTS public.notificacion_eventos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.organizaciones(id) ON DELETE RESTRICT,
  evento text NOT NULL CONSTRAINT ck_notificacion_eventos_evento CHECK (evento IN ('calibracion','emo','ficha_observada','ficha_aprobada')),
  clave text NOT NULL,
  datos jsonb NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  procesado_en timestamptz,
  CONSTRAINT uq_notificacion_eventos_id_tenant UNIQUE (id, tenant_id),
  CONSTRAINT uq_notificacion_eventos_clave UNIQUE (tenant_id, evento, clave)
);

CREATE TABLE IF NOT EXISTS public.notificacion_envios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.organizaciones(id) ON DELETE RESTRICT,
  evento_id uuid NOT NULL,
  usuario_id uuid REFERENCES public.usuarios(id) ON DELETE SET NULL,
  canal text NOT NULL CONSTRAINT ck_notificacion_envios_canal CHECK (canal IN ('correo','push')),
  titulo text NOT NULL,
  mensaje text NOT NULL,
  estado text NOT NULL DEFAULT 'pendiente'
    CONSTRAINT ck_notificacion_envios_estado CHECK (estado IN ('pendiente','en_proceso','aceptado','rebotado','error','omitido','sin_confirmar')),
  detalle text,
  creado_en timestamptz NOT NULL DEFAULT now(),
  iniciado_en timestamptz,
  enviado_en timestamptz,
  rebotado_en timestamptz,
  CONSTRAINT fk_notificacion_envios_evento_id_tenant
    FOREIGN KEY (evento_id, tenant_id) REFERENCES public.notificacion_eventos(id, tenant_id),
  CONSTRAINT uq_notificacion_envios_destino UNIQUE (evento_id, usuario_id, canal)
);

CREATE INDEX IF NOT EXISTS idx_notificacion_eventos_pendientes
  ON public.notificacion_eventos(tenant_id, creado_en) WHERE procesado_en IS NULL;
CREATE INDEX IF NOT EXISTS idx_notificacion_envios_pendientes
  ON public.notificacion_envios(tenant_id, creado_en) WHERE estado = 'pendiente';

DO $rls$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['notificacion_reglas','notificacion_preferencias','notificacion_eventos','notificacion_envios'] LOOP
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I(tenant_id)', 'idx_' || tabla || '_tenant', tabla);
    IF to_regprocedure('public.sigma_tenant_permitido(uuid)') IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tabla);
      EXECUTE format('DROP POLICY IF EXISTS tenant_aislamiento ON public.%I', tabla);
      EXECUTE format('CREATE POLICY tenant_aislamiento ON public.%I FOR ALL TO PUBLIC
        USING (public.sigma_tenant_permitido(tenant_id)) WITH CHECK (public.sigma_tenant_permitido(tenant_id))', tabla);
      EXECUTE format('DROP POLICY IF EXISTS plataforma_total ON public.%I', tabla);
      EXECUTE format('CREATE POLICY plataforma_total ON public.%I FOR ALL TO sigma_plataforma USING (true) WITH CHECK (true)', tabla);
      EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO sigma_app, sigma_plataforma', tabla);
    END IF;
  END LOOP;
END $rls$;

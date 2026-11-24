-- HU-20 / SIG-286..288: roles propios, manteniendo las identidades funcionales globales.
CREATE TABLE public.roles_tenant (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
  rol_base_id uuid NOT NULL REFERENCES public.roles(id),
  nombre varchar(50) NOT NULL CHECK (nombre ~ '^[a-z][a-z0-9_]{1,49}$'),
  etiqueta varchar(100) NOT NULL CHECK (btrim(etiqueta) <> ''),
  descripcion varchar(500),
  permisos text[] NOT NULL DEFAULT '{}',
  es_base boolean NOT NULL DEFAULT false,
  protegido boolean NOT NULL DEFAULT false,
  activo boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_roles_tenant_id_tenant UNIQUE (id, tenant_id),
  CONSTRAINT uq_roles_tenant_nombre UNIQUE (tenant_id, nombre)
);
CREATE UNIQUE INDEX uq_roles_tenant_base ON public.roles_tenant(tenant_id, rol_base_id) WHERE es_base;
CREATE INDEX idx_roles_tenant_tenant ON public.roles_tenant(tenant_id);
--> statement-breakpoint
CREATE TABLE public.roles_tenant_asignaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
  programa_id uuid NOT NULL,
  usuario_id uuid NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
  rol_tenant_id uuid NOT NULL,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_roles_tenant_asignaciones_id_tenant UNIQUE (id, tenant_id),
  CONSTRAINT uq_roles_tenant_asignaciones_usuario UNIQUE (tenant_id, programa_id, usuario_id),
  CONSTRAINT fk_roles_tenant_asignaciones_rol FOREIGN KEY (rol_tenant_id, tenant_id)
    REFERENCES public.roles_tenant(id, tenant_id),
  CONSTRAINT fk_roles_tenant_asignaciones_programa FOREIGN KEY (programa_id, tenant_id)
    REFERENCES public.programas(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX idx_roles_tenant_asignaciones_tenant ON public.roles_tenant_asignaciones(tenant_id);
--> statement-breakpoint
-- Las precargas también quedan registradas, con actor de sistema (NULL).
CREATE FUNCTION public.sigma_auditar_precarga_rol_tenant() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $audit$
BEGIN
  INSERT INTO public.auditoria_acciones(usuario_id, accion, tabla_afectada, registro_id, datos_antes, datos_despues)
  VALUES (NULL, 'rol_tenant.precargar', 'roles_tenant', NEW.id, NULL, to_jsonb(NEW));
  RETURN NEW;
END $audit$;
REVOKE ALL ON FUNCTION public.sigma_auditar_precarga_rol_tenant() FROM PUBLIC;
CREATE TRIGGER roles_tenant_auditar_precarga AFTER INSERT ON public.roles_tenant
FOR EACH ROW WHEN (NEW.es_base) EXECUTE FUNCTION public.sigma_auditar_precarga_rol_tenant();
--> statement-breakpoint
CREATE FUNCTION public.sigma_sembrar_roles_tenant() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $func$
BEGIN
  INSERT INTO public.roles_tenant(tenant_id, rol_base_id, nombre, etiqueta, descripcion, permisos, es_base, protegido)
  SELECT NEW.id, r.id, r.nombre, r.etiqueta, left(r.descripcion, 500),
    coalesce((SELECT array_agg(p.modulo || ':' || p.accion ORDER BY p.modulo, p.accion)
      FROM public.roles_permisos rp JOIN public.permisos p ON p.id=rp.permiso_id WHERE rp.rol_id=r.id), '{}'),
    true, r.nombre='administrador'
  FROM public.roles r WHERE r.activo AND r.nombre <> 'owner'
  ON CONFLICT (tenant_id, nombre) DO NOTHING;
  RETURN NEW;
END $func$;
REVOKE ALL ON FUNCTION public.sigma_sembrar_roles_tenant() FROM PUBLIC;
CREATE TRIGGER organizaciones_precargar_roles AFTER INSERT ON public.organizaciones
FOR EACH ROW EXECUTE FUNCTION public.sigma_sembrar_roles_tenant();
INSERT INTO public.roles_tenant(tenant_id, rol_base_id, nombre, etiqueta, descripcion, permisos, es_base, protegido)
SELECT o.id, r.id, r.nombre, r.etiqueta, left(r.descripcion, 500),
  coalesce((SELECT array_agg(p.modulo || ':' || p.accion ORDER BY p.modulo, p.accion)
    FROM public.roles_permisos rp JOIN public.permisos p ON p.id=rp.permiso_id WHERE rp.rol_id=r.id), '{}'),
  true, r.nombre='administrador'
FROM public.organizaciones o CROSS JOIN public.roles r WHERE r.activo AND r.nombre <> 'owner'
ON CONFLICT (tenant_id, nombre) DO NOTHING;
--> statement-breakpoint
ALTER TABLE public.roles_tenant ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles_tenant_asignaciones ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_aislamiento ON public.roles_tenant FOR ALL TO PUBLIC
  USING (public.sigma_tenant_permitido(tenant_id)) WITH CHECK (public.sigma_tenant_permitido(tenant_id));
CREATE POLICY plataforma_total ON public.roles_tenant FOR ALL TO sigma_plataforma USING (true) WITH CHECK (true);
CREATE POLICY tenant_aislamiento ON public.roles_tenant_asignaciones FOR ALL TO PUBLIC
  USING (public.sigma_tenant_permitido(tenant_id)) WITH CHECK (public.sigma_tenant_permitido(tenant_id));
CREATE POLICY plataforma_total ON public.roles_tenant_asignaciones FOR ALL TO sigma_plataforma USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.roles_tenant, public.roles_tenant_asignaciones TO sigma_app, sigma_plataforma;


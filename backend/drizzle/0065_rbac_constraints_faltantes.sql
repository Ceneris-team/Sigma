-- La siembra de RBAC (scripts/rbac-sembrar.ts) inserta con
-- `ON CONFLICT (modulo, accion)` sobre permisos y `ON CONFLICT (rol_id,
-- permiso_id)` sobre roles_permisos, pero ninguna migración creaba esos
-- índices únicos: en producción el seed reventaba con 42P10 ("no unique or
-- exclusion constraint matching the ON CONFLICT specification"). roles ya
-- tenía su UNIQUE (nombre) desde el esquema inicial, por eso solo faltaban
-- estos dos. IF NOT EXISTS sobre el índice porque ADD CONSTRAINT no lo
-- admite y la base de producción ya los tiene creados a mano.
CREATE UNIQUE INDEX IF NOT EXISTS "permisos_modulo_accion_key"
  ON "public"."permisos" ("modulo", "accion");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "roles_permisos_rol_id_permiso_id_key"
  ON "public"."roles_permisos" ("rol_id", "permiso_id");

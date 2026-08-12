-- Repara bases donde `permisos` y `roles_permisos` quedaron sin las
-- restricciones únicas del esquema base (0000): probablemente creadas antes
-- de que drizzle/0000_greedy_cable.sql las incluyera, o con un push parcial.
-- Sin ellas, `sembrarRbacBase` (scripts/rbac-sembrar.ts) falla con 42P10 al
-- correr `ON CONFLICT (modulo, accion)` / `ON CONFLICT (rol_id, permiso_id)`.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'permisos_modulo_accion_key'
  ) THEN
    ALTER TABLE permisos ADD CONSTRAINT permisos_modulo_accion_key UNIQUE (accion, modulo);
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'roles_permisos_rol_id_permiso_id_key'
  ) THEN
    ALTER TABLE roles_permisos ADD CONSTRAINT roles_permisos_rol_id_permiso_id_key UNIQUE (permiso_id, rol_id);
  END IF;
END $$;

-- Usuarios por programa: cada usuario pertenece a un programa (San Martín, Cerro Verde…).
-- Permite que el panel de cada espacio liste/cree solo sus usuarios y que el login
-- redirija al dashboard del programa correspondiente (/inicio vs /inicioCV).
-- Backfill: todos los usuarios existentes son de San Martín (SM), igual que 0045 con proyectos.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS programa_id uuid;
--> statement-breakpoint
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_programa_id_fkey;
--> statement-breakpoint
ALTER TABLE usuarios ADD CONSTRAINT usuarios_programa_id_fkey
  FOREIGN KEY (programa_id) REFERENCES programas(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_usuarios_programa ON usuarios (programa_id);
--> statement-breakpoint
UPDATE usuarios
SET programa_id = (SELECT id FROM programas WHERE codigo = 'SM' LIMIT 1)
WHERE programa_id IS NULL;

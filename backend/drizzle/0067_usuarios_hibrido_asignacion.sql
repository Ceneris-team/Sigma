-- Trazabilidad del modo híbrido (Cerro Verde): quién lo activó y cuándo.
--
-- `usuarios.hibrido` (0066) decía QUE alguien trabaja en los dos frentes, pero
-- no quién tomó esa decisión ni desde cuándo. El módulo "Equipo de trabajo"
-- muestra la lista de híbridos con esos dos datos, así que se guardan en la
-- propia fila del usuario: es el estado vigente (no el historial), y se limpia
-- cuando se le quita el híbrido.

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS hibrido_asignado_por UUID;
--> statement-breakpoint

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS hibrido_asignado_en TIMESTAMPTZ;
--> statement-breakpoint

-- ON DELETE SET NULL: si el líder/supervisor que lo marcó se borra, el híbrido
-- sigue vigente — solo se pierde el nombre de quien lo asignó.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'usuarios_hibrido_asignado_por_fkey'
  ) THEN
    ALTER TABLE usuarios
      ADD CONSTRAINT usuarios_hibrido_asignado_por_fkey
      FOREIGN KEY (hibrido_asignado_por) REFERENCES usuarios(id) ON DELETE SET NULL;
  END IF;
END $$;
--> statement-breakpoint

COMMENT ON COLUMN usuarios.hibrido_asignado_por IS
  'Usuario (líder de proyecto o supervisor) que activó el modo híbrido. NULL si no está en híbrido.';
--> statement-breakpoint

COMMENT ON COLUMN usuarios.hibrido_asignado_en IS
  'Momento en que se activó el modo híbrido vigente. NULL si no está en híbrido.';
--> statement-breakpoint

-- Los híbridos que ya existían quedan con fecha conocida (cuándo se tocó la
-- fila) y sin autor: se marcaron antes de que existiera esta columna.
UPDATE usuarios SET hibrido_asignado_en = updated_at
WHERE hibrido = TRUE AND hibrido_asignado_en IS NULL;

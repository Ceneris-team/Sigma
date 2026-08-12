-- Vigencia del modo híbrido (Cerro Verde): por cuánto tiempo, y cuándo vence.
--
-- Hasta 0067 el híbrido era indefinido: se activaba y quedaba así hasta que
-- alguien lo apagara a mano. Ahora el líder/supervisor elige una duración
-- (X días, semanas, meses o años) al activarlo, y un cron (ver
-- `EquipoTrabajoExpiracionCron`) lo apaga solo al vencer — la persona vuelve a
-- trabajar únicamente en su rol base sin que nadie tenga que acordarse.

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS hibrido_expira_en TIMESTAMPTZ;
--> statement-breakpoint

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS hibrido_duracion_cantidad SMALLINT;
--> statement-breakpoint

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS hibrido_duracion_unidad VARCHAR(10);
--> statement-breakpoint

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'usuarios_hibrido_duracion_unidad_check'
  ) THEN
    ALTER TABLE usuarios
      ADD CONSTRAINT usuarios_hibrido_duracion_unidad_check
      CHECK (hibrido_duracion_unidad IS NULL OR hibrido_duracion_unidad IN ('dias', 'semanas', 'meses', 'anios'));
  END IF;
END $$;
--> statement-breakpoint

COMMENT ON COLUMN usuarios.hibrido_expira_en IS
  'Momento en que vence el modo híbrido vigente. El cron de expiración lo apaga automáticamente al pasar esta fecha. NULL si no está en híbrido.';
--> statement-breakpoint

COMMENT ON COLUMN usuarios.hibrido_duracion_cantidad IS
  'Cantidad elegida por el líder/supervisor (el "X" de "X días/semanas/meses/años"). NULL si no está en híbrido.';
--> statement-breakpoint

COMMENT ON COLUMN usuarios.hibrido_duracion_unidad IS
  'Unidad de la duración elegida: dias | semanas | meses | anios. NULL si no está en híbrido.';

-- Los híbridos indefinidos que ya existían (activados antes de esta migración,
-- sin duración) quedan tal cual: sin fecha de vencimiento, no se les inventa
-- una duración retroactiva. Solo el próximo cambio de híbrido pasará por el
-- formulario de vigencia.

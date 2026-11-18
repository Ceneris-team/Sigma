/*
  HU-46 · SIG-595: el owner (super-admin de Ceneris) suspende o reactiva una
  organización.

  La suspensión NO es un valor de organizaciones.estado. Ese estado es el ciclo
  de vida del espacio, y el trigger ht20_organizacion (0117) lo copia desde
  programas.estado en CADA update de programas: un 'suspendido' guardado ahí se
  perdería la próxima vez que alguien edite el nombre o el color del espacio.
  Por eso son columnas propias que ningún trigger toca:

    suspendida_en      cuándo se suspendió; NULL = no está suspendida.
    motivo_suspension  por qué, tal como lo escribió el owner.
    suspendida_por     quién la suspendió.

  Mientras suspendida_en no sea NULL, nadie de esa organización salvo el owner
  inicia sesión ni usa el API (JwtStrategy y AuthService). Reactivar la pone a
  NULL. El historial completo de cambios de plan, suspensiones y
  reactivaciones va a auditoria_acciones (inmutable desde 0110).

  ADITIVA: tres columnas nullable; ninguna organización queda suspendida.
*/
ALTER TABLE organizaciones ADD COLUMN IF NOT EXISTS suspendida_en timestamptz;
--> statement-breakpoint
ALTER TABLE organizaciones ADD COLUMN IF NOT EXISTS motivo_suspension varchar(500);
--> statement-breakpoint
ALTER TABLE organizaciones ADD COLUMN IF NOT EXISTS suspendida_por uuid
  REFERENCES usuarios(id) ON DELETE SET NULL;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'organizaciones_suspension_check') THEN
    -- Suspendida siempre con motivo; reactivada sin restos de la suspensión.
    ALTER TABLE organizaciones ADD CONSTRAINT organizaciones_suspension_check CHECK (
      (suspendida_en IS NULL AND motivo_suspension IS NULL AND suspendida_por IS NULL)
      OR (suspendida_en IS NOT NULL AND btrim(coalesce(motivo_suspension, '')) <> '')
    );
  END IF;
END $$;
--> statement-breakpoint
COMMENT ON COLUMN organizaciones.suspendida_en IS
  'HU-46: NULL = activa. Con valor, solo el owner entra a la organizacion.';

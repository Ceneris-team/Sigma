-- Los registros existentes siguen siendo borradores: nunca inferir un cierre.
ALTER TABLE gas_registro_seguridad
  ADD COLUMN IF NOT EXISTS estado varchar(10) NOT NULL DEFAULT 'borrador',
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS cerrado_en timestamptz;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gas_jornada_cierre_check'
    AND conrelid = 'gas_registro_seguridad'::regclass) THEN
    ALTER TABLE gas_registro_seguridad ADD CONSTRAINT gas_jornada_cierre_check CHECK (
      (estado = 'borrador' AND cerrado_en IS NULL) OR
      (estado = 'cerrada' AND cerrado_en IS NOT NULL
        AND nullif(btrim(monitorista), '') IS NOT NULL
        AND hora_inicio IS NOT NULL AND hora_fin IS NOT NULL AND hora_inicio <= hora_fin
        AND (NOT evacuacion OR (nullif(btrim(comunicado_a), '') IS NOT NULL
          AND evacuacion_hora IS NOT NULL AND comunicacion_hora IS NOT NULL)))
    );
  END IF;
END $$;
--> statement-breakpoint
-- Una nueva lectura puede unir episodios de dias diferentes. Invalidar el
-- equipo completo conserva la identidad de las alarmas, incluso a medianoche.
CREATE OR REPLACE FUNCTION gas_invalidar_cierre_jornada() RETURNS trigger AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    UPDATE gas_registro_seguridad SET estado = 'borrador', cerrado_en = NULL, version = version + 1, updated_at = clock_timestamp()
    WHERE estado = 'cerrada' AND programa_id = OLD.programa_id
      AND equipo = OLD.equipo;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    UPDATE gas_registro_seguridad SET estado = 'borrador', cerrado_en = NULL, version = version + 1, updated_at = clock_timestamp()
    WHERE estado = 'cerrada' AND programa_id = NEW.programa_id
      AND equipo = NEW.equipo;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;
--> statement-breakpoint
-- Umbrales no tiene equipo: separar su trigger evita acceder a un campo ausente.
CREATE OR REPLACE FUNCTION gas_invalidar_cierre_umbral() RETURNS trigger AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    UPDATE gas_registro_seguridad SET estado = 'borrador', cerrado_en = NULL, version = version + 1, updated_at = clock_timestamp()
    WHERE estado = 'cerrada' AND programa_id = OLD.programa_id;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    UPDATE gas_registro_seguridad SET estado = 'borrador', cerrado_en = NULL, version = version + 1, updated_at = clock_timestamp()
    WHERE estado = 'cerrada' AND programa_id = NEW.programa_id;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION gas_invalidar_cierre_lecturas() RETURNS trigger AS $$
BEGIN
  -- Una actualizacion por equipo y sentencia, no una por cada lectura importada.
  IF TG_OP <> 'INSERT' THEN
    UPDATE gas_registro_seguridad r SET estado = 'borrador', cerrado_en = NULL,
      version = r.version + 1, updated_at = clock_timestamp()
    FROM (SELECT DISTINCT programa_id, equipo FROM lecturas_anteriores) l
    WHERE r.estado = 'cerrada' AND r.programa_id = l.programa_id AND r.equipo = l.equipo;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    UPDATE gas_registro_seguridad r SET estado = 'borrador', cerrado_en = NULL,
      version = r.version + 1, updated_at = clock_timestamp()
    FROM (SELECT DISTINCT programa_id, equipo FROM lecturas_nuevas) l
    WHERE r.estado = 'cerrada' AND r.programa_id = l.programa_id AND r.equipo = l.equipo;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS gas_lecturas_invalidar_cierre ON gas_lecturas;
DROP TRIGGER IF EXISTS gas_lecturas_invalidar_cierre_insert ON gas_lecturas;
CREATE TRIGGER gas_lecturas_invalidar_cierre_insert AFTER INSERT ON gas_lecturas
REFERENCING NEW TABLE AS lecturas_nuevas
FOR EACH STATEMENT EXECUTE FUNCTION gas_invalidar_cierre_lecturas();
--> statement-breakpoint
DROP TRIGGER IF EXISTS gas_lecturas_invalidar_cierre_update ON gas_lecturas;
CREATE TRIGGER gas_lecturas_invalidar_cierre_update AFTER UPDATE ON gas_lecturas
REFERENCING OLD TABLE AS lecturas_anteriores NEW TABLE AS lecturas_nuevas
FOR EACH STATEMENT EXECUTE FUNCTION gas_invalidar_cierre_lecturas();
--> statement-breakpoint
DROP TRIGGER IF EXISTS gas_lecturas_invalidar_cierre_delete ON gas_lecturas;
CREATE TRIGGER gas_lecturas_invalidar_cierre_delete AFTER DELETE ON gas_lecturas
REFERENCING OLD TABLE AS lecturas_anteriores
FOR EACH STATEMENT EXECUTE FUNCTION gas_invalidar_cierre_lecturas();
--> statement-breakpoint
DROP TRIGGER IF EXISTS gas_alarmas_invalidar_cierre ON gas_alarma_justificaciones;
CREATE TRIGGER gas_alarmas_invalidar_cierre AFTER INSERT OR UPDATE OR DELETE ON gas_alarma_justificaciones
FOR EACH ROW EXECUTE FUNCTION gas_invalidar_cierre_jornada();
--> statement-breakpoint
DROP TRIGGER IF EXISTS gas_umbrales_invalidar_cierre ON gas_umbrales;
CREATE TRIGGER gas_umbrales_invalidar_cierre AFTER INSERT OR UPDATE OR DELETE ON gas_umbrales
FOR EACH ROW EXECUTE FUNCTION gas_invalidar_cierre_umbral();

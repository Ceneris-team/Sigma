-- HU-09 SM-142: columna notas en jornadas_campo + índice en ajustes_descanso + trigger de acumulación
ALTER TABLE "jornadas_campo" ADD COLUMN IF NOT EXISTS "notas" text;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_ajustes_personal" ON "ajustes_descanso" USING btree ("personal_id" uuid_ops);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION fn_acumular_descanso()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.genera_descanso = TRUE THEN
            UPDATE personal
            SET dias_descanso_acumulados = dias_descanso_acumulados + 0.5,
                updated_at = NOW()
            WHERE id = NEW.personal_id;
        END IF;
        RETURN NEW;

    ELSIF TG_OP = 'DELETE' THEN
        IF OLD.genera_descanso = TRUE THEN
            UPDATE personal
            SET dias_descanso_acumulados = GREATEST(0, dias_descanso_acumulados - 0.5),
                updated_at = NOW()
            WHERE id = OLD.personal_id;
        END IF;
        RETURN OLD;

    ELSIF TG_OP = 'UPDATE' THEN
        IF OLD.genera_descanso = TRUE AND NEW.genera_descanso = FALSE THEN
            UPDATE personal
            SET dias_descanso_acumulados = GREATEST(0, dias_descanso_acumulados - 0.5),
                updated_at = NOW()
            WHERE id = NEW.personal_id;
        ELSIF OLD.genera_descanso = FALSE AND NEW.genera_descanso = TRUE THEN
            UPDATE personal
            SET dias_descanso_acumulados = dias_descanso_acumulados + 0.5,
                updated_at = NOW()
            WHERE id = NEW.personal_id;
        END IF;
        RETURN NEW;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_acumular_descanso ON jornadas_campo;
--> statement-breakpoint
CREATE TRIGGER trg_acumular_descanso
AFTER INSERT OR UPDATE OR DELETE ON jornadas_campo
FOR EACH ROW EXECUTE FUNCTION fn_acumular_descanso();

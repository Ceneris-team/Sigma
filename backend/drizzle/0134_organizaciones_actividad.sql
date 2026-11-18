/*
  HU-46 · SIG-596: indicadores del panel de Ceneris (MRR, churn y tenants
  activos) a lo largo del tiempo.

  El churn de un mes necesita saber qué organizaciones estaban activas al
  empezarlo y cuáles al terminarlo, y hasta ahora solo existía el estado de
  hoy. organizaciones_actividad guarda una fila cada vez que cambia lo que
  importa para los indicadores:

    activa  estado = 'activo' y sin suspender (suspendida_en NULL, 0133).
    plan    el plan vigente, para el MRR de cada mes.
    desde   desde cuándo vale esa combinación.

  La llena un trigger de organizaciones; ningún código la escribe. Que el
  espacio sea demo no se guarda aquí: un programa nace demo o real y no
  cambia, así que las consultas excluyen los demos uniéndose a programas.

  Backfill: antes de esta migración no hay historia. Cada organización entra
  con su situación actual desde su created_at. Es una aproximación y está
  dicha en el panel: el churn de los meses anteriores a la migración no ve
  las bajas que ya habían ocurrido.

  Tabla de plataforma, como organizaciones: sin tenant_id ni RLS. Solo la lee
  el owner (OwnerPlataforma) a través del panel.

  ADITIVA: tabla, índice, función, trigger y backfill.
*/
CREATE TABLE IF NOT EXISTS organizaciones_actividad (
  id bigserial PRIMARY KEY,
  organizacion_id uuid NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
  activa boolean NOT NULL,
  plan varchar(40) NOT NULL,
  desde timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_organizaciones_actividad_org_desde
  ON organizaciones_actividad (organizacion_id, desde DESC);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION ht46_registrar_actividad() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $function$
DECLARE
  activa_nueva boolean := NEW.estado = 'activo' AND NEW.suspendida_en IS NULL;
BEGIN
  IF TG_OP = 'UPDATE'
     AND activa_nueva IS NOT DISTINCT FROM (OLD.estado = 'activo' AND OLD.suspendida_en IS NULL)
     AND NEW.plan IS NOT DISTINCT FROM OLD.plan THEN
    RETURN NEW; -- cambió otra cosa (nombre, configuración): no afecta a los indicadores
  END IF;
  INSERT INTO organizaciones_actividad (organizacion_id, activa, plan)
  VALUES (NEW.id, activa_nueva, NEW.plan);
  RETURN NEW;
END $function$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS ht46_actividad ON organizaciones;
--> statement-breakpoint
CREATE TRIGGER ht46_actividad AFTER INSERT OR UPDATE ON organizaciones
  FOR EACH ROW EXECUTE FUNCTION ht46_registrar_actividad();
--> statement-breakpoint
INSERT INTO organizaciones_actividad (organizacion_id, activa, plan, desde)
SELECT o.id, o.estado = 'activo' AND o.suspendida_en IS NULL, o.plan, o.created_at
FROM organizaciones o
WHERE NOT EXISTS (SELECT 1 FROM organizaciones_actividad a WHERE a.organizacion_id = o.id);

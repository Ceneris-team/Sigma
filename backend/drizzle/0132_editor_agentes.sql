-- HU-28 (SIG-104): editor visual de agentes de higiene.
-- Aditiva: dos columnas opcionales y la definición de HU-26 ampliada SOLO para
-- los agentes que tienen formulario diseñado. Para el resto la definición sale
-- idéntica a la de 0131, así que ninguna versión ni ficha existente cambia.
ALTER TABLE agentes_monitoreo ADD COLUMN IF NOT EXISTS formulario_esquema jsonb;
ALTER TABLE agentes_monitoreo ADD COLUMN IF NOT EXISTS clonado_de varchar(60);

DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='agentes_monitoreo_formulario_esquema_objeto') THEN
  ALTER TABLE agentes_monitoreo ADD CONSTRAINT agentes_monitoreo_formulario_esquema_objeto
   CHECK (formulario_esquema IS NULL OR jsonb_typeof(formulario_esquema)='object');
 END IF;
END $$;

-- Mismo contrato que 0122. El formulario diseñado entra en la definición
-- versionada, así que los triggers de HU-26 lo protegen sin cambios: una
-- ficha nueva copia el formulario vigente y editarlo exige publicar.
CREATE OR REPLACE FUNCTION definicion_agente_actual(a agentes_monitoreo) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
 SELECT jsonb_build_object('clave',a.clave,'nombre',a.nombre,'descripcion',a.descripcion,
   'tipoReferencia',a.tipo_referencia,'metaPuntosPorDia',a.meta_puntos_por_dia,
   'motor',CASE WHEN a.formulario_esquema IS NULL THEN 'formularios-codigo-v1' ELSE 'formularios-editor-v1' END)
  || CASE WHEN a.formulario_esquema IS NULL THEN '{}'::jsonb
     ELSE jsonb_build_object('formulario',a.formulario_esquema) END;
$$;

-- Un agente de formulario en código no pasa a formulario diseñado: su captura
-- de campo sigue siendo el código y la ficha diría otra cosa. Tampoco se
-- puede quitar el formulario a uno diseñado.
CREATE OR REPLACE FUNCTION proteger_motor_formulario_agente() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (OLD.formulario_esquema IS NULL) <> (NEW.formulario_esquema IS NULL) THEN
  RAISE EXCEPTION 'El motor de formulario de un agente no se puede cambiar';
 END IF;
 IF NEW.clonado_de IS DISTINCT FROM OLD.clonado_de THEN
  RAISE EXCEPTION 'El origen de un agente clonado no se puede cambiar';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS hu28_motor_formulario ON agentes_monitoreo;
CREATE TRIGGER hu28_motor_formulario BEFORE UPDATE ON agentes_monitoreo FOR EACH ROW EXECUTE FUNCTION proteger_motor_formulario_agente();

-- Corrige fn_sync_ubicacion_equipo: el enum ubicacion_equipo ya no usa 'asignado_proyecto'
-- Idempotente: solo reemplaza la función

CREATE OR REPLACE FUNCTION fn_sync_ubicacion_equipo()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE equipos
  SET ubicacion            = 'CAMPO'::ubicacion_equipo,
      proyecto_asignado_id = NEW.proyecto_id,
      updated_at           = NOW()
  WHERE id = NEW.equipo_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

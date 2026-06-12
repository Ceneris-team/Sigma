-- Pipeline comercial: oportunidades de negocio antes de convertirse en proyectos activos

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'estado_oportunidad_comercial') THEN
    CREATE TYPE estado_oportunidad_comercial AS ENUM (
      'en_cotizacion',
      'aprobado',
      'rechazado'
    );
  END IF;
END$$;

CREATE TABLE IF NOT EXISTS oportunidades_comerciales (
  id                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre_cliente              varchar(300) NOT NULL,
  cliente_id                  uuid REFERENCES clientes(id) ON DELETE SET NULL,
  tipo_servicio               varchar(150) NOT NULL,
  alcance_preliminar          text,
  puntos_estimados            smallint,
  fecha_ejecucion_estimada    date NOT NULL,
  estado                      estado_oportunidad_comercial NOT NULL DEFAULT 'en_cotizacion',
  proyecto_id                 uuid REFERENCES proyectos(id) ON DELETE SET NULL,
  creado_por                  uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  created_at                  timestamp with time zone NOT NULL DEFAULT now(),
  updated_at                  timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_oportunidades_estado
  ON oportunidades_comerciales(estado, fecha_ejecucion_estimada DESC);

CREATE INDEX IF NOT EXISTS idx_oportunidades_proyecto
  ON oportunidades_comerciales(proyecto_id)
  WHERE proyecto_id IS NOT NULL;

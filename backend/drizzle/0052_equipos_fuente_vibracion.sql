-- Catálogo de equipos fuente de vibración para autocompletar la ficha de campo
-- de Vibración Cuerpo Completo cuando el proyecto pertenece a la sede TARMA.
-- Los datos se cargan desde el Excel "Ficha técnica de equipos - SEDE TARMA"
-- (solo filas cuya OBRA = TARMA).
CREATE TABLE IF NOT EXISTS equipos_fuente_vibracion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sede varchar(100) NOT NULL,
  obra varchar(100),
  equipo varchar(200) NOT NULL,
  marca varchar(200),
  modelo varchar(200),
  codigo varchar(100),
  codigo_cliente varchar(100),
  fecha_fabricacion varchar(50),
  fecha_funcionamiento varchar(50),
  frecuencia_mantenimiento varchar(50),
  fecha_ultimo_mantenimiento varchar(50),
  tipo_equipo varchar(100),
  empresa_alquiler varchar(200),
  activo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_equipos_fuente_vibracion_sede ON equipos_fuente_vibracion (sede);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_equipos_fuente_vibracion_codigo ON equipos_fuente_vibracion (codigo);

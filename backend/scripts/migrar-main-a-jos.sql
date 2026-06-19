-- Migración para alinear schema de main con jos/local
-- Fecha generación: 2026-06-19T20:26:08.933Z
BEGIN;

-- 1. Crear tablas faltantes
CREATE TABLE IF NOT EXISTS contadores_codigo_ficha (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  proyecto_id uuid NOT NULL,
  agente_id uuid NOT NULL,
  subtipo character varying(10) DEFAULT ''::character varying NOT NULL,
  contador integer DEFAULT 0 NOT NULL,
  actualizado_en timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS oportunidades_comerciales (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  nombre_cliente character varying(300) NOT NULL,
  cliente_id uuid,
  tipo_servicio character varying(150) NOT NULL,
  alcance_preliminar text,
  puntos_estimados smallint,
  fecha_ejecucion_estimada date NOT NULL,
  estado USER-DEFINED DEFAULT 'en_cotizacion'::estado_oportunidad_comercial NOT NULL,
  proyecto_id uuid,
  creado_por uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  codigo_cotizacion character varying(50),
  convertido_en timestamp with time zone,
  sede_minera_id uuid
);
CREATE TABLE IF NOT EXISTS proyecto_headcount_importaciones (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  proyecto_id uuid NOT NULL,
  archivo_url character varying(500) NOT NULL,
  nombre_original character varying(255) NOT NULL,
  usuario_id uuid,
  total_filas integer NOT NULL,
  creados integer NOT NULL,
  actualizados integer NOT NULL,
  omitidos integer NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS proyecto_headcounts (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  proyecto_id uuid NOT NULL,
  dni character varying(15),
  cod_sap character varying(50),
  nombres_completos character varying(200) NOT NULL,
  nombres character varying(100),
  apellidos character varying(100),
  cargo character varying(150),
  area_nombre character varying(150),
  sub_area_nombre character varying(150),
  contrato character varying(200),
  frente character varying(100),
  guardia_sap character varying(100),
  turno character varying(100),
  grupo character varying(100),
  grupo_2 character varying(100),
  fecha_ingreso date,
  procedencia character varying(150),
  distrito character varying(150),
  activo boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  importacion_id uuid
);
CREATE TABLE IF NOT EXISTS regimenes_laborales (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  codigo character varying(20) NOT NULL,
  nombre character varying(100) NOT NULL,
  dias_trabajo smallint NOT NULL,
  dias_descanso smallint NOT NULL,
  descripcion text,
  activo boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

-- 2. Agregar columnas faltantes
ALTER TABLE cronograma_dias ADD COLUMN IF NOT EXISTS regimen_id uuid;
ALTER TABLE emos ADD COLUMN IF NOT EXISTS fecha_programada date;
ALTER TABLE equipos_historial_estado ADD COLUMN IF NOT EXISTS operatividad_anterior USER-DEFINED;
ALTER TABLE equipos_historial_estado ADD COLUMN IF NOT EXISTS operatividad_nueva USER-DEFINED NOT NULL;
ALTER TABLE equipos_historial_estado ADD COLUMN IF NOT EXISTS ubicacion_anterior USER-DEFINED;
ALTER TABLE equipos_historial_estado ADD COLUMN IF NOT EXISTS ubicacion_nueva USER-DEFINED NOT NULL;
ALTER TABLE personal ADD COLUMN IF NOT EXISTS nombres_completos character varying(200);
ALTER TABLE personal ADD COLUMN IF NOT EXISTS cod_sap character varying(50);
ALTER TABLE personal ADD COLUMN IF NOT EXISTS fecha_ingreso date;
ALTER TABLE personal ADD COLUMN IF NOT EXISTS sub_area_nombre character varying(150);
ALTER TABLE personal ADD COLUMN IF NOT EXISTS guardia_sap character varying(100);
ALTER TABLE personal ADD COLUMN IF NOT EXISTS frente character varying(100);
ALTER TABLE personal ADD COLUMN IF NOT EXISTS proyecto_rrhh character varying(300);
ALTER TABLE personal ADD COLUMN IF NOT EXISTS turno character varying(100);
ALTER TABLE personal ADD COLUMN IF NOT EXISTS grupo character varying(100);
ALTER TABLE personal ADD COLUMN IF NOT EXISTS grupo_2 character varying(100);
ALTER TABLE proyectos ADD COLUMN IF NOT EXISTS dias_gabinete smallint DEFAULT 0;
ALTER TABLE proyectos ADD COLUMN IF NOT EXISTS dias_descanso smallint DEFAULT 0;
ALTER TABLE proyectos_historial ADD COLUMN IF NOT EXISTS snapshot_original jsonb;

-- 3. Agregar valores faltantes a enums
ALTER TYPE estado_oportunidad_comercial ADD VALUE IF NOT EXISTS 'en_cotizacion';
ALTER TYPE estado_oportunidad_comercial ADD VALUE IF NOT EXISTS 'aprobado';
ALTER TYPE estado_oportunidad_comercial ADD VALUE IF NOT EXISTS 'rechazado';
ALTER TYPE rol_firmante ADD VALUE IF NOT EXISTS 'cliente';
ALTER TYPE tipo_cambio_proyecto ADD VALUE IF NOT EXISTS 'cambio_estado';
ALTER TYPE tipo_cambio_proyecto ADD VALUE IF NOT EXISTS 'reactivacion';
ALTER TYPE ubicacion_equipo ADD VALUE IF NOT EXISTS 'en_oficina';
ALTER TYPE ubicacion_equipo ADD VALUE IF NOT EXISTS 'asignado_proyecto';
ALTER TYPE ubicacion_equipo ADD VALUE IF NOT EXISTS 'en_mantenimiento';
ALTER TYPE ubicacion_equipo ADD VALUE IF NOT EXISTS 'extraviado';

-- 4. Reemplazar enum ubicacion_equipo
-- Nota: esto requiere que no haya equipos con ubicaciones viejas o actualizarlos primero
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ubicacion_equipo') THEN
    -- Renombrar enum viejo
    ALTER TYPE ubicacion_equipo RENAME TO ubicacion_equipo_old;
    -- Crear nuevo enum
    CREATE TYPE ubicacion_equipo AS ENUM ('en_oficina', 'asignado_proyecto', 'en_mantenimiento', 'extraviado');
    -- Cambiar tipo de columna
    ALTER TABLE equipos ALTER COLUMN ubicacion TYPE ubicacion_equipo USING 'en_oficina'::ubicacion_equipo;
    -- Eliminar enum viejo
    DROP TYPE ubicacion_equipo_old;
  END IF;
END
$$;

-- 5. Equipos historial: estructura diferente, se agregan columnas nuevas sin migrar datos

COMMIT;
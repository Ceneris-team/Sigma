-- HU — Horas Extra con aprobación multi-nivel (Requerimiento #14, NUEVA)
-- Solicitud por parte del monitorista → aprobación jefe inmediato → aprobación gerencia
-- (cuando hay costo) → notificación a Comercial.
-- Estados: solicitada / aprobada_jefe / aprobada_gerencia / rechazada / ejecutada / cancelada
-- Justificación obligatoria.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'estado_horas_extra') THEN
    CREATE TYPE estado_horas_extra AS ENUM (
      'solicitada',
      'aprobada_jefe',
      'aprobada_gerencia',
      'rechazada',
      'ejecutada',
      'cancelada'
    );
  END IF;
END$$;

CREATE TABLE IF NOT EXISTS horas_extra_solicitudes (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  personal_id           uuid NOT NULL REFERENCES personal(id) ON DELETE CASCADE,
  proyecto_id           uuid NOT NULL REFERENCES proyectos(id) ON DELETE CASCADE,
  fecha_trabajo         date NOT NULL,
  horas_solicitadas     numeric(4,2) NOT NULL CHECK (horas_solicitadas > 0 AND horas_solicitadas <= 12),
  costo_estimado        numeric(10,2),
  justificacion         text NOT NULL,
  estado                estado_horas_extra NOT NULL DEFAULT 'solicitada',
  solicitado_por        uuid NOT NULL REFERENCES usuarios(id),
  solicitado_en         timestamp with time zone NOT NULL DEFAULT now(),
  aprobado_jefe_por     uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  aprobado_jefe_en      timestamp with time zone,
  aprobado_jefe_comentario text,
  aprobado_gerencia_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  aprobado_gerencia_en  timestamp with time zone,
  aprobado_gerencia_comentario text,
  rechazado_por         uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  rechazado_en          timestamp with time zone,
  rechazo_motivo        text,
  notificado_comercial_en timestamp with time zone,
  ref_externa_rrhh      varchar(100),  -- mirror Ceneris solicitud_horas_extra.id
  created_at            timestamp with time zone NOT NULL DEFAULT now(),
  updated_at            timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_horas_extra_personal
  ON horas_extra_solicitudes(personal_id, fecha_trabajo DESC);

CREATE INDEX IF NOT EXISTS idx_horas_extra_proyecto
  ON horas_extra_solicitudes(proyecto_id, estado, fecha_trabajo);

CREATE INDEX IF NOT EXISTS idx_horas_extra_estado
  ON horas_extra_solicitudes(estado, solicitado_en DESC);

CREATE UNIQUE INDEX IF NOT EXISTS horas_extra_ref_rrhh_key
  ON horas_extra_solicitudes(ref_externa_rrhh)
  WHERE ref_externa_rrhh IS NOT NULL;

-- HU — Notificación temprana de ausencias (Requerimiento #16)
-- Refuerzo a HU-45: la alerta debe enviarse por correo + push al celular de Liliana
-- antes del inicio de jornada (8 am). Caso real: un monitorista faltó por emergencia
-- y nadie avisó hasta las 11 am, generando reclamo del cliente.

-- 1) Tokens de push por usuario (múltiples dispositivos)
CREATE TABLE IF NOT EXISTS push_tokens (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id      uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  token           varchar(500) NOT NULL,
  plataforma      varchar(20) NOT NULL DEFAULT 'fcm', -- fcm | apns | web
  dispositivo     varchar(200),
  activo          boolean NOT NULL DEFAULT true,
  ultimo_envio_en timestamp with time zone,
  created_at      timestamp with time zone NOT NULL DEFAULT now(),
  updated_at      timestamp with time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS push_tokens_usuario_token_key
  ON push_tokens(usuario_id, token);

CREATE INDEX IF NOT EXISTS idx_push_tokens_activos
  ON push_tokens(usuario_id)
  WHERE activo = true;

-- 2) Tracking de notificación push por ausencia
ALTER TABLE ausencias
  ADD COLUMN IF NOT EXISTS notificacion_push_en   timestamp with time zone,
  ADD COLUMN IF NOT EXISTS notificacion_push_error text;

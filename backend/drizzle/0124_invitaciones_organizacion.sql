CREATE TABLE IF NOT EXISTS invitaciones_organizacion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES organizaciones(id),
  email varchar(150) NOT NULL,
  rol_id uuid NOT NULL REFERENCES roles(id),
  token_hash varchar(64) NOT NULL,
  emitida_en timestamptz NOT NULL DEFAULT statement_timestamp(),
  expira_en timestamptz NOT NULL DEFAULT (statement_timestamp() + interval '72 hours'),
  consumida_en timestamptz,
  CONSTRAINT invitaciones_organizacion_destino_key UNIQUE (tenant_id, email),
  CONSTRAINT invitaciones_organizacion_token_key UNIQUE (token_hash)
);

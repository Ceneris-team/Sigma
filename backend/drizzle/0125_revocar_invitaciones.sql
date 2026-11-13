ALTER TABLE invitaciones_organizacion
  ADD COLUMN IF NOT EXISTS revocada_en timestamptz;

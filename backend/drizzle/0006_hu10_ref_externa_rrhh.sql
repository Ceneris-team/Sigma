-- HU-10: columna ref_externa_rrhh en ausencias para sincronización con sistema RRHH
ALTER TABLE "ausencias"
  ADD COLUMN IF NOT EXISTS "ref_externa_rrhh" varchar(100);

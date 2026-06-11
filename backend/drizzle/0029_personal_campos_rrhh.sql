-- Campos RRHH / Excel (hoja Activos) en personal
ALTER TABLE personal
  ADD COLUMN IF NOT EXISTS nombres_completos varchar(200),
  ADD COLUMN IF NOT EXISTS cod_sap varchar(50),
  ADD COLUMN IF NOT EXISTS fecha_ingreso date,
  ADD COLUMN IF NOT EXISTS sub_area_nombre varchar(150),
  ADD COLUMN IF NOT EXISTS guardia_sap varchar(100),
  ADD COLUMN IF NOT EXISTS frente varchar(100),
  ADD COLUMN IF NOT EXISTS proyecto_rrhh varchar(300),
  ADD COLUMN IF NOT EXISTS turno varchar(100),
  ADD COLUMN IF NOT EXISTS grupo varchar(100),
  ADD COLUMN IF NOT EXISTS grupo_2 varchar(100);

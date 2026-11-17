-- Padrón de personal del cliente minero por proyecto (Headcounts), importado desde Excel (hoja "Activos")

CREATE TABLE IF NOT EXISTS proyecto_headcounts (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proyecto_id        uuid NOT NULL REFERENCES proyectos(id) ON DELETE CASCADE,
  dni                varchar(15),
  cod_sap            varchar(50),
  nombres_completos  varchar(200) NOT NULL,
  nombres            varchar(100),
  apellidos          varchar(100),
  cargo              varchar(150),
  area_nombre        varchar(150),
  sub_area_nombre    varchar(150),
  contrato           varchar(200),
  frente             varchar(100),
  guardia_sap        varchar(100),
  turno              varchar(100),
  grupo              varchar(100),
  grupo_2            varchar(100),
  fecha_ingreso      date,
  procedencia        varchar(150),
  distrito           varchar(150),
  activo             boolean NOT NULL DEFAULT true,
  created_at         timestamp with time zone NOT NULL DEFAULT now(),
  updated_at         timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_proyecto_headcounts_proyecto
  ON proyecto_headcounts(proyecto_id);

CREATE INDEX IF NOT EXISTS idx_proyecto_headcounts_area
  ON proyecto_headcounts(proyecto_id, area_nombre);

CREATE INDEX IF NOT EXISTS idx_proyecto_headcounts_contrato
  ON proyecto_headcounts(proyecto_id, contrato);

-- Identificación única del trabajador por proyecto: DNI cuando existe...
CREATE UNIQUE INDEX IF NOT EXISTS uq_proyecto_headcounts_dni
  ON proyecto_headcounts(proyecto_id, dni)
  WHERE dni IS NOT NULL;

-- ...o código SAP cuando no hay DNI.
CREATE UNIQUE INDEX IF NOT EXISTS uq_proyecto_headcounts_sap
  ON proyecto_headcounts(proyecto_id, cod_sap)
  WHERE dni IS NULL AND cod_sap IS NOT NULL;

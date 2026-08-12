-- Listado SAP de referencia (Cerro Verde), importado desde el Excel que RRHH le pasa
-- al monitorista ("Listado de Nombres... base de datos de usuarios monitoreados").
--
-- No es el mismo registro que `personal` (esta tabla no tiene DNI, solo el código
-- SAP/"REGISTRO"): es una tabla de solo-lectura para VALIDAR, no para autocompletar.
-- El cliente fue explícito: la superintendencia que va en la cadena la escribe el
-- monitorista a mano; esta tabla solo sirve para que el monitorista compare esa
-- superintendencia manual contra la que figura en SAP para ese código, y sea
-- alertado (en la UI, nunca en el PDF/Excel exportado) si no coinciden — puede
-- que el trabajador esté apoyando otra área ese día y el dato de SAP esté
-- desactualizado o corresponda a otra situación a investigar.
CREATE TABLE IF NOT EXISTS personal_sap (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cod_sap varchar(50) NOT NULL,
  nombre_completo_sap varchar(200) NOT NULL, -- "APELLIDOS Y NOMBRES" tal cual viene en el Excel
  nombre_colaborador varchar(150),           -- derivado: primer nombre + primer apellido, en Título
  puesto varchar(200),                       -- "POSICIÓN"
  gerencia_general varchar(150),
  gerencia varchar(200),
  superintendencia varchar(200),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT personal_sap_cod_sap_key UNIQUE (cod_sap)
);

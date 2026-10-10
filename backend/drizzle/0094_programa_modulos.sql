/*
  Fase 2, tareas 3 y 4: qué módulos tiene encendidos cada programa y qué
  módulos ve cada rol dentro de él.

  La siembra reproduce lo que HOY se ve en pantalla, no lo que decía el mock:
  el mock le daba a Cerro Verde 'cronograma' y Cerro Verde no tiene cronograma.
  - Base SM (SM y sus demos): el menú de Sidebar.tsx.
  - Base CV (CV y sus demos): el menú de CerroVerdeSidebar.tsx.
    `analisis_datos` solo en los demos de CV: hoy lo esconde `soloDemo`.
  - `horas_extra` y `ausencias` apagados en todos: salieron del menú en a99f506.

  Visibilidad por rol, sacada de los `roles?: string[]` cableados:
  - SM: el monitorista solo ve campo, informes, mi_firma y equipos
    (monitorista-access.ts); admin_monitoristas es de owner, administrador y
    lider_proyecto.
  - CV: equipo_trabajo para owner, lider_proyecto y supervisor; catalogos para
    owner y supervisor; cadenas_por_firmar y mi_firma para owner y
    administrador_contrato; base_datos para owner, gabinete y
    administrador_contrato.
  - El resto, visible para todos. Se siembra la matriz completa
    (programa x rol x módulo): "no hay fila" no significa nada.
  El modo híbrido de CV no se guarda aquí: se resuelve al consultar, uniendo
  los roles efectivos del usuario.

  Los programas que se creen después reciben sus filas desde el API
  (POST /programas), no desde esta migración.

  ADITIVA: dos tablas nuevas y su siembra.
*/

DO $$
DECLARE
  sin_preset integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'modulos') THEN
    RAISE EXCEPTION 'No existe la tabla modulos. Aplica antes 0092.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_name = 'programas' AND column_name = 'preset_ficha') THEN
    RAISE EXCEPTION 'Falta programas.preset_ficha. Aplica antes 0093.';
  END IF;
  SELECT COUNT(*) INTO sin_preset FROM programas WHERE preset_ficha IS NULL;
  IF sin_preset > 0 THEN
    RAISE EXCEPTION 'Hay % programa(s) sin preset_ficha: la siembra no sabria que modulos darles.', sin_preset;
  END IF;
  RAISE NOTICE 'Verificacion previa OK.';
END $$;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS programa_modulos (
  programa_id  uuid        NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  modulo_clave varchar(60) NOT NULL REFERENCES modulos(clave) ON DELETE CASCADE,
  activo       boolean     NOT NULL DEFAULT FALSE,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (programa_id, modulo_clave)
);
--> statement-breakpoint

COMMENT ON TABLE programa_modulos IS
  'Modulos encendidos por programa. Hay fila por cada modulo del catalogo; activo = false es apagado.';
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS programa_rol_modulos (
  programa_id  uuid        NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  rol_id       uuid        NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  modulo_clave varchar(60) NOT NULL REFERENCES modulos(clave) ON DELETE CASCADE,
  visible      boolean     NOT NULL DEFAULT TRUE,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (programa_id, rol_id, modulo_clave)
);
--> statement-breakpoint

COMMENT ON TABLE programa_rol_modulos IS
  'Que modulos ve cada rol dentro de un programa. Sustituye los roles cableados de los menus. Un modulo apagado en programa_modulos no se ve aunque aqui diga visible.';
--> statement-breakpoint

INSERT INTO programa_modulos (programa_id, modulo_clave, activo)
SELECT p.id, m.clave,
       CASE
         WHEN p.preset_ficha = 'SM' THEN m.clave IN (
           'inicio', 'cronograma', 'personal', 'equipos', 'comercial', 'emergencias',
           'metas_monitoreo', 'campo', 'informes', 'mi_firma', 'admin_monitoristas')
         ELSE m.clave IN (
           'inicio', 'personal', 'campo', 'informes', 'cadenas', 'equipo_trabajo',
           'catalogos', 'cadenas_por_firmar', 'mi_firma', 'base_datos', 'cadena_multiple')
           OR (m.clave = 'analisis_datos' AND p.es_demo)
       END
  FROM programas p
 CROSS JOIN modulos m
ON CONFLICT (programa_id, modulo_clave) DO NOTHING;
--> statement-breakpoint

INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible)
SELECT p.id, r.id, m.clave,
       CASE
         WHEN r.nombre = 'owner' THEN TRUE
         WHEN p.preset_ficha = 'SM' THEN
           CASE
             WHEN r.nombre = 'monitorista' THEN m.clave IN ('campo', 'informes', 'mi_firma', 'equipos')
             WHEN m.clave = 'admin_monitoristas' THEN r.nombre IN ('administrador', 'lider_proyecto')
             ELSE TRUE
           END
         ELSE
           CASE m.clave
             WHEN 'equipo_trabajo'     THEN r.nombre IN ('lider_proyecto', 'supervisor')
             WHEN 'catalogos'          THEN r.nombre = 'supervisor'
             WHEN 'cadenas_por_firmar' THEN r.nombre = 'administrador_contrato'
             WHEN 'mi_firma'           THEN r.nombre = 'administrador_contrato'
             WHEN 'base_datos'         THEN r.nombre IN ('gabinete', 'administrador_contrato')
             ELSE TRUE
           END
       END
  FROM programas p
 CROSS JOIN roles r
 CROSS JOIN modulos m
ON CONFLICT (programa_id, rol_id, modulo_clave) DO NOTHING;
--> statement-breakpoint

/*
  Ningún programa puede nacer con un módulo encendido cuya dependencia esté
  apagada: es justo el estado que el API rechaza.
*/
DO $$
DECLARE
  rotas  integer;
  detalle text;
BEGIN
  SELECT COUNT(*), string_agg(p.codigo || ':' || d.modulo_clave || '->' || d.requiere_clave, ', ')
    INTO rotas, detalle
    FROM programa_modulos pm
    JOIN programas p ON p.id = pm.programa_id
    JOIN modulo_dependencias d ON d.modulo_clave = pm.modulo_clave
    JOIN programa_modulos req ON req.programa_id = pm.programa_id AND req.modulo_clave = d.requiere_clave
   WHERE pm.activo AND NOT req.activo;
  IF rotas > 0 THEN
    RAISE EXCEPTION 'Dependencias rotas en la siembra: %', detalle;
  END IF;
  RAISE NOTICE 'programa_modulos y programa_rol_modulos sembrados sin dependencias rotas.';
END $$;

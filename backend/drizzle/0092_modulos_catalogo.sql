/*
  Fase 2, tareas 1 y 2: catálogo de módulos y sus dependencias.

  Hasta aquí "qué módulos tiene un espacio" vivía en el localStorage del
  navegador (`sigma:espacios:v2`), con solo 6 ids, todos de San Martín, y no
  filtraba nada. Esta tabla es el catálogo único de módulos de la plataforma,
  SM y CV juntos. Qué módulo tiene encendido cada programa va en
  `programa_modulos` (0093).

  `ruta_base` es SOLO el segmento ('personal', 'mi-firma'), no la URL: SM y CV
  montan hoy el mismo módulo en rutas distintas (/personal y /inicioCV/personal)
  y la unificación bajo /espacios/[codigo]/[modulo] es de la Fase 3.

  Decisiones del inventario de rutas (2026-09-30):
  - /informes y /inicioCV/informes: módulo `informes`, que se muestra como
    pestaña de Campo/Cadenas, no en el menú.
  - /campo/seguimiento, sincronizacion, carga-data, firmas/[id], borradores y
    observadas: subrutas de `campo`, sin fila propia.
  - /horas-extra y /ausencias/solicitudes: módulos `horas_extra` y `ausencias`,
    apagados en todos los programas (hoy no salen en el menú).
  - /reportes-campo y /admin/clientes-sedes: rutas muertas, fuera del catálogo.
  - `mi_firma` depende de `campo`, no de `cadenas`: en SM firma fichas y SM no
    tiene cadenas. Decidido con el usuario.

  ADITIVA: crea dos tablas nuevas y las siembra. No toca nada existente.
  El runner ejecuta cada bloque por separado y sin transacción: la
  comprobación va primero y cada bloque es idempotente por su cuenta.
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'programas') THEN
    RAISE EXCEPTION 'No existe la tabla programas. Aplica antes 0045.';
  END IF;
  RAISE NOTICE 'Verificacion previa OK.';
END $$;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS modulos (
  clave       varchar(60)  PRIMARY KEY,
  etiqueta    varchar(100) NOT NULL,
  descripcion text,
  icono       varchar(60),
  ruta_base   varchar(100),
  orden       smallint     NOT NULL DEFAULT 0,
  es_core     boolean      NOT NULL DEFAULT FALSE,
  created_at  timestamptz  NOT NULL DEFAULT now()
);
--> statement-breakpoint

COMMENT ON TABLE modulos IS
  'Catalogo de modulos de la plataforma (SM y CV). Lo que cada programa tiene encendido va en programa_modulos.';
--> statement-breakpoint

COMMENT ON COLUMN modulos.ruta_base IS
  'Segmento de ruta del modulo, no la URL completa. La Fase 3 lo monta bajo /espacios/[codigo]/[ruta_base].';
--> statement-breakpoint

COMMENT ON COLUMN modulos.es_core IS
  'Modulo que ningun programa puede apagar.';
--> statement-breakpoint

INSERT INTO modulos (clave, etiqueta, descripcion, icono, ruta_base, orden, es_core) VALUES
  ('inicio',             'Inicio',                   'Tablero principal del espacio.',                                         'dashboard',        'inicio',             10,  TRUE),
  ('cronograma',         'Cronograma',               'Proyectos, bloques de trabajo y vista general.',                         'calendar_month',   'cronograma',         20,  FALSE),
  ('personal',           'Personal',                 'Personal, disponibilidad, habilitaciones y EMOs.',                       'groups',           'personal',           30,  FALSE),
  ('equipo_trabajo',     'Equipo de trabajo',        'Composición de la cuadrilla: monitoristas, gabinetistas e híbridos.',    'group_work',       'equipo',             40,  FALSE),
  ('equipos',            'Equipos',                  'Inventario de equipos y alertas de calibración.',                        'construction',     'equipos',            50,  FALSE),
  ('comercial',          'Comercial',                'Pipeline de oportunidades y alcance de servicio.',                       'storefront',       'comercial',          60,  FALSE),
  ('emergencias',        'Emergencias',              'Ausencias urgentes y registro de interrupciones.',                       'emergency',        'emergencias',        70,  FALSE),
  ('metas_monitoreo',    'Metas de monitoreo',       'Metas de puntos por agente.',                                            'track_changes',    'metas-monitoreo',    80,  FALSE),
  ('horas_extra',        'Horas extra',              'Solicitud y aprobación de horas extra.',                                 'more_time',        'horas-extra',        90,  FALSE),
  ('ausencias',          'Solicitudes de ausencia',  'Bandeja de aprobación de permisos y vacaciones.',                        'event_busy',       'ausencias',          100, FALSE),
  ('campo',              'Fichas de campo',          'Captura de fichas de monitoreo, seguimiento, sincronización y firmas.',  'assignment',       'campo',              110, FALSE),
  ('informes',           'Informes',                 'Informes técnicos por agente. Se muestra como pestaña de Campo.',        'description',      'informes',           120, FALSE),
  ('cadenas',            'Cadenas',                  'Cadenas de custodia del espacio.',                                       'assignment',       'cadenas',            130, FALSE),
  ('cadena_multiple',    'Cadena múltiple',          'Una cadena con varias fichas a la vez.',                                 'link',             'cadena-multiple',    140, FALSE),
  ('cadenas_por_firmar', 'Cadenas por firmar',       'Bandeja de firma final del administrador de contrato.',                  'approval',         'firmar-cadenas',     150, FALSE),
  ('mi_firma',           'Mi firma',                 'Firma propia que se estampa en las fichas y exportaciones.',             'signature',        'mi-firma',           160, FALSE),
  ('base_datos',         'Base de datos',            'Tabla plana de fichas aprobadas en el formato del cliente.',             'database',         'base-datos',         170, FALSE),
  ('catalogos',          'Catálogos',                'Opciones de los desplegables de las fichas.',                            'list_alt',         'catalogos',          180, FALSE),
  ('analisis_datos',     'Análisis de datos',        'Lecturas de detectores de gases, alarmas y justificaciones.',            'monitoring',       'analisis-datos',     190, FALSE),
  ('admin_monitoristas', 'Administrar monitoristas', 'Alta y gestión de monitoristas y líderes.',                              'manage_accounts',  'admin/monitoristas', 200, FALSE)
ON CONFLICT (clave) DO NOTHING;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS modulo_dependencias (
  modulo_clave   varchar(60) NOT NULL REFERENCES modulos(clave) ON DELETE CASCADE,
  requiere_clave varchar(60) NOT NULL REFERENCES modulos(clave) ON DELETE CASCADE,
  PRIMARY KEY (modulo_clave, requiere_clave),
  CONSTRAINT modulo_dependencias_no_reflexiva CHECK (modulo_clave <> requiere_clave)
);
--> statement-breakpoint

COMMENT ON TABLE modulo_dependencias IS
  'modulo_clave no funciona sin requiere_clave. El API rechaza apagar un modulo del que otro encendido depende.';
--> statement-breakpoint

INSERT INTO modulo_dependencias (modulo_clave, requiere_clave) VALUES
  ('cadenas',            'campo'),
  ('base_datos',         'campo'),
  ('informes',           'campo'),
  ('cadena_multiple',    'campo'),
  ('mi_firma',           'campo'),
  ('cronograma',         'personal'),
  ('equipo_trabajo',     'personal'),
  ('cadenas_por_firmar', 'cadenas')
ON CONFLICT (modulo_clave, requiere_clave) DO NOTHING;
--> statement-breakpoint

DO $$
DECLARE
  n_modulos integer;
  n_deps    integer;
BEGIN
  SELECT COUNT(*) INTO n_modulos FROM modulos;
  SELECT COUNT(*) INTO n_deps FROM modulo_dependencias;
  IF n_modulos < 20 OR n_deps < 8 THEN
    RAISE EXCEPTION 'Catalogo incompleto: % modulos y % dependencias.', n_modulos, n_deps;
  END IF;
  RAISE NOTICE 'Catalogo listo: % modulos, % dependencias.', n_modulos, n_deps;
END $$;

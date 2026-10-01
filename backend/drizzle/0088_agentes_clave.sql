-- Fase 1, tarea 2 (primera mitad): `agentes_monitoreo.clave`.
--
-- Hasta aquí el identificador de un agente era su `nombre`, con UNIQUE global:
-- "Dosimetría" de San Martín y de Cerro Verde eran LA MISMA FILA. El `nombre`
-- pasa a ser una etiqueta editable y la `clave` toma su papel de identificador
-- estable: es la llave con la que la Fase 4 versiona los esquemas de ficha
-- (`ficha_esquemas.agente_clave`) y la Fase 5 nombra los descriptores de
-- plantilla. Renombrar un agente desde la UI ya no rompe nada.
--
-- Convención de la clave: el SLUG DE LA RUTA QUE YA EXISTE, no un slug derivado
-- del nombre. En San Martín es el segmento de `/campo/<slug>`; en Cerro Verde,
-- el `id` de `AGENTES_CERRO_VERDE`, que su propio archivo declara "slug estable,
-- usado en rutas y estado (no cambiar a la ligera)". Así la clave coincide con
-- la URL que el usuario ya ve y con los descriptores por agente de la Fase 5.
--
-- Consecuencia asumida: la clave es única POR PROGRAMA, no global, y el mismo
-- concepto puede llevar clave distinta en cada programa. El caso real es `COV`:
-- en SM no tiene ruta y queda como `cov`; en CV el formulario que lo consume
-- vive en `/inicioCV/gases-voc` y queda como `gases-voc`. Por eso el mapeo se
-- resuelve por (plantilla, nombre) y no por nombre a secas. No se pueden cruzar
-- agentes entre programas por clave, y no es un objetivo: cada programa es un
-- tenant.
--
-- `Vibración` de CV es un caso aparte: su tarjeta del selector es UNA, pero
-- `vibracion/page.tsx` ya elige entre `Vibración Cuerpo Completo` y
-- `Vibración Mano Brazo` según el radio `tipoVibracion`. Son dos filas con dos
-- claves, y las dos se abren desde la misma ruta `/inicioCV/vibracion`.
--
-- ADITIVA: añade una columna y cambia índices. No borra filas.

ALTER TABLE agentes_monitoreo
  ADD COLUMN IF NOT EXISTS clave varchar(60);

--> statement-breakpoint
-- Backfill. El mapeo se aplica a TODAS las filas, incluidas las copias que los
-- programas demo recibieron en 0073: un demo replica la estructura de su
-- plantilla, así que su agente "Dosimetría" lleva la misma clave que el de la
-- plantilla. Para eso la plantilla efectiva de un demo es `plantilla_codigo`.
-- Lo que no esté en el mapeo (un agente creado a mano desde la UI) cae en el
-- slug derivado del nombre.
UPDATE agentes_monitoreo a
   SET clave = COALESCE(
         (SELECT m.clave
            FROM (VALUES
                    ('SM', 'Dosimetría',                        'dosimetria'),
                    ('SM', 'Sonometría',                        'sonometria'),
                    ('SM', 'Vibración Mano Brazo',              'vibracion-mano-brazo'),
                    ('SM', 'Vibración Cuerpo Completo',         'vibracion-cuerpo-completo'),
                    ('SM', 'Estrés Térmico por Frío',           'estres-termico-frio'),
                    ('SM', 'Estrés Térmico por Calor',          'estres-termico-calor'),
                    ('SM', 'Radiación UV',                      'radiacion-uv'),
                    ('SM', 'Iluminación',                       'iluminacion'),
                    ('SM', 'Partículas Inhalables',             'particulas-inhalables'),
                    ('SM', 'Partículas Respirables',            'particulas-respirables'),
                    ('SM', 'Sílice',                            'silice'),
                    ('SM', 'Gases',                             'gases'),
                    ('SM', 'COV',                               'cov'),
                    ('SM', 'Humos Metálicos',                   'humos-metalicos'),
                    ('SM', 'Biológicos',                        'biologicos'),
                    ('SM', 'F. Disergonómicos',                 'factores-disergonomicos'),
                    ('SM', 'F. Psicosociales',                  'factores-psicosociales'),
                    ('CV', 'Dosimetría',                        'dosimetria'),
                    ('CV', 'Sonometría',                        'sonometria'),
                    ('CV', 'Iluminación',                       'iluminacion'),
                    ('CV', 'Humos Metálicos',                   'humos-metalicos'),
                    ('CV', 'COV',                               'gases-voc'),
                    ('CV', 'Vibración Cuerpo Completo',         'vibracion-cuerpo-completo'),
                    ('CV', 'Vibración Mano Brazo',              'vibracion-mano-brazo'),
                    ('CV', 'Polvo Respirable y Sílice',         'polvo'),
                    ('CV', 'Arsénico',                          'arsenico'),
                    ('CV', 'Plomo',                             'plomo'),
                    ('CV', 'Ácido Sulfúrico (Neblinas Ácidas)', 'neblina-acida'),
                    -- Fila inactiva de 0004x (id f301a001-…03), anterior a 0058: su slug derivado
                    -- también era `neblina-acida` y chocaba con el agente vigente.
                    ('CV', 'Neblina ácida',                     'neblina-acida-legado'),
                    ('CV', 'Metales Pesados',                   'metales-pesados'),
                    ('CV', 'Gases VOC Blackline',               'gases-voc-blackline'),
                    ('CV', 'Gases SO2 y H2S',                   'gases-so2-h2s'),
                    ('CV', 'Ácido Inorgánico Volátil',          'acido-inorganico-volatil')
                 ) AS m(plantilla, nombre, clave)
           WHERE m.nombre = a.nombre
             AND m.plantilla = (
                   SELECT CASE WHEN g.es_demo THEN COALESCE(g.plantilla_codigo, g.codigo) ELSE g.codigo END
                     FROM programas g WHERE g.id = a.programa_id
                 )
           LIMIT 1),
         regexp_replace(
           regexp_replace(
             lower(translate(a.nombre,
                             'áàäéèëíìïóòöúùüñçÁÀÄÉÈËÍÌÏÓÒÖÚÙÜÑÇ',
                             'aaaeeeiiiooouuuncAAAEEEIIIOOOUUUNC')),
             '[^a-z0-9]+', '-', 'g'),
           '(^-+|-+$)', '', 'g')
       )
 WHERE a.clave IS NULL;

--> statement-breakpoint
-- Ninguna fila sin clave y ninguna clave repetida dentro de un programa. Va
-- antes de crear el UNIQUE para que el error diga QUÉ choca y no solo que el
-- índice no se pudo crear.
DO $$
DECLARE
  sin_clave int;
  repetidas text;
BEGIN
  SELECT COUNT(*) INTO sin_clave FROM agentes_monitoreo WHERE clave IS NULL OR clave = '';
  IF sin_clave > 0 THEN
    RAISE EXCEPTION 'Quedaron % agentes sin clave; el slug derivado del nombre falló.', sin_clave;
  END IF;

  SELECT string_agg(detalle, E'\n       ') INTO repetidas FROM (
    SELECT COALESCE(g.codigo, 'compartido') || ' · ' || a.clave || ' (' || COUNT(*)::text || ' filas: '
           || string_agg(a.nombre, ' / ') || ')' AS detalle
      FROM agentes_monitoreo a
      LEFT JOIN programas g ON g.id = a.programa_id
     GROUP BY g.codigo, a.clave
    HAVING COUNT(*) > 1
  ) AS q;

  IF repetidas IS NOT NULL THEN
    RAISE EXCEPTION E'Claves repetidas dentro de un mismo programa:\n       %', repetidas;
  END IF;

  RAISE NOTICE 'Claves asignadas y sin colisiones.';
END $$;

--> statement-breakpoint
ALTER TABLE agentes_monitoreo ALTER COLUMN clave SET NOT NULL;

--> statement-breakpoint
-- Los dos índices parciales de 0073 existían porque `programa_id` podía ser
-- NULL y Postgres trata los NULL como distintos en un UNIQUE compuesto. Tras
-- 0087 no queda ningún NULL, así que el UNIQUE puede ser el compuesto normal y
-- el índice "compartido" sobra.
DROP INDEX IF EXISTS agentes_monitoreo_nombre_compartido_key;

--> statement-breakpoint
DROP INDEX IF EXISTS agentes_monitoreo_nombre_programa_key;

--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS agentes_monitoreo_programa_nombre_key
  ON agentes_monitoreo (programa_id, nombre);

--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS agentes_monitoreo_programa_clave_key
  ON agentes_monitoreo (programa_id, clave);

--> statement-breakpoint
COMMENT ON COLUMN agentes_monitoreo.clave IS
  'Identificador estable del agente dentro de su programa (slug de su ruta). Es la llave de ficha_esquemas.agente_clave y de los descriptores de plantilla. El nombre es solo etiqueta y se puede renombrar.';

--> statement-breakpoint
COMMENT ON COLUMN agentes_monitoreo.catalogo_san_martin IS
  'DEPRECADA (Fase 1). Discriminaba el catálogo de SM cuando la tabla era única para toda la plataforma y no admitía un tercer cliente. Su papel lo hace ahora programa_id. Se conserva porque 0087 la usó para repartir las filas y porque todavía la leen agentes-catalogo.ts y monitoreo.controller.ts. No la uses en código nuevo.';

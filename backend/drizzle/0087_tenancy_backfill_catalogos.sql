-- Fase 1, tarea 1: backfill de `programa_id` en los catálogos compartidos.
--
-- Hasta aquí `programa_id IS NULL` significaba "compartido por San Martín y
-- Cerro Verde", y `filtroPrograma()` se limitaba a excluir los demos: SM y CV
-- veían exactamente las mismas filas. Para que `programas` sea un tenant de
-- verdad (y un MINSUR futuro no nazca viendo los datos de SM), cada fila tiene
-- que pertenecer a UN programa. Esta migración reparte las filas NULL.
--
-- ADITIVA: solo escribe en `programa_id` donde hoy es NULL. No borra ninguna
-- fila ni ninguna columna, y re-ejecutarla no hace nada (el WHERE deja de
-- encontrar filas). El runner ejecuta cada bloque por separado y SIN
-- transacción envolvente, así que la verificación va PRIMERO: si alguna fila no
-- encaja en ninguna regla, aborta antes de haber escrito nada.
--
-- Las reglas, decididas sobre el informe de `scripts/reporte-tenancy-fase1.mjs`
-- y deliberadamente por REGLA y no por ids, para que valgan igual en local y en
-- producción (que están desincronizadas):
--
--   catalogo_opciones  → CV en bloque. Es el único caso donde NO se aplica el
--                        criterio "NULL = San Martín". No tiene ni una FK
--                        entrante (los valores se guardan como texto en
--                        `datos_agente`), así que no hay atribución posible por
--                        referencia; la decide el código:
--                        `frontend/modules/catalogos/campos-catalogo.ts` se
--                        declara manifiesto de los catálogos de Cerro Verde, lo
--                        importan los 14 formularios de `inicioCV` y cero
--                        pantallas de `(dashboard)`. Las claves con prefijo de
--                        agente (`dosimetria_*`, `sonometria_*`, …) tampoco son
--                        de SM: son la convención que ese archivo documenta
--                        (`cv_*` si varias cadenas de CV comparten el campo,
--                        `<agente>_*` si es de una sola cadena de CV).
--   agentes_monitoreo  → lo decide `catalogo_san_martin`: TRUE a SM, FALSE a CV.
--                        Coincide con el uso real medido (las 8 filas en FALSE
--                        son los agentes que solo existen en Cerro Verde).
--   tipos_equipo       → SM. Cerro Verde no usa esta tabla: elige su
--                        instrumental con los catálogos `cv_bomba`,
--                        `cv_calibrador`, `cv_ciclon`.
--   clientes           → el programa de los `proyectos` que los referencian;
--   sedes_mineras        sin referencias, SM. Referenciados a la vez desde SM y
--                        desde CV: ABORTA, lo decide una persona.
--   equipos            → el programa del proyecto asignado; sin proyecto, SM.
--                        `equipos` NO estaba en la lista de 6 tablas de la fase,
--                        pero tiene `programa_id` y sus filas lo tienen a NULL:
--                        sin esto el inventario de equipos queda invisible para
--                        todos en cuanto `filtroPrograma` sea estricto.

-- ── Verificación previa: nada se escribe si algo no encaja ───────────────────
DO $$
DECLARE
  id_sm uuid;
  id_cv uuid;
  conflictos text;
BEGIN
  SELECT id INTO id_sm FROM programas WHERE codigo = 'SM' AND es_demo = FALSE;
  SELECT id INTO id_cv FROM programas WHERE codigo = 'CV' AND es_demo = FALSE;

  IF id_sm IS NULL OR id_cv IS NULL THEN
    RAISE EXCEPTION
      'No existen los programas SM y CV (SM=%, CV=%). El backfill no puede repartir nada sin ellos.',
      id_sm, id_cv;
  END IF;

  -- Clientes y sedes referenciados a la vez desde proyectos de SM y de CV: la
  -- regla no los cubre y asignarlos a uno de los dos le quitaría la fila al
  -- otro. Se listan todos de una vez para no descubrirlos de uno en uno.
  SELECT string_agg(detalle, E'\n       ') INTO conflictos FROM (
    SELECT 'clientes · ' || c.razon_social AS detalle
      FROM clientes c
     WHERE c.programa_id IS NULL
       AND (SELECT COUNT(DISTINCT g.codigo)
              FROM proyectos p JOIN programas g ON g.id = p.programa_id
             WHERE p.cliente_id = c.id AND g.es_demo = FALSE) > 1
    UNION ALL
    SELECT 'sedes_mineras · ' || s.nombre
      FROM sedes_mineras s
     WHERE s.programa_id IS NULL
       AND (SELECT COUNT(DISTINCT g.codigo)
              FROM proyectos p JOIN programas g ON g.id = p.programa_id
             WHERE p.sede_minera_id = s.id AND g.es_demo = FALSE) > 1
  ) AS q;

  IF conflictos IS NOT NULL THEN
    RAISE EXCEPTION E'Filas referenciadas desde SM y desde CV a la vez; ninguna regla las cubre:\n       %', conflictos;
  END IF;

  RAISE NOTICE 'Verificación previa OK (SM=%, CV=%).', id_sm, id_cv;
END $$;

--> statement-breakpoint
-- ── catalogo_opciones → Cerro Verde ─────────────────────────────────────────
UPDATE catalogo_opciones
   SET programa_id = (SELECT id FROM programas WHERE codigo = 'CV' AND es_demo = FALSE)
 WHERE programa_id IS NULL;

--> statement-breakpoint
-- ── agentes_monitoreo → lo decide catalogo_san_martin ───────────────────────
UPDATE agentes_monitoreo
   SET programa_id = (
         SELECT id FROM programas
          WHERE es_demo = FALSE
            AND codigo = CASE WHEN agentes_monitoreo.catalogo_san_martin THEN 'SM' ELSE 'CV' END
       )
 WHERE programa_id IS NULL;

--> statement-breakpoint
-- ── tipos_equipo → San Martín ───────────────────────────────────────────────
UPDATE tipos_equipo
   SET programa_id = (SELECT id FROM programas WHERE codigo = 'SM' AND es_demo = FALSE)
 WHERE programa_id IS NULL;

--> statement-breakpoint
-- ── clientes → programa de sus proyectos, o San Martín ──────────────────────
UPDATE clientes c
   SET programa_id = COALESCE(
         (SELECT g.id
            FROM proyectos p JOIN programas g ON g.id = p.programa_id
           WHERE p.cliente_id = c.id AND g.es_demo = FALSE
           LIMIT 1),
         (SELECT id FROM programas WHERE codigo = 'SM' AND es_demo = FALSE)
       )
 WHERE c.programa_id IS NULL;

--> statement-breakpoint
-- ── sedes_mineras → programa de sus proyectos, o San Martín ─────────────────
UPDATE sedes_mineras s
   SET programa_id = COALESCE(
         (SELECT g.id
            FROM proyectos p JOIN programas g ON g.id = p.programa_id
           WHERE p.sede_minera_id = s.id AND g.es_demo = FALSE
           LIMIT 1),
         (SELECT id FROM programas WHERE codigo = 'SM' AND es_demo = FALSE)
       )
 WHERE s.programa_id IS NULL;

--> statement-breakpoint
-- ── equipos → programa del proyecto asignado, o San Martín ──────────────────
UPDATE equipos e
   SET programa_id = COALESCE(
         (SELECT p.programa_id FROM proyectos p
           WHERE p.id = e.proyecto_asignado_id
             AND p.programa_id IS NOT NULL),
         (SELECT id FROM programas WHERE codigo = 'SM' AND es_demo = FALSE)
       )
 WHERE e.programa_id IS NULL;

--> statement-breakpoint
-- ── Comprobación final: no debe quedar ni un NULL ───────────────────────────
DO $$
DECLARE
  restantes text;
BEGIN
  SELECT string_agg(tabla || '=' || n::text, ', ') INTO restantes FROM (
    SELECT 'catalogo_opciones' AS tabla, COUNT(*) AS n FROM catalogo_opciones WHERE programa_id IS NULL
    UNION ALL SELECT 'agentes_monitoreo', COUNT(*) FROM agentes_monitoreo WHERE programa_id IS NULL
    UNION ALL SELECT 'tipos_equipo',      COUNT(*) FROM tipos_equipo      WHERE programa_id IS NULL
    UNION ALL SELECT 'clientes',          COUNT(*) FROM clientes          WHERE programa_id IS NULL
    UNION ALL SELECT 'sedes_mineras',     COUNT(*) FROM sedes_mineras     WHERE programa_id IS NULL
    UNION ALL SELECT 'equipos',           COUNT(*) FROM equipos           WHERE programa_id IS NULL
  ) AS q WHERE n > 0;

  IF restantes IS NOT NULL THEN
    RAISE EXCEPTION 'Quedaron filas sin programa tras el backfill: %', restantes;
  END IF;

  RAISE NOTICE 'Backfill completo: ninguna fila quedó con programa_id NULL.';
END $$;

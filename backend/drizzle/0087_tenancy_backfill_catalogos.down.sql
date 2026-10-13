-- Revierte 0087: devuelve a NULL el `programa_id` de las filas que el backfill
-- repartió entre SM y CV, dejando los catálogos otra vez "compartidos".
--
-- ⚠ NO es una reversión exacta y no puede serlo. 0087 no guardó qué filas
-- tenían NULL antes, así que esto vacía el `programa_id` de TODAS las filas de
-- SM y CV, incluidas las que ya lo tenían puesto antes de 0087 por otra vía
-- (una fila creada desde la UI con su programa, por ejemplo). Las copias de los
-- programas DEMO no se tocan: esas nacieron con su `programa_id` en 0073 y
-- devolverlas a NULL rompería el aislamiento de las islas.
--
-- Antes de ejecutarlo, comprueba qué se va a vaciar:
--   SELECT 'agentes', COUNT(*) FROM agentes_monitoreo a
--     JOIN programas g ON g.id = a.programa_id WHERE g.codigo IN ('SM','CV');
--
-- Si 0088 o 0089 ya están aplicadas, revierte ESAS PRIMERO: 0088 pone un UNIQUE
-- sobre (programa_id, nombre) sin índice parcial, y dejar varios NULL ahí
-- vuelve a permitir nombres duplicados.

UPDATE catalogo_opciones SET programa_id = NULL
 WHERE programa_id IN (SELECT id FROM programas WHERE codigo IN ('SM', 'CV') AND es_demo = FALSE);

--> statement-breakpoint
UPDATE agentes_monitoreo SET programa_id = NULL
 WHERE programa_id IN (SELECT id FROM programas WHERE codigo IN ('SM', 'CV') AND es_demo = FALSE);

--> statement-breakpoint
UPDATE tipos_equipo SET programa_id = NULL
 WHERE programa_id IN (SELECT id FROM programas WHERE codigo IN ('SM', 'CV') AND es_demo = FALSE);

--> statement-breakpoint
UPDATE clientes SET programa_id = NULL
 WHERE programa_id IN (SELECT id FROM programas WHERE codigo IN ('SM', 'CV') AND es_demo = FALSE);

--> statement-breakpoint
UPDATE sedes_mineras SET programa_id = NULL
 WHERE programa_id IN (SELECT id FROM programas WHERE codigo IN ('SM', 'CV') AND es_demo = FALSE);

--> statement-breakpoint
UPDATE equipos SET programa_id = NULL
 WHERE programa_id IN (SELECT id FROM programas WHERE codigo IN ('SM', 'CV') AND es_demo = FALSE);

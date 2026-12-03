# SS-43 · DEF-33 (SS-283) · corrección de la ronda 2 · 03/12/2026

QA (CP-276) encontró que la suite contaba una respuesta 500/500 como «llegó al servicio» y dejaba la ruta fuera de los huecos de cobertura.

## Cambio
- `backend/scripts/ht22/cobertura.ts` (nuevo): un intento solo llega al servicio si pasa validación y permisos **y** termina sin error. 400, 401, 403, 422, 429, todo 5xx y la falta de respuesta cuentan como «no llegó». 404 y 409 siguen contando (son la respuesta esperada cuando B pide algo de A).
- La suite comprueba esa regla con 15 estados y 5 endpoints sintéticos (incluido 500/500) cada vez que arranca y sale con 2 si alguien la rompe. `--solo-clasificador` la corre sin base.
- La regla nueva destapó 6 endpoints reales que daban 500 también a A y se contaban como cubiertos (`01_…`). Se agregaron fixtures a 5 (`POST/DELETE /push-tokens`, `POST /personal/import`, `POST /personal/sap/importar-excel`, `POST /cadenas-custodia/generar`) y `GET /monitoreo/analisis-datos/reporte` queda en EXCEPCIONES con su motivo: sin Redis ni el worker PDF responde 503 a todos, así que se declara como **no probado**.
- `docs/ht-22-aislamiento-tenants.md` describe la regla.

## Resultados (PostgreSQL local desechable)
| Archivo | Qué muestra | Resultado |
|---|---|---|
| 00_clasificador_CP-276.txt | Regla nueva y control negativo con la regla anterior | 0 / 2 |
| 01_suite_regla_nueva_antes_de_fixtures.txt | La regla detecta los 6 endpoints que daban 500 a A | salida 2 |
| 02_seis_endpoints_con_fixtures.txt | Los 5 con fixture llegan al servicio; 0 fugas | salida 0 |
| 03_suite_completa_salida0.txt | Suite completa: 461 endpoints, 433 llegan, 0 fugas | salida 0 |
| 04_mutacion_listado.txt | Listado de usuarios sin filtro (CP-277) | salida 1 (fuga detectada) |
| 05_mutacion_edicion.txt | Edición de usuarios sin control (CP-277) | salida 1 (fuga detectada) |
| 06_mutacion_alta_sin_rls.txt | Alta en otro proyecto, sin RLS (CP-277) | salida 1; `POST /usuarios` FUGA_ESCRITURA, ausente en el control sin RLS del 01/12 |

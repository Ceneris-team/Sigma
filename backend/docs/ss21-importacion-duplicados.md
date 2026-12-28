# SS-21 · HU-19 · Reimportación tras resolver duplicados

El monitorista revisa el lote en Análisis de gases → Importar. Si varias series equivalentes están activas, debe resolver la ambigüedad. Cancelar la confirmación conserva la selección. Confirmar desactiva el equipo elegido y vuelve a consultar el catálogo.

Cuando hay historial en varias variantes, el importador busca cada lectura por gas, serie, fecha local, valor y unidad. Solo consulta variantes del mismo programa y origen. Prioriza la serie activa si hay varias coincidencias. Si la lectura ya existe, la actualización mantiene su identificador y agrega la procedencia del archivo. Las mediciones nuevas quedan en la serie activa. Con un único historial se conserva la regla de DEF-52.

La corrección previene nuevas repeticiones. No borra registros duplicados anteriores ni reescribe archivos históricos.

## Verificación local

- CA-1 y CA-3. Las pruebas de identificación y HTTP cubren coincidencia, ambigüedad, autorización y resolución.
- CA-2 y CA-4. En `detectores-ss21.integration.spec.ts` se conservaron los 62 identificadores tras reimportar 31 lecturas. Al incluir una nueva quedaron 63, con la última asociada al detector activo.
- Los cinco casos CP-464 a CP-468 de la suite de QA en `origin/qa_jorge` pasaron en PostgreSQL local al ejecutar CP-464 como una expectativa normal de éxito.

## Nota de versión · OBS-234

El administrador de cada espacio debe revisar los roles personalizados editados antes de la migración 0152 y otorgar `campo:gases_importar` solo a quienes deban importar. No es necesario conceder revisión de fichas.

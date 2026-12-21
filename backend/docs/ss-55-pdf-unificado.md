# SS-55 · HT-32 · Generación PDF oficial unificada

Entrega de desarrollo: 14/12/2026 (Lima). Rama: `feat/HT-32-Unificar-generación-documentos-PDF`.
Base: `db93043d680d63fe53576c0d451679fb7a88988f`. Evidencia local sobre cambios de trabajo, pendiente de commit y PR.

## Cambios

Se reutiliza el worker independiente de ADR-007 y su cola privada BullMQ/Redis. La cadena HTML se extrae del servicio de negocio a `src/pdf-worker/cadena-html.ts`. La API conserva sus endpoints y delega; el renderer HTML solo abre Chromium dentro del contexto de un trabajo del worker. El readiness del proceso utiliza ese mismo contexto.

Se mantienen los layouts especializados existentes en adaptadores dentro del worker, incluyendo Excel/PDF, informes, formularios dinámicos y reporte de gases. La entrega unifica el servicio de generación; no declara convertidos todos los layouts a HTML. La escritura posterior de metadatos/identidad/firma mantiene sus contratos y una descarga firmada conserva sus bytes.

El frontend ya utilizaba descargas del backend y pdf.js para lectura. No hubo que retirar un generador activo: se reforzó el control AST para impedir imports de motores de escritura, subrutas, imports dinámicos e impresión del navegador. No recorre cachés `.next-*` ni dependencias instaladas.

## Trazabilidad

| CA / subtarea | Implementación | Validación local |
| --- | --- | --- |
| CA-01 / SS-160 | HTML/Playwright en proceso propio; cola y target Docker existentes; bloqueo de invocación local del renderer. | Contratos y aislamiento de contexto probados. Chromium real no pudo arrancar en este entorno. |
| CA-02 / SS-161 | Delegación de los 17 métodos de cadena, informes y hojas; conservación de formatos y bytes; inventario de frontend. | Auditoría de 461 archivos sin generadores; pruebas de delegación y conservación de plantillas. |
| CA-03 / HT-32-T03 | Benchmarks comparables con una y dos réplicas, continuidad tras retirar una y resumen estricto de métricas API. | Preparado para ejecutar; **sin p95 válido ni escalado operativo acreditado localmente**. |
| CA-04 / SS-163 | [ADR-009](../../docs/adr/SIGMA_ADR009PDFUnificado_v1.0.md) e índice actualizado. | Disponible para revisión; no se atribuye aprobación arquitectónica. |

## Evidencia ejecutada

| Comprobación | Resultado |
| --- | --- |
| Backend `npm run build` | Código 0. Incluye comprobación de tipos y compilación de los scripts de medición. |
| Regresión seleccionada Jest | **74/74**, ocho suites, sin omisiones. Reporte: `.artifacts/ss55/jest-regresion.json` desde la raíz del repo. |
| Tests de scanner y p95 | **8/8**. Ver `scripts/verificar-pdf-frontend.test.mjs` y `scripts/resumir-p95-cadenas.test.mjs`. |
| Auditoría frontend | **461 archivos**, cero hallazgos. Reporte: `.artifacts/ss55/frontend-inventario.json`. |
| Intento de pruebas de Chromium real | Tres casos de renderizado fallaron al abrir el navegador; el caso de compatibilidad Excel/PDF sí pasó. El reporte `.artifacts/ss55/jest-renderizado.json` contiene también las tres pruebas aprobadas del interceptor: cuatro aprobadas y tres fallidas en total. |
| Intento de benchmark de procesos | `.artifacts/ss55/render-local.json`: estado fallido, cero fases medidas, `p95EndpointApiMs: null`. |

Las pruebas de transporte utilizan dobles para comprobar el contrato; sus tiempos sintéticos no se presentan como rendimiento. La regresión de plantillas usa generación PDF real mediante el adaptador existente, sin convertirla en una prueba de Chromium.

Docker no pudo conectar con `dockerDesktopLinuxEngine` y WSL no está instalado. Tanto Edge como Chrome se cerraron al arrancar con un error de Crashpad/canalización dentro del entorno restringido. No se desactivó el sandbox local ni se fabricó una captura o un número de p95 para dar el criterio por aprobado.

## Ejecutar pruebas de código

Desde `backend`:

```powershell
npm.cmd run build
node --test scripts/verificar-pdf-frontend.test.mjs scripts/resumir-p95-cadenas.test.mjs
node scripts/verificar-pdf-frontend.mjs
npx.cmd jest --runInBand --runTestsByPath src/pdf-worker/contrato.spec.ts src/pdf-worker/cliente.spec.ts src/pdf-worker/html.spec.ts src/pdf-worker/delegacion.spec.ts src/pdf-worker/medir-cadena.interceptor.spec.ts src/modules/plantillas-entregables/entregable-pdf.service.spec.ts src/modules/informes/services/pdf-storage.spec.ts src/modules/monitoreo/plantilla-export-ss50.spec.ts
```

Para el navegador real, en un entorno compatible:

```powershell
npx.cmd playwright install chromium
$env:HT44_CHROMIUM_TEST='true'
npx.cmd jest --runInBand --runTestsByPath src/pdf-worker/renderizado.integration.spec.ts
```

`PDF_CHROMIUM_EXECUTABLE_PATH` permite señalar una instalación existente de Chromium. No sustituir un fallo de entorno por resultados simulados.

## Medir una y dos réplicas

Desde `backend`, con Chromium operativo:

```powershell
npm.cmd run test:ht32
```

Este benchmark local inicia procesos Node independientes, con el dispatcher y Playwright reales. Emplea IPC de prueba, no Redis. Genera 40 cadenas sintéticas de 30 filas por fase, con concurrencia 2. Registra p95, capacidad y PID de las réplicas, retira una y comprueba continuidad. No incluye consultas ni almacenamiento del endpoint de negocio. Reporte: `backend/docs/evidencias/SS-55_render-local.json`.

Para medir también BullMQ/Redis, desde `backend`, con Docker operativo y un Redis **dedicado de pruebas**:

```powershell
docker run -d --rm --name ss55-redis-pruebas -p 127.0.0.1:16379:6379 redis:8-alpine
$env:HT44_REDIS_URL='redis://127.0.0.1:16379'
$env:SS55_MEDICION='true'
npm.cmd run test:ht44
docker stop ss55-redis-pruebas
```

La prueba exige una dirección Redis local, usa prefijo aleatorio y no ejecuta FLUSHDB/FLUSHALL. Compara 40 solicitudes por fase, verifica actividad de las dos réplicas y continuidad después de retirar una. Reporte: `backend/docs/evidencias/SS-55_cola.json`. Conserva el objetivo previo de menos de 10 s en cada fase. Informa la capacidad observada, sin afirmar escalado lineal.

Los dos benchmarks comienzan después del readiness de Chromium; no certifican tiempo de arranque ni son el p95 completo de la API. Los números deben provenir de los JSON de una ejecución real, sin sustituir errores por ceros.

## P95 del caso de uso completo

El interceptor registra `cadena_pdf_generada` al finalizar `POST /cadenas-custodia/generar`, con duración y resultado. Durante QA, generar al menos 20 cadenas con datos sintéticos en una base/espacio de pruebas, usando la API y los workers reales. Obtener el JSONL de esos eventos del mismo commit y ambiente.

```powershell
node scripts/resumir-p95-cadenas.mjs .\metricas-cadenas.jsonl
```

El resumen exige 20 éxitos, cero fallos, cero muestras inválidas y p95 estrictamente menor a 10 000 ms. El reporte de la cola o el renderer no reemplaza esta evidencia. No se proporcionó un JSONL operativo en esta entrega; el criterio queda pendiente.

## CI, despliegue y cierre

`.github/workflows/pdf-worker.yml` corre en PR y push a develop/main. Conserva el check existente, instala Chromium, dispone de Redis de pruebas, ejecuta controles y mediciones y publica `ss55-worker-pdf`. La API mantiene su imagen sin navegador; el target `pdf-worker` instala Chromium y puede escalar con `docker compose up -d --build --scale pdf-worker=2`.

El worker necesita Redis/prefijo iguales a los de la API y acceso de lectura a los recursos autorizados; no requiere credenciales PostgreSQL/JWT. No basta desplegar solo la API: sin worker disponible la generación devuelve 503.

Para cerrar la historia: adjuntar PR revisado, Actions en verde para el SHA entregado, reportes reales de una/dos réplicas y p95 del caso de uso completo, revisión visual de formatos y aprobación QA/PO. **No marcar SS-55 como Terminado con esta evidencia local solamente.**

## Comentario para Jira

Se implementó la consolidación SS-55 / HT-32: renderer HTML restringido al worker independiente, cadena HTML fuera del servicio de negocio, control del frontend reforzado, pruebas de delegación y benchmarks de una/dos réplicas. Se adjunta ADR-009 y evidencia local: 74 pruebas Jest, 8 controles del scanner/p95 y 461 archivos frontend revisados. Quedan pendientes la medición operativa con Redis/Chromium, el p95 completo de la API y el PR/CI revisado. Los intentos locales de Chromium fallaron por restricciones del entorno y no se presentan como aprobados.

# HT-44 · SIG-88 · Generación de documentos PDF

Entrega local: 24/11/2026. Subtareas SIG-418 a SIG-421. No se han modificado estados ni comentarios en Jira.

## Qué cambió

La API prepara y autoriza los datos, pero ya no ejecuta los renderizadores de PDF oficiales. Envía el trabajo a una cola exclusiva BullMQ/Redis y espera los bytes verificados. Un proceso independiente consume esa cola y puede replicarse sin aumentar la API.

Playwright/Chromium renderiza las cadenas básicas y las plantillas configurables de HU-29. Los formatos especializados existentes se conservan como adaptadores PDFKit dentro del worker: fichas de campo, informes, PDFs de hojas Excel, fichas de formulario dinámico y reporte técnico de gases. **No se ha realizado una conversión completa de esos layouts a HTML.** Un único servicio no equivale todavía a un único motor para todas las familias.

Se conservan los formatos, los recursos privados, la identidad visual de HU-30, los snapshots de HU-29 y el flujo de firma/hash de HU-31. Las versiones ya guardadas y los documentos firmados no se regeneran al descargar.

No se encontró generación oficial de PDF en el frontend; se añadió una comprobación estática para evitar introducir motores de generación conocidos. pdf.js continúa como lector.

## Estado de criterios

| CA / subtarea | Entrega | Estado de comprobación |
| --- | --- | --- |
| CA-1 / SIG-419 | Renderizadores oficiales delegados al worker; frontend con lector PDF. | Auditoría estática y prueba automatizada del frontend aprobadas. Contratos y adaptadores con regresión seleccionada aprobada. |
| CA-2 / SIG-418 y SIG-420 | Proceso propio, cola propia, target Docker propio y réplicas sin puertos. | Configuración y prueba reproducible entregadas. Dos réplicas reales no verificadas localmente. |
| CA-3 / SIG-420 | Métricas y verificador de p95 estricto menor a 10 s. | **Pendiente: no hay medición válida del caso de uso completo.** |
| CA-4 / SIG-421 | ADR-007 registrado e índice actualizado. | Documento disponible; aceptación del Arquitecto pendiente. |

## Arranque con Docker

Desde la raíz del proyecto, con Docker Engine operativo:

```powershell
docker compose up -d --build --scale pdf-worker=2
docker compose ps
docker compose logs pdf-worker
```

El worker recibe REDIS_URL y COLA_TRABAJOS_PREFIJO iguales a los de la API. No necesita DATABASE_URL ni el JWT de la API. Comparte uploads como solo lectura y no publica un puerto.

La API no tiene fallback de generación local: sin worker/Redis, una generación devuelve 503. Por ello se debe desplegar el worker junto a este cambio; no basta con actualizar únicamente la API.

## Arranque sin Docker

Desde backend, con Redis disponible:

```powershell
npm ci
npx playwright install chromium
npm run build
$env:REDIS_URL = "redis://127.0.0.1:6379"
npm run start:pdf-worker
```

Ejecutar la API en otro proceso con la misma URL y prefijo. PDF_WORKER_CONCURRENCIA tiene valor predeterminado 2 y acepta 1–8. PDF_CHROMIUM_EXECUTABLE_PATH permite señalar un Chromium instalado explícitamente. El sandbox de Chromium está activado por defecto; el target Docker configura explícitamente su modo de aislamiento.

## Pruebas

Desde backend:

```powershell
npm run typecheck
node scripts/verificar-pdf-frontend.mjs
node --test scripts/resumir-p95-cadenas.test.mjs
npx jest --runInBand --runTestsByPath src/pdf-worker/contrato.spec.ts src/pdf-worker/cliente.spec.ts src/modules/plantillas-entregables/entregable-pdf.service.spec.ts src/modules/informes/services/pdf-storage.spec.ts src/modules/cola-trabajos/cola-trabajos.service.spec.ts
```

Pruebas reales de Chromium:

```powershell
$env:HT44_CHROMIUM_TEST = "true"
npx jest --runInBand --runTestsByPath src/pdf-worker/renderizado.integration.spec.ts
```

Comprueban: bloqueo de red y scripts, imagen inline, cadena multipágina, plantilla legal larga y compatibilidad de la hoja Excel. Se omiten en la ejecución predeterminada cuando no se habilita HT44_CHROMIUM_TEST. El workflow CI sí las habilita y prepara Chromium.

## Réplicas y p95 del servicio PDF

Usar Redis de pruebas local, nunca la cola de negocio:

```powershell
$env:HT44_REDIS_URL = "redis://127.0.0.1:6379"
npm run test:ht44
```

El helper crea un prefijo aleatorio, arranca dos procesos worker, verifica al menos 40 PDFs de cadenas ficticias de 30 muestras, comprueba que ambas réplicas procesaron solicitudes y retira una para probar continuidad. No usa FLUSHDB ni FLUSHALL. Limpia solo las claves de su cola y termina sus procesos.

Si puede ejecutarse, escribe docs/evidencias/ht44-rendimiento.local.json con cada duración, distribución por réplica y p95 calculado por rango más cercano. Sale con error si p95 ≥ 10 s o no demuestra las dos réplicas. Incluye cola, transporte y render; excluye las consultas y la persistencia del endpoint.

## p95 del caso de uso completo

Generar al menos 20 cadenas con fixtures representativos en un entorno de pruebas y capturar los logs JSONL de la API. El interceptor del endpoint POST /cadenas-custodia/generar registra cadena_pdf_generada, sin datos personales ni contenido del documento. Empieza después de los guards; no incluye el transporte HTTP del cliente. El verificador ignora otras métricas:

```powershell
node scripts/resumir-p95-cadenas.mjs ruta/al/log-api.jsonl
```

Exige al menos 20 éxitos, cero fallos y p95 < 10 000 ms. El log y su resumen deben registrar entorno, carga, tamaños y concurrencia para comparar resultados. No se declara cumplido CA-3 con pruebas unitarias o una muestra de un solo PDF.

## Resultado local y bloqueos

- 65 pruebas backend de contrato, transporte simulado, plantillas, recursos, HT-34 y superficie pública aprobadas.
- 4 pruebas del verificador de p95 aprobadas.
- Adaptador real Excel/PDF: una prueba aprobada dentro de la suite integrada.
- Tres pruebas HTML/Chromium intentadas, sin completar: Chrome instalado falló al iniciar su proceso de crashpad y el Chromium Headless Shell descargado se cerró bajo el entorno restringido.
- Docker no pudo arrancar porque WSL no está instalado.
- Redis portátil verificado por SHA-256 se intentó sin instalar un servicio de Windows; el sistema negó crear los objetos requeridos por MSYS.
- No se dispone de una medición local válida de p95 ni de dos consumidores Redis activos. No se omiten esos pendientes en el cierre.

No se cambiaron permisos del sistema ni se instaló WSL para sortear estas restricciones. Los binarios temporales de QA están fuera del control de versiones.

## Decisión y operación

Ver [ADR-007](../../docs/adr/SIGMA_ADR007PDFWorker_v1.0.md). El despliegue y la revisión visual de formatos reales siguen pendientes para QA. También debe validarse en Linux la imagen Docker, su healthcheck, el cierre con SIGTERM y la continuidad ante la pérdida de una réplica.

Redis debe ser privado, con credenciales/TLS y políticas de almacenamiento acordes al entorno. Los PDF resultantes no se guardan dentro del stream de eventos: utilizan una clave con TTL de 60 segundos y borrado al entregarse. Los trabajos terminados se eliminan al entregar o mediante el barrido del worker; los eventos conservan solamente metadatos.

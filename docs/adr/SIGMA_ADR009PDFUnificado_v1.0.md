# ADR-009 · Servicio único de generación PDF oficial

Versión: 1.0. Fecha: 14/12/2026 (Lima). Historia: **SS-55 / HT-32**. Subtareas: SS-160, SS-161, medición de escalado/p95 y SS-163.

Estado de implementación: implementada sobre la base de ADR-007; validación operativa pendiente. Estado de decisión: implementada observada, pendiente de ratificación. Revisión: responsable de Arquitectura y DevSecOps; aprobación funcional: QA/PO. No se atribuyen aprobaciones a personas.

Base inspeccionada: `db93043d680d63fe53576c0d451679fb7a88988f`. Los cambios de esta entrega aún requieren commit y PR. Complementa ADR-007 y concreta ADR-003; no reescribe sus evidencias históricas.

## Contexto

El repositorio ya separa la API productora del consumidor BullMQ `pdf-oficial-v1`, con Playwright en un proceso independiente y un target Docker propio. El frontend utiliza pdf.js para leer documentos y descarga sus bytes desde el backend. Los adaptadores de formatos especializados ejecutan su layout dentro del worker.

Quedaban puntos por reforzar: el helper HTML podía invocarse fuera del contexto del worker, el control del frontend reconocía pocos generadores y recorría directorios construidos, la medición de carga solo iniciaba dos réplicas sin una fase comparable de una réplica, y el workflow no se ejecutaba hacia develop.

La cadena básica HTML reside ahora en `backend/src/pdf-worker/cadena-html.ts`. Conserva los campos y el contenido del formato previo. El renderizador rechaza invocaciones fuera del worker antes de abrir Chromium; la API conserva su contrato y delega por la cola.

## Opciones

| Opción | Consecuencia |
| --- | --- |
| Generar en navegador o dentro de la API | Acopla consumo de CPU/memoria a sesiones o peticiones y dificulta escalar el renderizado. Se descarta. |
| Servicio HTTP público de renderizado | Añade exposición y un segundo contrato de autenticación. Se mantiene la cola privada existente. |
| Reescribir inmediatamente todos los formatos auditados en HTML | Requiere referencias visuales aprobadas para cada formulario y firma. No se modifica el contenido de esos formatos en esta entrega. |
| Worker privado con HTML/Playwright y adaptadores de compatibilidad | Unifica el servicio de ejecución y permite retirar capacidad sin reiniciar la API. Es la opción implementada. |

## Decisión

1. La API autentica, autoriza y consulta datos con el tenant de la sesión. Produce un sobre versionado; no ejecuta el layout ni Chromium.
2. El worker consume la cola privada y renderiza HTML mediante Playwright, con un contexto nuevo por trabajo, JavaScript deshabilitado, sin red ni descargas. La preparación de readiness usa el mismo contexto de worker.
3. Las cadenas HTML y los entregables configurables utilizan Playwright. Los formatos oficiales especializados mantienen sus adaptadores PDFKit dentro del mismo worker hasta contar con una equivalencia visual aprobada. **Servicio unificado no significa conversión de todos los formatos antiguos a HTML.**
4. Los contratos oficiales conservan sus rutas, tenant, UUID, SHA-256 y bytes. Las operaciones de identidad, firma, metadatos y almacenamiento posteriores conservan sus contratos. Una descarga firmada no vuelve a renderizar el documento.
5. Sin Redis o worker disponible, la API falla con 503, sin fallback de renderizado local. Los resultados en Redis tienen TTL y el cliente verifica contexto e integridad.
6. El frontend no incorpora motores de escritura ni `window.print()` para producir PDF oficiales. El control AST revisa código de aplicación y dependencias runtime; permite pdf.js de lectura y descargas del backend.
7. El workflow PDF conserva el check existente y corre en PR y push hacia develop y main. Publica inventario y mediciones como artefactos del SHA ejecutado.

## Escalado y métricas

El target `pdf-worker` instala Chromium y no necesita iniciar Nest ni disponer de credenciales de base de negocio. Puede replicarse con `docker compose up -d --build --scale pdf-worker=2`; la API permanece como productor. El volumen uploads es de solo lectura para el worker.

Se distinguen tres mediciones:

| Nivel | Herramienta | Qué mide |
| --- | --- | --- |
| Renderer aislado | `npm run test:ht32` | Dispatcher y Playwright reales en procesos Node separados, transporte IPC de benchmark. Compara una y dos réplicas y retira una. No incluye Redis ni API de negocio. |
| Servicio encolado | `SS55_MEDICION=true npm run test:ht44` | BullMQ/Redis y worker reales. Fases comparables de una y dos réplicas, p95, capacidad y continuidad al retirar una. No incluye consultas/persistencia de la cadena. |
| Caso de uso de API | Interceptor `cadena_pdf_generada` y `resumir-p95-cadenas.mjs` | Preparación autorizada, consultas, cola, renderizado y persistencia del endpoint `POST /cadenas-custodia/generar`. |

Los benchmarks usan cadenas sintéticas de 30 filas, concurrencia global de 2 y 40 solicitudes por fase de forma predeterminada. Se registran las muestras individuales y los procesos. La capacidad observada se informa: no se inventa una mejora de velocidad ni se exige que sea lineal en un equipo limitado por CPU.

El p95 utiliza rango más cercano. Se conserva el objetivo existente de ADR-007: **menos de 10 000 ms**, con al menos 20 casos completos, sin fallos ni métricas inválidas. Un p95 del renderer o de la cola no acredita por sí solo el p95 de la API. El reporte no descarta silenciosamente muestras inválidas para aprobar.

## Consecuencias

Se conserva un único contrato y lugar de ejecución para PDF oficiales, sin cambios de datos ni migraciones. El despliegue depende de Redis, Chromium y al menos un worker sano. Escalar y medir requiere infraestructura disponible. El mantenimiento visual de los adaptadores especializados sigue siendo una deuda explícita; convertirlos requiere retest por formato y por firma.

El análisis estático es preventivo y no analiza código construido dinámicamente en tiempo de ejecución. No sustituye la revisión del PR.

## Evidencia y límites

Ver [entrega de SS-55](../../backend/docs/ss-55-pdf-unificado.md). La inspección del frontend revisó 461 archivos y no detectó generadores. Las pruebas de delegación, contexto, transporte y resumen no equivalen a mediciones operativas.

En este entorno, Docker Engine no está iniciado, WSL no está instalado y Chrome/Edge se cierran durante el arranque bajo las restricciones locales. No se han fabricado números de p95 ni acreditado dos réplicas reales. El benchmark guarda un resultado fallido y `p95EndpointApiMs: null` cuando no puede medir.

## Verificación y revisión

Antes del cierre: ejecutar el workflow con Redis/Chromium, adjuntar sus reportes de ambas fases, recoger al menos 20 métricas reales del endpoint de cadenas y verificar el p95 completo. Revisar visualmente los formatos y obtener revisión de PR y aceptación QA/PO. Revisar esta decisión si cambian el contrato de cola, motor, políticas de aislamiento o firma.

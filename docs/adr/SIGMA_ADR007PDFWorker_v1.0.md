# ADR-007 · Worker independiente para documentos PDF

Versión: 1.0. Fecha: 24/11/2026. Historia: HT-44 / SIG-88. Subtareas: SIG-418, SIG-419, SIG-420, SIG-421. Catálogo declarado: #69.

Estado: implementado en código; verificación operativa y aceptación del Arquitecto pendientes. No supone aprobación de QA ni cumplimiento demostrado del p95.

## Contexto

Los PDF oficiales se construían en backend mediante PDFKit, con contratos y formatos por familia. El frontend utiliza pdf.js para lectura. La cola HT-34 puede consumir trabajos dentro de la API; reutilizar sin cambios ese consumidor no permitiría escalar PDF de forma independiente.

Los formatos Excel oficiales contienen celdas combinadas, fotos, firmas, anclas y tamaños de papel específicos. Sustituir todos sus diseños sin referencias visuales supondría una regresión de negocio. HU-29 conserva las versiones de plantillas y HU-31 exige que los bytes firmados permanezcan inmutables.

## Decisión

Separar productor y consumidor:

1. La API autoriza y consulta los datos con el tenant de la sesión. Envía un sobre cerrado y versionado a la cola exclusiva `pdf-oficial-v1`, usando el Redis y prefijo de HT-34.
2. El proceso `pdf-worker/main` consume esa cola. No arranca Nest/API ni necesita credenciales de PostgreSQL. Solo recibe datos preparados y, cuando procede, recursos del volumen uploads de solo lectura.
3. El motor HTML utiliza Playwright 1.65.1 y Chromium. Cada trabajo dispone de un contexto nuevo, sin JavaScript, descargas, service workers ni acceso de red. Las imágenes autorizadas se convierten a PNG inline.
4. Las cadenas básicas y las plantillas configurables HU-29 se renderizan con HTML/Playwright. Los formatos existentes de fichas, informes, hojas Excel y reportes de gases conservan sus adaptadores PDFKit, ejecutados exclusivamente dentro del mismo worker. No se duplican sus layouts en la API.
5. La API no tiene un modo de renderizado local de respaldo. Sin Redis/worker, responde 503. Las descargas de archivos ya generados o firmados conservan sus bytes.
6. La escritura de archivos, metadatos de versión, identidad visual, firma y hash mantiene los contratos existentes. Son pasos posteriores al renderizado; no se modifican los PDF firmados al descargarlos.

Este ADR unifica el servicio y el lugar de ejecución. **No declara que todos los formatos antiguos estén reescritos en HTML.** La conversión del resto de adaptadores requiere equivalencia visual con sus formatos de referencia antes de retirar PDFKit.

## Contrato y aislamiento

El sobre incluye versión, UUID de trabajo, tenant, tipo/método de una lista permitida, argumentos y vencimiento. No admite rutas de módulos ni nombres de funciones privados suministrados por el usuario. Los límites son 12 MiB de entrada y 20 MiB de PDF.

El contexto de ejecución del worker se mantiene mediante AsyncLocalStorage; no existe una variable de entorno que habilite renderizado local en la API. El consumidor no realiza escrituras de negocio y utiliza un intento por solicitud. Un trabajo recuperado por BullMQ después de una caída puede ejecutarse nuevamente sin crear filas de negocio.

El cliente comprueba el UUID, tenant, encabezado PDF y SHA-256 de la respuesta. Los bytes resultantes se guardan en una clave Redis con TTL de 60 s y se borran al entregarlos; no se incluyen en el stream de eventos de BullMQ. Los trabajos se eliminan al entregarse; el worker también limpia los terminados/fallidos antiguos. Los datos pendientes de Redis requieren la protección operativa del broker y su almacenamiento.

## Escalado y operación

La API solo crea Queue y QueueEvents. El worker crea Worker, con concurrencia configurable de 1 a 8. Las réplicas se despliegan sin puertos públicos ni container_name fijo. En Compose:

```powershell
docker compose up -d --build --scale pdf-worker=2
```

La imagen worker es un target separado que instala Chromium; la imagen de API no instala el navegador. El healthcheck comprueba un heartbeat, publicado solo después de una prueba inicial de Chromium y la conexión del consumidor. El worker tiene filesystem de solo lectura, volumen uploads de solo lectura y directorio temporal efímero.

El contenedor usa un usuario sin privilegios y sandbox de Chromium desactivado explícitamente por compatibilidad con el aislamiento del contenedor. Fuera del contenedor, el valor predeterminado mantiene el sandbox de Chromium. No se desactiva como mecanismo para sortear restricciones del entorno local.

## Rendimiento

Hay tres métricas diferenciadas:

- `pdf_renderizado`: tiempo de renderizado dentro del worker.
- `pdf_finalizado`: cliente, cola, transporte y renderizado.
- `cadena_pdf_generada`: caso de uso completo del endpoint generar, incluidos consultas, metadatos, identidad, hash y guardado.

`scripts/qa-ht44.ts` inicia dos procesos worker, solicita al menos 20 cadenas ficticias, verifica PDF real, comprueba actividad de las dos réplicas y retira una para comprobar continuidad. Su p95 es de cola a bytes PDF, sin consultas ni persistencia del endpoint.

`scripts/resumir-p95-cadenas.mjs` verifica el caso de uso completo a partir de métricas de la API. Exige al menos 20 solicitudes exitosas, cero fallos y p95 estrictamente menor a 10 000 ms. Un resultado rápido del renderer por sí solo no cierra CA-3.

## Alternativas consideradas

- Consumir PDF en la cola genérica dentro de la API: mantiene acoplado el escalado y se descarta.
- Servicio HTML con endpoint HTTP público: añade una superficie innecesaria; se utiliza una cola privada.
- Reescribir de una vez todos los formatos: impide demostrar fidelidad con las referencias no disponibles; se conservan adaptadores dentro del worker.
- Mantener un fallback síncrono: ocultaría un despliegue incompleto y consumiría recursos de la API; se descarta.

## Evidencia y límites

Las pruebas de contrato, transporte simulado, recursos privados, plantillas y regresión HT-34 están automatizadas. Hay pruebas de Chromium real y un workflow CI con Redis, instalación de Chromium, dos procesos worker y artefacto de rendimiento.

La ejecución local no demostró el escalado ni el p95: no hay WSL para Docker, Redis portátil falla por permisos de objetos del sistema y Chromium se cierra al arrancar bajo el entorno restringido. Estas restricciones no se convierten en resultados aprobados. Consultar la [entrega y pasos de QA](../../backend/docs/ht44-worker-pdf.md).

El ADR-003 conserva su contexto histórico. ADR-007 concreta la separación de procesos y el motor HTML; la aceptación arquitectónica y la revisión visual siguen pendientes.

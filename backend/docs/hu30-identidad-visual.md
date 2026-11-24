# HU-30 · SIG-106 · Identidad visual de la organización

Entrega local del 24/11/2026. Subtareas SIG-490, SIG-491 y SIG-492. La aprobación de SIG-493 corresponde a QA; este documento no cambia estados de Jira.

## Alcance y uso

En el panel del espacio → Configuración → Identidad de la organización, el administrador del espacio o el owner puede elegir logo, encabezado, pie y dos colores. La portada del proyecto sigue siendo una configuración independiente.

El formulario muestra una composición de interfaz con los valores sin guardar. «Vista previa PDF» genera un PDF de ejemplo que se muestra en la misma pantalla. «Vista previa Excel» descarga un libro de ejemplo. Ambas operaciones validan el contenido en backend y no escriben la configuración. Modificar cualquier campo invalida la confirmación de vista previa; el botón Guardar se habilita después de una vista previa válida.

La identidad se guarda en PostgreSQL, en organizaciones.configuracion.identidadVisual. La actualización usa jsonb_set para conservar las demás opciones y registra una auditoría en la misma transacción. No necesita una migración nueva. La navegación devuelve la marca guardada; el frontend invalida su caché al guardar y conserva su mecanismo de actualización periódica y por foco para otras sesiones.

## Criterios y evidencia

| Criterio | Implementación | Comprobación |
| --- | --- | --- |
| CA-1 / SIG-490 | Logo y color principal en el shell; encabezado y pie; color secundario en el pie. Marca persistida y aplicada a PDF y Excel. | PostgreSQL con rol de aplicación sin superusuario ni BYPASSRLS; regeneración desde una instancia nueva del servicio; aislamiento entre dos organizaciones. Pruebas de archivos reales con pdf-lib y ExcelJS. |
| CA-2 / SIG-491 | Vista previa local de interfaz y endpoints de ejemplo PDF/Excel con los valores del borrador. | Pruebas HTTP sobre el controlador real: respuestas PDF/Excel y ninguna llamada al guardado durante la previsualización. |
| CA-3 / SIG-492 | Inspección del contenido real con sharp, no solo del MIME declarado. | PNG y JPEG válidos, MIME falso, contenido inválido, URL remota, SVG, exceso de bytes y exceso de dimensiones. |

Los endpoints de configuración requieren sesión y rol owner/administrador. El administrador solo administra su espacio. El servicio comprueba además el tenant efectivo antes de leer o escribir la marca, porque la tabla raíz de organizaciones admite lecturas compartidas por diseño. El owner administra otros espacios mediante el interceptor de plataforma existente.

## Integración de archivos

- Fichas individuales de monitoreo: el punto común VersionAgenteExportService aplica identidad a PDF y Excel y después conserva la definición del agente.
- Cadenas de custodia: se aplica al generar el PDF, antes de escribir el archivo y calcular su SHA-256. La firma y la descarga del PDF firmado conservan su flujo y sus bytes.
- Informes técnicos: se aplica al generar el PDF, incluida la previsualización y las plantillas de HU-29. La descarga de una versión ya almacenada conserva ese archivo.
- Excel de fichas, base de datos, exportaciones por agente en segundo plano, avance de informes y catálogos maestros: incluidos.
- No se modifica Word ni se personalizan archivos originales de terceros adjuntados a una ficha.

En PDF se amplía el lienzo para añadir bandas de encabezado y pie. No se pinta encima de las mediciones ni se desplazan las coordenadas de los enlaces existentes. El logo mantiene su proporción. Los textos de encabezado y pie se recortan visualmente al ancho disponible; la fuente Helvetica utilizada admite español y sustituye otros caracteres fuera de su repertorio por «?».

En Excel se añade una hoja visible «Identidad organizacional», con logo y colores; se aplican color de pestañas y encabezados/pies de impresión a las hojas. Se mantiene la primera hoja y no se desplazan celdas, fórmulas ni tablas oficiales. Los logos de Excel se muestran en la hoja de identidad; no se insertan sobre datos de las hojas originales.

Cambiar la identidad afecta a nuevos archivos generados. No reescribe versiones históricas, trabajos Excel ya terminados ni documentos firmados. Los espacios sin identidad configurada mantienen los archivos originales sin transformación.

## Validación del logo

- PNG o JPEG estático; no SVG, GIF, URL remota ni rutas del servidor.
- Máximo 2 MiB del archivo original y 4096 × 4096 píxeles.
- Se decodifica y vuelve a codificar como PNG, eliminando metadatos.
- Se reduce proporcionalmente hasta 1024 × 1024 píxeles sin ampliar imágenes pequeñas.
- Encabezado y pie: máximo 160 caracteres, sin controles ni saltos de línea.
- Colores: #RRGGBB. La interfaz conserva los ajustes de contraste de su tema.

## API

Bajo /configuracion-espacio/:codigo:

- GET identidad: configuración guardada o null.
- PUT identidad: reemplaza la identidad con logo, encabezado, pie, primario y secundario.
- POST identidad/previsualizar/pdf: PDF de ejemplo sin persistencia.
- POST identidad/previsualizar/xlsx: Excel de ejemplo sin persistencia.

Los dos endpoints de vista previa envían Cache-Control: private, no-store. Ningún endpoint nuevo es público.

## Verificación reproducible

Desde backend:

```powershell
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/modules/identidad/identidad.spec.ts src/modules/identidad/identidad.http.spec.ts src/modules/monitoreo/version-agente-export.service.spec.ts src/modules/catalogos/libro-catalogos.spec.ts src/modules/configuracion-espacio/preset-export.guard.spec.ts src/modules/roles-tenant/rol-tenant-permisos.guard.spec.ts src/modules/auth/endpoints-publicos.spec.ts
npm run test:hu30
node node_modules/typescript/bin/tsc --noEmit -p tsconfig.build.json
```

El helper test:hu30 usa exclusivamente PostgreSQL local, crea sigma_hu30_test solo si no existe, prepara el esquema y las políticas, crea un login temporal miembro de sigma_app y elimina únicamente lo que creó al terminar. No migra la base de negocio.

Resultado: 53 pruebas unitarias/HTTP/regresión backend aprobadas, más una prueba integrada con PostgreSQL y cuatro pruebas de actualización de navegación frontend: 58 en total. Comprobaciones TypeScript backend/frontend aprobadas.

## Pendiente para QA

No se ejecutó Playwright ni una revisión visual interactiva del panel en un navegador. QA debe revisar la presentación con logos anchos/altos, temas claro/oscuro, distintos lectores PDF y Excel, la impresión y la generación completa de entregables con datos representativos. No se probó producción ni se declara cerrada la historia.

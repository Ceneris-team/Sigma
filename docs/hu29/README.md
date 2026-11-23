# HU-29 · Plantillas de entregables

**SIG-105 · Rama Ccasani · 10 de noviembre de 2026**

La administración del espacio permite ajustar las cadenas de custodia y los informes técnicos: título, secciones visibles, orden, nombres de secciones, textos legales y tratamiento de datos vacíos. Cada guardado crea una revisión. Los informes emitidos conservan su formato aunque se cambie la plantilla después.

**Estado: cuatro criterios verificados localmente y en CI.** [Resultado y evidencias](VALIDACION.md) · [Ejecución remota aprobada](https://github.com/Ceneris-team/Sigma/actions/runs/42901283145).

## Uso

1. Entrar como administrador del cliente u owner.
2. Abrir **Configuración del proyecto → Configuración → Plantillas de documentos**.
3. Elegir **Informe técnico** o **Cadena de custodia**.
4. Seleccionar la **Plantilla base** o un agente. Los campos sin ajuste propio siguen la base del espacio.
5. Ajustar los textos; subir/bajar secciones; marcar las que deben aparecer. Elegir si se omiten campos vacíos.
6. Consultar **Vista previa con datos de ejemplo**. Se genera en el servidor y se muestra con el visor integrado; no guarda revisiones ni documentos oficiales.
7. Pulsar **Guardar nueva versión**. El historial permite cargar ajustes antiguos y guardarlos como una revisión nueva.
8. Generar el informe o la cadena desde su flujo habitual. El PDF contiene la versión en el pie de cada página, en sus metadatos y en el adjunto `plantilla-sigma.json`.

Los valores `0` y `false` se conservan como **0** y **No**. La omisión afecta a null, datos ausentes y textos vacíos; una sección completamente vacía se omite cuando está activada esta opción. Un texto legal vacío explícito permite borrar el texto heredado; restablecer el ajuste vuelve a heredarlo.

**Documentos emitidos:** descargar un informe nuevo devuelve el mismo archivo de esa versión. Para incorporar cambios posteriores de datos o de formato hay que generar una nueva versión. Cada informe utiliza un nombre de archivo único para evitar sobrescribir emisiones anteriores.

## Herencia y versiones

| Nivel | Comportamiento |
|---|---|
| Base inicial v0 | Configuración incorporada al motor `sigma-entregables-1`. Sin revisiones guardadas se conserva el generador tradicional, añadiendo su identificación de plantilla a las nuevas emisiones. |
| Base del espacio | Cambios compartidos por los agentes de ese programa y tipo de documento. |
| Ajustes del agente | Solo reemplazan propiedades explícitas. El resto sigue las actualizaciones de la base. |
| Snapshot del documento | Copia completa de configuración efectiva, IDs y números de ambas revisiones, programa, agente y motor. Queda congelada en la BD y dentro del PDF. |

El formato configurable usa un renderizador de secciones con los datos de proyecto, resultados/muestras, sustento, evidencias disponibles y responsables. Su vista previa utiliza ese mismo renderizador. Las fichas de campo especializadas y las exportaciones Excel conservan sus flujos existentes; esta HU configura cadenas e informes.

La base y los ajustes son independientes para informe y cadena. Restablecer ajustes crea otra revisión al guardar; no borra el historial. Un guardado con una revisión antigua devuelve **409** para evitar perder cambios de otro administrador o de la base.

## Seguridad y persistencia

- API autenticada, limitada a owner y administradores del programa solicitado. Un administrador de otro tenant recibe 403; un agente ajeno o un documento fuera de su espacio devuelve 404.
- Configuración de esquema cerrado y texto plano: no acepta código, consultas ni ubicaciones externas de recursos.
- Revisiones append-only con transacción, bloqueo por espacio/tipo y unicidad por ámbito/versión. La BD impide editar revisiones o sustituir un snapshot emitido.
- Claves compuestas por tenant y trigger de pertenencia del agente al programa. La eliminación autorizada de un espacio demo puede completar su cascada.
- La vista previa usa únicamente datos ficticios y responde con `Cache-Control: no-store`.
- `informe_versiones.plantilla_snapshot` y `cadenas_custodia.plantilla_snapshot` identifican la configuración emitida. Los documentos históricos sin snapshot no se etiquetan retroactivamente como si hubieran usado una plantilla nueva.

Si un informe histórico se vuelve a renderizar mediante su ruta anterior, el nuevo PDF se identifica como formato inicial v0 y se guarda ese snapshot. Las descargas posteriores conservan ese archivo; la plantilla actual se usa al solicitar una nueva versión del informe.

## Instalación y pruebas

Base existente: ejecutar el proceso habitual `npm run db:migrate` desde `backend`. Se incorporó `0121b_plantillas_entregables.sql` (antes `0121_plantillas_entregables.sql`, renumerada en HT-29), idempotente y aditiva. No se debe utilizar el bootstrap demo sobre una base de producción.

Base nueva de Docker: el esquema y los triggers se incluyen automáticamente en la construcción y el bootstrap. Si ya existe un volumen de la demo anterior, HT-30 rechaza un cambio de modelo para protegerlo. Para probar esta HU sin tocar esos datos:

```powershell
$env:SIGMA_WEB_PORT='3002'
$env:SIGMA_API_PORT='3003'
docker compose -p sigma-hu29 up -d --build --wait
$env:HU29_COMPOSE_PROJECT='sigma-hu29'
node scripts/docker/hu29.mjs
```

El entorno de pruebas se abre en `http://localhost:3002`. Sus cuentas ficticias y la consulta de la contraseña siguen la [guía Docker](../ht30/README.md), usando `-p sigma-hu29` en los comandos Compose.

El script solo acepta las composiciones demo `sigma-local` y `sigma-hu29`; verifica `SIGMA_LOCAL_DEMO=true` antes de insertar datos ficticios. Crea documentos, fichas y un usuario lector de prueba; no se ejecuta contra producción. Los resultados locales quedan fuera de Git en `.artifacts/hu29`.

El workflow **Contenedores HT-30** ejecuta las 28 pruebas de modelo/PDF y el escenario HTTP de HU-29 después del smoke inicial. Guarda el artefacto **hu29-plantillas** con reporte y tres PDFs ficticios. Los cambios exclusivamente documentales no reconstruyen contenedores; el escaneo del historial sigue activo.

## Dependencia HT-44

El backlog define HT-44 como un worker HTML→PDF independiente con Playwright, escalado y medición p95. Esa arquitectura todavía no existe en el estado inspeccionado. HU-29 utiliza la generación de PDF del servidor actual y separa resolución/versionado de plantillas del renderizador. Sus criterios funcionales se prueban en este entorno; esto no acredita el cierre de HT-44 ni sus métricas. Tras migrar el motor, conservar los snapshots, la revisión del motor y las pruebas de contenido/aislamiento.

## Trazabilidad

| Subtarea Jira | Implementación y evidencia |
|---|---|
| SIG-486 / HU-29-T01 | Modelo, tabla de revisiones, resolución base/agente y editor. |
| SIG-487 / HU-29-T02 | Preview del servidor, visor integrado y omisión configurable de vacíos. |
| SIG-488 / HU-29-T03 | Snapshot congelado, identificación en cada PDF y descarga estable por versión. |
| SIG-489 / HU-29-T04 | [Validación, errores y evidencias](VALIDACION.md), pruebas automáticas y CI. |

Fuente de identificadores: exportación `Jira.csv` proporcionada por el usuario. No se modifican estados ni comentarios de Jira automáticamente.

# SS-25 · HU-25 · Importar exportaciones de Hanwei

## Entregable y alcance

Se agrega Hanwei al registro de parsers, a la detección del navegador y al flujo
de identificación/importación existente. Se aceptan libros Excel binarios XLS y
XLSX con la estructura revisada. No se necesita convertir el archivo a CSV.
No se ejecutó una importación en producción ni una migración de datos.

El usuario entra a **Análisis de gases → Importar → Hanwei**, elige el archivo,
resuelve el detector cuando se solicita y confirma la revisión de cadencia cuando
corresponde. El resultado informa las filas válidas, omitidas y sus motivos.

## SS-89 · Archivo real revisado

- Archivo: `DATOS_HANWEI.xls`, 9 042 944 bytes; formato binario OLE/BIFF8.
- SHA-256: `70e205b67784000cc6b7862d80ed437123b7b9031171d6dded2d7ab65e60ba18`.
- Hoja `Sheet1`: `A1:I60241`, un encabezado y **60 240 filas de datos**.
- Cinco gases configurados: NO2, NO, LEL, SO2 y CO; unidades observadas: ppm y %LEL.
- `Serial Number` contiene únicamente una coma: no identifica al detector.
- `Operator` contiene caracteres de control: no se usa como nombre de trabajador.
- El canal 5 tiene gas y unidad vacíos: **10 040 filas** sin medición identificable.
- Dos filas indican `Alarm = OL` y `Value = 0`: se apartan de las concentraciones
  utilizables y se informa su motivo; no se interpretan como ausencia de gas.
- Existen 35 valores decimales escritos con coma. Se leen como números sin alterar
  la unidad. Cero y valores negativos finitos se conservan cuando la fila es válida.
- Rango interpretado: `2025-06-16T16:55:00` a `2027-07-10T08:42:34`.
  **La fuente contiene fechas de 2027**; corresponde revisar el reloj/configuración
  del detector antes de usar esos periodos. El parser no cambia fechas válidas para
  hacerlas coincidir con la fecha actual.

El extracto versionado `fixtures/hanwei-ejemplo-sanitizado.json` conserva las
columnas y filas representativas del archivo real (con su número de fila original).
Se sustituyó solamente Operator por `OPERADOR_PRUEBA`. El archivo completo original
no se incorpora a Git.

## Mapeo de campos

| Columna Hanwei | Destino y regla |
| --- | --- |
| Serial Number | `equipo`, si es una serie válida. Si todas las series son inservibles, exigir selección explícita del catálogo del espacio o registro confirmado. |
| Operator | `usuario`, máximo 200 caracteres; si tiene controles, guardar null e informar el motivo. El original conserva el valor fuente. |
| Location | `zona`, como texto; no inventar coordenadas GPS. |
| Channel | Contexto de la fila en el original. No se deduce un gas por número de canal; manda Gas. |
| Gas | Código del gas en mayúsculas, máximo 20 caracteres. Sin gas no se genera una medición. |
| Unit | ppm y %LEL se conservan. ppb se convierte explícitamente a ppm (valor / 1000), informándolo para compararlo con límites en ppm. %vol se admite para O2; %LEL para LEL. El original conserva la unidad fuente y no se inventan límites. |
| Alarm | Estado conservado como evento `Hanwei: High`, `Low`, `STEL` o `TWA`; Normal no genera alarma. OL se informa como dato no utilizable. |
| Value | Número finito: decimal con punto o coma, cero y negativos. Texto vacío, NaN y contenido no numérico se omiten con aviso. |
| Date | `fechaLocal`, sin zona ni desplazamiento horario; DD/MM/AAAA HH:mm:ss o ISO. También se leen celdas de fecha y seriales de Excel, incluido calendario de 1904. |

STEL y TWA en Alarm son **etiquetas**, no promedios medidos: no se rellenan
`stelEquipo` ni `twaEquipo` con el campo Value. Los límites de norma se mantienen
en el flujo de configuración existente.

## SS-90 y SS-91 · Validación e integración

- Se buscan los encabezados entre las primeras 20 filas de cada hoja.
- Se exigen las nueve columnas, sin repeticiones. Una hoja no vacía incompatible,
  un libro corrupto/cifrado o un contenido que solo fue renombrado a XLS se rechaza
  con mensaje de formato. Las extensiones no admitidas se rechazan en el controlador.
- Se comprueba el calendario y los componentes de hora antes de llegar a PostgreSQL:
  31/02, 25:00, minuto 69 o segundo 60 no se aceptan como fechas.
- Las filas incompletas se apartan y se informa cantidad, motivo y una fila de
  ejemplo por motivo; si no queda ninguna lectura válida, se rechaza el archivo.
- Un archivo que mezcla series válidas y ausentes se rechaza antes de guardar para
  evitar reasignaciones incorrectas. Varios detectores con series válidas sí se
  mantienen separados.
- La selección se limita al catálogo del espacio, fabricante compatible y equipos
  activos. Se conserva el bloqueo ante series ambiguas. No se crea un detector coma.
- Tras resolver la serie, se recalcula el hash con gas, detector, fecha, valor y
  unidad; renombrar o guardar el mismo archivo como XLSX no crea otra identidad.
- Se conserva el original con SHA-256, el MIME XLS correcto y el almacenamiento
  protegido existente. Se mantiene el programa de la petición, RBAC y autorización.
- Límite actual de subida: 25 MB por archivo; máximo del parser: 200 000 filas.

### Acceso y permisos

Esta entrega conserva las reglas de acceso vigentes del módulo. Actualmente sus
rutas exigen `campo:fichas_revisar` y el flag `analisis_datos` del espacio. El rol
monitorista base no incluye ese permiso. La decisión de acceso del monitorista
registrada anteriormente como OBS-208 sigue pendiente del PO; no se le conceden
permisos de revisión de fichas de forma implícita al agregar un fabricante.

## SS-92 · Pruebas y evidencia local

Resultado observado y archivos de respaldo: [ss25-validacion-local.md](evidencias/ss25-validacion-local.md).

Las suites del backend cubren XLS/XLSX, datos del extracto real, reconocimiento
coherente frontend/backend, números/unidades, fechas válidas/imposibles, columnas
faltantes/repetidas, archivo corrupto, selección y asociación del detector,
ambigüedad, equipos ajenos/inactivos, errores de formato, original y hashes.
El frontend prueba Hanwei habilitado, selección de detector y avisos visibles
cuando sí se importan lecturas.

Desde `backend`:

```powershell
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/modules/analisis-gases/hanwei-parser.spec.ts src/modules/analisis-gases/hanwei-importacion.spec.ts src/modules/analisis-gases/analisis-datos-parsers.spec.ts src/modules/analisis-gases/analisis-datos-detectar-export.contrato.spec.ts src/modules/analisis-gases/detectores-importacion.spec.ts --reporters=default
node scripts/verificar-hanwei.mjs --archivo "C:\Users\Josmer\Downloads\DATOS_HANWEI.xls" --salida "reportes/ss25-hanwei-muestra.json"
npm.cmd run typecheck
```

La revisión local completa del archivo real produce **50 198 lecturas válidas**,
**10 042 filas omitidas** (10 040 canales vacíos + 2 OL) y **50 195 hashes únicos**
antes de asignar el detector; tres lecturas están repetidas en la fuente. El total
final insertado depende también de lo ya existente en el espacio de destino.
El verificador no conecta con bases de datos ni realiza una importación.

El CI existente `.github/workflows/ci.yml` ejecuta `npm run test:ci` en backend y
`npm run test` en frontend; descubre las suites nuevas sin filtrar Hanwei. No se
agrega un workflow paralelo ni se omiten las pruebas que fallen.

## Pendientes externos para el DoD

- [ ] Vincular el PR de SS-25 y obtener una revisión aprobada.
- [ ] Adjuntar el run de CI verde del SHA que se entregue.
- [ ] Revisión funcional y aprobación de QA/PO.
- [ ] Resolver con el PO el acceso del monitorista base (OBS-208), si debe operar
      con su rol actual sin permisos adicionales.

## Comentario sugerido para Jira

> SS-25 / HU-25: se implementó la lectura de Hanwei XLS/XLSX y su integración con
> la identificación de detectores, los errores de formato/contenido y el resultado
> de importación. El archivo real DATOS_HANWEI.xls se revisó completo: 60 240 filas,
> 50 198 lecturas válidas y 10 042 apartadas con motivo. La serie coma no se usa como
> identidad; se solicita selección explícita. Se agregó un extracto sanitizado y
> pruebas automatizadas de parser, integración y UI. Documento y reproducción:
> backend/docs/ss-25-hanwei.md. Pendientes de cierre: enlace del PR, revisión,
> ejecución de CI del SHA entregado y validación de QA; acceso del monitorista base
> sujeto a la decisión de PO registrada en OBS-208.

# HU-22 · Catálogo de detectores

## Registro e identidad

El catálogo está en `/espacios/:codigo/analisis-datos/detectores`. La serie,
marca, modelo, fecha de calibración y fecha de vencimiento son obligatorios en
el registro manual. El último bump es opcional y conserva la hora del detector.

La serie identifica al detector dentro de un programa: se ignoran mayúsculas
y espacios en los extremos al comprobar duplicados y asociar las series de
mediciones. La misma serie puede existir en programas distintos. Su identidad
no puede cambiarse al editar; sí pueden completarse o renovarse sus demás datos.

El estado se calcula cada vez que se consulta, según el día actual en Lima:
vencido si su vencimiento ya pasó, por vencer si faltan entre 0 y 30 días,
vigente si faltan más de 30. Sin vigencia registrada se indica expresamente y
el detector queda pendiente de completar; no se presume aptitud.

## Eventos importados

La revisión previa reconoce detectores del catálogo y del inventario del
programa por serie, sin distinguir mayúsculas ni espacios exteriores. Si
figuran en ambos, se usa la serie del inventario para conservar la continuidad
de las lecturas. Para una serie nueva, se pide confirmar el alta.

La importación registra el último bump de los eventos reconocidos:
`Gas bump`, `Bump test`, `Bump`, `Cal check`, `Calibration`,
`Calibracion` y `Gas calibration`, sin distinguir mayúsculas ni acentos.
Los eventos de calibración también se conservan en `ultima_calibracion_evento`.
Un Excel Blackline con serie, fecha y eventos válidos de mantenimiento puede
importarse por separado, tanto en la carga individual como en un lote. Se
guarda el original y se actualiza el detector sin generar lecturas ni dar por
completo el juego de exports de exposición. Ese juego sigue siendo obligatorio
para los archivos de medición. Eventos de fallo o de alarma no se toman como
un bump realizado.

La fecha más reciente prevalece al reimportar archivos antiguos o repetir
eventos de varios sensores. La actualización del catálogo usa la misma
transacción que las lecturas: un fallo revierte toda esa importación. Los
archivos nunca reemplazan marca, modelo ni las fechas manuales del certificado.

La serie muestra la identidad y último bump. Si su calibración actual está
vencida, muestra un aviso con el vencimiento y acceso al catálogo. No altera
las mediciones históricas. La flota HU-23 toma primero este catálogo; para
detectores aún no vinculados conserva la consulta del inventario general.

## API y permisos

Dentro de `/monitoreo/analisis-datos`:

- `GET /detectores`: permiso `equipos:ver`.
- `POST /detectores`: permiso `equipos:crear`.
- `PUT /detectores/:id`: permiso `equipos:editar`.

Todos exigen sesión, espacio activo y módulo `analisis_datos` habilitado y
visible para el rol. El responsable de mantenimiento puede administrar el
catálogo sin recibir permiso para revisar fichas. La edición de una identidad
de otro programa responde 404 y los duplicados responden 409.

## Migración y verificación

Antes de desplegar el código, ejecutar desde `backend`:

```powershell
npm run db:migrate -- 0116_catalogo_detectores.sql
```

La migración recupera identidades y eventos de las lecturas existentes; es
idempotente y no inventa fechas de vencimiento ni datos de marca/modelo.

```powershell
npm test -- --runInBand 'detectores|flota|qa-ht03|analisis-datos.parser|analisis-datos.obligatorios' --reporters=default --forceExit
```

Las pruebas de base usan esquemas temporales y migraciones reales, que se
eliminan al terminar. Cubren datos válidos/incompletos, duplicados, vigencia,
aislamiento, recuperación histórica, eventos sin concentración, importación
real de Excel, reversión transaccional, permisos HTTP, aviso en la respuesta
de la serie y compatibilidad con la flota. Sin `DATABASE_URL`, las pruebas de
base quedan omitidas.

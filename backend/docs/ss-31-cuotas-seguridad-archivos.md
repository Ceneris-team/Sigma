# SS-31 · HU-26 · Cuotas y seguridad de archivos

Implementación de SS-106 (cuotas), T02 (escaneo y aislamiento) y SS-108 (consumo).

## Acceso y operación

Abrir el espacio y entrar en **Administración → Configuración → Almacenamiento y seguridad de archivos**.
Ejemplo local: `http://localhost:3000/espacios/MINSUR/admin/configuracion`.

- Owner: consulta el consumo y configura las cuotas del espacio seleccionado.
- Administrador del espacio: consulta únicamente el consumo de su organización.
- Otros roles: la API de administración responde 403. Sin sesión responde 401.
- Cambiar las cuotas registra usuario, fecha, valores anteriores y nuevos en `auditoria_acciones`.
- Las subidas conservan los permisos y la autorización de cada endpoint existente.

## Reglas de cuota

| Regla | Valor inicial | Configuración |
| --- | --- | --- |
| Almacenamiento lógico por organización | 1 GiB | Owner: de 1 MiB a 1 TiB |
| Archivo individual | 25 MiB | Owner: hasta 25 MiB |
| Suma por solicitud | 100 MiB | Owner: hasta 100 MiB y no menor que el límite individual |

Un MiB son 1 048 576 bytes. Se mantienen los límites más pequeños de los formularios
(por ejemplo, firmas y portadas). Las cuotas se guardan en
`organizaciones.configuracion.archivos` y se aplican sin desplegar nuevamente.
No se permite fijar una cuota menor que el consumo existente.

El cupo se comprueba antes del parser y de la persistencia del archivo. Si no cabe,
responde **413** con código, límite/disponibles y mensaje en español. Una subida que
completa exactamente el cupo es válida. Un bloqueo transaccional de PostgreSQL por
tenant reserva los bytes antes de escanear, sin mantener el bloqueo durante la importación.
Las solicitudes concurrentes comparten el saldo disponible y solo reciben 409 si el bloqueo
sigue ocupado tras cuatro segundos. El cambio de cuota respeta las reservas. Una reserva
huérfana se libera tras 24 horas en la siguiente comprobación.

El consumo suma archivos locales referenciados, archivos subidos aún no vinculados,
originales de gases guardados en PostgreSQL, portada/identidad en base64 y cuarentena.
Deduplica las URL de disco; no duplica una firma por aparecer en varias fichas.
Solo se suman bytes de disco existentes. La pantalla informa las referencias ausentes.
Los archivos históricos sin propietario ni referencia no se asignan arbitrariamente.
No es una medida del tamaño total de PostgreSQL, sus índices ni respaldos; tampoco
de los PDF temporales del worker o de exportaciones generadas fuera de `uploads`.
Las importaciones que solo se procesan en memoria no dejan consumo permanente.

## Escaneo y cuarentena

Todas las entradas multipart actuales utilizan `multipart-seguro.ts`; firmas,
logos y gráficos enviados por JSON pasan por `ArchivosJsonInterceptor`.
Incluye `graficaBase64`, que el formulario de monitoreo envía sin prefijo `data:`.
El receptor mantiene los límites de memoria incluso con transferencia chunked.
No coloca los bytes en `uploads` antes del análisis.

Se usa **ClamAV/ClamD**, protocolo INSTREAM, con fragmentos de 64 KiB,
respuesta completa y tiempo máximo de 30 segundos por archivo. No hay modo de
desactivar el análisis por variable de entorno. Solo `stream: OK` permite continuar.

- `FOUND`: **422 ARCHIVO_INFECTADO**, cancela todo el lote antes del negocio.
- Los archivos señalados se conservan bajo `.sigma-quarantine/<UUID>`, fuera de
  `uploads`, con permisos restrictivos. Sus metadatos tienen tenant, tamaño,
  SHA-256 y fecha; nunca una URL pública ni un nombre controlado por el cliente.
- No existe endpoint de descarga o liberación de cuarentena. Su revisión y
  eliminación corresponden al responsable de seguridad mediante el procedimiento
  operativo del ambiente. No editar solo el registro en BD dejando los bytes.
- Error, límite del motor, conexión interrumpida o respuesta no reconocida:
  **503 ANTIVIRUS_NO_DISPONIBLE**; no se guarda ni se procesa la subida.
- Si falla el negocio después del análisis, se limpian los archivos multipart
  materializados en esta solicitud y se revierte su registro de almacenamiento.

El escaneo protege las entradas HTTP nuevas. No certifica retrospectivamente los
archivos históricos ni sustituye validaciones de extensión, contenido o entidad.
Los documentos generados por el servidor no son archivos entrantes.

## Preparación del ambiente

1. Ejecutar desde `backend`: `npm.cmd run db:migrate`. Instala
   `0149_ss31_cuotas_seguridad_archivos.sql`, su tabla y las políticas RLS.
2. Configurar `CLAMAV_HOST` (por defecto `127.0.0.1`) y `CLAMAV_PORT` (3310).
   El servicio ClamD debe ser privado: el protocolo TCP no incorpora autenticación
   ni cifrado. No publicar ese puerto en Internet.
3. Mantener actualizadas las firmas de ClamAV. Alinear `StreamMaxLength` y
   `MaxFileSize` con el máximo de 25 MiB. Activar `AlertExceedsMax yes` y las alertas
   de archivos cifrados según la política de seguridad para no aceptar archivos
   cuyo interior no pueda revisarse. Revalidar la configuración real del motor.
4. Persistir tanto `uploads` como `.sigma-quarantine`. Las réplicas de la API deben
   compartir esos volúmenes y PostgreSQL para que el consumo de disco sea coherente.
5. `compose.yaml` incorpora el servicio oficial de ClamAV, firmas persistentes y
   volumen privado de cuarentena. Docker debe estar iniciado. No cambiar a un
   antivirus ficticio cuando falte el servicio: la respuesta esperada es 503.

Si ejecutas backend/frontend con npm fuera de Compose, inicia Docker Desktop y
puedes levantar únicamente el motor local con un puerto ligado a loopback:

```powershell
docker run -d --name sigma-clamav-local --restart unless-stopped -p 127.0.0.1:3310:3310 -v sigma-clamav-firmas:/var/lib/clamav clamav/clamav:stable
docker inspect --format "{{.State.Health.Status}}" sigma-clamav-local
```

Esperar `healthy` antes de subir. Si ese contenedor ya existe, usar
`docker start sigma-clamav-local`. Con el backend dentro de Compose se usa
`CLAMAV_HOST=clamav` y no se publica el puerto del motor al host.

Referencia del protocolo y despliegue:
[ClamD INSTREAM](https://docs.clamav.net/manual/Usage/ClamdProtocol.html) y
[imagen oficial](https://docs.clamav.net/manual/Installing/Docker.html).

## API

| Método y ruta | Resultado |
| --- | --- |
| GET `/almacenamiento` | Consumo, desglose, disponibles, cuotas y fecha del tenant activo |
| PUT `/almacenamiento/cuotas` | Cambia `cuotaBytes`, `maxArchivoBytes`, `maxPeticionBytes`; solo owner |

No recibe un tenant arbitrario en el cuerpo o en la URL; usa el contexto resuelto
por la sesión y el selector autorizado de espacios. Los metadatos también tienen
RLS con `USING` y `WITH CHECK`.

## Verificación reproducible

Desde `backend`, con `DATABASE_URL` de una base local de pruebas:

```powershell
node -r dotenv/config node_modules/jest/bin/jest.js --runInBand --testPathPatterns="(ss31-sql.integration|cuotas|antivirus).spec.ts$" --json --outputFile=reportes/ss31-pruebas.json
npm.cmd run db:verificar-migraciones
npm.cmd run build
```

La suite SQL crea y elimina su propio esquema y un rol NOLOGIN temporal.
No modifica los datos de negocio. Solo se ejecuta contra hosts locales o el
servicio `postgres` del CI; una URL de producción remota queda omitida.
En CI, `ci.yml` ya suministra PostgreSQL y ejecuta todas las suites de Jest,
incluida esta. `ci-preparar-base.ts` incorpora la migración nueva.

Desde `frontend`:

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
```

Las pruebas automatizadas usan PostgreSQL/HTTP reales y un antivirus sustituido
por un doble explícito; el cliente TCP se prueba con un daemon simulado. Esa
evidencia verifica la integración y sus errores, no una instalación operativa de
ClamAV. QA debe adjuntar además una ejecución con el motor real y sus firmas.

El workflow adicional `archivos-seguridad.yml` se ejecuta en push y PR a
`develop`/`main`, levanta ClamAV y PostgreSQL y obliga a comprobar un archivo limpio
y la muestra estándar EICAR. Con el mismo motor ejecuta además el servicio de
almacenamiento: archivo limpio persistido, lote rechazado con 422, cuarentena
privada confirmada, consumo por tenant, cuota agotada (413) y motor no disponible
(503). Conserva ambos reportes como artefactos. No sustituye el CI general ni una revisión del PR.
También puede ejecutarse manualmente desde Actions.

Con ClamD operativo, la comprobación real local es:

```powershell
node scripts/verificar-ss31-antivirus.mjs --salida reportes/ss31-antivirus-real.json
# Verificación completa del servicio sobre un esquema PostgreSQL local desechable:
node scripts/verificar-ss31-antivirus.mjs --integracion --salida reportes/ss31-antivirus-real.json
```

Solo genera un reporte aprobado si recibe `limpio` y `infectado` donde
corresponde y se cumplen todas las aserciones solicitadas. Sin `--integracion`,
la muestra solo se transmite en memoria. Con `--integracion`, se conserva
brevemente en la cuarentena del fixture para comprobar su aislamiento y después
se eliminan el esquema y los archivos temporales. No se escriben datos de negocio.
Si falla, responde con exit 1 y sobrescribe el reporte de salida con
`NO_APROBADO`, evitando reutilizar como actual una evidencia antigua.

El recorrido del verificador también tiene una prueba independiente con un doble
explícito y bytes sintéticos (no EICAR). Esta prueba comprueba el script y su
limpieza; no certifica que ClamAV esté instalado o funcionando:

```powershell
node --test test/ss31-verificador-real.test.mjs
```

## Retest de QA

| Caso | Acción | Esperado |
| --- | --- | --- |
| Cuota individual | Fijar máximo pequeño y subir un archivo mayor | 413 claro; sin archivo ni importación |
| Cuota total | Ocupar el cupo y volver a subir | 413 con disponibles y tamaño solicitado |
| Lote | Subir varios archivos cuya suma exceda el máximo | 413; no se procesa ninguno |
| Límite exacto | Completar exactamente la cuota | Acepta y actualiza el consumo |
| Concurrencia | Dos subidas en el mismo tenant | Ambas continúan con saldo suficiente, sin consumir dos veces el mismo cupo |
| Archivo limpio | Subir PDF/Excel válido con ClamAV operativo | Funciona el flujo existente y aumenta el consumo si se conserva |
| Detección real | Usar muestra de prueba antivirus autorizada | 422, lote rechazado, bytes privados sin descarga |
| Motor caído | Detener ClamD en un ambiente de pruebas | 503; ninguna persistencia ni parser |
| Firma/imagen JSON | Repetir los casos de cuota y detección | Misma protección que multipart |
| Aislamiento | Consultar como admin de A y luego de B | Cada uno obtiene su consumo; RLS rechaza filas ajenas |
| Roles | Consultar sin sesión/con otro rol; cambiar cuota como administrador | 401/403; solo owner cambia cuota |
| Auditoría | Cambiar cuota como owner | Usuario, fecha y antes/después disponibles |

## Terminado

La implementación y la validación local no equivalen a aprobación de QA.
Antes del cierre: adjuntar SHA, PR con una revisión aprobada, ejecución de CI
en verde, evidencia del panel y validación con el ClamAV real del ambiente.
No se han desplegado estos cambios ni aplicado esta migración en producción.

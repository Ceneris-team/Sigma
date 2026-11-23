# SIGMA · Versionado de agentes

**Versión 1.0 · HU-26 / SIG-68 · Ccasani · 12/11/2026**

## Propósito y fuente

Una ficha conserva la definición del agente con la que se creó, aunque se publiquen revisiones posteriores. La fuente funcional es la historia SIG-68 del CSV aportado, conservada en `docs/requerimientos/_trabajo/contenido_v2.0.json`, junto con las subtareas de la captura del usuario. No se confunde el historial de edición de una ficha con el historial de definición del agente.

## Entrega por subtarea

| Subtarea | Resultado |
|---|---|
| SIG-338 · Vincular cada ficha con la versión de agente | Referencia obligatoria `agente_version_id`, snapshot de definición y claves que impiden mezclar agente, revisión y tenant. El vínculo se captura en base de datos para cubrir los distintos servicios de guardado y sincronización. |
| SIG-339 · Publicar sin modificar fichas existentes | Publicación transaccional con control de revisión esperada, motivo y autor. Las fichas anteriores conservan su referencia y snapshot; las nuevas toman la revisión vigente. |
| SIG-340 · Autor y fecha en el historial | Panel con versión, autor, fecha en hora de Lima, motivo, número de fichas y consulta de la definición. La ficha muestra su propia revisión y procedencia. |

## Uso

1. Abrir Administración del espacio → Configuración → Versiones de agentes.
2. Seleccionar un agente y consultar sus revisiones.
3. Ajustar descripción o meta de puntos por día y escribir un motivo.
4. Publicar. Si otro administrador publicó antes, actualizar la selección y revisar los cambios antes de volver a publicar.
5. Abrir una ficha anterior: conserva su revisión, descripción y autor de origen. No existe una acción para reasignarla a una revisión nueva.

La definición conserva clave, nombre, descripción, tipo de referencia, meta de planificación e identidad del motor de formulario. El panel actual versiona **descripción y meta de planificación**. No permite cambiar la identidad, trasladar agentes a otro tenant ni alterar los campos del formulario. El editor visual de estructuras de HU-24 y el versionado de artefactos de código entre despliegues son trabajos diferentes; no se presentan como implementados aquí. Las plantillas de entregables de HU-29 mantienen su versionado independiente.

## Registros anteriores y línea base

El sistema anterior no registraba versiones de definición. La migración fija la definición disponible al activarse HU-26 como **línea base**, con autor «Sistema · línea base» y la fecha efectiva de captura. No inventa quién publicó un esquema histórico ni reconstruye estructuras desconocidas.

Las cinco fichas existentes de la demo quedaron vinculadas en la primera aplicación de la migración. Repetirla no reescribe vínculos ni snapshots. Los agentes incorporados después reciben una revisión inicial al darse de alta.

## Consulta y exportación

La lectura de fichas usa el nombre conservado de la definición. Se mantiene el contenido registrado en `datos_agente`, los valores y las firmas; publicar una revisión no actualiza la ficha ni su fecha de modificación.

- Los PDF de ficha incluyen `definicion-agente.json` como archivo adjunto. La cadena agrupada incluye la relación de fichas y sus definiciones.
- Los Excel individuales añaden la hoja de auditoría «Definición del agente», en estado `veryHidden`, fuera del área de impresión. No se sustituye la hoja oficial ni su contenido.
- La revisión técnica de los archivos comprueba el contenido de la evidencia incorporada. No se promete identidad binaria de PDF/XLSX regenerados, dado que pueden contener fechas de generación.

## Protección y concurrencia

La autorización de lectura y publicación administrativa usa los roles y pertenencia al espacio existentes. La ficha expone su definición bajo su acceso habitual. Las referencias compuestas y las comprobaciones de programa impiden enlazar datos de otro tenant.

La publicación bloquea el agente y comprueba la versión esperada. Crear una ficha usa la misma cerradura, por lo que no toma una definición a medio publicar. Las revisiones y el snapshot de ficha son inmutables; los datos de campo siguen pudiendo editarse mediante los flujos existentes. Los cambios de descripción y meta por fuera del flujo de publicación se rechazan.

## Verificación

| Comprobación | Resultado observado |
|---|---|
| Integración HTTP + PostgreSQL + exportación real | 19 casos aprobados en `sigma-hu29`. |
| PDF y Excel | Definición v1 conservada tras publicar v2; PDF adjunto decodificado y Excel inspeccionado. |
| Concurrencia | Dos publicaciones con la misma revisión: una aceptada y otra 409; sin revisiones duplicadas. |
| Autorización | Sin sesión: 401. Administrador de otro espacio: 403. Agente ajeno a la ruta: 404. |
| Inmutabilidad | Base de datos rechaza alterar revisión publicada, versión de ficha o snapshot; permite editar notas sin cambiar la definición. |
| Regresión | 39 pruebas aprobadas; seis de auditoría omitidas por requerir otro entorno. No se contabilizan como aprobadas. |
| Interfaz | Publicación real de v4, historial con autor y fecha, y ficha original mostrando v1 después. |
| Calidad | ESLint de componentes nuevos, comprobación de tipos del backend y construcción de producción de frontend y backend correctas. |

Ejecución reproducible:

```powershell
node scripts/docker/hu26.mjs
```

El script exige `sigma-hu29`, `SIGMA_LOCAL_DEMO=true` y el programa ficticio CV. Crea un agente y fichas ficticios con identificadores de ejecución para no modificar catálogos reales. Usa cuentas de demo existentes y no concede permisos nuevos ni imprime sus credenciales.

## Integración y despliegue

La migración es `backend/drizzle/0131_versiones_agente_ficha.sql`, registrada en el ejecutor histórico, la preparación de bases de prueba y la lista permitida de Docker. El esquema incluye la tabla de versiones y las columnas de ficha.

El catálogo original menciona el entregable #67 y la dependencia HT-42. Este documento no certifica el cierre de HT-42 ni una ubicación externa no aportada. La versión final se entrega aquí con sus evidencias locales. No se publicaron cambios en producción, no se modificó Jira y no se hizo commit ni push.

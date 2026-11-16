# Contexto de trabajo de SIGMA

Revisión del código disponible el 10 de noviembre de 2026. Este documento describe la arquitectura observada; no certifica el funcionamiento en producción.

## Estado de la preparación

- Se partió de `main` en `2c4b8f7`, con el árbol de trabajo limpio.
- La rama de desarrollo disponible es `origin/develop`, en `fd43794`; no había una referencia llamada exactamente `dev`.
- Se creó `Ccasani` desde `main` y se integró `origin/develop` sin conflictos. El merge local es `1439742`.
- Ambas referencias son ancestros del merge. No se publicó la rama.
- Se completó el fetch autenticado: `origin/main` está en `078b5c6c` y `origin/develop` en `c6ef2108`. Se integraron en `Ccasani`, cuyo merge final es `b508a6f5`. Ambas referencias están contenidas y el contenido versionado coincide con main. La rama sigue siendo local.

## Qué resuelve el producto

### Actualización del 11 de noviembre de 2026

La preparación local descrita arriba corresponde al corte inicial. La rama Ccasani ya está publicada. A petición del usuario, sus avances se agrupan en tres commits: HT-12 (documentación de requisitos), HT-30 (contenedores) y HU-29 (plantillas de entregables). Las evidencias conservan los identificadores de las ejecuciones y commits originales que fueron probados; agrupar el historial no cambia el código de la aplicación. Se conserva un respaldo local del historial anterior.

SIGMA digitaliza la gestión de proyectos y los monitoreos de higiene ocupacional: planificación, asignación de personas y equipos, captura de mediciones, revisión, firmas y entrega de documentos. El repositorio conserva el nombre Plataforma San Martín, pero el producto evolucionó hacia una plataforma con espacios para varios programas/clientes, entre ellos San Martín, Cerro Verde y Minsur, además de demos.

Las mediciones abarcan ruido/dosimetría, vibración, iluminación, polvo y sílice, gases, metales, estrés térmico y otros agentes. Una ficha puede estar asociada a un trabajador o a un área/punto, según el agente. No se debe exigir trabajador indiscriminadamente a todos los formularios.

## Estructura y ejecución

| Ubicación | Responsabilidad |
| --- | --- |
| `frontend/app` | Rutas Next.js App Router, login, selector de espacio, administración y pantallas operativas |
| `frontend/components` | Componentes compartidos y componentes de las familias funcionales |
| `frontend/modules` | Clientes de API, hooks y lógica por dominio; almacenamiento sin conexión |
| `frontend/lib` | Transporte HTTP, espacio activo, rutas y navegación por módulos |
| `backend/src/modules` | Controladores NestJS, servicios, DTO y reglas del negocio |
| `backend/src/common` | Contexto de programa, permisos, aislamiento y selección de motor |
| `backend/src/db/schema` | Modelo relacional Drizzle para PostgreSQL |
| `backend/drizzle` | Migraciones SQL, incluidas migraciones de datos y permisos |
| `backend/templates`, `backend/assets` | Plantillas y recursos de documentos |
| `backend/uploads` | Archivos generados o subidos, fotos y firmas |
| `backend/scripts` | Migraciones, siembras, utilidades e instrumentos de QA |
| `backend/qa` | Planes, evidencias y trazabilidad de SIGMA y Minsur |

El frontend declara Next 16.4.1 y React 19.2.4; el backend usa NestJS 11, TypeScript y Drizzle. Son dos aplicaciones con instalaciones y comandos separados, no un workspace npm coordinado desde la raíz. El README pide Node 24.15 o superior.

Desarrollo: frontend en 3000 (`npm run dev`), backend en 3001 (`npm run start:dev`), PostgreSQL indicado por `DATABASE_URL`. `frontend/next.config.ts` redirige `/api/*` al backend, con `BACKEND_INTERNAL_URL` para comunicación interna. La URL pública relativa evita problemas de cookies entre orígenes.

## Recorrido de una petición

1. El navegador abre `/espacios/[codigo]/...`. El proxy de Next comprueba presencia de cookie y resuelve rutas antiguas; consulta la navegación habilitada para el espacio y el usuario.
2. `frontend/lib/api.ts` envía cookies con `credentials: include` y el contexto del espacio mediante los helpers correspondientes. Centraliza errores y redirige al login ante 401.
3. El middleware Nest resuelve el programa desde una sesión JWT válida y publica el contexto mediante AsyncLocalStorage. El owner puede seleccionar espacio por `X-Programa`; un usuario común no puede elegir arbitrariamente otro espacio con esa cabecera.
4. Los guards globales aplican alcance del monitorista, autenticación, módulos activos y pertenencia del proyecto al programa. Los controladores agregan permisos específicos cuando corresponde.
5. Los DTO pasan por validación global con transformación, lista de campos admitidos y rechazo de campos adicionales. Los servicios consultan PostgreSQL y producen datos o documentos.

La comprobación del proxy es orientativa: la autorización efectiva corresponde al backend. Si falla la consulta de navegación, el proxy permite renderizar y deja actuar a los guards del API.

## Identidad, espacios y configuración

La sesión usa JWT en la cookie HttpOnly `sigma_token`, con duración de cookie de ocho horas. Existen sesiones persistidas y cierre de sesión en base de datos. El cambio de programa reemite la sesión con el rol del espacio; el modelo contiene `usuario_programa_rol` para membresías.

Hay configuración de módulos habilitados por programa, visibilidad por rol, dependencias y agentes. La navegación se centraliza en `frontend/lib/modulos-rutas.ts`; el backend dispone de configuración y guards equivalentes. Cambiar solo el menú no protege una operación.

La actualización HT-20 hace obligatorio el aislamiento: `tenancyEstricta()` devuelve siempre true y los filtros fallan cerrado sin contexto. El modelo agrega organizaciones y `tenant_id` obligatorio en entidades de negocio, con restricciones y triggers de la migración 0117. Ya no corresponde describir la separación como una bandera opcional. No se verificó la aplicación de estas migraciones en el entorno desplegado.

## Modelo funcional y de datos

- **Programas y proyectos:** el programa es el espacio de trabajo; los proyectos agrupan ejecución, personal, equipos y metas. Los proyectos tienen estados de planificación, activo, reprogramado, completado y cerrado.
- **Cronograma:** bloques y días de traslado, inducción, campo, gabinete y descanso; historial, sustentos, asignaciones y controles de disponibilidad.
- **Personal:** trabajadores, usuarios vinculados, padrón SAP, habilitaciones, ausencias, disponibilidad y jornadas. Hay integración opcional con una base de RRHH Ceneris.
- **Equipos:** catálogo, tipos, ubicación, estado, asignación/devolución, certificados y alertas de calibración.
- **Monitoreo:** `fichas_monitoreo` contiene datos comunes, mediciones y `datos_agente` JSONB. Se relaciona con proyecto, agente, equipo y, cuando aplica, trabajador; fotos, archivos del instrumento, firmas e historial viven en entidades relacionadas.
- **Documentos:** informes y versiones, cadenas de custodia e ítems. La aprobación de una ficha dentro de Informes (`aprobada_informe`) es distinta del estado general de revisión.
- **Análisis de gases:** importaciones, lecturas, procedencia de archivos, umbrales, justificaciones y auditoría.

## Dos familias de fichas y documentos

La decisión actual depende del preset del programa y su `motor_export`, no únicamente del nombre del cliente:

- `pdf_descriptor`: documentos PDF construidos desde descriptores/código, con contador persistente de ficha.
- `excel_plantilla`: relleno de plantillas Excel del cliente y PDF derivado; incorpora el flujo campo → oficina y validaciones SAP. La capacidad `firma_final` también depende del preset.

La documentación histórica de Cerro Verde explica los formatos oficiales, pero sus rutas `/inicioCV` y antiguas carpetas ya no son el mapa actual. Las rutas actuales están bajo `/espacios/[codigo]`; varias páginas eligen su implementación según el motor.

En la familia de plantillas, el recorrido funcional es borrador → pendiente de oficina → completa → aprobación de gabinete → firma final cuando se exige. Las versiones de campo y oficina se conservan mediante snapshots, junto con autor y fecha. La firma final no debe confundirse con un valor `firmada` del enum: los estados declarados son borrador, completa, sincronizada, con incidencia, aprobada, observado, anulado y pendiente de oficina.

Para documentos de cliente, la plantilla oficial es parte del contrato funcional. ExcelJS rellena libros y existen servicios de PDF especializados, incluido el render de hojas Excel. Cambiar una celda, un ancla de foto o una fórmula requiere contrastar la salida con el formato oficial.

## Trabajo sin conexión

Existen mecanismos distintos para las familias de campo. `frontend/modules/cerro-verde/cv-offline.ts` mantiene caché de lecturas y cola local de fichas; permite abrir contexto previamente cacheado y conservar trabajo cuando falla la red. Usa identificadores `local-` para distinguir pendientes de UUID del servidor y comprime fotos antes de almacenarlas.

La actualización HU-27 reemplaza las colas de fichas en localStorage por IndexedDB con cifrado AES-GCM de 256 bits, en `frontend/lib/offline`. Conserva metadatos de filtrado en claro y cifra el contenido, fotos y firmas; incorpora sincronización automática y registro de service worker. Exige IndexedDB y WebCrypto y falla explícitamente si no están disponibles. Conviene verificar cambio de usuario/espacio, reintentos y eliminación del pendiente solo tras sincronización confirmada; esta revisión no validó esos escenarios en ejecución.

## Análisis de gases

El controlador `monitoreo/analisis-datos` ofrece importación individual y por lotes, resumen, series, estadísticas, reporte, cobertura, umbrales, justificaciones y asistente conversacional. Hay importaciones de equipos Blackline/Crowcon y distinción entre límites que trae el equipo y umbrales vigentes configurables.

Los cambios integrados desde la copia de develop incluyen el permiso `campo:gases_configurar`, su migración 0109, controles en la interfaz y pruebas de configuración/auditoría. Consultar mediciones y cambiar los límites son permisos separados. La plantilla de entorno contempla Gemini/Anthropic y reglas locales cuando no hay proveedor configurado.

## Puntos a cuidar antes de modificar

1. Hay dos accesos a PostgreSQL: un pool `pg` de hasta 20 conexiones en `db/client.ts` y un proveedor `postgres-js` de hasta 10 en `drizzle.module.ts`. Ambos se usan; la carga total no debe calcularse como si existiera un solo pool.
2. El README advierte que `src/db/seed.ts` borra usuarios, roles y permisos. El camino habitual es `npm run db:migrate`, que incorpora siembra RBAC idempotente. No se ejecutaron siembras ni migraciones durante esta revisión.
3. `.env.example` registra una exposición histórica de credenciales y pide rotación. No se consultaron secretos ni se verificó que esa rotación se haya realizado.
4. El arranque actualizado ya no publica `uploads` mediante middleware estático. Hay gestión de archivos protegidos y un módulo de retención con políticas por espacio, bloqueos legales y ejecución manual; se debe conservar este control al modificar descargas.
5. Hay documentación histórica muy útil, pero con rutas y afirmaciones que pueden estar desactualizadas. Contrastar siempre con servicios, presets y esquema actuales.
6. Las evidencias de estrés dependen de servidor, concurrencia y tipo de recorrido. No convertir resultados históricos de QA en una garantía de capacidad actual.

## Validación realizada y pendiente

Se revisaron estructura, manifiestos, arranque, transporte HTTP, proxy, contexto/aislamiento, presets, esquema, módulos principales, almacenamiento offline, interfaces de análisis y documentación histórica/QA. Se verificó que la integración Git no tuvo conflictos y contiene ambas referencias locales.

No existen `backend/node_modules` ni `frontend/node_modules` en esta copia. No se ejecutaron compilación, pruebas, aplicación, consultas a base de datos ni validación visual de documentos. La revisión es estática y orientada a entender el sistema; no equivale a una auditoría exhaustiva de cada archivo.

La actualización remota y su integración están completadas. Para validar ejecución: instalar dependencias de cada aplicación, configurar un entorno local, aplicar migraciones sobre una base destinada a desarrollo y ejecutar compilaciones/pruebas pertinentes. No usar pruebas de estrés ni scripts de datos contra producción sin una instrucción específica.

## Otras novedades revisadas tras actualizar

- HU-35 agrega exportación Excel de Base de Datos por agente, configuración de columnas, solicitudes de exportación y controles de rol, módulo y permiso. Incluye esquema propio y migración 0120.
- El arranque carga secretos antes de importar la aplicación y crear conexiones, con soporte de AWS Secrets Manager y validación de entorno; se separa en `main.ts` y `arranque.ts`.
- Se agregan control de intentos de login, idempotencia de solicitudes, auditoría inmutable, catálogo de detectores y cierre de jornadas de gases.
- Hay workflows de integración continua, análisis de dependencias y secretos, y comprobación de organizaciones. Son verificaciones versionadas; no se ejecutaron durante esta revisión.
- `docs/adr` contiene decisiones de arquitectura y `docs/deuda-tecnica` un registro de deuda. El relevamiento HT-28 diferencia implementación observada de propuestas pendientes; leer sus estados antes de tratar una propuesta como decisión aprobada.

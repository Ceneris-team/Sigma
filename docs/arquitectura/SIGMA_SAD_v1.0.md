# SIGMA — Documento de arquitectura de software (SAD)

| Control | Valor |
|---|---|
| Proyecto / versión | SIGMA / 1.0 |
| Fecha | 23 de noviembre de 2026 |
| Historia | HT-93 · SIG-57 · SIG-294 a SIG-297 |
| Identificadores heredados | HU-DOC11; las subtareas recibidas conservan el rótulo HT-13 |
| Catálogo declarado | #51, #52 y #53; correspondencia y carpetas oficiales pendientes |
| Estado | Elaborado para revisión; no es versión final aceptada |
| Revisión requerida | Arquitecto de Software, Desarrollo Core, DevSecOps, QA y Producto |
| Commit de referencia | `ac8725fe71ffd704cc1cc424845a7bf53f870f48` |
| Estado inspeccionado | Commit más árbol de trabajo local; hay cambios y archivos nuevos sin commit |
| Huellas y dependencias | [Evidencia de fuentes](SIGMA_EvidenciaSAD_v1.0.json) |
| Plantilla aplicada | [Plantilla local de SAD de diez secciones](../01_Plantillas_y_Estandares/SIGMA_PlantillaSAD_v1.0.md) |

## 1. Propósito, alcance y control documental

Este SAD explica cómo SIGMA organiza la operación de higiene ocupacional para
varios clientes con un mismo producto: espacios, personal, proyectos, cronogramas,
captura de fichas, cadenas de custodia, informes y análisis de gases.
El objetivo arquitectónico es configurar capacidades y formatos por organización
sin mantener una aplicación distinta para San Martín, Cerro Verde y Minsur.

Se revisaron fuentes de frontend/backend, esquema, migraciones, Compose,
Dockerfiles, workflows y documentación. No se consultaron credenciales, datos de
negocio ni infraestructura productiva. Tampoco se ejecutó una restauración,
una prueba de carga o una inspección de nube durante esta elaboración.

El SHA identifica el último commit, **no todos los cambios descritos**.
El inventario adjunto registra las huellas SHA-256 del árbol realmente leído,
incluidos flags por plan, roles por tenant y sus documentos locales.
Esta distinción permite reproducir qué se documentó antes de crear el commit
que integrará esos cambios.

“Observado” significa presente en las fuentes inspeccionadas; “propuesto” es
una decisión o meta pendiente; “verificado operativo” requiere evidencia de un
entorno. Este documento no convierte una prueba unitaria ni una descripción
histórica en prueba de despliegue.

Se aplican las reglas del [estándar documental](../01_Plantillas_y_Estandares/SIGMA_EstandarDocumental_v1.0.md).
La estructura de diez secciones es una adaptación local: la plantilla de
arquitectura disponible tiene seis apartados para vistas. No se ha recibido
la plantilla o el catálogo externo que permita certificar su equivalencia.

## 2. Contexto del sistema y restricciones

Los interesados son el owner de plataforma, el administrador del cliente,
líderes y supervisores, monitoristas, gabinete, aprobadores y destinatarios
autorizados de informes. La verificación de un documento firmado constituye
una consulta pública acotada y no una sesión de usuario de la organización.

```mermaid
flowchart TB
  ACT["Equipo del cliente y owner"] --> SIG["SIGMA"]
  DET["Archivos de detectores y planillas"] --> SIG
  PUB["Receptor de un PDF firmado"] --> VER["Verificación pública"]
  VER --> SIG
  SIG <--> CEN["Plataforma Ceneris"]
  RH["Sistema de RRHH"] --> SIG
  SIG --> SAL["Correo, notificaciones e IA"]
```

| Elemento | Responsabilidad y límite |
|---|---|
| Equipo del cliente y owner | Operar dentro de un espacio o administrar la plataforma con permisos diferenciados |
| Archivos y planillas | Entrada de mediciones y catálogos; no implican integración directa con SAP o el detector |
| SIGMA | Validar pertenencia, procesar información y producir resultados trazables |
| Receptor / verificación pública | Comparar la huella del PDF mediante un código opaco; no consultar libremente la cadena |
| Ceneris | Consultas externas observadas; disponibilidad y configuración dependen del entorno |
| RRHH | Sincronización entrante autenticada; el identificador de trabajador debe resolverse sin ambigüedad |
| Correo, notificaciones e IA | Integraciones opcionales/configurables; no se presume que estén habilitadas en producción |

Restricciones relevantes:

- [HT-12 / requisitos v2.0](../requerimientos/SIGMA_Requerimientos_v2.0.md)
  fija el alcance y distingue metas propuestas de obligaciones del backlog.
- La organización es la raíz de propiedad de negocio; una cuenta puede tener
  membresías por espacio. Espacio y tenant no deben confundirse en nuevas FK.
- Los presets y definiciones de agente gobiernan los formatos; la marca del
  cliente no debe reemplazar una capacidad del modelo.
- Los datos de exposición asociados a personas, sus firmas y documentos exigen
  acceso restringido, retención y trazabilidad.
- SSO, pasarela de pagos y una API externa genérica no se declaran capacidades
  terminadas por estar previstas en el backlog.
- Los EMOs completos no se presumen almacenados en SIGMA: existen referencias
  e integraciones de estado/vencimiento y habilitaciones; revisar el alcance
  vigente con el [mapa de integraciones](SIGMA_MapaIntegraciones_v1.0.md).

## 3. Vista lógica y comportamiento

SIGMA tiene una interfaz web/PWA y un backend NestJS organizado por dominios.
Los módulos del backend comparten el proceso de aplicación: son límites
lógicos, **no microservicios desplegados por separado**.
Redis es una dependencia del motor durable cuando se configura.

```mermaid
flowchart TB
  WEB["Frontend y PWA"] --> PROXY["Proxy de API y rutas"]
  PROXY --> API["NestJS: sesión, tenant y autorización"]
  API --> CONF["Espacios, módulos y roles"]
  API --> OPER["Proyectos, personal y campo"]
  API --> RES["Gases, cadenas e informes"]
  CONF --> DB["PostgreSQL"]
  OPER --> DB
  RES --> DB
  RES --> DOC["Archivos y exportaciones"]
  RES --> COLA["Contrato de trabajos"]
  COLA --> DB
```

| Componente | Contrato o responsabilidad | Fuente principal |
|---|---|---|
| Frontend/PWA | Formularios, menús, visualización y captura temporal sin red | `frontend/app`, `frontend/modules`, `frontend/public/sw.js` |
| Proxy | Ruta relativa `/api`, reescritura hacia el API y control de navegación | `frontend/next.config.ts`, `frontend/proxy.ts` |
| NestJS | Contexto de espacio, validación, guards y servicios de negocio | `backend/src/app.module.ts`, `backend/src/arranque.ts` |
| Configuración | Flags del espacio, contrato por tenant/plan y permisos por rol | `modules/configuracion-espacio`, `modules/roles-tenant` |
| Operación | Personal, equipos, proyectos, cronograma, fichas y aprobaciones | Módulos homónimos del backend |
| Resultados | Lecturas, límites configurados, cadenas, firmas y reportes | `modules/analisis-gases`, `cadenas-custodia`, `informes` |
| PostgreSQL | Estado de negocio y metadatos de archivos, permisos y auditoría | `backend/src/db/schema` |
| Archivos | PDF, Excel y adjuntos; no forman parte del backup SQL por sí solos | Servicios de exportación y rutas autorizadas de descarga |
| Trabajos | Sobre con tipo, versión, programa, usuario e idempotencia | `modules/cola-trabajos` |

Flujos principales:

1. La sesión identifica usuario y espacio; backend resuelve pertenencia y permisos,
   y el menú se obtiene de la navegación autorizada.
2. Una ficha se valida y persiste con contexto e historial. El modo offline
   conserva pendientes en el dispositivo y debe reconciliarlos sin duplicar
   información ni dar por recibido un adjunto fallido.
3. Una importación de gases conserva procedencia y datos; alarmas, STEL y TWA
   se evalúan con los límites configurados en el espacio. Un gas sin límites
   no debe presentarse como medición conforme a una norma inexistente.
4. La cadena de custodia incorpora el enlace antes de calcular la huella final.
   La firma registra integridad y fecha del sistema; no acredita una autoridad
   externa de sellado de tiempo ni una firma cualificada.
5. El trabajo pesado se entrega al contrato de cola cuando su flujo lo integra.
   Tener BullMQ instalado no demuestra que toda exportación se ejecute en segundo plano.

La captura offline y la cola del servidor son dos mecanismos distintos.
Sin `REDIS_URL`, el motor de trabajos es en memoria; con ella usa BullMQ/Redis.
Los consumidores deben tolerar reintentos: no se promete entrega exactamente una vez.

## 4. Vista de despliegue y operación

### 4.1 Topología local comprobable en fuentes

```mermaid
flowchart TB
  NAV["Navegador local"] --> FE["Frontend :3000"]
  subgraph LOCAL["Compose local"]
    FE --> BE["Backend :3001"]
    BE --> PG["PostgreSQL 18"]
    BE --> REDIS["Redis 8"]
    BE --> UP["Volumen uploads"]
    SEC["Volumen de secretos"] --> BE
    SEC --> PG
  end
```

| Nodo | Configuración declarada |
|---|---|
| Navegador | Acceso a loopback; no es un diagrama de producción |
| Frontend | `next` standalone; publicación loopback 3000 por defecto |
| Backend | Node/Nest; publicación loopback 3001 por defecto |
| PostgreSQL | Imagen `postgres:18`; sin puerto publicado al host por Compose |
| Redis | Imagen `redis:8-alpine`; persistencia AOF y volumen local |
| Uploads | Volumen escribible separado de la raíz de la imagen |
| Secretos | Archivos generados localmente; no contienen valores en este documento |

Los dos Dockerfiles usan `node:24-bookworm-slim` y usuario sin privilegios.
Los servicios web/API de Compose declaran raíz de solo lectura, capacidades
reducidas y directorios temporales específicos.
La inicialización local genera esquema desde Drizzle y aplica su procedimiento
de bootstrap; no equivale a ejecutar la cadena histórica sobre una BD existente.
Fuentes: `compose.yaml`, Dockerfiles y [HT-30](../ht30/README.md).

### 4.2 Referencia de servidor y objetivo

El [runbook de secretos](../runbooks/secretos-aws.md) describe servidor con pm2,
AWS Secrets Manager y acceso HTTPS. Es evidencia documental histórica, no
inspección del servidor hoy. No se fijan aquí IP, región productiva, versión de
nginx/pm2, tamaño de instancia ni puertos internos efectivos.
Los puertos de Compose no corrigen por sí solos los del servidor histórico.

Objetivo: aislar acceso público web de BD, Redis y archivos; operar secretos
por entorno; medir la capacidad y recuperar en otra región según HT-27.
La infraestructura PITR/copia remota y su despliegue no se dan por existentes.

### 4.3 Operación y entrega

- `npm ci` usa los lockfiles. Las imágenes con tag mayor son mutables:
  registrar su digest en cada despliegue antes de afirmar reproducibilidad exacta.
- Los workflows declaran controles de tipos/pruebas, migraciones, aislamiento,
  contenedores y seguridad. Un workflow presente no equivale a un run verde.
- El runner de migraciones registra la cadena; el esquema aplicado debe
  contrastarse en cada entorno. Los cambios locales incluyen 0141–0143 y
  no se presume que estén desplegados.
- La incorporación de nuevas tablas y triggers a migraciones debe comprobarse
  también en el bootstrap local. Para roles por tenant, verificar la precarga
  antes de dar por funcional un contenedor recién inicializado.
- Salud: `GET /health` valida disponibilidad básica y conexión con la BD;
  no sustituye login, aislamiento, exportación ni disponibilidad externa.
- Recuperación: [procedimiento HT-27](../runbooks/recuperacion-ht27.md).
  Restaurar BD y archivos coherentes; retener evidencias y ensayar trimestralmente.
  El cambio de conexión no constituye una reversión segura si ya hubo nuevas escrituras.

## 5. Vista de datos e integración

### 5.1 Modelo conceptual reducido

```mermaid
erDiagram
  direction TB
  ORGANIZACION ||--o{ ESPACIO : posee
  ORGANIZACION ||--o{ ROL_TENANT : define
  USUARIO ||--o{ MEMBRESIA : participa
  ESPACIO ||--o{ MEMBRESIA : concede
  ESPACIO ||--o{ PROYECTO : organiza
  PROYECTO ||--o{ FICHA : contiene
  PROYECTO ||--o{ CADENA : emite
  CADENA ||--o{ ITEM_CADENA : agrupa
  FICHA ||--o{ ITEM_CADENA : referencia
```

| Entidad del diagrama | Tablas físicas o significado |
|---|---|
| ORGANIZACION | `organizaciones`: raíz, plan y configuración del cliente |
| ESPACIO | `programas`: contexto operativo con tenant propietario |
| ROL_TENANT | `roles_tenant`: perfil propio; asignación mediante `roles_tenant_asignaciones` |
| USUARIO | `usuarios`: identidad global; no inferir propiedad de todos sus datos por el correo |
| MEMBRESIA | `usuario_programa_rol`: rol funcional activo dentro de un espacio |
| PROYECTO | `proyectos`: trabajo, cliente, recursos y cronograma |
| FICHA | `fichas_monitoreo` y tablas de historial, firmas y adjuntos |
| CADENA | `cadenas_custodia`: agrupación documental y estado de firma |
| ITEM_CADENA | `cadena_custodia_items`: relación con las fichas incluidas |

Es una vista conceptual: no declara todas las cardinalidades ni restricciones
físicas. El esquema y las migraciones son la referencia para columnas y FK.
El [modelo conceptual HT-14](SIGMA_ModeloConceptual_v1.0.md) aporta el inventario
histórico; sus conteos no se reutilizan como conteos del árbol actual.

### 5.2 Propiedad y consistencia

Las tablas de negocio llevan `tenant_id`; las relaciones sensibles usan FK
compuestas para impedir referencias cruzadas. Usuario, sesión y definiciones
de plataforma requieren un tratamiento distinto de las filas del tenant.
RLS y filtros de aplicación son controles complementarios.

Dos adaptadores acceden a PostgreSQL: postgres-js/Drizzle inyectado y pg/Drizzle
para autenticación y otros usos. Ambos fijan contexto RLS.
Las fuentes configuran máximos de 10 y 20 conexiones respectivamente: sumarlos
orienta el presupuesto por proceso, no demuestra cuántas conexiones están abiertas.
Revisar multiplicación por workers antes de escalar horizontalmente.

Una transacción protege los cambios que deben confirmarse juntos, incluidos
rol y auditoría. Los archivos viven fuera de esa transacción: conservar versiones,
hashes, referencias y reconciliación ante un fallo intermedio.
No restaurar una BD que referencie adjuntos inexistentes.

### 5.3 Integraciones y datos sensibles

| Intercambio | Datos mínimos y control esperado |
|---|---|
| Detectores y Excel | Archivo, equipo, lecturas/unidades y procedencia; validación de formato y límites de importación |
| Ceneris | Consulta externa según la conexión configurada; confirmar transporte y privilegios efectivos |
| RRHH | Identificador de trabajador, fechas y motivo necesario; autenticar y resolver tenant sin ambigüedad |
| Notificaciones | Evento, destinatario y estado de entrega; preferencias y auditoría por organización |
| IA | Hechos calculados y contexto mínimo; no asumir que se necesita remitir el archivo o datos personales completos |
| Descargas/verificación | Autorización por pertenencia para archivos privados; solo resultado de integridad en consulta pública |

Firmas, DNI y datos de exposición individual son datos sensibles del producto.
La política de retención y el tratamiento legal aplicable deben ser ratificados
por sus responsables; este SAD no constituye dictamen legal.
Vistas complementarias: [integraciones](SIGMA_MapaIntegraciones_v1.0.md) y
[DFD de datos sensibles](SIGMA_DFDDatosSensibles_v1.0.md).

## 6. Vista de seguridad y privacidad

```mermaid
sequenceDiagram
  participant N as Navegador
  participant F as Frontend
  participant A as API y guards
  participant D as PostgreSQL
  N->>F: Operación en un espacio
  F->>A: Sesión y petición
  A->>D: Resolver sesión, pertenencia y rol vigente
  D-->>A: Estado autorizado y permisos
  alt Sesión o rol inválido
    A-->>F: 401 o 403
  else Autorización válida
    A->>D: Operación con contexto y filtros del tenant
    D-->>A: Filas permitidas por RLS
    A-->>F: Resultado permitido
  end
  F-->>N: Vista o error de acceso
```

| Frontera | Controles observados y verificación pendiente |
|---|---|
| Navegador → aplicación | Cookie HttpOnly, configuración SameSite/Secure, CORS por orígenes y proxy del mismo origen; revisar valores reales de HTTPS |
| Sesión | JWT, refresh rotativo, sesiones revocables y versiones de permisos; comprobar rutas de login/refresh/logout |
| Autorización | Permiso de operación, rol funcional, módulo activo, contrato tenant/plan y pertenencia al proyecto |
| Tenant → BD | Contexto por conexión, `sigma_app` sin bypass RLS y `sigma_plataforma` para operaciones explícitas |
| Plataforma | Owner no se copia como rol local; el servicio debe mantener filtros incluso en operaciones de plataforma |
| Archivos | Descarga autorizada, clasificación y retención; comprobar que una ruta pública no sirva documentos privados |
| Secretos | Gestor AWS cuando está configurado, validación previa al arranque y ausencia de valores en el repositorio |
| Offline | Copias y pendientes del dispositivo requieren controles por usuario/espacio y pruebas de cierre de sesión; PWA no significa cifrado garantizado |

El modelo de [HT-14 AuthN/AuthZ](SIGMA_ModeloAuthNAuthZ_v1.0.md) es una referencia
histórica; los cambios locales recientes se detallan en
[flags por tenant/plan](../ht25-modulos-tenant.md) y
[roles por tenant](../hu20-roles-tenant.md).

Los roles propios conservan una plantilla funcional y reducen sus permisos.
Las sesiones consultan el perfil vigente. Un perfil reducido no debe heredar
operaciones sin permiso explícito por conservar el nombre funcional.
Hay excepciones acotadas de identidad propia y navegación.
Un plan sin política explícita conserva compatibilidad histórica; una vez
configurado el contrato, un plan no definido no concede módulos opcionales.

Un hash SHA-256 permite detectar alteración del PDF comparado; no acredita por
sí solo identidad del firmante, no repudio legal ni una hora certificada externa.
La URL pública usa un código opaco y la respuesta debe limitarse a verificar
integridad. Revisar limitación de consultas y secretos de firma antes de desplegar.

## 7. Stack, versiones y justificación

Las versiones exactas siguientes proceden de los lockfiles revisados.
No se afirma que coincidan con paquetes instalados en producción.
Los rangos completos y huellas están en el inventario de evidencia.

| Tecnología | Versión resuelta o declarada | Justificación arquitectónica |
|---|---|---|
| Node.js | Imagen `24-bookworm-slim`; parche/digest no fijado. README pide ≥24.15.0 | Runtime común para web, API y herramientas; verificar nativos en la imagen final |
| TypeScript | 5.9.3 en ambos lockfiles | Contratos y comprobación estática; no sustituye validación de entrada |
| Next.js | 16.4.6 | App Router, proxy del mismo origen y servidor standalone |
| React / React DOM | 19.2.4 | Interfaz de formularios y estados reutilizables |
| NestJS core/common | 11.1.19 | Módulos, DI, guards, validación e integración de dominios |
| PostgreSQL | Imagen local 18; servidor real no inspeccionado | Modelo relacional, transacciones, JSONB, FK y RLS |
| Drizzle ORM | 0.45.2 | Esquema tipado, consultas y compatibilidad con migraciones del repositorio |
| postgres-js / pg | 3.4.9 / 8.20.0 | Adaptadores existentes; dos pools implican un contrato común de RLS y resultados |
| Redis | Imagen local `8-alpine`; parche/digest no fijado | Backend durable de trabajos cuando se habilita; requiere operación y persistencia |
| BullMQ / ioredis | 5.81.5 / 5.11.1 | Reintentos, concurrencia y cola de fallos con Redis |
| @nestjs/passport / passport-jwt | 11.0.5 / 4.0.1 | Integración de autenticación con guards de Nest |
| @nestjs/jwt / bcrypt | 11.0.2 / 6.0.0 | Tokens de sesión y hashes de contraseña |
| ExcelJS | 4.4.0 | Importación y exportación de planillas/formularios |
| PDFKit / pdf-lib | 0.18.0 / 1.17.1 | Dibujo PDF y modificación/ensamblaje de documentos existentes |
| Sharp | 0.35.5; rango declarado ^0.35.3 | Tratamiento de imágenes y firmas; dependencia nativa a verificar en contenedor |
| ECharts | 5.6.0 | Visualización de series y resultados |
| pdfjs-dist | 6.4.299 | Lectura/visualización de PDF en frontend |
| Tailwind CSS | 4.3.0 | Sistema de estilos de interfaz |
| Jest | 30.5.2 | Pruebas backend; no acredita pruebas E2E o de infraestructura |
| Docker / Compose, nginx / pm2 | Versiones del entorno no verificadas | Empaquetado local y referencias operativas; inventariar antes de ratificar despliegue |

La versión del Node que ejecutó la revisión se registra aparte en evidencia:
no se presenta como versión aprobada de SIGMA.
La justificación de esta sección explica el uso observado; no sustituye una
evaluación histórica de alternativas ni aprueba actualizar dependencias.

## 8. Escenarios medibles de calidad

Los siguientes escenarios definen cómo comprobar la arquitectura.
**No son resultados ejecutados durante este SAD.**
RNF-04 incorpora metas explícitas del backlog; los números de rendimiento y
disponibilidad son ejemplos por acordar, como señala HT-12 v2.0.

| ID / fuente | Estímulo y entorno | Respuesta y métrica | Umbral / método / responsable |
|---|---|---|---|
| Q-01 · RNF-01 | Usuarios autenticados ejecutan recorridos acordados en un entorno con volumen y recursos registrados | Latencia por endpoint y errores, separando importación/exportación | Ejemplo por ratificar: p95 <2 s con 200 concurrentes. Prueba de carga con calentamiento, duración y mezcla explícitos; QA + Operación |
| Q-02 · RNF-03 | Fallo de componentes durante la ventana mensual acordada | Disponibilidad externa = minutos disponibles / minutos elegibles ×100 | 99,5 % es ejemplo, no SLA firmado. Definir exclusiones antes de medir; Operación + Producto |
| Q-03 · RNF-04 / HT-27 | Interrupción o pérdida regional simulada con copia remota y datos de BD/archivos | Pérdida temporal del último punto útil recuperado coherentemente | **RPO ≤900 s**. Marcador transaccional, manifiesto y evidencia de copia en otra región; DevSecOps + QA |
| Q-04 · RNF-04 / HT-27 | Mismo ejercicio, desde el inicio de interrupción hasta servicio funcional disponible | Tiempo total con provisión, descarga, validación y habilitación | **RTO ≤14400 s**. Reloj completo y pruebas funcionales, no solo arranque de BD; DevSecOps + QA |
| Q-05 · RNF-06/10/11 | A intenta leer/escribir objetos de B y asociar IDs cruzados, con cuentas y sigma_app | Ningún dato ajeno devuelto ni escritura cruzada; rechazos sin filtrar información | 0 fugas y 0 filas ajenas modificadas; matriz positiva/negativa y FK/RLS reales; QA + BD |
| Q-06 · HU-20 / HT-25 | Administrador retira permiso, desactiva rol o apaga módulo con sesión abierta | Siguiente llamada usa estado vigente; menú visible se revisa online | API 401/403 según causa; menú de otra sesión visible ≤15 s más latencia de petición en condiciones controladas. No es SLA; QA |
| Q-07 · RNF-02 / ADR-004 | Reinicio del worker tras encolar un trabajo con Redis | Trabajo recuperable o error trazable; reintentos acotados y efectos idempotentes | 0 trabajos aceptados sin estado final o pendiente explicable; medir tiempo, memoria y duplicados de negocio; Backend + QA |
| Q-08 · RNF-13/14 | Pérdida de red y de confirmación al sincronizar fichas/adjuntos desde dos usuarios/espacios | Pendientes aislados, sin duplicar fichas ni eliminar adjuntos no confirmados | 0 cruces de usuario/espacio y 0 pérdidas en la matriz de fallos; navegador real, no solo prueba del service worker; QA |
| Q-09 · RNF-12 / HU-20 | Dos ediciones concurrentes y un fallo de auditoría inyectado | Cambio y evidencia coherentes o rollback completo | 0 cambios administrativos confirmados sin actor y antes/después; precarga con actor de sistema identificado; QA + Backend |
| Q-10 · HU-31 / RNF-16 | Verificar PDF firmado original y copia alterada sin sesión | Igualdad de huella final para original y desigualdad para alterado | 100 % de casos de la muestra correctamente clasificados; comprobar enlace y no exposición de la cadena; QA |

Para Q-03/Q-04:
`RPO = incidenteEn − puntoCoherenteEn`;
`RTO = servicioRestablecidoEn − incidenteEn`.
Registrar UTC, continuidad y coherencia de BD/archivos. No utilizar la fecha de
descarga como punto recuperado ni iniciar el RTO cuando comienza el restore.
El [runbook HT-27](../runbooks/recuperacion-ht27.md) define fases, presupuesto y
registro. El comprobador de evidencias calcula métricas declaradas: no prueba
por sí mismo la existencia de backups o la restauración.

Cada ejecución debe identificar commit/deltas, versiones, tamaño de datos,
recursos, concurrencia, tiempos, método, resultado, responsable y evidencia
saneada. Si falta el umbral ratificado, informar medición sin calificarla como SLA cumplido.

## 9. Decisiones, deuda técnica y riesgos

### 9.1 Decisiones relacionadas

| ADR | Estado a conservar | Relación con este SAD |
|---|---|---|
| [ADR-001](../adr/SIGMA_ADR001RLS_v1.0.md) | Sustituido por ADR-006 | Antecedente, no decisión vigente paralela |
| [ADR-002](../adr/SIGMA_ADR002Formularios_v1.0.md) | Implementación observada; ratificación pendiente | Presets, formularios y evolución versionada |
| [ADR-003](../adr/SIGMA_ADR003PDF_v1.0.md) | Propuesta | Compartir orquestación/renderizado sin perder formatos del cliente |
| [ADR-004](../adr/SIGMA_ADR004Colas_v1.0.md) | Propuesta histórica, sin aceptación nueva atribuida | El código actual ya contiene BullMQ/Redis opcional; revisar la propuesta frente a esa implementación |
| [ADR-005](../adr/SIGMA_ADR005Pasarela_v1.0.md) | Diferido | No afirmar pagos integrados |
| [ADR-006](../adr/SIGMA_ADR006RLSTenant_v1.0.md) | Implementado en código, aceptación/despliegue por comprobar | RLS, rol de aplicación y acceso de plataforma |
| [ADR 0115](../adr/0115-jornada-gases-borrador-y-cierre.md) | Legado, conservar su identificación | Borrador/cierre de jornadas de gases |

El [índice ADR](../adr/SIGMA_IndiceADR_v1.0.md) conserva su historia.
La observación de BullMQ actual no constituye aprobación retroactiva de ADR-004.

### 9.2 Deuda y riesgos de revisión

| ID de revisión | Relación | Riesgo / criterio de salida |
|---|---|---|
| R-SAD-01 | DT-004/005 | Contexto divergente entre pools o despliegue con rol privilegiado. Salida: pruebas por adaptador y rol efectivo registrado |
| R-SAD-02 | DT-006/007 | Confundir cola offline, motor en memoria y motor durable. Salida: reinicio, reintento, pertenencia e idempotencia comprobados |
| R-SAD-03 | DT-003 | Consolidar PDF perdiendo formatos o firmas. Salida: corpus comparado visual y funcionalmente |
| R-SAD-04 | DT-009 | Fuente nueva sin migración aplicada; bootstrap distinto del runner. Salida: inventario por entorno y prueba de arranque/precarga |
| R-SAD-05 | HT-27 | RPO/RTO documentados sin respaldo remoto recuperable. Salida: evidencia de copia cifrada y restauración medida |
| R-SAD-06 | HU-20/HT-25 | Conceder una operación por nombre de rol o ignorar contrato del plan. Salida: prueba positiva y negativa de endpoint/menú y sesiones abiertas |
| R-SAD-07 | DT-010 / HT-93 | Declarar plantilla/carpeta oficial, entrega S1 o cierre final sin fuente. Salida: cotejo documental e historial aprobado |
| R-SAD-08 | Versiones | Tags de imágenes y dependencias efectivas distintos del lockfile. Salida: digest e inventario del entorno de prueba/despliegue |

El [registro de deuda](../deuda-tecnica/SIGMA_RegistroDeudaTecnica_v1.0.md)
tiene una línea base anterior; no se cierran automáticamente sus elementos.
Las huellas de fuente permiten revisar estas observaciones sin afirmar un
incidente ocurrido en producción.

## 10. Evolución, trazabilidad y comprobación de criterios

### 10.1 Versionado por fase

| Hito | Estado verificable | Regla de actualización |
|---|---|---|
| Primera versión en S1 | No se localizó una entrega SAD que permita acreditarla en esta revisión | Recuperar documento/acta original si existe; no retrofechar esta v1.0 |
| Versión 1.0, 23/11/2026 | Elaboración inicial de esta entrega | SHA del commit más huellas del árbol y revisión pendiente |
| Cierre de cada fase | Procedimiento definido; ejecución futura no acreditada | Revisar vistas, stack, RNF, ADR/deuda, migraciones y evidencias; emitir v1.x con fecha real |
| Consolidación final | Pendiente de terminar fases y aceptar contenido | Emitir versión mayor si cambia sustancialmente el alcance; registrar revisores, fecha y evidencia real |

Para cada cambio: identificar HU/HT y archivos afectados, actualizar las secciones
relacionadas, registrar versiones/huellas y repetir la validación documental.
Mantener el documento emitido y su manifiesto en el historial Git.
La mera existencia de este procedimiento no demuestra actualizaciones por fase.

### 10.2 Matriz de criterios del padre

| CA | Resultado de esta entrega | Evidencia / pendiente |
|---|---|---|
| CA1: contexto, vistas, ADRs y deuda | Elaborado, sujeto a revisión arquitectónica | Secciones 2–6 y 9; diagramas y enlaces |
| CA2: stack con versiones y justificación | Elaborado con lockfiles e imágenes diferenciados | Sección 7 e inventario SHA-256 |
| CA3: calidad medible, RPO/RTO | Escenarios definidos; no medición operativa en esta tarea | Sección 8, RNF-04 y HT-27 |
| CA4: inicial S1, fases y cierre final | Parcial: esta versión y procedimiento; historial S1/final sin acreditar | Sección 10.1 y aprobaciones pendientes |
| CA5: convención, carpeta y plantilla | Convención local aplicada; conformidad externa pendiente | `SIGMA_SAD_v1.0.md`, `docs/arquitectura` y plantilla local; cotejar #51–53 |

### 10.3 Revisiones necesarias antes del cierre

| Revisión | Responsable por rol | Salida requerida |
|---|---|---|
| Alcance y catálogo | Producto / responsable documental | Diez secciones oficiales, prefijo, carpeta y mapeo de #51–53 confirmados |
| Coherencia técnica | Arquitecto / Desarrollo Core | Vistas y contratos ratificados frente al código integrado |
| Despliegue, seguridad y datos | DevSecOps / BD / Seguridad | Inventario real, migraciones, roles de conexión, archivos y controles comprobados |
| Calidad | QA / Operación | Escenarios con fuentes, resultados reproducibles y límites de interpretación |
| Emisión final | Responsables anteriores | Aceptación real, versión consolidada y evidencias archivadas |

No se asignan nombres de personas, fechas de aprobación ni un cierre “Listo”
por inferencia. Las revisiones documentales y sus resultados se conservan junto
a la versión emitida; el catálogo externo pendiente se trata como un pendiente
concreto y no como conformidad supuesta.


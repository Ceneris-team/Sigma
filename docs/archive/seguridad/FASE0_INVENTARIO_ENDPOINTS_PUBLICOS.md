# Fase 0 · Tarea 1 — Inventario de endpoints sin autenticación

Generado el 2026-09-30 sobre `main` (`ee49c2e`). Solo lectura: **no se modificó código**.

Método: `JwtAuthGuard` está registrado como `APP_GUARD` global en
[app.module.ts:78](https://github.com/Ceneris-team/Sigma/blob/bc212702c6881f044cd3e439c2d4d93cd93dc6ee/backend/src/app.module.ts#L78), así que **todo endpoint está protegido
por defecto** y `@Public()` es la excepción. Un endpoint se considera público si tiene
`@Public()` en el método, o si su clase lo tiene y el método no lo revierte con
`@RequiereAuth()`.

## Corrección al enunciado: no son 45 endpoints, son 150

El plan dice «45 endpoints `@Public()`». 45 es el número de **decoradores** en el árbol:
42 usos reales + 2 en la definición del decorador + 1 en el guard. Como 8 de esos usos
están **a nivel de clase**, los endpoints realmente alcanzables sin sesión son **150 de
375** (40 % de la superficie del API), de los cuales **53 escriben** (POST/PATCH/PUT/DELETE
sin ninguna credencial).

La lista de 4 controladores del enunciado (proyectos, programas, clientes, comercial) está
incompleta. Son 8 las clases `@Public()`:

| Controlador | `@Public()` de clase | Endpoints públicos | En el enunciado |
|---|---|---|---|
| `MonitoreoController` | sí | **64** | **no** ← el más grande |
| `ProyectosController` | sí | 20 | sí |
| `SedesMinerasController` | sí | **11** | **no** |
| `ComercialController` | sí | 7 | sí |
| `ClientesController` | sí | 6 | sí |
| `ProgramasController` | sí | 5 | sí |
| `MetasMonitoreoController` | sí | **3** | **no** |
| `ReportesCampoController` | sí | **2** | **no** |
| `PersonalController` | no (12 métodos) | 12 | — |
| `EquiposController` | no (12 métodos) | 12 | — |
| `AusenciasController` | no (5 métodos) | 5 | — |
| `CronogramaController` | no (2 métodos) | 2 | — |
| `AuthController` | no (1 método) | 1 | — |

## La trampa de `@UseGuards(JwtAuthGuard)` por método

Dentro de una clase `@Public()`, poner `@UseGuards(JwtAuthGuard)` en un método **no protege
nada**: el guard vuelve a leer el metadato con
`getAllAndOverride(IS_PUBLIC_KEY, [handler, class])`, no encuentra nada en el handler, cae a
la clase y devuelve `true`. Hace falta `@RequiereAuth()`
([public.decorator.ts:18](https://github.com/Ceneris-team/Sigma/blob/bc212702c6881f044cd3e439c2d4d93cd93dc6ee/backend/src/modules/auth/decorators/public.decorator.ts#L18)).

Buena noticia: el patrón ya está aplicado de forma consistente — 71 usos en
`monitoreo.controller.ts` y 1 en `equipos.controller.ts`, y **no encontré ningún endpoint
con `@UseGuards(JwtAuthGuard)` huérfano de `@RequiereAuth()`**. Pero es una trampa latente:
cualquier endpoint nuevo que se añada a `MonitoreoController` copiando el patrón de
`@UseGuards` nace abierto. Cerrar el `@Public()` de clase (tarea 2) la elimina de raíz.

## Criterio de decisión

Todas las llamadas del frontend pasan por `apiFetch` con `credentials: 'include'`
([lib/api.ts:75](https://github.com/Ceneris-team/Sigma/blob/bc212702c6881f044cd3e439c2d4d93cd93dc6ee/frontend/lib/api.ts#L75)), y los pocos `fetch` sueltos
(`headcounts/api.ts`, `informes.service.ts`, `export.api.ts`, `personal-sap.api.ts`) también
lo llevan. El único `window.open` ([informes.service.ts:196](https://github.com/Ceneris-team/Sigma/blob/bc212702c6881f044cd3e439c2d4d93cd93dc6ee/frontend/modules/informes/informes.service.ts#L196))
apunta a `/api/...`, mismo origen, así que la cookie viaja.

**La única pantalla que consume el API sin sesión es `/login`.** Por tanto: cerrar los 150
no rompe ningún flujo con sesión activa.

## Tabla de decisión

| # | Endpoints | Controlador | Motivo aparente | ¿Sigue público? |
|---|---|---|---|---|
| 1 | `POST /auth/login` | Auth | Necesario: emite la cookie | **SÍ** |
| 2 | `POST /ausencias/sync` | Ausencias | Integración RRHH externa; ya tiene `RrhhApiKeyGuard` | **SÍ** (su API key es la credencial) |
| 3 | 64 de `/monitoreo/*` | Monitoreo | `@Public()` de clase, arrastrado; el formulario de campo se desarrolló sin auth | **NO** |
| 4 | 20 de `/proyectos/*` | Proyectos | Ídem; hay `@RequierePermiso` comentados en el propio archivo (líneas 42-43, 54, 106) | **NO** |
| 5 | 12 de `/personal/cerro-verde` y `/personal/sap` | Personal | Se abrieron para la carga inicial de CV | **NO** |
| 6 | 12 GET de `/equipos/*` | Equipos | Lecturas de catálogo para selectores de ficha | **NO** |
| 7 | 11 de `/sedes-mineras/*` | Sedes | `@Public()` de clase | **NO** |
| 8 | 7 de `/comercial/*` | Comercial | `@Public()` de clase | **NO** |
| 9 | 6 de `/clientes/*` | Clientes | `@Public()` de clase | **NO** |
| 10 | 5 de `/programas/*` | Programas | Selector de espacios, que se pinta antes de resolver sesión | **Ver nota A** |
| 11 | 4 GET de `/ausencias/personal/:id/*` | Ausencias | Los otros 13 endpoints del mismo controlador sí exigen JWT: inconsistencia, no diseño | **NO** |
| 12 | 3 de `/api/proyectos/*` (metas) | MetasMonitoreo | `@Public()` de clase | **NO** |
| 13 | 2 de `/reportes-campo/*` | ReportesCampo | `@Public()` de clase | **NO** |
| 14 | `GET /cronograma/preview-bloques`, `GET /cronograma/regimenes-laborales` | Cronograma | Catálogo estático + cálculo sin datos | **NO** (no cuesta nada cerrarlos) |

**Nota A — `/programas`:** `GET /programas` alimenta el selector de espacios. Si la página
del selector se renderiza antes de tener cookie, cerrarlo la deja en blanco en vez de
redirigir a login. Con el `middleware.ts` de la tarea 6 esto deja de ser un problema (nunca
se llega al selector sin cookie), así que mi recomendación es **cerrar los 5** y dejar que el
middleware haga el trabajo. Es la única fila donde el orden de las tareas importa: hacer 6
antes de 2.

## Los 53 endpoints de escritura abiertos, en detalle

Estos son los que convierten el problema en urgente. Cualquiera con la URL puede ejecutarlos.

**Destructivos (11):**
```
DELETE /programas/:codigo                      ← arrastra proyectos, usuarios y fichas
DELETE /proyectos/:id
DELETE /clientes/:id
DELETE /sedes-mineras/:id
DELETE /personal/cerro-verde/:id
DELETE /personal/cerro-verde/:id/asignar/:proyectoId
DELETE /personal/sap/:codSap
DELETE /monitoreo/fichas/:id/fotos/:fotoId
DELETE /monitoreo/fichas/:id/firmas/:rol        ← quita una firma ya estampada
POST   /sedes-mineras/sembrar-catalogo          ← reescribe el catálogo
POST   /programas/demo                          ← crea programas a voluntad
```

**Creación / modificación (42):**
```
POST   /proyectos                  POST   /proyectos/programa/:codigo
POST   /proyectos/:id/personal     POST   /proyectos/:id/cerrar
POST   /proyectos/:id/puntaje-lider  POST /proyectos/:id/basico/preview
PATCH  /proyectos/:id/estado       PATCH  /proyectos/:id/basico
PATCH  /proyectos/:id/headcount    PATCH  /proyectos/:id/sede
PATCH  /proyectos/:id/personal/encargado
POST   /clientes                   PATCH  /clientes/:id
POST   /comercial/pipeline         PATCH  /comercial/pipeline/:id/estado
POST   /comercial/pipeline/:id/convertir
POST   /sedes-mineras              PATCH  /sedes-mineras/:id
POST   /sedes-mineras/:id/config-mensual
POST   /sedes-mineras/:id/importar-excel
POST   /personal/cerro-verde       POST   /personal/cerro-verde/:id/asignar
POST   /personal/sap/importar-excel  PUT  /personal/sap/:codSap
PATCH  /programas/:codigo          POST   /api/proyectos/:id/metas
POST   /monitoreo/fichas/:id/firmas
POST   /monitoreo/fichas/:id/firmas/pendiente
POST   /monitoreo/fichas/:id/fotos   PATCH /monitoreo/fichas/:id/fotos/:fotoId
POST   /monitoreo/fichas/:id/archivos-equipo
PATCH  /monitoreo/fichas/:fichaId/archivos-equipo/:archivoId
POST   /monitoreo/fichas/:fichaId/archivos-equipo/:archivoId/procesar
PATCH  /monitoreo/fichas/:id/campos-generales
PATCH  /monitoreo/fichas/:id/aprobar-informe
PATCH  /monitoreo/fichas/:id/quitar-aprobado-informe
PATCH  /monitoreo/fichas/:id/marcar-origen-offline
POST   /monitoreo/fichas/:id/enviar-a-informes
POST   /monitoreo/fichas/:id/cadena/regenerar-pdf
POST   /monitoreo/dosimetria/extraer-pdf
POST   /monitoreo/sonometria/extraer-pdf
POST   /monitoreo/vibracion-cv/extraer-pdf
```

`PATCH /monitoreo/fichas/:id/aprobar-informe` y `.../firmas` merecen mención aparte: son
endpoints de **aprobación y firma**. Sin sesión se puede aprobar y firmar una ficha de
monitoreo ocupacional, que es un documento con valor legal frente al cliente.

## Hallazgos que corrigen o completan el enunciado de la Fase 0

1. **No hay healthcheck público.** `GET /` ([app.controller.ts](https://github.com/Ceneris-team/Sigma/blob/bc212702c6881f044cd3e439c2d4d93cd93dc6ee/backend/src/app.controller.ts))
   no tiene `@Public()`, así que responde 401. El criterio «solo login, healthcheck y lo que
   el frontend consume sin sesión» no tiene un healthcheck que preservar. El badge de conexión
   de CV lo llama y sobrevive porque trata `status < 500` como «conectado»
   ([EstadoConexionBadge.tsx:53](https://github.com/Ceneris-team/Sigma/blob/bc212702c6881f044cd3e439c2d4d93cd93dc6ee/frontend/components/cerro-verde/EstadoConexionBadge.tsx#L53)).
   Si nginx/pm2 sondea `/`, hoy recibe 401. **Decisión pendiente:** ¿añado un
   `GET /health` público?

2. **La tarea 3 ya está medio hecha.** `eliminarDemo` ya rechaza `es_demo = false` con 403
   ([programas.service.ts:201](https://github.com/Ceneris-team/Sigma/blob/bc212702c6881f044cd3e439c2d4d93cd93dc6ee/backend/src/modules/programas/programas.service.ts#L201)). Lo
   que falta es únicamente la exigencia de rol `owner`.

3. **`.gitignore` de la raíz ya cubre `.env`.** Tiene `.env`, `.env.*` y `!.env.example`
   (líneas 29-31), o sea que `backend/.env.example` está versionado **a propósito**.
   `backend/.gitignore` sí le falta el patrón `.env.*`. Credenciales confirmadas en el
   archivo: `SMTP_PASS` (app password de Gmail, formato `xxxx xxxx xxxx xxxx`),
   `CENERIS_DB_URL` (Postgres en Render con usuario y contraseña) y `JWT_SECRET` con valor
   adivinable (`sigma_secret…`). **Este último es el más grave de los tres**: con el secreto
   se firma un token de `owner` y los guards de la tarea 2 no sirven de nada. Rotar
   `JWT_SECRET` no es opcional ni posterior: es condición para que la Fase 0 signifique algo.

4. **`scripts/smoke-login.sh` está en la raíz**, no en `backend/scripts/`. El criterio de
   aceptación lo cita sin ruta.

5. **26 archivos `.spec.ts`** en backend. El «248 tests» del enunciado se refiere a casos,
   no a archivos; lo confirmaré ejecutando `npm test` antes de tocar nada, para tener la
   línea base.

## HALLAZGOS FUERA DE ALCANCE

- El working tree trae 5 archivos sin commitear de la tanda de QA (`qa-estres.mjs`,
  `analisis-datos.service.ts`, `CONTEXTO_ENTREGABLES.md` y dos `qa-cp-*.spec.ts`). Conviene
  cerrarlos antes de abrir la Fase 0, para que el diff de seguridad quede limpio.
- `POST /monitoreo/*/extraer-pdf` acepta un PDF arbitrario sin sesión y lo parsea. Aparte
  del acceso, es una superficie de parsing sin límite de tamaño declarado. No lo toco.
- `ProgramaContextoMiddleware` atrapa todas las excepciones y degrada a `ctx = null`
  ([programa-contexto.middleware.ts:50](https://github.com/Ceneris-team/Sigma/blob/bc212702c6881f044cd3e439c2d4d93cd93dc6ee/backend/src/modules/programas/programa-contexto.middleware.ts#L50)).
  Con la tenencia estricta de la Fase 1, un fallo transitorio de BD pasaría de «contexto
  compartido» a «contexto nulo», y habrá que decidir si eso es 500 o lista vacía. Lo anoto
  para la Fase 1.

---

# Resultado de la ejecución (Fase 0 aplicada)

Confirmado el alcance «cerrar los 150» y «añadir GET /health», el cierre quedó aplicado.

## Superficie pública: de 150 a 3

| | Antes | Después |
|---|---|---|
| Endpoints alcanzables sin sesión | **150** de 375 | **3** de 376 |
| De ellos, que escriben | **53** | **1** (`/ausencias/sync`, con API key) |
| Controladores `@Public()` de clase | **8** | **0** |

Los tres que quedan: `POST /auth/login`, `POST /ausencias/sync` (con `RrhhApiKeyGuard`) y
`GET /health` (nuevo, sin dato de negocio).

## Verificación

Contra el backend local (`localhost:3001`, base `sigma_db`) y el frontend (`localhost:3000`):

```
GET  /proyectos                                  401
POST /proyectos                                  401
DELETE /programas/ZZZ-NO-EXISTE                  401
PATCH /monitoreo/fichas/:id/aprobar-informe      401
POST /monitoreo/fichas/:id/firmas                401
POST /programas/demo                             401
POST /sedes-mineras/sembrar-catalogo             401
GET  /monitoreo/agentes  con X-Programa: CV      401  (sin filtrar ninguna fila)
GET  /health                                     200  {"estado":"ok","baseDatos":true,…}
POST /auth/login (cuerpo vacío)                  400  ← accesible; es validación, no bloqueo
```

Con una sesión válida, los 11 endpoints cerrados que se probaron responden 200 y devuelven
sus datos (`/proyectos` 14 filas, `/monitoreo/agentes` 23, `/clientes` 4, `/equipos/tipos`
24, `/sedes-mineras` 8, `/comercial/pipeline` 5, `/api/proyectos/agentes/monitoreo` 17…).
Cerrar no rompió ninguna lectura.

Frontend, sin cookie: `/`, `/inicio`, `/inicioCV`, `/inicioCV/analisis-datos`,
`/espacios/san-martin`, `/seleccionar-espacio` y `/campo/dosimetria` devuelven 307 a
`/login?next=…`. Con cookie presente, `/inicio` e `/inicioCV` responden 200. `/login`, los
assets de `public/` y el rewrite `/api` pasan sin tocarse.

**Tests: 270 pasan (eran 245), 0 regresiones, 25 tests nuevos.** Los 36 fallos preexistentes
siguen siendo exactamente los mismos, uno por uno.

## Sobre la línea base de tests

El criterio decía «los 248 tests siguen pasando». La realidad al empezar era **245 pasan y
36 fallan** de 281, en 8 suites: `personal.service` (10), `jornadas-campo.trigger` (12),
`equipos.service.hu04` (4), `proyectos.service.hu49` (4), `emos-sync` (2, necesita la base de
Ceneris), `cronograma.controller.hu15` (2), `proyectos.service.hu44` (1) y
`ficha-completitud.util` (1). Ninguno tiene que ver con autenticación. Los 3 errores de
`tsc` que quedan son de `equipos.service.hu04.spec.ts` y explican 4 de esos fallos.

Guardé la línea base y comparé test por test, porque sin eso «los tests siguen pasando» no
era verificable. **Esos 36 fallos siguen abiertos y no son mi cambio, pero convendría
atacarlos antes de la Fase 1:** sin una suite verde no hay red para un refactor de tenencia.

## Dos desviaciones del plan, a propósito

1. **No añadí `@UseGuards(JwtAuthGuard)` a nivel de clase** como pedía la tarea 2. Con
   `JwtAuthGuard` ya registrado como `APP_GUARD` global, quitar el `@Public()` es suficiente:
   añadirlo otra vez en la clase ejecutaría el mismo guard dos veces por petición sin cambiar
   el resultado. Los `@UseGuards` que ya estaban se quedan como estaban.

2. **`middleware.ts` no existe en Next 16: es `proxy.ts`**, y ya había uno. Era un no-op
   deliberado («Dejar pasar todo — la protección se maneja en cada página con localStorage»).
   Crear `middleware.ts` al lado no habría hecho nada. Modifiqué `proxy.ts`, que es el
   archivo que Next carga, con la lógica que pedía la tarea 6.

## Lo que sigue abierto

1. **Rotar `JWT_SECRET`, `SMTP_PASS` y `CENERIS_DB_URL`.** Mientras el secreto siga siendo el
   del historial, todo este cierre se salta firmando un token de `owner`. El aviso quedó
   escrito en `backend/.env.example`, pero rotar es cosa tuya.
2. **`COOKIE_SECURE=false`** sigue siendo necesario para el acceso por IP en http, así que el
   JWT viaja en claro por esa vía. No lo toqué: cambiarlo rompe el acceso por IP.
3. **El smoke de producción (`scripts/smoke-login.sh`) no se ejecutó**: apunta a
   `sigma.ceneris.com` y `44.197.10.113`, pide `SMOKE_EMAIL`/`SMOKE_PASSWORD` y mis cambios
   no están desplegados. Hay que correrlo **después** del despliegue, por las dos direcciones.
4. **Si algo sondea `GET /`** (nginx, pm2, un uptime externo), apuntarlo a `/health`.

## HALLAZGOS FUERA DE ALCANCE (añadidos tras ejecutar)

- **~72 `@RequiereAuth()` quedaron redundantes** (71 en `monitoreo.controller.ts`, 1 en
  `equipos.controller.ts`): sin clases `@Public()` ya no revierten nada. Son inocuos y los
  dejé para no enterrar el diff de seguridad bajo 72 líneas de ruido. Limpieza aparte.
- **`POST /programas/demo` y `PATCH /programas/:codigo`** ahora exigen sesión, pero cualquier
  rol autenticado puede crear o renombrar un programa. Solo el DELETE quedó reservado al
  `owner`, que es lo que pedía la tarea 3. Recomiendo extenderlo a esos dos.
- **`fetchPrograma` y `actualizarPrograma`** devuelven `null` al fallar, así que un 401 pasa
  en silencio y la UI muestra un espacio vacío sin decir que la sesión expiró. Les añadí el
  `credentials` explícito, pero el tragarse el error sigue ahí.
- `app/page.tsx` redirige siempre a `/login`, también con sesión. Es previo a este cambio.

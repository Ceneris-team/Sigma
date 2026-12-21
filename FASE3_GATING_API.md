# Fase 3: gating por módulo en el API

`@RequiereModulo('clave')` + `ModuloActivoGuard` (global, `backend/src/common/guards/modulo-activo.guard.ts`).
Un endpoint de un módulo apagado en el programa de la petición responde **403** con `moduloInactivo: [...]`.
Esto aplica también al owner. Con varias claves, el endpoint pasa si al menos una está encendida. El decorador de un método
manda sobre el del controlador.

`ModulosActivosService` calcula los módulos efectivos de cada programa con sus flags, el plan de la organización y las dependencias. La visibilidad por rol se guarda en caché durante 30 s. El panel invalida esa caché cuando cambia la configuración.

**HT-03 (permisos por rol):** el mismo guard exige además que el módulo sea visible para el rol de quien llama
(`programa_rol_modulos`); si no, 403 con `moduloNoPermitido: [...]`. Con varias claves basta una encendida y visible.
Solo restringe una fila con `visible = false`; el owner no se restringe; un híbrido vigente cuenta con el rol prestado.
El proxy del frontend da 404 en la ruta de un módulo que no está en el menú del usuario.

**HT-01 (SS-13) · Acceso a gases.** Todas las rutas de `/monitoreo/analisis-datos`
requieren `analisis_datos` en el espacio de la petición. En la web, el proxy vuelve
a comprobar el acceso en cada navegación al análisis de gases. Cuando la
respuesta incluye `modulosActivos`, el módulo debe estar activo y visible. Una
denegación lleva a la página 404 y, si el API no responde, el proxy devuelve 503.

Para reproducir la comprobación automatizada, ejecuta lo siguiente desde
`backend` con `DATABASE_URL` apuntando a PostgreSQL de pruebas y las dependencias
de `frontend` instaladas. La suite crea y elimina su propio esquema.

```powershell
$env:QA_EXIGIR_FRONTEND = '1'
npx jest --runInBand --runTestsByPath src/common/guards/modulo-activo.guard.spec.ts src/modules/analisis-gases/qa-ht03-acceso-espacio.spec.ts src/modules/analisis-gases/ht03-pagina-acceso.spec.ts
```

En la revisión manual, abre **Análisis de datos** en un espacio habilitado.
Desactiva el módulo desde administración y vuelve a abrir la ruta con la misma
sesión. El acceso directo debe llevar a la página 404. Con una sesión autorizada,
`GET /monitoreo/analisis-datos/resumen` debe pasar de 200 a 403 cuando se apaga
el módulo.

**Cubiertos: 337 de 393 endpoints.** Los 56 restantes no son de ningún módulo desactivable (grupo 1, abajo).

## Cubiertos

| Controlador | Módulo | Endpoints | Excepciones por método |
|---|---|---|---|
| `monitoreo` | `campo` | 135 | `base-datos`, `base-datos/:id`, `base-datos/export` → `base_datos` · `fichas/aprobadas-para-firmar`, `firmar-admin-contrato`, `quitar-firma-admin-contrato` → `cadenas_por_firmar` |
| `monitoreo/analisis-datos` | `analisis_datos` | 15 | |
| `cronograma` | `cronograma` | 25 | |
| `proyectos/:proyectoId/headcounts` | `cronograma` | 8 | |
| `equipos` | `equipos` | 21 | `tipos`, `serie/:numeroSerie` → `equipos` o `campo` (los usan los formularios de campo de SM) |
| `proyectos/:proyectoId/equipos` | `equipos` o `cronograma` | 4 | lo usa el detalle de cronograma |
| `informes` | `informes` | 15 | |
| `reportes-campo` | `informes` | 2 | |
| `comercial` | `comercial` | 7 | |
| `horas-extra` | `horas_extra` | 8 | |
| `api/proyectos` (metas) | `metas_monitoreo` | 3 | `agentes/monitoreo` → `metas_monitoreo` o `comercial` |
| `catalogos` | `catalogos` | 5 | las dos lecturas (`GET /`, `GET /:campo`) → `catalogos` o `campo` (las usan los formularios de CV) |
| `equipo-trabajo` | `equipo_trabajo` | 2 | |
| `usuarios/monitoristas` | `admin_monitoristas` | 6 | |
| `cadenas-custodia` | `cadenas` | 5 | no tiene consumidor en el frontend |

Cubiertos por método en la segunda vuelta (76 endpoints que estaban en "sin cubrir"; detalle en el grupo 2):

| Controlador | Módulo | Endpoints |
|---|---|---|
| `personal` | `personal` (los compartidos, con más claves) | 37 |
| `ausencias` | `ausencias`, `emergencias` o `personal`, según el método | 16 |
| `proyectos` | `cronograma` (los de ciclo de vida y asignación) | 11 |
| `sedes-mineras` | `cronograma` (todo salvo el listado) | 10 |
| `auth` | `me/firma` → `mi_firma` o `campo` | 2 |

## Los 132 que estaban sin cubrir, en tres grupos

### Grupo 1 · Correctamente fuera: 56

No pertenecen a ningún módulo desactivable. Gatearlos rompería la plataforma o los otros módulos que los usan.

| Controlador | Endpoints | Por qué |
|---|---|---|
| `app` | 2 | Salud y raíz. |
| `auth` | 6 | Sesión: login, logout, `me`, `perfil`, `permisos`, `cambiar-programa`. (`me/firma` sí era de un módulo: grupo 2.) |
| `configuracion-espacio` | 14 | El propio panel que enciende y apaga módulos, más la marca y la navegación. |
| `programas` | 6 | Alta y baja de espacios. |
| `usuarios` | 6 | Usuarios del espacio (panel). |
| `uploads` | 2 | Infraestructura: sustentos y portada del espacio. |
| `push-tokens` | 2 | Infraestructura del móvil. |
| `emos-sync` | 1 | Integración con token propio, sin programa de sesión. |
| `ausencias` | 1 | `POST /ausencias/sync`: webhook de RRHH (`@Public`, API key), sin programa de sesión. |
| `clientes` | 6 | Catálogo maestro: comercial, el alta de proyectos (`CrearProyectoModal`, que usan cronograma e informes) y la conversión de cotizaciones. |
| `sedes-mineras` | 1 | `GET /`: el listado lo leen comercial, cronograma, personal y el alta de proyectos. |
| `proyectos` | 9 | El proyecto es la entidad común: `GET /`, `GET /:id`, `POST /` y `resumen-cliente`, más el ciclo de vida que hace el panel y CV sin cronograma (`programa/:codigo` GET/POST, `:id/basico` y su `preview`, `DELETE /:id`). |

### Grupo 2 · Hueco real, cubierto en esta fase: 76

Pertenecían a un módulo desactivable. Con varias claves, el endpoint pasa si cualquiera de ellas está encendida (las
que usan pantallas de varios módulos).

| Endpoint | Módulo(s) | Quién lo usa |
|---|---|---|
| `GET /personal`, `GET /trabajadores` | `personal`, `campo`, `cronograma`, `horas_extra`, `emergencias` | Personal, roster offline de los formularios, asignación en cronograma, horas extra, registro de interrupción |
| `GET /personal/dni/:dni` | `personal`, `campo`, `horas_extra` | Búsqueda por DNI |
| `GET /personal/sap/:codSap`, `GET /personal/sap/catalogos` | `personal`, `campo` | Validación SAP de los formularios de CV |
| Resto de `personal` (33): alta, resumen, disponibilidad, EMOs, alertas, export/import, habilitaciones, `cerro-verde/*`, `sap/*` de administración, detalle, jornadas, descansos, `usuarios-panel`, `proyectos-asignables`, `ceneris` | `personal` | Pantallas de Personal (SM y CV) |
| `GET /ausencias/control-panel`, `registro-reciente`, `personal/:id/historial-faltas`, `POST urgente/preview`, `POST urgente`, `PATCH :id/respaldo` | `emergencias` | Emergencias y registro de interrupción |
| `GET /ausencias/bandeja`, `bandeja/contador`, `PATCH :id/validar-lider`, `PATCH :id/aprobar-rrhh`, `GET reporte-mensual` | `ausencias` | Bandeja de solicitudes |
| `POST /ausencias` | `ausencias`, `personal`, `horas_extra` | Registrar permiso o vacaciones desde el detalle de Personal y desde Horas extra |
| `GET /ausencias/personal/:id`, `personal/:id/asignaciones` | `personal`, `horas_extra` | Detalle de Personal, Horas extra |
| `GET /ausencias/personal/:id/saldo-vacaciones`, `personal/:id/bloques-cronograma` | `personal` | Detalle de Personal |
| `proyectos`: `completados`, `:id/headcount`, `:id/sede`, `:id/personal/encargado`, `:id/cerrar`, `:id/puntaje-lider`, `:id/estado`, `:id/historial` | `cronograma` | Detalle e historial del cronograma |
| `proyectos`: `GET :id/personal`, `GET :id/personal/disponible` | `cronograma`, `personal` | Asignación (cronograma, Personal → asignar) |
| `proyectos`: `POST :id/personal` | `cronograma`, `personal`, `emergencias` | Además, el reemplazo del registro de interrupción |
| `sedes-mineras`: todo salvo `GET /` (10) | `cronograma` | "Sedes y headcount" del cronograma |
| `POST/DELETE /auth/me/firma` | `mi_firma`, `campo` | Mi firma y el panel de firmas de los formularios |

### Grupo 3 · Módulo mal cortado: `ausencias`

El controlador `ausencias` sirve a tres módulos a la vez, y no por casualidad: el módulo `ausencias` del catálogo
("Solicitudes de ausencia") es solo la **bandeja**, pero el flujo tiene tres partes que viven en módulos distintos.

| Parte | Endpoints | Módulo que de verdad la usa |
|---|---|---|
| Crear la solicitud | `POST /ausencias` | Personal (detalle → registrar ausencia) y Horas extra |
| Aprobarla | `bandeja*`, `validar-lider`, `aprobar-rrhh`, `reporte-mensual` | `ausencias` |
| Ausencia urgente | `urgente*`, `respaldo`, `control-panel`, `registro-reciente`, `historial-faltas` | `emergencias` |
| Leer las ausencias de una persona | `personal/:id`, `saldo-vacaciones`, `asignaciones`, `bloques-cronograma` | Personal |

Consecuencia hoy: `ausencias` está apagado en todos los programas, pero desde Personal se pueden seguir **creando**
solicitudes (`pendiente_rrhh`) que llegan a una bandeja que nadie ve. Lo he cubierto por método para no romper nada,
pero la frontera está mal.

Propuesta (no aplicada, cambia URLs y pantallas):

1. **`ausencias` pasa a ser el flujo completo de solicitudes**: crear + bandeja + aprobar + reporte. El botón "Registrar
   ausencia" del detalle de Personal y el de Horas extra solo aparecen con `ausencias` encendido, y `POST /ausencias`
   queda con `@RequiereModulo('ausencias')` a secas.
2. **Las urgentes salen a un `EmergenciasController`** (`/emergencias/ausencias/...`), con `@RequiereModulo('emergencias')`
   de clase. Es otro flujo: no se aprueba, se registra y se busca reemplazo.
3. **Las lecturas por persona pasan a `PersonalController`** (`/personal/:id/ausencias`, `/personal/:id/saldo-vacaciones`…),
   bajo `personal`. Horas extra las lee con `personal` o `horas_extra`, igual que hoy.
4. `POST /ausencias/sync` (RRHH) se queda donde está: es una integración, no un módulo.

Las rutas viejas pueden quedar un tiempo como alias del controlador nuevo para no romper el móvil, si lo usa.

## Riesgos conocidos

- `inicio` es core y nunca se apaga, pero sus tableros leen datos de otros módulos. En un programa sin `campo` (hoy
  Minsur, SIGMA-MR), los widgets que leen `/monitoreo/*` (p. ej. "Por completar") reciben 403 y se quedan vacíos.
- Para el monitorista, el `MonitoristaScopeGuard` sigue siendo una lista blanca de rutas aparte. Se le añadió
  `GET /configuracion-espacio/:codigo/(marca|navegacion)`: sin eso el monitorista no podía leer la marca de su espacio
  (pendiente que había quedado de la Fase 2, G) ni su menú.
- La visibilidad por rol (`programa_rol_modulos`) decide el menú, no el acceso: un rol que no ve un módulo encendido
  aún puede llamar a su API. Eso lo siguen limitando los permisos (`@RequierePermiso`) de cada endpoint, como antes.

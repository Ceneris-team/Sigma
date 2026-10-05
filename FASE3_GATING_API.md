# Fase 3: gating por módulo en el API

`@RequiereModulo('clave')` + `ModuloActivoGuard` (global, `backend/src/common/guards/modulo-activo.guard.ts`).
Un endpoint de un módulo apagado en el programa de la petición responde **403** con `moduloInactivo: [...]`.
Esto aplica también al owner. Con varias claves, el endpoint pasa si al menos una está encendida. El decorador de un método
manda sobre el del controlador.

Los módulos encendidos de cada programa se cachean en memoria durante 30 s (`ModulosActivosService`). El panel invalida
la caché al encender o apagar un módulo, así que el cambio se nota en la siguiente petición.

**Cubiertos: 261 de 393 endpoints (14 controladores).**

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

## Sin cubrir: 132 endpoints

| Controlador | Endpoints | Por qué |
|---|---|---|
| `auth` | 8 | Plataforma: sesión. |
| `app` | 2 | Salud / raíz. |
| `configuracion-espacio` | 14 | Es el propio panel que enciende y apaga módulos. |
| `programas` | 6 | Plataforma: alta y baja de espacios. |
| `usuarios` | 6 | Plataforma: usuarios del espacio. |
| `uploads` | 2 | Transversal: firmas, fotos, portadas, sustentos. |
| `push-tokens` | 2 | Transversal: notificaciones del móvil. |
| `emos-sync` | 1 | Público con token propio (sync de RRHH), sin programa de sesión. |
| `proyectos` | 20 | Transversal: el selector de proyecto lo usan campo, informes, cronograma, comercial e inicio. |
| `personal` | 37 | Transversal: lo usan `personal`, cronograma (asignaciones), campo (búsqueda por DNI) y el personal simplificado de CV. Separarlo exige decidir endpoint por endpoint. |
| `sedes-mineras` | 11 | Transversal: comercial, cronograma, personal y el alta de proyectos. |
| `clientes` | 6 | Transversal: comercial y el alta y edición de proyectos. |
| `ausencias` | 17 | Lo comparten tres módulos: `ausencias` (bandeja de solicitudes), `emergencias` (ausencias urgentes, registro de interrupción) y `personal` (disponibilidad, historial). `ausencias` está apagado en todos los programas, así que gatearlo por controlador rompería Emergencias y Personal en SM. Pendiente de repartir por método. |

## Riesgos conocidos

- `inicio` es core y nunca se apaga, pero sus tableros leen datos de otros módulos (fichas, cronograma). En un programa
  sin `campo`, los widgets que lean `/monitoreo/*` reciben 403. Hoy ningún programa tiene `campo` apagado.
- Para el monitorista, el `MonitoristaScopeGuard` sigue siendo una lista blanca de rutas aparte. Se le añadió
  `GET /configuracion-espacio/:codigo/(marca|navegacion)`: sin eso el monitorista no podía leer la marca de su espacio
  (pendiente que había quedado de la Fase 2, G) ni su menú.

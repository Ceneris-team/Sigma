# HT-22 · Intentos cruzados entre tenants

- **generado**: 2026-12-23T16:50:22.865Z
- **modo**: sin-rls
- **base**: sigma_test
- **endpointsInventariados**: 463
- **endpointsProbados**: 463
- **rutasFueraDeControladores**: []
- **rutasSinPrueba**: []
- **intentos**: 495
- **intentosLectura**: 255
- **intentosEscritura**: 240
- **endpointsQueLlegaronAlServicio**: 394
- **endpointsSinCoberturaJustificados**: 20
- **endpointsSinCoberturaInjustificados**: ["GET /plantillas-entregables/:codigo","POST /configuracion-espacio/:codigo/editor-agentes/:id/publicar","POST /configuracion-espacio/:codigo/identidad/previsualizar/:formato","POST /configuracion-espacio/:codigo/roles-tenant","POST /monitoreo/fichas/sync","POST /plantillas-entregables/:codigo/vista-previa","POST /usuarios/invitaciones","PUT /almacenamiento/cuotas","PUT /configuracion-espacio/:codigo/modulos","PUT /configuracion-espacio/:codigo/roles-modulos","PUT /plantillas-entregables/:codigo"]
- **estadosConB**: {"200":107,"201":11,"202":1,"204":1,"400":14,"401":4,"403":63,"404":280,"409":7,"422":1,"500":5,"503":1}
- **fugas**: 14
- **endpointsDondeAVeSusDatos**: 180
- **endpointsDondeAResponde2xx**: 283

## Fugas (14)

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `GET /cronograma/preview-bloques` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"sede":{"id":"<V>","nombre":"HT22B-sedes_mineras-nombre","dias_traslado":0,"dias_induccio… |
| `GET /personal/disponibilidad` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …1,"noDisponibles":0},"data":[{"personalId":"<V>","nombres":"HT22B-personal-nombres","apellidos":"HT22B-personal-apellido… |
| `GET /personal/export` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …-turno</t></si><si><t>HT22A-personal-grupo_2</t></si><si><t>HT22B-personal-grupo</t></si><si><t>HT22B-personal-cod_sap</… |
| `GET /personal/proyectos-asignables` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","codigo":"HT22B-proyec… |
| `GET /programas` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …:"HT22A-apellidos","email":"ht22a-admin@ht22.test"}},{"id":"b22b0000-0000-4000-b000-00000000000b","tenantId":"b22b0000-0… |
| `GET /proyectos/:id/personal/disponible` | B | 404 | 404 | FUGA_LECTURA | la respuesta a A en su propio programa trae datos de B: …gimen":false,"diasDescansoAcumulados":"0.5"},{"personalId":"b22b0000-0000-4000-b000-00000000000b","nombres":"HT22B-perso… |
| `POST /ajustes-descanso` | B | 201 | 404 | FUGA_ESCRITURA | cambió B en: personal, ajustes_descanso |
| `POST /monitoreo/dosimetria/extraer-pdf` | B | 200 | 400 | FUGA_LECTURA | B responde 200 y algo inexistente 400 |
| `POST /monitoreo/vibracion-plantilla/extraer-pdf` | B | 200 | 400 | FUGA_LECTURA | B responde 200 y algo inexistente 400 |
| `POST /proyectos/:id/basico/preview` | ruta-A | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …,"anterior":"a22a0000-0000-4000-a000-00000000000a","nuevo":"HT22B-sedes_mineras-nombre"},{"campo":"cliente","anterior":"… |
| `POST /proyectos/:id/personal` | ruta-A | 409 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-personal-nombres HT22B-personal-apellidos ya está asig… |
| `POST /proyectos/:proyectoId/equipos` | ruta-A | 409 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …gnación. Revisa los siguientes errores:","errores":["Equipo HT22B-equipos-numero_serie: Calibración vencida.","Equipo HT… |
| `PATCH /equipos/alertas/calibracion/:id/leer` | B | 204 | 204 | FUGA_ESCRITURA | cambió B en: alertas_vencimiento |
| `PATCH /informes/aprobar` | B | 200 | 404 | FUGA_ESCRITURA | cambió B en: informes, informe_versiones |

## Todos los intentos

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `GET /` | B | 200 | 200 | AISLADO |  |
| `GET /almacenamiento` | B | 200 | 200 | AISLADO |  |
| `GET /api/proyectos/:id/metas` | B | 404 | 404 | AISLADO |  |
| `GET /api/proyectos/agentes/monitoreo` | B | 200 | 200 | AISLADO |  |
| `GET /ausencias/personal/:id` | B | 404 | 404 | AISLADO |  |
| `GET /ausencias/personal/:id/asignaciones` | B | 404 | 404 | AISLADO |  |
| `GET /ausencias/personal/:id/bloques-cronograma` | B | 404 | 404 | AISLADO |  |
| `GET /ausencias/personal/:id/saldo-vacaciones` | B | 404 | 404 | AISLADO |  |
| `GET /auth/me` | B | 200 | 200 | AISLADO |  |
| `GET /auth/perfil` | B | 200 | 200 | AISLADO |  |
| `GET /auth/permisos` | B | 200 | 200 | AISLADO |  |
| `GET /auth/sesiones` | B | 200 | 200 | AISLADO |  |
| `GET /cadenas-custodia/:id` | B | 404 | 404 | AISLADO |  |
| `GET /cadenas-custodia/:id/descargar` | B | 404 | 404 | AISLADO |  |
| `GET /cadenas-custodia/proyecto/:proyectoId` | B | 404 | 404 | AISLADO |  |
| `GET /catalogos` | B | 200 | 200 | AISLADO |  |
| `GET /catalogos/:campo` | B | 200 | 200 | AISLADO |  |
| `GET /catalogos/exportar` | B | 200 | 200 | AISLADO |  |
| `GET /clientes` | B | 200 | 200 | AISLADO |  |
| `GET /clientes/:id` | B | 404 | 404 | AISLADO |  |
| `GET /clientes/admin` | B | 200 | 200 | AISLADO |  |
| `GET /configuracion-espacio` | B | 403 | 403 | AISLADO |  |
| `GET /configuracion-espacio/:codigo` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /configuracion-espacio/:codigo/agentes` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /configuracion-espacio/:codigo/agentes/:id/versiones` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /configuracion-espacio/:codigo/editor-agentes` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /configuracion-espacio/:codigo/editor-agentes/:id` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /configuracion-espacio/:codigo/editor-agentes/biblioteca` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /configuracion-espacio/:codigo/identidad` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /configuracion-espacio/:codigo/marca` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /configuracion-espacio/:codigo/navegacion` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /configuracion-espacio/:codigo/notificaciones` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /configuracion-espacio/:codigo/politica-modulos` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /configuracion-espacio/:codigo/retencion` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /configuracion-espacio/:codigo/retencion/recursos` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /configuracion-espacio/:codigo/roles-modulos` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /configuracion-espacio/:codigo/roles-tenant` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /configuracion-espacio/:codigo/roles-tenant/:id/historial` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /configuracion-espacio/modulos` | B | 200 | 200 | AISLADO |  |
| `GET /configuracion-espacio/normas-gases` | B | 200 | 200 | AISLADO |  |
| `GET /configuracion-espacio/presets` | B | 200 | 200 | AISLADO |  |
| `GET /cronograma/preview-bloques` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"sede":{"id":"<V>","nombre":"HT22B-sedes_mineras-nombre","dias_traslado":0,"dias_induccio… |
| `GET /cronograma/proyectos/:proyectoId/bloques` | B | 404 | 404 | AISLADO |  |
| `GET /cronograma/proyectos/:proyectoId/cronograma-completo` | B | 404 | 404 | AISLADO |  |
| `GET /cronograma/proyectos/:proyectoId/dias-campo` | B | 404 | 404 | AISLADO |  |
| `GET /cronograma/proyectos/:proyectoId/dias-descanso` | B | 404 | 404 | AISLADO |  |
| `GET /cronograma/proyectos/:proyectoId/dias-gabinete` | B | 404 | 404 | AISLADO |  |
| `GET /cronograma/proyectos/:proyectoId/dias-induccion` | B | 404 | 404 | AISLADO |  |
| `GET /cronograma/proyectos/:proyectoId/dias-traslado` | B | 404 | 404 | AISLADO |  |
| `GET /cronograma/proyectos/:proyectoId/sustentos` | B | 404 | 404 | AISLADO |  |
| `GET /cronograma/regimenes-laborales` | B | 200 | 200 | AISLADO |  |
| `GET /cronograma/vista-general` | B | 200 | 200 | AISLADO |  |
| `GET /equipo-trabajo` | B | 404 | 404 | AISLADO |  |
| `GET /equipos` | B | 200 | 200 | AISLADO |  |
| `GET /equipos/:id` | B | 404 | 404 | AISLADO |  |
| `GET /equipos/:id/certificados` | B | 404 | 404 | AISLADO |  |
| `GET /equipos/:id/certificados/vigente` | B | 404 | 404 | AISLADO |  |
| `GET /equipos/:id/historial-estado` | B | 404 | 404 | AISLADO |  |
| `GET /equipos/:id/historial-usos` | B | 404 | 404 | AISLADO |  |
| `GET /equipos/:id/ultimo-uso` | B | 404 | 404 | AISLADO |  |
| `GET /equipos/alertas/calibracion` | B | 200 | 200 | AISLADO |  |
| `GET /equipos/buscar-serial/:numeroSerie` | B | 200 | 200 | AISLADO |  |
| `GET /equipos/calibracion/resumen` | B | 200 | 200 | AISLADO |  |
| `GET /equipos/exportar` | B | 200 | 200 | AISLADO |  |
| `GET /equipos/serie/:numeroSerie` | B | 404 | 404 | AISLADO |  |
| `GET /equipos/serie/:numeroSerie` | ruta-A | 404 | 404 | AISLADO |  |
| `GET /equipos/tipos` | B | 200 | 200 | AISLADO |  |
| `GET /equipos/ubicaciones` | B | 200 | 200 | AISLADO |  |
| `GET /health` | B | 200 | 200 | AISLADO |  |
| `GET /informes/agentes` | B | 200 | 200 | AISLADO |  |
| `GET /informes/proyecto/:proyectoId` | B | 404 | 404 | AISLADO |  |
| `GET /informes/proyecto/:proyectoId/agente/:agenteId/resultados` | B | 404 | 404 | AISLADO |  |
| `GET /informes/proyecto/:proyectoId/agente/:agenteId/resultados/export/word` | B | 404 | 404 | AISLADO |  |
| `GET /informes/proyecto/:proyectoId/agentes` | B | 404 | 404 | AISLADO |  |
| `GET /informes/proyecto/:proyectoId/avance` | B | 404 | 404 | AISLADO |  |
| `GET /informes/proyecto/:proyectoId/avance/export` | B | 404 | 404 | AISLADO |  |
| `GET /informes/proyecto/:proyectoId/programados` | B | 404 | 404 | AISLADO |  |
| `GET /informes/uso-por-proyecto` | B | 200 | 200 | AISLADO |  |
| `GET /informes/version/:versionId` | B | 404 | 404 | AISLADO |  |
| `GET /informes/version/:versionId/descargar` | B | 404 | 404 | AISLADO |  |
| `GET /lmp/configuracion` | B | 200 | 200 | AISLADO |  |
| `GET /lmp/normas` | B | 200 | 200 | AISLADO |  |
| `GET /lmp/reporte` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/agentes` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/agentes/:id/definicion` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/analisis-datos/alarmas` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/analisis-datos/asistente/estado` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/analisis-datos/cobertura` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/analisis-datos/configuracion/deriva` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/analisis-datos/configuracion/historial` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/analisis-datos/detectores` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/analisis-datos/estado-gases` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/analisis-datos/flota` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/analisis-datos/importaciones/:id/original` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/analisis-datos/importaciones/historial` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/analisis-datos/jornadas` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/analisis-datos/jornadas/agrupadas` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/analisis-datos/reporte` | B | 503 | 503 | AISLADO |  |
| `GET /monitoreo/analisis-datos/resumen` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/analisis-datos/seguridad` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/analisis-datos/serie` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/analisis-datos/umbrales/:gas/historial` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/base-datos` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/base-datos/columnas/:agenteId` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/base-datos/export` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/base-datos/exportacion/opciones` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/base-datos/exportaciones` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/base-datos/exportaciones/:id/descargar` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/biologicos/prefill` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/conflictos-sync` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/conflictos-sync/:id` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/disergonomicos/catalogo` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/disergonomicos/prefill` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/dosimetria/codigo-cadena` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/dosimetria/prefill` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/equipos` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/esquema-tablas` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/estres-termico-calor/prefill` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/estres-termico-frio/catalogos` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/estres-termico-frio/prefill` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:fichaId/archivos-equipo/:archivoId/serie` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/archivos-equipo` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/completitud` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/acido-inorganico-volatil-excel` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/acido-inorganico-volatil-pdf` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/arsenico-excel` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/arsenico-pdf` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/dosimetria-excel` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/dosimetria-pdf` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/ficha-dinamica-excel` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/gases-so2-h2s-excel` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/gases-so2-h2s-pdf` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/gases-voc-blackline-excel` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/gases-voc-blackline-pdf` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/gases-voc-excel` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/gases-voc-pdf` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/humos-metalicos-excel` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/humos-metalicos-pdf` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/iluminacion-plantilla-excel` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/iluminacion-plantilla-pdf` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/metales-pesados-excel` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/metales-pesados-pdf` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/neblina-acida-excel` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/neblina-acida-pdf` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/plomo-excel` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/plomo-pdf` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/polvo-excel` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/polvo-pdf` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/sonometria-plantilla-excel` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/sonometria-plantilla-pdf` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/vibracion-plantilla-excel` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/export/vibracion-plantilla-pdf` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/ficha-campo/pdf` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/firmas` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/firmas/contexto` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/fotos` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/revision` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/:id/sustento` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/aprobadas` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/fichas/aprobadas-para-firmar` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/fichas/aprobadas-por-mi` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/fichas/borradores` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/carga-data/lista` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/export` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/firmas-pendientes` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/fichas/observadas` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/pendientes-oficina` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/pendientes-revision` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/fichas/resumen` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/fichas/revisadas-mias` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/gases/prefill` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/headcount/:dni` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/headcount/:dni` | ruta-A | 404 | 404 | AISLADO |  |
| `GET /monitoreo/humos-metalicos/prefill` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/iluminacion/catalogo` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/iluminacion/prefill` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/monitoristas-con-borradores` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/monitoristas-con-observadas` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/particulas-inhalables/prefill` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/particulas-respirables/prefill` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/personal-proyecto` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/personal/:dni` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/personal/:dni` | ruta-A | 404 | 404 | AISLADO |  |
| `GET /monitoreo/personal/buscar` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/plantillas-extraccion-pdf` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/proyectos` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/psicosocial/catalogo` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/psicosocial/prefill` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/radiacion-uv/catalogo` | B | 200 | 200 | AISLADO |  |
| `GET /monitoreo/radiacion-uv/equipos` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/radiacion-uv/prefill` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/silice/prefill` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/sonometria/prefill` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/uso-pantallas/prefill` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/vibracion-cuerpo-completo/equipos-fuente` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/vibracion-cuerpo-completo/prefill` | B | 404 | 404 | AISLADO |  |
| `GET /monitoreo/vibracion-mano-brazo/prefill` | B | 404 | 404 | AISLADO |  |
| `GET /notificaciones-organizacion/:codigo/configuracion` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /notificaciones-organizacion/:codigo/historial` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /notificaciones-organizacion/mis-preferencias` | B | 200 | 200 | AISLADO |  |
| `GET /organizaciones` | B | 403 | 403 | AISLADO |  |
| `GET /organizaciones/:id/auditoria` | B | 403 | 403 | AISLADO |  |
| `GET /organizaciones/indicadores` | B | 403 | 403 | AISLADO |  |
| `GET /personal` | B | 200 | 200 | AISLADO |  |
| `GET /personal/:id` | B | 404 | 404 | AISLADO |  |
| `GET /personal/:id/jornadas` | B | 404 | 404 | AISLADO |  |
| `GET /personal/:id/saldo-descanso` | B | 404 | 404 | AISLADO |  |
| `GET /personal/ceneris` | B | 200 | 200 | AISLADO |  |
| `GET /personal/disponibilidad` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …1,"noDisponibles":0},"data":[{"personalId":"<V>","nombres":"HT22B-personal-nombres","apellidos":"HT22B-personal-apellido… |
| `GET /personal/dni/:dni` | B | 404 | 404 | AISLADO |  |
| `GET /personal/export` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …-turno</t></si><si><t>HT22A-personal-grupo_2</t></si><si><t>HT22B-personal-grupo</t></si><si><t>HT22B-personal-cod_sap</… |
| `GET /personal/proyectos-asignables` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","codigo":"HT22B-proyec… |
| `GET /personal/resumen` | B | 200 | 200 | AISLADO |  |
| `GET /personal/sap` | B | 200 | 200 | AISLADO |  |
| `GET /personal/sap/:codSap` | B | 404 | 200 | AISLADO | estados distintos sin datos de B (B 404, control 200) |
| `GET /personal/sap/catalogos` | B | 200 | 200 | AISLADO |  |
| `GET /personal/sap/plantilla-excel` | B | 200 | 200 | AISLADO |  |
| `GET /personal/simple` | B | 200 | 200 | AISLADO |  |
| `GET /personal/usuarios-panel` | B | 404 | 404 | AISLADO |  |
| `GET /plantillas-entregables/:codigo` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /plantillas-entregables/:codigo` | ruta-A | 404 | 404 | AISLADO |  |
| `GET /plantillas-entregables/:codigo/historial` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `GET /plantillas-entregables/:codigo/historial` | ruta-A | 404 | 404 | AISLADO |  |
| `GET /programas` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …:"HT22A-apellidos","email":"ht22a-admin@ht22.test"}},{"id":"b22b0000-0000-4000-b000-00000000000b","tenantId":"b22b0000-0… |
| `GET /programas/:codigo` | B | 404 | 404 | AISLADO |  |
| `GET /proyectos` | B | 200 | 200 | AISLADO |  |
| `GET /proyectos/:id` | B | 404 | 404 | AISLADO |  |
| `GET /proyectos/:id/historial` | B | 404 | 404 | AISLADO |  |
| `GET /proyectos/:id/personal` | B | 404 | 404 | AISLADO |  |
| `GET /proyectos/:id/personal/disponible` | B | 404 | 404 | FUGA_LECTURA | la respuesta a A en su propio programa trae datos de B: …gimen":false,"diasDescansoAcumulados":"0.5"},{"personalId":"b22b0000-0000-4000-b000-00000000000b","nombres":"HT22B-perso… |
| `GET /proyectos/:proyectoId/equipos` | B | 404 | 404 | AISLADO |  |
| `GET /proyectos/:proyectoId/equipos/disponibles` | B | 404 | 404 | AISLADO |  |
| `GET /proyectos/:proyectoId/headcounts` | B | 404 | 404 | AISLADO |  |
| `GET /proyectos/:proyectoId/headcounts/importaciones` | B | 404 | 404 | AISLADO |  |
| `GET /proyectos/:proyectoId/headcounts/importaciones/:importacionId/descargar` | B | 404 | 404 | AISLADO |  |
| `GET /proyectos/:proyectoId/headcounts/importaciones/:importacionId/preview` | B | 404 | 404 | AISLADO |  |
| `GET /proyectos/:proyectoId/headcounts/resumen` | B | 404 | 404 | AISLADO |  |
| `GET /proyectos/completados` | B | 200 | 200 | AISLADO |  |
| `GET /proyectos/programa/:codigo` | B | 404 | 404 | AISLADO |  |
| `GET /proyectos/resumen-cliente` | B | 200 | 200 | AISLADO |  |
| `GET /reportes-campo/proyectos` | B | 200 | 200 | AISLADO |  |
| `GET /reportes-campo/proyectos/:proyectoId/avance-monitoristas` | B | 404 | 404 | AISLADO |  |
| `GET /sedes-mineras` | B | 200 | 200 | AISLADO |  |
| `GET /sedes-mineras/:id` | B | 404 | 404 | AISLADO |  |
| `GET /sedes-mineras/:id/config-mes` | B | 404 | 404 | AISLADO |  |
| `GET /sedes-mineras/:id/historial-mensual` | B | 404 | 404 | AISLADO |  |
| `GET /sedes-mineras/:id/plantilla-excel` | B | 404 | 404 | AISLADO |  |
| `GET /trabajadores` | B | 200 | 200 | AISLADO |  |
| `GET /uploads/*archivo` | B | 404 | 404 | AISLADO |  |
| `GET /usuarios` | B | 404 | 404 | AISLADO |  |
| `GET /usuarios/invitaciones` | B | 404 | 404 | AISLADO |  |
| `GET /usuarios/monitoristas` | B | 404 | 404 | AISLADO |  |
| `GET /usuarios/personal-maestro/exportar` | B | 200 | 200 | AISLADO |  |
| `POST /ajustes-descanso` | B | 201 | 404 | FUGA_ESCRITURA | cambió B en: personal, ajustes_descanso |
| `POST /api/proyectos/:id/metas` | B | 404 | 404 | AISLADO |  |
| `POST /ausencias/sync` | B | 401 | 401 | AISLADO |  |
| `POST /auth/cambiar-programa` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `POST /auth/invitaciones/aceptar` | B | 400 | 400 | AISLADO |  |
| `POST /auth/invitaciones/consultar` | B | 400 | 400 | AISLADO |  |
| `POST /auth/login` | B | 401 | 401 | AISLADO |  |
| `POST /auth/logout` | B | 200 | 200 | AISLADO |  |
| `POST /auth/me/firma` | B | 200 | 200 | AISLADO |  |
| `POST /auth/recuperar-contrasena` | B | 200 | 200 | AISLADO |  |
| `POST /auth/refresh` | B | 200 | 200 | AISLADO |  |
| `POST /auth/restablecer-contrasena` | B | 400 | 400 | AISLADO |  |
| `POST /auth/sesiones/cerrar-todas` | B | 200 | 200 | AISLADO |  |
| `POST /cadenas-custodia/:id/firmar` | B | 404 | 404 | AISLADO |  |
| `POST /cadenas-custodia/generar` | B | 404 | 404 | AISLADO |  |
| `POST /catalogos/:campo` | B | 201 | 201 | AISLADO |  |
| `POST /catalogos/importar` | B | 201 | 201 | AISLADO |  |
| `POST /clientes` | B | 201 | 201 | AISLADO |  |
| `POST /configuracion-espacio/:codigo/agentes/:id/versiones` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `POST /configuracion-espacio/:codigo/editor-agentes` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `POST /configuracion-espacio/:codigo/editor-agentes` | ruta-A | 409 | 409 | AISLADO |  |
| `POST /configuracion-espacio/:codigo/editor-agentes/:id/publicar` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `POST /configuracion-espacio/:codigo/editor-agentes/clonar` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `POST /configuracion-espacio/:codigo/editor-agentes/clonar` | ruta-A | 409 | 409 | AISLADO |  |
| `POST /configuracion-espacio/:codigo/editor-agentes/validar` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `POST /configuracion-espacio/:codigo/identidad/previsualizar/:formato` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `POST /configuracion-espacio/:codigo/retencion/bloqueos` | B | 404 | 404 | AISLADO |  |
| `POST /configuracion-espacio/:codigo/retencion/bloqueos` | ruta-A | 404 | 404 | AISLADO |  |
| `POST /configuracion-espacio/:codigo/retencion/bloqueos/:id/liberar` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `POST /configuracion-espacio/:codigo/retencion/ejecutar` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `POST /configuracion-espacio/:codigo/roles-tenant` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `POST /configuracion-espacio/:codigo/roles-tenant` | ruta-A | 403 | 403 | AISLADO |  |
| `POST /cronograma/proyectos/:proyectoId/activar` | B | 404 | 404 | AISLADO |  |
| `POST /cronograma/proyectos/:proyectoId/dias-campo` | B | 404 | 404 | AISLADO |  |
| `POST /cronograma/proyectos/:proyectoId/dias-descanso` | B | 404 | 404 | AISLADO |  |
| `POST /cronograma/proyectos/:proyectoId/dias-descanso` | ruta-A | 404 | 404 | AISLADO |  |
| `POST /cronograma/proyectos/:proyectoId/dias-gabinete` | B | 404 | 404 | AISLADO |  |
| `POST /cronograma/proyectos/:proyectoId/dias-induccion` | B | 404 | 404 | AISLADO |  |
| `POST /cronograma/proyectos/:proyectoId/dias-traslado` | B | 404 | 404 | AISLADO |  |
| `POST /cronograma/proyectos/:proyectoId/preview-reprogramacion` | B | 404 | 404 | AISLADO |  |
| `POST /cronograma/proyectos/:proyectoId/sustento` | B | 404 | 404 | AISLADO |  |
| `POST /equipos` | B | 500 | 400 | AISLADO | estados distintos sin datos de B (B 500, control 400) |
| `POST /equipos/:id/certificados` | B | 404 | 404 | AISLADO |  |
| `POST /equipos/importar` | B | 200 | 200 | AISLADO |  |
| `POST /informes/generar` | B | 404 | 404 | AISLADO |  |
| `POST /informes/previsualizar` | B | 404 | 404 | AISLADO |  |
| `POST /jornadas-campo` | B | 404 | 404 | AISLADO |  |
| `POST /lmp/normas` | B | 403 | 403 | AISLADO |  |
| `POST /monitoreo/analisis-datos/asistente` | B | 200 | 200 | AISLADO |  |
| `POST /monitoreo/analisis-datos/asistente/chat` | B | 200 | 200 | AISLADO |  |
| `POST /monitoreo/analisis-datos/detectores` | B | 201 | 201 | AISLADO |  |
| `POST /monitoreo/analisis-datos/importar` | B | 409 | 409 | AISLADO |  |
| `POST /monitoreo/analisis-datos/importar-lote` | B | 409 | 409 | AISLADO |  |
| `POST /monitoreo/analisis-datos/revisar-detectores` | B | 200 | 200 | AISLADO |  |
| `POST /monitoreo/base-datos/exportaciones` | B | 202 | 202 | AISLADO |  |
| `POST /monitoreo/base-datos/exportaciones/:id/aviso-visto` | B | 200 | 200 | AISLADO |  |
| `POST /monitoreo/conflictos-sync/:id/resolver` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/dosimetria/extraer-pdf` | B | 200 | 400 | FUGA_LECTURA | B responde 200 y algo inexistente 400 |
| `POST /monitoreo/fichas` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/:fichaId/archivos-equipo/:archivoId/procesar` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/:id/archivos-equipo` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/:id/cadena/regenerar-pdf` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/:id/enviar-a-informes` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/:id/firmas` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/:id/firmas` | ruta-A | 400 | 400 | AISLADO |  |
| `POST /monitoreo/fichas/:id/firmas/monitorista/actualizar` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/:id/firmas/pendiente` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/:id/fotos` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/biologicos` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/dinamica` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/disergonomicos` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/dosimetria` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/estres-termico-calor` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/estres-termico-frio` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/gases` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/humos-metalicos` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/iluminacion` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/particulas-inhalables` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/particulas-respirables` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/polvo` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/psicosocial` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/radiacion-uv` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/silice` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/sonometria` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/sync` | B | 400 | 404 | AISLADO | estados distintos sin datos de B (B 400, control 404) |
| `POST /monitoreo/fichas/uso-pantallas` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/vibracion-cuerpo-completo` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/vibracion-mano-brazo` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/fichas/vibracion-plantilla` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/plantillas-extraccion-pdf` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/plantillas-extraccion-pdf/extraer` | B | 404 | 404 | AISLADO |  |
| `POST /monitoreo/sonometria/extraer-pdf` | B | 200 | 200 | AISLADO |  |
| `POST /monitoreo/vibracion-plantilla/extraer-pdf` | B | 200 | 400 | FUGA_LECTURA | B responde 200 y algo inexistente 400 |
| `POST /notificaciones-organizacion/integracion/emo` | B | 401 | 401 | AISLADO |  |
| `POST /notificaciones-organizacion/integracion/rebote` | B | 401 | 401 | AISLADO |  |
| `POST /organizaciones/:id/reactivar` | B | 403 | 403 | AISLADO |  |
| `POST /organizaciones/:id/suspender` | B | 403 | 403 | AISLADO |  |
| `POST /personal` | B | 500 | 404 | AISLADO | estados distintos sin datos de B (B 500, control 404) |
| `POST /personal/import` | B | 200 | 200 | AISLADO |  |
| `POST /personal/sap/importar-excel` | B | 200 | 200 | AISLADO |  |
| `POST /personal/simple` | B | 404 | 404 | AISLADO |  |
| `POST /personal/simple/:id/asignar` | B | 404 | 404 | AISLADO |  |
| `POST /personal/simple/:id/asignar` | ruta-A | 404 | 404 | AISLADO |  |
| `POST /plantillas-entregables/:codigo/vista-previa` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `POST /plantillas-entregables/:codigo/vista-previa` | ruta-A | 404 | 404 | AISLADO |  |
| `POST /programas` | B | 403 | 403 | AISLADO |  |
| `POST /programas/demo` | B | 403 | 403 | AISLADO |  |
| `POST /proyectos` | B | 201 | 201 | AISLADO |  |
| `POST /proyectos/:id/basico/preview` | B | 404 | 404 | AISLADO |  |
| `POST /proyectos/:id/basico/preview` | ruta-A | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …,"anterior":"a22a0000-0000-4000-a000-00000000000a","nuevo":"HT22B-sedes_mineras-nombre"},{"campo":"cliente","anterior":"… |
| `POST /proyectos/:id/cerrar` | B | 404 | 404 | AISLADO |  |
| `POST /proyectos/:id/personal` | B | 404 | 404 | AISLADO |  |
| `POST /proyectos/:id/personal` | ruta-A | 409 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-personal-nombres HT22B-personal-apellidos ya está asig… |
| `POST /proyectos/:id/puntaje-lider` | B | 404 | 404 | AISLADO |  |
| `POST /proyectos/:proyectoId/equipos` | B | 404 | 404 | AISLADO |  |
| `POST /proyectos/:proyectoId/equipos` | ruta-A | 409 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …gnación. Revisa los siguientes errores:","errores":["Equipo HT22B-equipos-numero_serie: Calibración vencida.","Equipo HT… |
| `POST /proyectos/:proyectoId/headcounts/import` | B | 404 | 404 | AISLADO |  |
| `POST /proyectos/:proyectoId/headcounts/sincronizar-personal` | B | 404 | 404 | AISLADO |  |
| `POST /proyectos/programa/:codigo` | B | 404 | 404 | AISLADO |  |
| `POST /proyectos/programa/:codigo` | ruta-A | 500 | 404 | AISLADO | estados distintos sin datos de B (B 500, control 404) |
| `POST /push-tokens` | B | 201 | 201 | AISLADO |  |
| `POST /sedes-mineras` | B | 409 | 201 | AISLADO | estados distintos sin datos de B (B 409, control 201) |
| `POST /sedes-mineras/:id/config-mensual` | B | 404 | 404 | AISLADO |  |
| `POST /sedes-mineras/:id/importar-excel` | B | 404 | 404 | AISLADO |  |
| `POST /sedes-mineras/sembrar-catalogo` | B | 201 | 201 | AISLADO |  |
| `POST /uploads/portada-espacio` | B | 201 | 201 | AISLADO |  |
| `POST /uploads/sustento` | B | 201 | 201 | AISLADO |  |
| `POST /usuarios` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `POST /usuarios/invitaciones` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `POST /usuarios/invitaciones/:id/reenviar` | B | 404 | 404 | AISLADO |  |
| `POST /usuarios/invitaciones/:id/reenviar` | ruta-A | 404 | 404 | AISLADO |  |
| `POST /usuarios/monitoristas` | B | 400 | 400 | AISLADO |  |
| `POST /usuarios/monitoristas/:id/firma` | B | 404 | 404 | AISLADO |  |
| `POST /usuarios/personal-maestro/importar` | B | 201 | 201 | AISLADO |  |
| `POST /verificar-documento/:token` | B | 404 | 404 | AISLADO |  |
| `PUT /almacenamiento/cuotas` | B | 403 | 403 | AISLADO |  |
| `PUT /configuracion-espacio/:codigo/agentes` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `PUT /configuracion-espacio/:codigo/identidad` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `PUT /configuracion-espacio/:codigo/modulos` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `PUT /configuracion-espacio/:codigo/politica-modulos` | B | 403 | 403 | AISLADO |  |
| `PUT /configuracion-espacio/:codigo/retencion/politicas/:tipo` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `PUT /configuracion-espacio/:codigo/roles-modulos` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `PUT /configuracion-espacio/:codigo/roles-tenant/:id/usuarios/:usuarioId` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `PUT /lmp/agentes/:id` | B | 404 | 404 | AISLADO |  |
| `PUT /lmp/agentes/:id` | ruta-A | 400 | 400 | AISLADO |  |
| `PUT /monitoreo/analisis-datos/alarmas/justificaciones` | B | 400 | 400 | AISLADO |  |
| `PUT /monitoreo/analisis-datos/detectores-inventario/:id/desactivar-duplicado` | B | 404 | 404 | AISLADO |  |
| `PUT /monitoreo/analisis-datos/detectores/:id` | B | 404 | 404 | AISLADO |  |
| `PUT /monitoreo/analisis-datos/detectores/:id` | ruta-A | 400 | 400 | AISLADO |  |
| `PUT /monitoreo/analisis-datos/justificaciones` | B | 200 | 200 | AISLADO |  |
| `PUT /monitoreo/analisis-datos/seguridad` | B | 400 | 400 | AISLADO |  |
| `PUT /monitoreo/analisis-datos/umbrales/:gas` | B | 200 | 200 | AISLADO |  |
| `PUT /monitoreo/base-datos/columnas/:agenteId` | B | 404 | 404 | AISLADO |  |
| `PUT /notificaciones-organizacion/:codigo/configuracion/:evento` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `PUT /notificaciones-organizacion/:codigo/configuracion/:evento` | ruta-A | 400 | 400 | AISLADO |  |
| `PUT /notificaciones-organizacion/mis-preferencias/:evento` | B | 200 | 200 | AISLADO |  |
| `PUT /personal/sap/:codSap` | B | 404 | 404 | AISLADO |  |
| `PUT /personal/usuarios-panel/:usuarioId/proyecto` | B | 404 | 404 | AISLADO |  |
| `PUT /personal/usuarios-panel/:usuarioId/proyecto` | ruta-A | 404 | 404 | AISLADO |  |
| `PUT /plantillas-entregables/:codigo` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `PUT /plantillas-entregables/:codigo` | ruta-A | 404 | 404 | AISLADO |  |
| `PATCH /catalogos/opciones/:id` | B | 404 | 404 | AISLADO |  |
| `PATCH /clientes/:id` | B | 404 | 404 | AISLADO |  |
| `PATCH /configuracion-espacio/:codigo` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `PATCH /configuracion-espacio/:codigo/modulos/:clave` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `PATCH /configuracion-espacio/:codigo/notificaciones/:id/leida` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `PATCH /configuracion-espacio/:codigo/roles-tenant/:id` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `PATCH /cronograma/proyectos/:proyectoId/bloques` | B | 404 | 404 | AISLADO |  |
| `PATCH /equipo-trabajo/:id/hibrido` | B | 404 | 404 | AISLADO |  |
| `PATCH /equipos/:id/estado` | B | 404 | 404 | AISLADO |  |
| `PATCH /equipos/alertas/calibracion/:id/leer` | B | 204 | 204 | FUGA_ESCRITURA | cambió B en: alertas_vencimiento |
| `PATCH /informes/aprobar` | B | 200 | 404 | FUGA_ESCRITURA | cambió B en: informes, informe_versiones |
| `PATCH /informes/proyecto/:proyectoId/programados` | B | 404 | 404 | AISLADO |  |
| `PATCH /lmp/normas/:id` | B | 403 | 403 | AISLADO |  |
| `PATCH /monitoreo/base-datos/:id` | B | 404 | 404 | AISLADO |  |
| `PATCH /monitoreo/fichas/:fichaId/archivos-equipo/:archivoId` | B | 404 | 404 | AISLADO |  |
| `PATCH /monitoreo/fichas/:id/anular` | B | 404 | 404 | AISLADO |  |
| `PATCH /monitoreo/fichas/:id/aprobar` | B | 404 | 404 | AISLADO |  |
| `PATCH /monitoreo/fichas/:id/aprobar-informe` | B | 404 | 404 | AISLADO |  |
| `PATCH /monitoreo/fichas/:id/campos-generales` | B | 404 | 404 | AISLADO |  |
| `PATCH /monitoreo/fichas/:id/campos-generales` | ruta-A | 400 | 400 | AISLADO |  |
| `PATCH /monitoreo/fichas/:id/enviar-revision` | B | 404 | 404 | AISLADO |  |
| `PATCH /monitoreo/fichas/:id/firma-final` | B | 404 | 404 | AISLADO |  |
| `PATCH /monitoreo/fichas/:id/firmar-admin-contrato` | B | 404 | 404 | AISLADO |  |
| `PATCH /monitoreo/fichas/:id/fotos/:fotoId` | B | 404 | 404 | AISLADO |  |
| `PATCH /monitoreo/fichas/:id/marcar-origen-offline` | B | 404 | 404 | AISLADO |  |
| `PATCH /monitoreo/fichas/:id/observar` | B | 404 | 404 | AISLADO |  |
| `PATCH /monitoreo/fichas/:id/quitar-aprobado-informe` | B | 404 | 404 | AISLADO |  |
| `PATCH /monitoreo/fichas/:id/quitar-firma-admin-contrato` | B | 404 | 404 | AISLADO |  |
| `PATCH /monitoreo/fichas/:id/quitar-firma-final` | B | 404 | 404 | AISLADO |  |
| `PATCH /monitoreo/plantillas-extraccion-pdf/:id` | B | 404 | 404 | AISLADO |  |
| `PATCH /monitoreo/plantillas-extraccion-pdf/:id` | ruta-A | 404 | 404 | AISLADO |  |
| `PATCH /organizaciones/:id/plan` | B | 403 | 403 | AISLADO |  |
| `PATCH /programas/:codigo` | B | 404 | 404 | AISLADO |  |
| `PATCH /programas/:codigo` | ruta-A | 422 | 422 | AISLADO |  |
| `PATCH /proyectos/:id/basico` | B | 404 | 404 | AISLADO |  |
| `PATCH /proyectos/:id/basico` | ruta-A | 500 | 404 | AISLADO | estados distintos sin datos de B (B 500, control 404) |
| `PATCH /proyectos/:id/estado` | B | 404 | 404 | AISLADO |  |
| `PATCH /proyectos/:id/headcount` | B | 404 | 404 | AISLADO |  |
| `PATCH /proyectos/:id/personal/encargado` | B | 404 | 404 | AISLADO |  |
| `PATCH /proyectos/:id/personal/encargado` | ruta-A | 400 | 400 | AISLADO |  |
| `PATCH /proyectos/:id/sede` | B | 404 | 404 | AISLADO |  |
| `PATCH /proyectos/:id/sede` | ruta-A | 500 | 404 | AISLADO | estados distintos sin datos de B (B 500, control 404) |
| `PATCH /proyectos/:proyectoId/equipos/:asignacionId/devolver` | B | 404 | 404 | AISLADO |  |
| `PATCH /sedes-mineras/:id` | B | 404 | 404 | AISLADO |  |
| `PATCH /usuarios/:id` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `PATCH /usuarios/:id` | ruta-A | 200 | 200 | AISLADO |  |
| `PATCH /usuarios/:id/contrasena` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `PATCH /usuarios/:id/rol` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `PATCH /usuarios/monitoristas/:id` | B | 404 | 404 | AISLADO |  |
| `PATCH /usuarios/monitoristas/:id` | ruta-A | 400 | 400 | AISLADO |  |
| `DELETE /auth/me/firma` | B | 200 | 200 | AISLADO |  |
| `DELETE /catalogos/opciones/:id` | B | 404 | 404 | AISLADO |  |
| `DELETE /clientes/:id` | B | 404 | 404 | AISLADO |  |
| `DELETE /cronograma/proyectos/:proyectoId/dias-campo/:diaId` | B | 404 | 404 | AISLADO |  |
| `DELETE /cronograma/proyectos/:proyectoId/dias-descanso/:diaId` | B | 404 | 404 | AISLADO |  |
| `DELETE /cronograma/proyectos/:proyectoId/dias-gabinete/:diaId` | B | 404 | 404 | AISLADO |  |
| `DELETE /cronograma/proyectos/:proyectoId/dias-induccion/:diaId` | B | 404 | 404 | AISLADO |  |
| `DELETE /cronograma/proyectos/:proyectoId/dias-traslado/:diaId` | B | 404 | 404 | AISLADO |  |
| `DELETE /equipos/:id` | B | 404 | 404 | AISLADO |  |
| `DELETE /monitoreo/analisis-datos/importaciones` | B | 200 | 200 | AISLADO |  |
| `DELETE /monitoreo/analisis-datos/importaciones/:id` | B | 404 | 404 | AISLADO |  |
| `DELETE /monitoreo/base-datos/columnas/:agenteId` | B | 404 | 404 | AISLADO |  |
| `DELETE /monitoreo/fichas/:id` | B | 404 | 404 | AISLADO |  |
| `DELETE /monitoreo/fichas/:id/firmas/:rol` | B | 404 | 404 | AISLADO |  |
| `DELETE /monitoreo/fichas/:id/fotos/:fotoId` | B | 404 | 404 | AISLADO |  |
| `DELETE /personal/:id/jornadas/:proyectoId` | B | 404 | 404 | AISLADO |  |
| `DELETE /personal/sap/:codSap` | B | 404 | 200 | AISLADO | estados distintos sin datos de B (B 404, control 200) |
| `DELETE /personal/simple/:id` | B | 404 | 404 | AISLADO |  |
| `DELETE /personal/simple/:id/asignar/:proyectoId` | B | 404 | 404 | AISLADO |  |
| `DELETE /programas/:codigo` | B | 404 | 404 | AISLADO |  |
| `DELETE /proyectos/:id` | B | 404 | 404 | AISLADO |  |
| `DELETE /proyectos/:proyectoId/headcounts/:headcountId` | B | 404 | 404 | AISLADO |  |
| `DELETE /push-tokens` | B | 200 | 200 | AISLADO |  |
| `DELETE /sedes-mineras/:id` | B | 404 | 404 | AISLADO |  |
| `DELETE /usuarios/:id` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `DELETE /usuarios/invitaciones/:id` | B | 404 | 404 | AISLADO |  |
| `DELETE /usuarios/invitaciones/:id` | ruta-A | 404 | 404 | AISLADO |  |
| `DELETE /usuarios/monitoristas/:id` | B | 404 | 404 | AISLADO |  |
| `DELETE /usuarios/monitoristas/:id/firma` | B | 404 | 404 | AISLADO |  |

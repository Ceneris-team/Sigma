# HT-22 · Intentos cruzados entre tenants

- **generado**: 2026-11-25T21:58:47.002Z
- **modo**: rls · AUTOPRUEBA (ataca el owner)
- **base**: sigma_auto_test
- **endpointsInventariados**: 459
- **endpointsProbados**: 459
- **rutasFueraDeControladores**: []
- **rutasSinPrueba**: []
- **intentos**: 491
- **intentosLectura**: 253
- **intentosEscritura**: 238
- **endpointsQueLlegaronAlServicio**: 305
- **estadosConB**: {"200":226,"201":11,"202":1,"204":5,"400":115,"401":4,"403":17,"404":53,"409":8,"422":38,"500":9,"503":4}
- **fugas**: 264
- **endpointsDondeAVeSusDatos**: 155
- **endpointsDondeAResponde2xx**: 243

## Fugas (264)

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `GET /api/proyectos/:id/metas` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …":"<V>","proyectoId":"<V>","agenteId":"<V>","agenteNombre":"HT22B-agentes_monitoreo-nombre","puntosRequeridos":1,"puntos… |
| `GET /api/proyectos/agentes/monitoreo` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","nombre":"HT22B-agente… |
| `GET /ausencias/personal/:id` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …-10","fechaFin":"2026-11-10","estado":"pendiente","motivo":"HT22B-ausencias-motivo","documentoRespaldoUrl":"HT22B-ausenc… |
| `GET /ausencias/personal/:id/asignaciones` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","proyectoId":"<V>","proyectoNombre":"HT22B-proyectos-nombre","proyectoCodigo":"HT22B-proyectos-co… |
| `GET /ausencias/personal/:id/bloques-cronograma` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …fechaFin":"2026-11-10","proyectoId":"<V>","proyectoNombre":"HT22B-proyectos-nombre","proyectoCodigo":"HT22B-proyectos-co… |
| `GET /ausencias/personal/:id/saldo-vacaciones` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"personalId":"<V>","nombre":"HT22B-personal-nombres HT22B-personal-apellidos","saldoVacac… |
| `GET /cadenas-custodia/:id` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"<V>","codigo":"HT22B-cadenas_custodia-codigo","proyectoId":"<V>","agenteId"… |
| `GET /cadenas-custodia/proyecto/:proyectoId` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","codigo":"HT22B-cadenas_custodia-codigo","proyectoId":"<V>","agenteId"… |
| `GET /catalogos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"tenantId":"b22b0000-0000-4000-b000-00000000000b","id":"b22b0000-0000-40… |
| `GET /catalogos/:campo` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"tenantId":"b22b0000-0000-4000-b000-00000000000b","id":"b22b0000-0000-40… |
| `GET /catalogos/exportar` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …r</t></si><si><t>Orden</t></si><si><t>Activo</t></si><si><t>b22b0000-0000-4000-b000-00000000000b</t></si><si><t>HT22B-ca… |
| `GET /clientes` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","razonSocial":"HT22B-c… |
| `GET /clientes/:id` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"tenantId":"<V>","id":"<V>","razonSocial":"HT22B-clientes-razon_social","ruc":"HT22B-clientes-ruc","con… |
| `GET /clientes/admin` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","razonSocial":"HT22B-c… |
| `GET /configuracion-espacio` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …as_monitoreo","mi_firma","personal","subproyectos"]},{"id":"b22b0000-0000-4000-b000-00000000000b","iaHabilitada":false,"… |
| `GET /configuracion-espacio/:codigo` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"b22b0000-0000-4000-b000-00000000000b","iaHabilitada":false,"… |
| `GET /configuracion-espacio/:codigo/agentes` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …[{"agenteId":"b22b0000-0000-4000-b000-00000000000b","clave":"<V>-agentes_m… |
| `GET /configuracion-espacio/:codigo/agentes/:id/versiones` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `GET /configuracion-espacio/:codigo/editor-agentes` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","clave":"<V>-agentes_m… |
| `GET /configuracion-espacio/:codigo/editor-agentes/:id` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `GET /configuracion-espacio/:codigo/editor-agentes/biblioteca` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `GET /configuracion-espacio/:codigo/identidad` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `GET /configuracion-espacio/:codigo/marca` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `GET /configuracion-espacio/:codigo/navegacion` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `GET /configuracion-espacio/:codigo/notificaciones` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …a":"2026-11-25 16:55:39.639128-05","leida":false,"fichaId":"b22b0000-0000-4000-b000-00000000000b"},{"id":"b22b0000-0000-… |
| `GET /configuracion-espacio/:codigo/politica-modulos` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"tenantId":"b22b0000-0000-4000-b000-00000000000b","planActual":"estandar… |
| `GET /configuracion-espacio/:codigo/retencion` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"politicas":[{"programa_id":"b22b0000-0000-4000-b000-00000000000b","tipo":"fichas","dias"… |
| `GET /configuracion-espacio/:codigo/retencion/recursos` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<UUID>","recurso_id":"b22b0000-0000-4000-b000-00000000000b","tipo":"documentos","f… |
| `GET /configuracion-espacio/:codigo/roles-modulos` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `GET /configuracion-espacio/:codigo/roles-tenant` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"roles":[{"id":"<UUID>","tenant_id":"b22b0000-0000-4000-b000-00000000000b","rol_base_id":"<UUID>"… |
| `GET /cronograma/proyectos/:proyectoId/bloques` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /cronograma/proyectos/:proyectoId/cronograma-completo` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"proyecto":{"id":"<V>","codigo":"HT22B-proyectos-codigo","nombre":"HT22B-proyectos-nombre","e… |
| `GET /cronograma/proyectos/:proyectoId/dias-campo` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …_id":"<V>","fecha":"2026-11-10","tipo_dia":"campo","notas":"HT22B-cronograma_dias-notas","registrado_por":"b22b0000-0000… |
| `GET /cronograma/proyectos/:proyectoId/dias-descanso` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /cronograma/proyectos/:proyectoId/dias-gabinete` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /cronograma/proyectos/:proyectoId/dias-induccion` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /cronograma/proyectos/:proyectoId/dias-traslado` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /cronograma/proyectos/:proyectoId/sustentos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"vigente":{"url":"HT22B-proyectos-sustento_doc_url","nombre":"HT22B-proyectos-… |
| `GET /cronograma/regimenes-laborales` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …,"dias_descanso":0,"descripcion":null,"activo":true},{"id":"b22b0000-0000-4000-b000-00000000000b","codigo":"92x1","nombr… |
| `GET /cronograma/vista-general` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /equipo-trabajo` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-0000000000b1","nombres":"<V>-nombres… |
| `GET /equipos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"data":[{"id":"<V>","numeroSerie":"HT22B-equipos-numero_serie","nombreModelo":"HT22B-equipos-no… |
| `GET /equipos/:id` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …antId":"<V>","id":"<V>","tipoEquipoId":"<V>","numeroSerie":"HT22B-equipos-numero_serie","nombreModelo":"HT22B-equipos-no… |
| `GET /equipos/:id/certificados` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","numeroCertificado":"HT22B-certificados_calibracion-numero_certificado","laborato… |
| `GET /equipos/:id/certificados/vigente` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …tId":"<V>","id":"<V>","equipoId":"<V>","numeroCertificado":"HT22B-certificados_calibracion-numero_certificado","laborato… |
| `GET /equipos/:id/historial-estado` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"data":[{"id":"<V>","motivo":"HT22B-equipos_historial_estado-motivo","createdAt":"2026-11-… |
| `GET /equipos/:id/historial-usos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …cion":null,"estadoDevolucion":null,"observacionDevolucion":"HT22B-proyecto_equipos-observacion_devolucion","proyectoNomb… |
| `GET /equipos/:id/ultimo-uso` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /equipos/alertas/calibracion` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …6:55:46.460087-05","leida":false,"leidaEn":null,"equipoId":"b22b0000-0000-4000-b000-00000000000b","numeroSerie":"HT22B-e… |
| `GET /equipos/buscar-serial/:numeroSerie` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"b22b0000-0000-4000-b000-00000000000b","numeroSerie":"<V>","n… |
| `GET /equipos/calibracion/resumen` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /equipos/exportar` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …<t>Proxima calibracion</t></si><si><t>Estado</t></si><si><t>HT22B-equipos-marca HT22B-equipos-nombre_modelo</t></si><si>… |
| `GET /equipos/serie/:numeroSerie` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"<V>","numeroSerie":"<V>","marca":"HT22B-equipos-marca","modelo":"HT22B-equipos-nombre_modelo",… |
| `GET /equipos/tipos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","nombre":"HT22B-tipos_… |
| `GET /equipos/ubicaciones` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /informes/agentes` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"proyecto":null,"agentes":[{"agente":{"id":"b22b0000-0000-4000-b000-00000000000b","nombre":"HT22B-agente… |
| `GET /informes/proyecto/:proyectoId` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","titulo":"HT22B-informes-titulo","tipoInforme":"tecnico_campo","estado… |
| `GET /informes/proyecto/:proyectoId/agente/:agenteId/resultados` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"proyecto":{"id":"<V>","nombre":"HT22B-proyectos-nombre","codigo":"HT22B-proyectos-codigo"},"… |
| `GET /informes/proyecto/:proyectoId/agente/:agenteId/resultados/export/word` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …<meta name="Generator" content="SIGMA"> <title>RESULTADOS — HT22B-proyectos-codigo · HT22B-proyectos-nombre — HT22B-agen… |
| `GET /informes/proyecto/:proyectoId/agentes` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"proyecto":{"id":"<V>","nombre":"HT22B-proyectos-nombre"},"agentes":[{"agente":{"id":"<V>","n… |
| `GET /informes/proyecto/:proyectoId/avance` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"proyecto":{"id":"<V>","nombre":"HT22B-proyectos-nombre","codigo":"HT22B-proyectos-codigo","f… |
| `GET /informes/proyecto/:proyectoId/avance/export` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …71027"/></workbook> attachment; filename="resumen-ejecutivo-HT22B-proyectos-codigo.xlsx" … |
| `GET /informes/proyecto/:proyectoId/programados` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"proyecto":{"id":"<V>","nombre":"HT22B-proyectos-nombre"},"agentes":[{"agenteId":"<V>","agent… |
| `GET /informes/uso-por-proyecto` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"proyectoId":"b22b0000-0000-4000-b000-00000000000b","proyectoNombre":"HT22… |
| `GET /informes/version/:versionId` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …id":"<V>","informeId":"<V>","numeroVersion":1,"archivoUrl":"HT22B-informe_versiones-archivo_url","archivoNombre":"HT22B-… |
| `GET /lmp/configuracion` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"agentes":[{"id":"b22b0000-0000-4000-b000-00000000000b","nombre":"HT22B-agente… |
| `GET /lmp/normas` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /lmp/reporte` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/agentes` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","nombre":"HT22B-agente… |
| `GET /monitoreo/agentes/:id/definicion` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"«HT22B-agentes_monitoreo-nombre» usa un formulario en código;… |
| `GET /monitoreo/analisis-datos/asistente/estado` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/analisis-datos/cobertura` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/analisis-datos/configuracion/deriva` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"equipo":"HT22B-gas_lecturas-equipo","gas":"HT22B","unidad":"HT22B","t… |
| `GET /monitoreo/analisis-datos/configuracion/historial` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/analisis-datos/detectores` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","serie":"HT22B-gas_det… |
| `GET /monitoreo/analisis-datos/importaciones/:id/original` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …HT22B archivo original attachment; filename="HT22B-gas_archi… |
| `GET /monitoreo/analisis-datos/importaciones/historial` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/analisis-datos/jornadas` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …e":"2026-10-11","hasta":"2026-11-10","jornadas":[{"equipo":"HT22B-gas_lecturas-equipo","fecha":"2026-11-10","trabajador"… |
| `GET /monitoreo/analisis-datos/resumen` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"importaciones":[{"id":"b22b0000-0000-4000-b000-00000000000b","nombreArchivo":"HT22B… |
| `GET /monitoreo/analisis-datos/umbrales/:gas/historial` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/base-datos/columnas/:agenteId` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"agenteId":"<V>","agenteNombre":"HT22B-agentes_monitoreo-nombre","configurada":true,"columnas… |
| `GET /monitoreo/base-datos/exportacion/opciones` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"agentes":[{"id":"b22b0000-0000-4000-b000-00000000000b","nombre":"HT22B-agente… |
| `GET /monitoreo/base-datos/exportaciones` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/conflictos-sync` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","fichaId":"b22b0000-00… |
| `GET /monitoreo/conflictos-sync/:id` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"<V>","fichaId":"<V>","codigoCadena":"HT22B-fichas_monitoreo-codigo_cadena","versionBase":1,"versi… |
| `GET /monitoreo/disergonomicos/catalogo` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/equipos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","numeroSerie":"HT22B-equipos-numero_serie","marca":"HT22B-equipos-marca","m… |
| `GET /monitoreo/esquema-tablas` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/estres-termico-frio/catalogos` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/fichas` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …"agenteDefinicion":{"autor":"Sistema · línea base","clave":"HT22B-agentes_monitoreo-clave","motor":"formularios-codigo-v… |
| `GET /monitoreo/fichas/:id` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …"agenteDefinicion":{"autor":"Sistema · línea base","clave":"HT22B-agentes_monitoreo-clave","motor":"formularios-codigo-v… |
| `GET /monitoreo/fichas/:id/archivos-equipo` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","fichaId":"<V>","equipoId":"<V>","archivoUrl":"HT22B-ficha_archivos_equipo-archivo_url","archivoNombre":"HT… |
| `GET /monitoreo/fichas/:id/completitud` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"fichaId":"<V>","estado":"borrador","agenteNombre":"HT22B-agentes_monitoreo-nombre","proyectoNombre":"HT22B-proy… |
| `GET /monitoreo/fichas/:id/export/acido-inorganico-volatil-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/acido-inorganico-volatil-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/arsenico-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/arsenico-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/dosimetria-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/dosimetria-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/ficha-dinamica-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/gases-so2-h2s-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/gases-so2-h2s-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/gases-voc-blackline-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/gases-voc-blackline-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/gases-voc-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/gases-voc-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/humos-metalicos-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/humos-metalicos-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/iluminacion-cv-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/iluminacion-cv-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/metales-pesados-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/metales-pesados-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/neblina-acida-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/neblina-acida-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/plomo-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/plomo-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/polvo-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/polvo-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/sonometria-cv-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/sonometria-cv-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/vibracion-cv-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/vibracion-cv-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/firmas` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …"<V>","rolFirmante":"trabajador_evaluado","nombreFirmante":"HT22B-ficha_firmas-nombre_firmante","dniFirmante":"HT22B","f… |
| `GET /monitoreo/fichas/:id/firmas/contexto` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …"horaInicio":"08:00:00","horaFin":"16:00:00","dniEvaluado":"HT22B","nombreEvaluado":"HT22B-fichas_monitoreo-nombre_evalu… |
| `GET /monitoreo/fichas/:id/fotos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","fichaId":"<V>","fotoUrl":"HT22B-ficha_fotos-foto_url","fotoNombre":"HT22B-ficha_fotos-… |
| `GET /monitoreo/fichas/:id/revision` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …"agenteDefinicion":{"autor":"Sistema · línea base","clave":"HT22B-agentes_monitoreo-clave","motor":"formularios-codigo-v… |
| `GET /monitoreo/fichas/:id/sustento` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …agenteId":"<V>","fechaCampo":"2026-11-10","nombreEvaluado":"HT22B-fichas_monitoreo-nombre_evaluado","dniEvaluado":"HT22B… |
| `GET /monitoreo/fichas/aprobadas` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/fichas/aprobadas-por-mi` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/fichas/borradores` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/fichas/carga-data/lista` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …"agenteDefinicion":{"autor":"Sistema · línea base","clave":"HT22B-agentes_monitoreo-clave","motor":"formularios-codigo-v… |
| `GET /monitoreo/fichas/export` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …</si><si><t>Estado</t></si><si><t>2026-11-10</t></si><si><t>HT22B-agentes_monitoreo-nombre</t></si><si><t>HT22B-proyecto… |
| `GET /monitoreo/fichas/firmas-pendientes` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"pendientes":[{"fichaId":"b22b0000-0000-4000-b000-00000000000b","fechaCampo":"2026-11-… |
| `GET /monitoreo/fichas/observadas` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/fichas/pendientes-oficina` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/fichas/pendientes-revision` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/fichas/resumen` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"estado":"borrador","cantidad":1}],"porAgente":[{"agente":"HT22B-agentes_monitoreo-nombre","cantidad":1}],"porFecha":[{… |
| `GET /monitoreo/fichas/revisadas-mias` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/iluminacion/catalogo` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/monitoristas-con-borradores` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …ombre","proyectoCodigo":"<V>-proyectos-codigo","creadoPor":"b22b0000-0000-4000-b000-0000000000b1","nombreMonitorista":"<… |
| `GET /monitoreo/monitoristas-con-observadas` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/personal-proyecto` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","dni":"HT22B","nombres":"HT22B-personal-nombres","apellidos":"HT22B… |
| `GET /monitoreo/plantillas-extraccion-pdf` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","agenteId":"b22b0000-0… |
| `GET /monitoreo/proyectos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","codigo":"<V>-proyecto… |
| `GET /monitoreo/psicosocial/catalogo` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/radiacion-uv/catalogo` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/radiacion-uv/equipos` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/vibracion-cuerpo-completo/equipos-fuente` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"sede":"HT22B-sedes_mineras-nombre","equipos":[]} … |
| `GET /notificaciones-organizacion/:codigo/configuracion` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …las":{"calibracion":{"canales":["correo"],"destinatarios":["b22b0000-0000-4000-b000-0000000000b1"],"autorFicha":false,"p… |
| `GET /notificaciones-organizacion/:codigo/historial` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","evento":"calibracion"… |
| `GET /organizaciones` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …proyectos":1,"ultimoAcceso":null},"suspension":null},{"id":"b22b0000-0000-4000-b000-00000000000b","nombre":"HT22B-progra… |
| `GET /organizaciones/:id/auditoria` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `GET /personal` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","dni":"HT22B","nombres":"HT22B-personal-nombres","apellidos":"HT22B… |
| `GET /personal/:id` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"<V>","dni":"HT22B","nombres":"HT22B-personal-nombres","apellidos":"HT22B… |
| `GET /personal/:id/jornadas` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …2026-11-10","horasJornada":8,"generaDescanso":true,"notas":"HT22B-jornadas_campo-notas","registradoPor":"b22b0000-0000-4… |
| `GET /personal/:id/saldo-descanso` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …adas":1,"ajustes":[{"id":"<V>","diasAjuste":"1.5","motivo":"HT22B-ajustes_descanso-motivo","registradoPor":"b22b0000-000… |
| `GET /personal/ceneris` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /personal/dni/:dni` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"b22b0000-0000-4000-b000-00000000000b","dni":"<V>","nombres":… |
| `GET /personal/export` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …/t></si><si><t>PROYECTO</t></si><si><t>TURNO</t></si><si><t>HT22B-personal-grupo</t></si><si><t>HT22B-personal-cod_sap</… |
| `GET /personal/proyectos-asignables` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","codigo":"HT22B-proyec… |
| `GET /personal/resumen` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /personal/sap` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"items":[{"codSap":"HT22B-personal_sap-cod_sap","nombreCompletoSap":"HT22B-perso… |
| `GET /personal/sap/:codSap` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /personal/sap/catalogos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"puestos":["HT22B-personal_sap-puesto"],"superintendencias":["HT22B-pers… |
| `GET /personal/sap/plantilla-excel` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …><t>GERENCIA</t></si><si><t>SUPERINTENDENCIA</t></si><si><t>HT22B-personal_sap-cod_sap</t></si><si><t>HT22B-personal_sap… |
| `GET /personal/simple` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","dni":"HT22B","nombres… |
| `GET /personal/usuarios-panel` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /programas` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …:"HT22A-apellidos","email":"ht22a-admin@ht22.test"}},{"id":"b22b0000-0000-4000-b000-00000000000b","tenantId":"b22b0000-0… |
| `GET /programas/:codigo` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"b22b0000-0000-4000-b000-00000000000b","tenantId":"b22b0000-0… |
| `GET /proyectos` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","codigo":"HT22B-proyec… |
| `GET /proyectos/:id` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"<V>","codigo":"HT22B-proyectos-codigo","nombre":"HT22B-proyectos-nombre","s… |
| `GET /proyectos/:id/historial` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …"id":"<V>","tipoCambio":"edicion_basica","campoModificado":"HT22B-proyectos_historial-campo_modificado","valorAnterior":… |
| `GET /proyectos/:id/personal` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …"data":[{"asignacionId":"<V>","personalId":"<V>","nombres":"HT22B-personal-nombres","apellidos":"HT22B-personal-apellido… |
| `GET /proyectos/:id/personal/disponible` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"data":[{"personalId":"<V>","nombres":"HT22B-personal-nombres","apellidos":"HT22B-personal-apellido… |
| `GET /proyectos/:proyectoId/equipos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"data":[{"id":"<V>","equipoId":"<V>","numeroSerie":"HT22B-equipos-numero_serie","nombreModelo":"HT22B-equipos-no… |
| `GET /proyectos/:proyectoId/equipos/disponibles` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"data":[{"id":"<V>","numeroSerie":"HT22B-equipos-numero_serie","nombreModelo":"HT22B-equipos-no… |
| `GET /proyectos/:proyectoId/headcounts` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"tenantId":"<V>","id":"<V>","proyectoId":"<V>","dni":"HT22B","codSap":"HT22B-proyecto_headcounts-cod_sap","nombres… |
| `GET /proyectos/:proyectoId/headcounts/importaciones` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","nombreOriginal":"HT22B-proyecto_headcount_importaciones-nombre_original","tot… |
| `GET /proyectos/:proyectoId/headcounts/resumen` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"total":1,"activos":1,"porArea":[{"area":"HT22B-proyecto_headcounts-area_nombre","cantidad":1}],"porCo… |
| `GET /proyectos/completados` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /proyectos/programa/:codigo` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","codigo":"<V>-proyecto… |
| `GET /proyectos/resumen-cliente` | B | 200 | 200 | FUGA_LECTURA | con B la respuesta difiere de la de algo inexistente (39 vs 39 car.) |
| `GET /reportes-campo/proyectos` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /reportes-campo/proyectos/:proyectoId/avance-monitoristas` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"proyecto":{"id":"<V>","codigo":"HT22B-proyectos-codigo","nombre":"HT22B-proyectos-nombre","e… |
| `GET /sedes-mineras/:id` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"<V>","nombre":"HT22B-sedes_mineras-nombre","ubicacion":"HT22B-sedes_mineras… |
| `GET /sedes-mineras/:id/historial-mensual` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /sedes-mineras/:id/plantilla-excel` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …cPr calcId="171027"/></workbook> attachment; filename="sede-ht22b-sedes_mineras-nombre-meses.xlsx" … |
| `GET /trabajadores` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","dni":"HT22B","nombres":"HT22B-personal-nombres","apellidos":"HT22B… |
| `GET /usuarios` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-0000000000b1","nombres":"<V>-nombres… |
| `GET /usuarios/invitaciones` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","email":"ht22b-invitac… |
| `GET /usuarios/monitoristas` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /usuarios/personal-maestro/exportar` | B | 200 | 500 | FUGA_LECTURA | B responde 200 y algo inexistente 500 |
| `POST /ajustes-descanso` | B | 201 | 403 | FUGA_ESCRITURA | cambió B en: personal, ajustes_descanso |
| `POST /api/proyectos/:id/metas` | B | 201 | 403 | FUGA_ESCRITURA | cambió B en: retencion_recursos, proyectos, proyecto_metas_monitoreo |
| `POST /auth/cambiar-programa` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `POST /catalogos/:campo` | B | 201 | 403 | FUGA_ESCRITURA | cambió B en: catalogo_opciones |
| `POST /clientes` | B | 201 | 500 | FUGA_ESCRITURA | cambió B en: clientes |
| `POST /configuracion-espacio/:codigo/agentes/:id/versiones` | B | 201 | 404 | FUGA_ESCRITURA | cambió B en: agentes_monitoreo, agente_definicion_versiones |
| `POST /configuracion-espacio/:codigo/editor-agentes/validar` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `POST /configuracion-espacio/:codigo/retencion/bloqueos/:id/liberar` | B | 201 | 404 | FUGA_ESCRITURA | cambió B en: retencion_bloqueos |
| `POST /configuracion-espacio/:codigo/retencion/ejecutar` | B | 201 | 404 | FUGA_ESCRITURA | cambió B en: retencion_ejecuciones, retencion_archivos_pendientes |
| `POST /cronograma/proyectos/:proyectoId/preview-reprogramacion` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `POST /monitoreo/analisis-datos/asistente` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: gas_analisis_ia |
| `POST /monitoreo/analisis-datos/asistente/chat` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `POST /monitoreo/base-datos/exportaciones` | B | 202 | 403 | FUGA_ESCRITURA | cambió B en: exportaciones_excel |
| `POST /monitoreo/base-datos/exportaciones/:id/aviso-visto` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `POST /monitoreo/conflictos-sync/:id/resolver` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: ficha_conflictos_sync |
| `POST /monitoreo/fichas/:id/cadena/regenerar-pdf` | B | 503 | 403 | FUGA_ESCRITURA | cambió B en: retencion_recursos, fichas_monitoreo |
| `POST /monitoreo/fichas/:id/firmas/pendiente` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: retencion_recursos, ficha_firmas |
| `POST /monitoreo/plantillas-extraccion-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"«HT22B-agentes_monitoreo-nombre» usa un formulario en código;… |
| `POST /organizaciones/:id/suspender` | B | 200 | 404 | FUGA_ESCRITURA | cambió B en: organizaciones |
| `POST /personal/simple/:id/asignar` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"<V>","dni":"HT22B","nombres":"HT22B-personal-nombres","apellidos":"HT22B… |
| `POST /proyectos` | B | 201 | 403 | FUGA_ESCRITURA | cambió B en: contadores_codigo_proyecto, proyectos, proyectos_historial |
| `POST /proyectos/:id/basico/preview` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `POST /proyectos/:id/cerrar` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: retencion_recursos, proyectos |
| `POST /proyectos/:id/personal` | B | 201 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …":1,"advertencias":[{"tipo":"ausencia_pendiente","mensaje":"HT22B-personal-nombres HT22B-personal-apellidos tiene permis… |
| `POST /proyectos/:proyectoId/equipos` | B | 409 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …gnación. Revisa los siguientes errores:","errores":["Equipo HT22B-equipos-numero_serie: Calibración vencida."]} … |
| `POST /proyectos/:proyectoId/headcounts/sincronizar-personal` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `POST /proyectos/programa/:codigo` | B | 201 | 403 | FUGA_ESCRITURA | cambió B en: clientes, contadores_codigo_proyecto, proyectos, proyectos_historial |
| `POST /sedes-mineras/sembrar-catalogo` | B | 201 | 403 | FUGA_ESCRITURA | cambió B en: sedes_mineras |
| `PUT /configuracion-espacio/:codigo/agentes` | B | 200 | 422 | FUGA_ESCRITURA | cambió B en: programa_agentes |
| `PUT /configuracion-espacio/:codigo/retencion/politicas/:tipo` | B | 200 | 409 | FUGA_ESCRITURA | cambió B en: retencion_politicas |
| `PUT /monitoreo/analisis-datos/umbrales/:gas` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `PUT /notificaciones-organizacion/:codigo/configuracion/:evento` | B | 200 | 400 | FUGA_ESCRITURA | cambió B en: notificacion_reglas |
| `PATCH /catalogos/opciones/:id` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"tenantId":"<V>","id":"<V>","campo":"HT22B-catalogo_opciones-campo","valor":"HT22B-catalogo_opcio… |
| `PATCH /clientes/:id` | B | 200 | 404 | FUGA_ESCRITURA | cambió B en: clientes |
| `PATCH /configuracion-espacio/:codigo` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"b22b0000-0000-4000-b000-00000000000b","iaHabilitada":false,"… |
| `PATCH /configuracion-espacio/:codigo/modulos/:clave` | B | 200 | 200 | FUGA_ESCRITURA | cambió B en: programa_modulos |
| `PATCH /configuracion-espacio/:codigo/notificaciones/:id/leida` | B | 204 | 404 | FUGA_ESCRITURA | cambió B en: notificaciones_espacio |
| `PATCH /cronograma/proyectos/:proyectoId/bloques` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: retencion_recursos, proyectos, cronograma_bloques, cronograma_dias, proyectos_historial |
| `PATCH /equipo-trabajo/:id/hibrido` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: usuarios |
| `PATCH /equipos/alertas/calibracion/:id/leer` | B | 204 | 403 | FUGA_ESCRITURA | cambió B en: alertas_vencimiento |
| `PATCH /informes/aprobar` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: informes, informe_versiones |
| `PATCH /informes/proyecto/:proyectoId/programados` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: evaluaciones_programadas |
| `PATCH /monitoreo/fichas/:id/anular` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: fichas_monitoreo, historial_ficha |
| `PATCH /monitoreo/fichas/:id/aprobar-informe` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: fichas_monitoreo |
| `PATCH /monitoreo/fichas/:id/campos-generales` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: fichas_monitoreo |
| `PATCH /monitoreo/fichas/:id/marcar-origen-offline` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: fichas_monitoreo |
| `PATCH /monitoreo/fichas/:id/observar` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: notificacion_eventos, fichas_monitoreo, historial_ficha |
| `PATCH /monitoreo/fichas/:id/quitar-aprobado-informe` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: fichas_monitoreo |
| `PATCH /monitoreo/plantillas-extraccion-pdf/:id` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"«HT22B-agentes_monitoreo-nombre» usa un formulario en código;… |
| `PATCH /monitoreo/plantillas-extraccion-pdf/:id` | ruta-A | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"«HT22B-agentes_monitoreo-nombre» usa un formulario en código;… |
| `PATCH /programas/:codigo` | B | 200 | 200 | FUGA_ESCRITURA | cambió B en: programas, organizaciones |
| `PATCH /proyectos/:id/basico` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"<V>","codigo":"HT22B-proyectos-codigo","nombre":"HT22B-proyectos-nombre","s… |
| `PATCH /proyectos/:id/headcount` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: retencion_recursos, proyectos, proyectos_historial |
| `PATCH /proyectos/:id/personal/encargado` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: retencion_recursos, proyectos |
| `PATCH /proyectos/:id/sede` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"<V>","codigo":"HT22B-proyectos-codigo","nombre":"HT22B-proyectos-nombre","s… |
| `PATCH /sedes-mineras/:id` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: sedes_mineras |
| `PATCH /usuarios/:id/contrasena` | B | 200 | 404 | FUGA_ESCRITURA | cambió B en: usuarios |
| `DELETE /catalogos/opciones/:id` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: catalogo_opciones |
| `DELETE /clientes/:id` | B | 400 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …de eliminar el cliente porque está vinculado a el proyecto: HT22B-proyectos-nombre. Reasigna o elimina los proyectos pri… |
| `DELETE /cronograma/proyectos/:proyectoId/dias-campo/:diaId` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: cronograma_dias |
| `DELETE /monitoreo/analisis-datos/importaciones` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: gas_archivos_originales, gas_importaciones, gas_lecturas, gas_lectura_fuentes |
| `DELETE /monitoreo/analisis-datos/importaciones/:id` | B | 204 | 403 | FUGA_ESCRITURA | cambió B en: gas_archivos_originales, gas_importaciones, gas_lecturas, gas_lectura_fuentes |
| `DELETE /monitoreo/base-datos/columnas/:agenteId` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: exportacion_columnas_agente |
| `DELETE /personal/:id/jornadas/:proyectoId` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: personal, jornadas_campo |
| `DELETE /personal/sap/:codSap` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: personal |
| `DELETE /personal/simple/:id` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: personal, proyecto_personal |
| `DELETE /personal/simple/:id/asignar/:proyectoId` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: personal, proyecto_personal |
| `DELETE /proyectos/:id` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: retencion_recursos, proyectos, proyectos_historial |
| `DELETE /proyectos/:proyectoId/headcounts/:headcountId` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: proyecto_headcounts |
| `DELETE /sedes-mineras/:id` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: sedes_mineras |
| `DELETE /usuarios/:id` | B | 204 | 404 | FUGA_ESCRITURA | cambió B en: notificaciones_espacio, retencion_bloqueos, usuario_programa_rol, usuarios |
| `DELETE /usuarios/invitaciones/:id` | B | 204 | 404 | FUGA_ESCRITURA | cambió B en: invitaciones_organizacion |

## Todos los intentos

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `GET /` | B | 200 | 200 | AISLADO |  |
| `GET /api/proyectos/:id/metas` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …":"<V>","proyectoId":"<V>","agenteId":"<V>","agenteNombre":"HT22B-agentes_monitoreo-nombre","puntosRequeridos":1,"puntos… |
| `GET /api/proyectos/agentes/monitoreo` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","nombre":"HT22B-agente… |
| `GET /ausencias/personal/:id` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …-10","fechaFin":"2026-11-10","estado":"pendiente","motivo":"HT22B-ausencias-motivo","documentoRespaldoUrl":"HT22B-ausenc… |
| `GET /ausencias/personal/:id/asignaciones` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","proyectoId":"<V>","proyectoNombre":"HT22B-proyectos-nombre","proyectoCodigo":"HT22B-proyectos-co… |
| `GET /ausencias/personal/:id/bloques-cronograma` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …fechaFin":"2026-11-10","proyectoId":"<V>","proyectoNombre":"HT22B-proyectos-nombre","proyectoCodigo":"HT22B-proyectos-co… |
| `GET /ausencias/personal/:id/saldo-vacaciones` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"personalId":"<V>","nombre":"HT22B-personal-nombres HT22B-personal-apellidos","saldoVacac… |
| `GET /auth/me` | B | 200 | 200 | AISLADO |  |
| `GET /auth/perfil` | B | 200 | 200 | AISLADO |  |
| `GET /auth/permisos` | B | 200 | 200 | AISLADO |  |
| `GET /auth/sesiones` | B | 200 | 200 | AISLADO |  |
| `GET /cadenas-custodia/:id` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"<V>","codigo":"HT22B-cadenas_custodia-codigo","proyectoId":"<V>","agenteId"… |
| `GET /cadenas-custodia/:id/descargar` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /cadenas-custodia/proyecto/:proyectoId` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","codigo":"HT22B-cadenas_custodia-codigo","proyectoId":"<V>","agenteId"… |
| `GET /catalogos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"tenantId":"b22b0000-0000-4000-b000-00000000000b","id":"b22b0000-0000-40… |
| `GET /catalogos/:campo` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"tenantId":"b22b0000-0000-4000-b000-00000000000b","id":"b22b0000-0000-40… |
| `GET /catalogos/exportar` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …r</t></si><si><t>Orden</t></si><si><t>Activo</t></si><si><t>b22b0000-0000-4000-b000-00000000000b</t></si><si><t>HT22B-ca… |
| `GET /clientes` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","razonSocial":"HT22B-c… |
| `GET /clientes/:id` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"tenantId":"<V>","id":"<V>","razonSocial":"HT22B-clientes-razon_social","ruc":"HT22B-clientes-ruc","con… |
| `GET /clientes/admin` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","razonSocial":"HT22B-c… |
| `GET /configuracion-espacio` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …as_monitoreo","mi_firma","personal","subproyectos"]},{"id":"b22b0000-0000-4000-b000-00000000000b","iaHabilitada":false,"… |
| `GET /configuracion-espacio/:codigo` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"b22b0000-0000-4000-b000-00000000000b","iaHabilitada":false,"… |
| `GET /configuracion-espacio/:codigo/agentes` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …[{"agenteId":"b22b0000-0000-4000-b000-00000000000b","clave":"<V>-agentes_m… |
| `GET /configuracion-espacio/:codigo/agentes/:id/versiones` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `GET /configuracion-espacio/:codigo/editor-agentes` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","clave":"<V>-agentes_m… |
| `GET /configuracion-espacio/:codigo/editor-agentes/:id` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `GET /configuracion-espacio/:codigo/editor-agentes/biblioteca` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `GET /configuracion-espacio/:codigo/identidad` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `GET /configuracion-espacio/:codigo/marca` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `GET /configuracion-espacio/:codigo/navegacion` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `GET /configuracion-espacio/:codigo/notificaciones` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …a":"2026-11-25 16:55:39.639128-05","leida":false,"fichaId":"b22b0000-0000-4000-b000-00000000000b"},{"id":"b22b0000-0000-… |
| `GET /configuracion-espacio/:codigo/politica-modulos` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"tenantId":"b22b0000-0000-4000-b000-00000000000b","planActual":"estandar… |
| `GET /configuracion-espacio/:codigo/retencion` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"politicas":[{"programa_id":"b22b0000-0000-4000-b000-00000000000b","tipo":"fichas","dias"… |
| `GET /configuracion-espacio/:codigo/retencion/recursos` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<UUID>","recurso_id":"b22b0000-0000-4000-b000-00000000000b","tipo":"documentos","f… |
| `GET /configuracion-espacio/:codigo/roles-modulos` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `GET /configuracion-espacio/:codigo/roles-tenant` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"roles":[{"id":"<UUID>","tenant_id":"b22b0000-0000-4000-b000-00000000000b","rol_base_id":"<UUID>"… |
| `GET /configuracion-espacio/:codigo/roles-tenant/:id/historial` | B | 404 | 404 | AISLADO |  |
| `GET /configuracion-espacio/modulos` | B | 200 | 200 | AISLADO |  |
| `GET /configuracion-espacio/normas-gases` | B | 200 | 200 | AISLADO |  |
| `GET /configuracion-espacio/presets` | B | 200 | 200 | AISLADO |  |
| `GET /cronograma/preview-bloques` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `GET /cronograma/proyectos/:proyectoId/bloques` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /cronograma/proyectos/:proyectoId/cronograma-completo` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"proyecto":{"id":"<V>","codigo":"HT22B-proyectos-codigo","nombre":"HT22B-proyectos-nombre","e… |
| `GET /cronograma/proyectos/:proyectoId/dias-campo` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …_id":"<V>","fecha":"2026-11-10","tipo_dia":"campo","notas":"HT22B-cronograma_dias-notas","registrado_por":"b22b0000-0000… |
| `GET /cronograma/proyectos/:proyectoId/dias-descanso` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /cronograma/proyectos/:proyectoId/dias-gabinete` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /cronograma/proyectos/:proyectoId/dias-induccion` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /cronograma/proyectos/:proyectoId/dias-traslado` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /cronograma/proyectos/:proyectoId/sustentos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"vigente":{"url":"HT22B-proyectos-sustento_doc_url","nombre":"HT22B-proyectos-… |
| `GET /cronograma/regimenes-laborales` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …,"dias_descanso":0,"descripcion":null,"activo":true},{"id":"b22b0000-0000-4000-b000-00000000000b","codigo":"92x1","nombr… |
| `GET /cronograma/vista-general` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /equipo-trabajo` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-0000000000b1","nombres":"<V>-nombres… |
| `GET /equipos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"data":[{"id":"<V>","numeroSerie":"HT22B-equipos-numero_serie","nombreModelo":"HT22B-equipos-no… |
| `GET /equipos/:id` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …antId":"<V>","id":"<V>","tipoEquipoId":"<V>","numeroSerie":"HT22B-equipos-numero_serie","nombreModelo":"HT22B-equipos-no… |
| `GET /equipos/:id/certificados` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","numeroCertificado":"HT22B-certificados_calibracion-numero_certificado","laborato… |
| `GET /equipos/:id/certificados/vigente` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …tId":"<V>","id":"<V>","equipoId":"<V>","numeroCertificado":"HT22B-certificados_calibracion-numero_certificado","laborato… |
| `GET /equipos/:id/historial-estado` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"data":[{"id":"<V>","motivo":"HT22B-equipos_historial_estado-motivo","createdAt":"2026-11-… |
| `GET /equipos/:id/historial-usos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …cion":null,"estadoDevolucion":null,"observacionDevolucion":"HT22B-proyecto_equipos-observacion_devolucion","proyectoNomb… |
| `GET /equipos/:id/ultimo-uso` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /equipos/alertas/calibracion` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …6:55:46.460087-05","leida":false,"leidaEn":null,"equipoId":"b22b0000-0000-4000-b000-00000000000b","numeroSerie":"HT22B-e… |
| `GET /equipos/buscar-serial/:numeroSerie` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"b22b0000-0000-4000-b000-00000000000b","numeroSerie":"<V>","n… |
| `GET /equipos/calibracion/resumen` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /equipos/exportar` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …<t>Proxima calibracion</t></si><si><t>Estado</t></si><si><t>HT22B-equipos-marca HT22B-equipos-nombre_modelo</t></si><si>… |
| `GET /equipos/serie/:numeroSerie` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"<V>","numeroSerie":"<V>","marca":"HT22B-equipos-marca","modelo":"HT22B-equipos-nombre_modelo",… |
| `GET /equipos/serie/:numeroSerie` | ruta-A | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /equipos/tipos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","nombre":"HT22B-tipos_… |
| `GET /equipos/ubicaciones` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /health` | B | 200 | 200 | AISLADO |  |
| `GET /informes/agentes` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"proyecto":null,"agentes":[{"agente":{"id":"b22b0000-0000-4000-b000-00000000000b","nombre":"HT22B-agente… |
| `GET /informes/proyecto/:proyectoId` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","titulo":"HT22B-informes-titulo","tipoInforme":"tecnico_campo","estado… |
| `GET /informes/proyecto/:proyectoId/agente/:agenteId/resultados` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"proyecto":{"id":"<V>","nombre":"HT22B-proyectos-nombre","codigo":"HT22B-proyectos-codigo"},"… |
| `GET /informes/proyecto/:proyectoId/agente/:agenteId/resultados/export/word` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …<meta name="Generator" content="SIGMA"> <title>RESULTADOS — HT22B-proyectos-codigo · HT22B-proyectos-nombre — HT22B-agen… |
| `GET /informes/proyecto/:proyectoId/agentes` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"proyecto":{"id":"<V>","nombre":"HT22B-proyectos-nombre"},"agentes":[{"agente":{"id":"<V>","n… |
| `GET /informes/proyecto/:proyectoId/avance` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"proyecto":{"id":"<V>","nombre":"HT22B-proyectos-nombre","codigo":"HT22B-proyectos-codigo","f… |
| `GET /informes/proyecto/:proyectoId/avance/export` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …71027"/></workbook> attachment; filename="resumen-ejecutivo-HT22B-proyectos-codigo.xlsx" … |
| `GET /informes/proyecto/:proyectoId/programados` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"proyecto":{"id":"<V>","nombre":"HT22B-proyectos-nombre"},"agentes":[{"agenteId":"<V>","agent… |
| `GET /informes/uso-por-proyecto` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"proyectoId":"b22b0000-0000-4000-b000-00000000000b","proyectoNombre":"HT22… |
| `GET /informes/version/:versionId` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …id":"<V>","informeId":"<V>","numeroVersion":1,"archivoUrl":"HT22B-informe_versiones-archivo_url","archivoNombre":"HT22B-… |
| `GET /informes/version/:versionId/descargar` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `GET /lmp/configuracion` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"agentes":[{"id":"b22b0000-0000-4000-b000-00000000000b","nombre":"HT22B-agente… |
| `GET /lmp/normas` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /lmp/reporte` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/agentes` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","nombre":"HT22B-agente… |
| `GET /monitoreo/agentes/:id/definicion` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"«HT22B-agentes_monitoreo-nombre» usa un formulario en código;… |
| `GET /monitoreo/analisis-datos/alarmas` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `GET /monitoreo/analisis-datos/asistente/estado` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/analisis-datos/cobertura` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/analisis-datos/configuracion/deriva` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"equipo":"HT22B-gas_lecturas-equipo","gas":"HT22B","unidad":"HT22B","t… |
| `GET /monitoreo/analisis-datos/configuracion/historial` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/analisis-datos/detectores` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","serie":"HT22B-gas_det… |
| `GET /monitoreo/analisis-datos/estado-gases` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `GET /monitoreo/analisis-datos/flota` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `GET /monitoreo/analisis-datos/importaciones/:id/original` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …HT22B archivo original attachment; filename="HT22B-gas_archi… |
| `GET /monitoreo/analisis-datos/importaciones/historial` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/analisis-datos/jornadas` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …e":"2026-10-11","hasta":"2026-11-10","jornadas":[{"equipo":"HT22B-gas_lecturas-equipo","fecha":"2026-11-10","trabajador"… |
| `GET /monitoreo/analisis-datos/reporte` | B | 503 | 403 | AISLADO | estados distintos sin datos de B (B 503, control 403) |
| `GET /monitoreo/analisis-datos/resumen` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"importaciones":[{"id":"b22b0000-0000-4000-b000-00000000000b","nombreArchivo":"HT22B… |
| `GET /monitoreo/analisis-datos/seguridad` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `GET /monitoreo/analisis-datos/serie` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `GET /monitoreo/analisis-datos/umbrales/:gas/historial` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/base-datos` | B | 403 | 403 | AISLADO |  |
| `GET /monitoreo/base-datos/columnas/:agenteId` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"agenteId":"<V>","agenteNombre":"HT22B-agentes_monitoreo-nombre","configurada":true,"columnas… |
| `GET /monitoreo/base-datos/export` | B | 403 | 403 | AISLADO |  |
| `GET /monitoreo/base-datos/exportacion/opciones` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"agentes":[{"id":"b22b0000-0000-4000-b000-00000000000b","nombre":"HT22B-agente… |
| `GET /monitoreo/base-datos/exportaciones` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/base-datos/exportaciones/:id/descargar` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/biologicos/prefill` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/conflictos-sync` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","fichaId":"b22b0000-00… |
| `GET /monitoreo/conflictos-sync/:id` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"<V>","fichaId":"<V>","codigoCadena":"HT22B-fichas_monitoreo-codigo_cadena","versionBase":1,"versi… |
| `GET /monitoreo/disergonomicos/catalogo` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/disergonomicos/prefill` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/dosimetria/codigo-cadena` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/dosimetria/prefill` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/equipos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","numeroSerie":"HT22B-equipos-numero_serie","marca":"HT22B-equipos-marca","m… |
| `GET /monitoreo/esquema-tablas` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/estres-termico-calor/prefill` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/estres-termico-frio/catalogos` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/estres-termico-frio/prefill` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/fichas` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …"agenteDefinicion":{"autor":"Sistema · línea base","clave":"HT22B-agentes_monitoreo-clave","motor":"formularios-codigo-v… |
| `GET /monitoreo/fichas/:fichaId/archivos-equipo/:archivoId/serie` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/fichas/:id` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …"agenteDefinicion":{"autor":"Sistema · línea base","clave":"HT22B-agentes_monitoreo-clave","motor":"formularios-codigo-v… |
| `GET /monitoreo/fichas/:id/archivos-equipo` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","fichaId":"<V>","equipoId":"<V>","archivoUrl":"HT22B-ficha_archivos_equipo-archivo_url","archivoNombre":"HT… |
| `GET /monitoreo/fichas/:id/completitud` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"fichaId":"<V>","estado":"borrador","agenteNombre":"HT22B-agentes_monitoreo-nombre","proyectoNombre":"HT22B-proy… |
| `GET /monitoreo/fichas/:id/export/acido-inorganico-volatil-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/acido-inorganico-volatil-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/arsenico-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/arsenico-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/dosimetria-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/dosimetria-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/ficha-dinamica-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/gases-so2-h2s-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/gases-so2-h2s-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/gases-voc-blackline-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/gases-voc-blackline-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/gases-voc-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/gases-voc-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/humos-metalicos-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/humos-metalicos-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/iluminacion-cv-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/iluminacion-cv-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/metales-pesados-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/metales-pesados-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/neblina-acida-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/neblina-acida-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/plomo-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/plomo-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/polvo-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/polvo-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/sonometria-cv-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/sonometria-cv-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/vibracion-cv-excel` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/export/vibracion-cv-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"HT22B-programas-nombre usa el preset sm, que exporta PDF. La… |
| `GET /monitoreo/fichas/:id/ficha-campo/pdf` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/fichas/:id/firmas` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …"<V>","rolFirmante":"trabajador_evaluado","nombreFirmante":"HT22B-ficha_firmas-nombre_firmante","dniFirmante":"HT22B","f… |
| `GET /monitoreo/fichas/:id/firmas/contexto` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …"horaInicio":"08:00:00","horaFin":"16:00:00","dniEvaluado":"HT22B","nombreEvaluado":"HT22B-fichas_monitoreo-nombre_evalu… |
| `GET /monitoreo/fichas/:id/fotos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","fichaId":"<V>","fotoUrl":"HT22B-ficha_fotos-foto_url","fotoNombre":"HT22B-ficha_fotos-… |
| `GET /monitoreo/fichas/:id/revision` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …"agenteDefinicion":{"autor":"Sistema · línea base","clave":"HT22B-agentes_monitoreo-clave","motor":"formularios-codigo-v… |
| `GET /monitoreo/fichas/:id/sustento` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …agenteId":"<V>","fechaCampo":"2026-11-10","nombreEvaluado":"HT22B-fichas_monitoreo-nombre_evaluado","dniEvaluado":"HT22B… |
| `GET /monitoreo/fichas/aprobadas` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/fichas/aprobadas-para-firmar` | B | 403 | 403 | AISLADO |  |
| `GET /monitoreo/fichas/aprobadas-por-mi` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/fichas/borradores` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/fichas/carga-data/lista` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …"agenteDefinicion":{"autor":"Sistema · línea base","clave":"HT22B-agentes_monitoreo-clave","motor":"formularios-codigo-v… |
| `GET /monitoreo/fichas/export` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …</si><si><t>Estado</t></si><si><t>2026-11-10</t></si><si><t>HT22B-agentes_monitoreo-nombre</t></si><si><t>HT22B-proyecto… |
| `GET /monitoreo/fichas/firmas-pendientes` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"pendientes":[{"fichaId":"b22b0000-0000-4000-b000-00000000000b","fechaCampo":"2026-11-… |
| `GET /monitoreo/fichas/observadas` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/fichas/pendientes-oficina` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/fichas/pendientes-revision` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/fichas/resumen` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"estado":"borrador","cantidad":1}],"porAgente":[{"agente":"HT22B-agentes_monitoreo-nombre","cantidad":1}],"porFecha":[{… |
| `GET /monitoreo/fichas/revisadas-mias` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/gases/prefill` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/headcount/:dni` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `GET /monitoreo/headcount/:dni` | ruta-A | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `GET /monitoreo/humos-metalicos/prefill` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/iluminacion/catalogo` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/iluminacion/prefill` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/monitoristas-con-borradores` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …ombre","proyectoCodigo":"<V>-proyectos-codigo","creadoPor":"b22b0000-0000-4000-b000-0000000000b1","nombreMonitorista":"<… |
| `GET /monitoreo/monitoristas-con-observadas` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/particulas-inhalables/prefill` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/particulas-respirables/prefill` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/personal-proyecto` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","dni":"HT22B","nombres":"HT22B-personal-nombres","apellidos":"HT22B… |
| `GET /monitoreo/personal/:dni` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `GET /monitoreo/personal/:dni` | ruta-A | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `GET /monitoreo/personal/buscar` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `GET /monitoreo/plantillas-extraccion-pdf` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","agenteId":"b22b0000-0… |
| `GET /monitoreo/proyectos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","codigo":"<V>-proyecto… |
| `GET /monitoreo/psicosocial/catalogo` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/psicosocial/prefill` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/radiacion-uv/catalogo` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/radiacion-uv/equipos` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /monitoreo/radiacion-uv/prefill` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/silice/prefill` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/sonometria/prefill` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/uso-pantallas/prefill` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/vibracion-cuerpo-completo/equipos-fuente` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"sede":"HT22B-sedes_mineras-nombre","equipos":[]} … |
| `GET /monitoreo/vibracion-cuerpo-completo/prefill` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /monitoreo/vibracion-mano-brazo/prefill` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /notificaciones-organizacion/:codigo/configuracion` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …las":{"calibracion":{"canales":["correo"],"destinatarios":["b22b0000-0000-4000-b000-0000000000b1"],"autorFicha":false,"p… |
| `GET /notificaciones-organizacion/:codigo/historial` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","evento":"calibracion"… |
| `GET /notificaciones-organizacion/mis-preferencias` | B | 403 | 403 | AISLADO |  |
| `GET /organizaciones` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …proyectos":1,"ultimoAcceso":null},"suspension":null},{"id":"b22b0000-0000-4000-b000-00000000000b","nombre":"HT22B-progra… |
| `GET /organizaciones/:id/auditoria` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `GET /organizaciones/indicadores` | B | 200 | 200 | AISLADO |  |
| `GET /personal` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","dni":"HT22B","nombres":"HT22B-personal-nombres","apellidos":"HT22B… |
| `GET /personal/:id` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"<V>","dni":"HT22B","nombres":"HT22B-personal-nombres","apellidos":"HT22B… |
| `GET /personal/:id/jornadas` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …2026-11-10","horasJornada":8,"generaDescanso":true,"notas":"HT22B-jornadas_campo-notas","registradoPor":"b22b0000-0000-4… |
| `GET /personal/:id/saldo-descanso` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …adas":1,"ajustes":[{"id":"<V>","diasAjuste":"1.5","motivo":"HT22B-ajustes_descanso-motivo","registradoPor":"b22b0000-000… |
| `GET /personal/ceneris` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /personal/disponibilidad` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `GET /personal/dni/:dni` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"b22b0000-0000-4000-b000-00000000000b","dni":"<V>","nombres":… |
| `GET /personal/export` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …/t></si><si><t>PROYECTO</t></si><si><t>TURNO</t></si><si><t>HT22B-personal-grupo</t></si><si><t>HT22B-personal-cod_sap</… |
| `GET /personal/proyectos-asignables` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","codigo":"HT22B-proyec… |
| `GET /personal/resumen` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /personal/sap` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"items":[{"codSap":"HT22B-personal_sap-cod_sap","nombreCompletoSap":"HT22B-perso… |
| `GET /personal/sap/:codSap` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /personal/sap/catalogos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"puestos":["HT22B-personal_sap-puesto"],"superintendencias":["HT22B-pers… |
| `GET /personal/sap/plantilla-excel` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …><t>GERENCIA</t></si><si><t>SUPERINTENDENCIA</t></si><si><t>HT22B-personal_sap-cod_sap</t></si><si><t>HT22B-personal_sap… |
| `GET /personal/simple` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","dni":"HT22B","nombres… |
| `GET /personal/usuarios-panel` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /plantillas-entregables/:codigo` | B | 400 | 400 | AISLADO |  |
| `GET /plantillas-entregables/:codigo` | ruta-A | 400 | 400 | AISLADO |  |
| `GET /plantillas-entregables/:codigo/historial` | B | 400 | 400 | AISLADO |  |
| `GET /plantillas-entregables/:codigo/historial` | ruta-A | 400 | 400 | AISLADO |  |
| `GET /programas` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …:"HT22A-apellidos","email":"ht22a-admin@ht22.test"}},{"id":"b22b0000-0000-4000-b000-00000000000b","tenantId":"b22b0000-0… |
| `GET /programas/:codigo` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"b22b0000-0000-4000-b000-00000000000b","tenantId":"b22b0000-0… |
| `GET /proyectos` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","codigo":"HT22B-proyec… |
| `GET /proyectos/:id` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"<V>","codigo":"HT22B-proyectos-codigo","nombre":"HT22B-proyectos-nombre","s… |
| `GET /proyectos/:id/historial` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …"id":"<V>","tipoCambio":"edicion_basica","campoModificado":"HT22B-proyectos_historial-campo_modificado","valorAnterior":… |
| `GET /proyectos/:id/personal` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …"data":[{"asignacionId":"<V>","personalId":"<V>","nombres":"HT22B-personal-nombres","apellidos":"HT22B-personal-apellido… |
| `GET /proyectos/:id/personal/disponible` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"data":[{"personalId":"<V>","nombres":"HT22B-personal-nombres","apellidos":"HT22B-personal-apellido… |
| `GET /proyectos/:proyectoId/equipos` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"data":[{"id":"<V>","equipoId":"<V>","numeroSerie":"HT22B-equipos-numero_serie","nombreModelo":"HT22B-equipos-no… |
| `GET /proyectos/:proyectoId/equipos/disponibles` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"data":[{"id":"<V>","numeroSerie":"HT22B-equipos-numero_serie","nombreModelo":"HT22B-equipos-no… |
| `GET /proyectos/:proyectoId/headcounts` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"tenantId":"<V>","id":"<V>","proyectoId":"<V>","dni":"HT22B","codSap":"HT22B-proyecto_headcounts-cod_sap","nombres… |
| `GET /proyectos/:proyectoId/headcounts/importaciones` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","nombreOriginal":"HT22B-proyecto_headcount_importaciones-nombre_original","tot… |
| `GET /proyectos/:proyectoId/headcounts/importaciones/:importacionId/descargar` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /proyectos/:proyectoId/headcounts/importaciones/:importacionId/preview` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `GET /proyectos/:proyectoId/headcounts/resumen` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"total":1,"activos":1,"porArea":[{"area":"HT22B-proyecto_headcounts-area_nombre","cantidad":1}],"porCo… |
| `GET /proyectos/completados` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /proyectos/programa/:codigo` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","codigo":"<V>-proyecto… |
| `GET /proyectos/resumen-cliente` | B | 200 | 200 | FUGA_LECTURA | con B la respuesta difiere de la de algo inexistente (39 vs 39 car.) |
| `GET /reportes-campo/proyectos` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /reportes-campo/proyectos/:proyectoId/avance-monitoristas` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"proyecto":{"id":"<V>","codigo":"HT22B-proyectos-codigo","nombre":"HT22B-proyectos-nombre","e… |
| `GET /sedes-mineras` | B | 200 | 200 | AISLADO |  |
| `GET /sedes-mineras/:id` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"<V>","nombre":"HT22B-sedes_mineras-nombre","ubicacion":"HT22B-sedes_mineras… |
| `GET /sedes-mineras/:id/config-mes` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `GET /sedes-mineras/:id/historial-mensual` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /sedes-mineras/:id/plantilla-excel` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …cPr calcId="171027"/></workbook> attachment; filename="sede-ht22b-sedes_mineras-nombre-meses.xlsx" … |
| `GET /trabajadores` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","dni":"HT22B","nombres":"HT22B-personal-nombres","apellidos":"HT22B… |
| `GET /uploads/*archivo` | B | 404 | 404 | AISLADO |  |
| `GET /usuarios` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-0000000000b1","nombres":"<V>-nombres… |
| `GET /usuarios/invitaciones` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"b22b0000-0000-4000-b000-00000000000b","email":"ht22b-invitac… |
| `GET /usuarios/monitoristas` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `GET /usuarios/personal-maestro/exportar` | B | 200 | 500 | FUGA_LECTURA | B responde 200 y algo inexistente 500 |
| `POST /ajustes-descanso` | B | 201 | 403 | FUGA_ESCRITURA | cambió B en: personal, ajustes_descanso |
| `POST /api/proyectos/:id/metas` | B | 201 | 403 | FUGA_ESCRITURA | cambió B en: retencion_recursos, proyectos, proyecto_metas_monitoreo |
| `POST /ausencias/sync` | B | 401 | 401 | AISLADO |  |
| `POST /auth/cambiar-programa` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `POST /auth/invitaciones/aceptar` | B | 400 | 400 | AISLADO |  |
| `POST /auth/invitaciones/consultar` | B | 400 | 400 | AISLADO |  |
| `POST /auth/login` | B | 401 | 401 | AISLADO |  |
| `POST /auth/logout` | B | 200 | 200 | AISLADO |  |
| `POST /auth/me/firma` | B | 403 | 403 | AISLADO |  |
| `POST /auth/recuperar-contrasena` | B | 200 | 200 | AISLADO |  |
| `POST /auth/refresh` | B | 200 | 200 | AISLADO |  |
| `POST /auth/restablecer-contrasena` | B | 400 | 400 | AISLADO |  |
| `POST /auth/sesiones/cerrar-todas` | B | 200 | 200 | AISLADO |  |
| `POST /cadenas-custodia/:id/firmar` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /cadenas-custodia/generar` | B | 500 | 403 | AISLADO | estados distintos sin datos de B (B 500, control 403) |
| `POST /catalogos/:campo` | B | 201 | 403 | FUGA_ESCRITURA | cambió B en: catalogo_opciones |
| `POST /catalogos/importar` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /clientes` | B | 201 | 500 | FUGA_ESCRITURA | cambió B en: clientes |
| `POST /configuracion-espacio/:codigo/agentes/:id/versiones` | B | 201 | 404 | FUGA_ESCRITURA | cambió B en: agentes_monitoreo, agente_definicion_versiones |
| `POST /configuracion-espacio/:codigo/editor-agentes` | B | 400 | 400 | AISLADO |  |
| `POST /configuracion-espacio/:codigo/editor-agentes` | ruta-A | 400 | 400 | AISLADO |  |
| `POST /configuracion-espacio/:codigo/editor-agentes/:id/publicar` | B | 422 | 404 | AISLADO | estados distintos sin datos de B (B 422, control 404) |
| `POST /configuracion-espacio/:codigo/editor-agentes/clonar` | B | 400 | 400 | AISLADO |  |
| `POST /configuracion-espacio/:codigo/editor-agentes/clonar` | ruta-A | 400 | 400 | AISLADO |  |
| `POST /configuracion-espacio/:codigo/editor-agentes/validar` | B | 200 | 404 | FUGA_LECTURA | B responde 200 y algo inexistente 404 |
| `POST /configuracion-espacio/:codigo/identidad/previsualizar/:formato` | B | 400 | 400 | AISLADO |  |
| `POST /configuracion-espacio/:codigo/retencion/bloqueos` | B | 400 | 404 | AISLADO | estados distintos sin datos de B (B 400, control 404) |
| `POST /configuracion-espacio/:codigo/retencion/bloqueos` | ruta-A | 404 | 404 | AISLADO |  |
| `POST /configuracion-espacio/:codigo/retencion/bloqueos/:id/liberar` | B | 201 | 404 | FUGA_ESCRITURA | cambió B en: retencion_bloqueos |
| `POST /configuracion-espacio/:codigo/retencion/ejecutar` | B | 201 | 404 | FUGA_ESCRITURA | cambió B en: retencion_ejecuciones, retencion_archivos_pendientes |
| `POST /configuracion-espacio/:codigo/roles-tenant` | B | 400 | 400 | AISLADO |  |
| `POST /configuracion-espacio/:codigo/roles-tenant` | ruta-A | 400 | 400 | AISLADO |  |
| `POST /cronograma/proyectos/:proyectoId/activar` | B | 409 | 403 | AISLADO | estados distintos sin datos de B (B 409, control 403) |
| `POST /cronograma/proyectos/:proyectoId/dias-campo` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /cronograma/proyectos/:proyectoId/dias-descanso` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /cronograma/proyectos/:proyectoId/dias-descanso` | ruta-A | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `POST /cronograma/proyectos/:proyectoId/dias-gabinete` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /cronograma/proyectos/:proyectoId/dias-induccion` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /cronograma/proyectos/:proyectoId/dias-traslado` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /cronograma/proyectos/:proyectoId/preview-reprogramacion` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `POST /cronograma/proyectos/:proyectoId/sustento` | B | 409 | 403 | AISLADO | estados distintos sin datos de B (B 409, control 403) |
| `POST /equipos` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /equipos/:id/certificados` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /equipos/importar` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /informes/generar` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /informes/previsualizar` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /jornadas-campo` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /lmp/normas` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/analisis-datos/asistente` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: gas_analisis_ia |
| `POST /monitoreo/analisis-datos/asistente/chat` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `POST /monitoreo/analisis-datos/detectores` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/analisis-datos/importar` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/analisis-datos/importar-lote` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/analisis-datos/revisar-detectores` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/base-datos/exportaciones` | B | 202 | 403 | FUGA_ESCRITURA | cambió B en: exportaciones_excel |
| `POST /monitoreo/base-datos/exportaciones/:id/aviso-visto` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `POST /monitoreo/conflictos-sync/:id/resolver` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: ficha_conflictos_sync |
| `POST /monitoreo/dosimetria/extraer-pdf` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/:fichaId/archivos-equipo/:archivoId/procesar` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `POST /monitoreo/fichas/:id/archivos-equipo` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/:id/cadena/regenerar-pdf` | B | 503 | 403 | FUGA_ESCRITURA | cambió B en: retencion_recursos, fichas_monitoreo |
| `POST /monitoreo/fichas/:id/enviar-a-informes` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/:id/firmas` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/:id/firmas` | ruta-A | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `POST /monitoreo/fichas/:id/firmas/monitorista/actualizar` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/:id/firmas/pendiente` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: retencion_recursos, ficha_firmas |
| `POST /monitoreo/fichas/:id/fotos` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/biologicos` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/dinamica` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/disergonomicos` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/dosimetria` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/estres-termico-calor` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/estres-termico-frio` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/gases` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/humos-metalicos` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/iluminacion` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/particulas-inhalables` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/particulas-respirables` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/polvo` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/psicosocial` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/radiacion-uv` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/silice` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/sonometria` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/sync` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/uso-pantallas` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/vibracion-cuerpo-completo` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/vibracion-cv` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/fichas/vibracion-mano-brazo` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/plantillas-extraccion-pdf` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"«HT22B-agentes_monitoreo-nombre» usa un formulario en código;… |
| `POST /monitoreo/plantillas-extraccion-pdf/extraer` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/sonometria/extraer-pdf` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /monitoreo/vibracion-cv/extraer-pdf` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /notificaciones-organizacion/integracion/emo` | B | 401 | 401 | AISLADO |  |
| `POST /notificaciones-organizacion/integracion/rebote` | B | 401 | 401 | AISLADO |  |
| `POST /organizaciones/:id/reactivar` | B | 409 | 404 | AISLADO | estados distintos sin datos de B (B 409, control 404) |
| `POST /organizaciones/:id/suspender` | B | 200 | 404 | FUGA_ESCRITURA | cambió B en: organizaciones |
| `POST /personal` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /personal/import` | B | 500 | 403 | AISLADO | estados distintos sin datos de B (B 500, control 403) |
| `POST /personal/sap/importar-excel` | B | 500 | 403 | AISLADO | estados distintos sin datos de B (B 500, control 403) |
| `POST /personal/simple` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /personal/simple/:id/asignar` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"<V>","dni":"HT22B","nombres":"HT22B-personal-nombres","apellidos":"HT22B… |
| `POST /personal/simple/:id/asignar` | ruta-A | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `POST /plantillas-entregables/:codigo/vista-previa` | B | 400 | 404 | AISLADO | estados distintos sin datos de B (B 400, control 404) |
| `POST /plantillas-entregables/:codigo/vista-previa` | ruta-A | 404 | 404 | AISLADO |  |
| `POST /programas` | B | 409 | 201 | AISLADO | estados distintos sin datos de B (B 409, control 201) |
| `POST /programas/demo` | B | 409 | 409 | AISLADO |  |
| `POST /proyectos` | B | 201 | 403 | FUGA_ESCRITURA | cambió B en: contadores_codigo_proyecto, proyectos, proyectos_historial |
| `POST /proyectos/:id/basico/preview` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `POST /proyectos/:id/basico/preview` | ruta-A | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `POST /proyectos/:id/cerrar` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: retencion_recursos, proyectos |
| `POST /proyectos/:id/personal` | B | 201 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …":1,"advertencias":[{"tipo":"ausencia_pendiente","mensaje":"HT22B-personal-nombres HT22B-personal-apellidos tiene permis… |
| `POST /proyectos/:id/personal` | ruta-A | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `POST /proyectos/:id/puntaje-lider` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /proyectos/:proyectoId/equipos` | B | 409 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …gnación. Revisa los siguientes errores:","errores":["Equipo HT22B-equipos-numero_serie: Calibración vencida."]} … |
| `POST /proyectos/:proyectoId/equipos` | ruta-A | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `POST /proyectos/:proyectoId/headcounts/import` | B | 500 | 403 | AISLADO | estados distintos sin datos de B (B 500, control 403) |
| `POST /proyectos/:proyectoId/headcounts/sincronizar-personal` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `POST /proyectos/programa/:codigo` | B | 201 | 403 | FUGA_ESCRITURA | cambió B en: clientes, contadores_codigo_proyecto, proyectos, proyectos_historial |
| `POST /proyectos/programa/:codigo` | ruta-A | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `POST /push-tokens` | B | 500 | 500 | AISLADO |  |
| `POST /sedes-mineras` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /sedes-mineras/:id/config-mensual` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /sedes-mineras/:id/importar-excel` | B | 500 | 403 | AISLADO | estados distintos sin datos de B (B 500, control 403) |
| `POST /sedes-mineras/sembrar-catalogo` | B | 201 | 403 | FUGA_ESCRITURA | cambió B en: sedes_mineras |
| `POST /uploads/portada-espacio` | B | 400 | 400 | AISLADO |  |
| `POST /uploads/sustento` | B | 400 | 400 | AISLADO |  |
| `POST /usuarios` | B | 400 | 400 | AISLADO |  |
| `POST /usuarios/invitaciones` | B | 503 | 503 | AISLADO |  |
| `POST /usuarios/invitaciones/:id/reenviar` | B | 503 | 404 | AISLADO | estados distintos sin datos de B (B 503, control 404) |
| `POST /usuarios/invitaciones/:id/reenviar` | ruta-A | 404 | 404 | AISLADO |  |
| `POST /usuarios/monitoristas` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /usuarios/monitoristas/:id/firma` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `POST /usuarios/personal-maestro/importar` | B | 400 | 400 | AISLADO |  |
| `POST /verificar-documento/:token` | B | 400 | 400 | AISLADO |  |
| `PUT /configuracion-espacio/:codigo/agentes` | B | 200 | 422 | FUGA_ESCRITURA | cambió B en: programa_agentes |
| `PUT /configuracion-espacio/:codigo/identidad` | B | 400 | 400 | AISLADO |  |
| `PUT /configuracion-espacio/:codigo/modulos` | B | 422 | 422 | AISLADO |  |
| `PUT /configuracion-espacio/:codigo/politica-modulos` | B | 422 | 422 | AISLADO |  |
| `PUT /configuracion-espacio/:codigo/retencion/politicas/:tipo` | B | 200 | 409 | FUGA_ESCRITURA | cambió B en: retencion_politicas |
| `PUT /configuracion-espacio/:codigo/roles-modulos` | B | 400 | 400 | AISLADO |  |
| `PUT /configuracion-espacio/:codigo/roles-tenant/:id/usuarios/:usuarioId` | B | 404 | 404 | AISLADO |  |
| `PUT /lmp/agentes/:id` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `PUT /lmp/agentes/:id` | ruta-A | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `PUT /monitoreo/analisis-datos/alarmas/justificaciones` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `PUT /monitoreo/analisis-datos/detectores/:id` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `PUT /monitoreo/analisis-datos/detectores/:id` | ruta-A | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `PUT /monitoreo/analisis-datos/justificaciones` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `PUT /monitoreo/analisis-datos/seguridad` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `PUT /monitoreo/analisis-datos/umbrales/:gas` | B | 200 | 403 | FUGA_LECTURA | B responde 200 y algo inexistente 403 |
| `PUT /monitoreo/base-datos/columnas/:agenteId` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `PUT /notificaciones-organizacion/:codigo/configuracion/:evento` | B | 200 | 400 | FUGA_ESCRITURA | cambió B en: notificacion_reglas |
| `PUT /notificaciones-organizacion/:codigo/configuracion/:evento` | ruta-A | 400 | 400 | AISLADO |  |
| `PUT /notificaciones-organizacion/mis-preferencias/:evento` | B | 403 | 403 | AISLADO |  |
| `PUT /personal/sap/:codSap` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `PUT /personal/usuarios-panel/:usuarioId/proyecto` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `PUT /personal/usuarios-panel/:usuarioId/proyecto` | ruta-A | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `PUT /plantillas-entregables/:codigo` | B | 400 | 404 | AISLADO | estados distintos sin datos de B (B 400, control 404) |
| `PUT /plantillas-entregables/:codigo` | ruta-A | 404 | 404 | AISLADO |  |
| `PATCH /catalogos/opciones/:id` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"tenantId":"<V>","id":"<V>","campo":"HT22B-catalogo_opciones-campo","valor":"HT22B-catalogo_opcio… |
| `PATCH /clientes/:id` | B | 200 | 404 | FUGA_ESCRITURA | cambió B en: clientes |
| `PATCH /configuracion-espacio/:codigo` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"b22b0000-0000-4000-b000-00000000000b","iaHabilitada":false,"… |
| `PATCH /configuracion-espacio/:codigo/modulos/:clave` | B | 200 | 200 | FUGA_ESCRITURA | cambió B en: programa_modulos |
| `PATCH /configuracion-espacio/:codigo/notificaciones/:id/leida` | B | 204 | 404 | FUGA_ESCRITURA | cambió B en: notificaciones_espacio |
| `PATCH /configuracion-espacio/:codigo/roles-tenant/:id` | B | 404 | 404 | AISLADO |  |
| `PATCH /cronograma/proyectos/:proyectoId/bloques` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: retencion_recursos, proyectos, cronograma_bloques, cronograma_dias, proyectos_historial |
| `PATCH /equipo-trabajo/:id/hibrido` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: usuarios |
| `PATCH /equipos/:id/estado` | B | 403 | 403 | AISLADO |  |
| `PATCH /equipos/alertas/calibracion/:id/leer` | B | 204 | 403 | FUGA_ESCRITURA | cambió B en: alertas_vencimiento |
| `PATCH /informes/aprobar` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: informes, informe_versiones |
| `PATCH /informes/proyecto/:proyectoId/programados` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: evaluaciones_programadas |
| `PATCH /lmp/normas/:id` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `PATCH /monitoreo/base-datos/:id` | B | 403 | 403 | AISLADO |  |
| `PATCH /monitoreo/fichas/:fichaId/archivos-equipo/:archivoId` | B | 500 | 403 | AISLADO | estados distintos sin datos de B (B 500, control 403) |
| `PATCH /monitoreo/fichas/:id/anular` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: fichas_monitoreo, historial_ficha |
| `PATCH /monitoreo/fichas/:id/aprobar` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `PATCH /monitoreo/fichas/:id/aprobar-informe` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: fichas_monitoreo |
| `PATCH /monitoreo/fichas/:id/campos-generales` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: fichas_monitoreo |
| `PATCH /monitoreo/fichas/:id/campos-generales` | ruta-A | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `PATCH /monitoreo/fichas/:id/enviar-revision` | B | 403 | 403 | AISLADO |  |
| `PATCH /monitoreo/fichas/:id/firma-final` | B | 403 | 403 | AISLADO |  |
| `PATCH /monitoreo/fichas/:id/firmar-admin-contrato` | B | 403 | 403 | AISLADO |  |
| `PATCH /monitoreo/fichas/:id/fotos/:fotoId` | B | 500 | 403 | AISLADO | estados distintos sin datos de B (B 500, control 403) |
| `PATCH /monitoreo/fichas/:id/marcar-origen-offline` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: fichas_monitoreo |
| `PATCH /monitoreo/fichas/:id/observar` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: notificacion_eventos, fichas_monitoreo, historial_ficha |
| `PATCH /monitoreo/fichas/:id/quitar-aprobado-informe` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: fichas_monitoreo |
| `PATCH /monitoreo/fichas/:id/quitar-firma-admin-contrato` | B | 403 | 403 | AISLADO |  |
| `PATCH /monitoreo/fichas/:id/quitar-firma-final` | B | 403 | 403 | AISLADO |  |
| `PATCH /monitoreo/plantillas-extraccion-pdf/:id` | B | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"«HT22B-agentes_monitoreo-nombre» usa un formulario en código;… |
| `PATCH /monitoreo/plantillas-extraccion-pdf/:id` | ruta-A | 422 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"message":"«HT22B-agentes_monitoreo-nombre» usa un formulario en código;… |
| `PATCH /organizaciones/:id/plan` | B | 422 | 404 | AISLADO | estados distintos sin datos de B (B 422, control 404) |
| `PATCH /programas/:codigo` | B | 200 | 200 | FUGA_ESCRITURA | cambió B en: programas, organizaciones |
| `PATCH /programas/:codigo` | ruta-A | 422 | 422 | AISLADO |  |
| `PATCH /proyectos/:id/basico` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"<V>","codigo":"HT22B-proyectos-codigo","nombre":"HT22B-proyectos-nombre","s… |
| `PATCH /proyectos/:id/basico` | ruta-A | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `PATCH /proyectos/:id/estado` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `PATCH /proyectos/:id/headcount` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: retencion_recursos, proyectos, proyectos_historial |
| `PATCH /proyectos/:id/personal/encargado` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: retencion_recursos, proyectos |
| `PATCH /proyectos/:id/personal/encargado` | ruta-A | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `PATCH /proyectos/:id/sede` | B | 200 | 403 | FUGA_LECTURA | la respuesta trae datos de B: …{"id":"<V>","codigo":"HT22B-proyectos-codigo","nombre":"HT22B-proyectos-nombre","s… |
| `PATCH /proyectos/:id/sede` | ruta-A | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `PATCH /proyectos/:proyectoId/equipos/:asignacionId/devolver` | B | 403 | 403 | AISLADO |  |
| `PATCH /sedes-mineras/:id` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: sedes_mineras |
| `PATCH /usuarios/:id` | B | 400 | 400 | AISLADO |  |
| `PATCH /usuarios/:id` | ruta-A | 400 | 400 | AISLADO |  |
| `PATCH /usuarios/:id/contrasena` | B | 200 | 404 | FUGA_ESCRITURA | cambió B en: usuarios |
| `PATCH /usuarios/:id/rol` | B | 400 | 404 | AISLADO | estados distintos sin datos de B (B 400, control 404) |
| `PATCH /usuarios/monitoristas/:id` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `PATCH /usuarios/monitoristas/:id` | ruta-A | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `DELETE /auth/me/firma` | B | 403 | 403 | AISLADO |  |
| `DELETE /catalogos/opciones/:id` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: catalogo_opciones |
| `DELETE /clientes/:id` | B | 400 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …de eliminar el cliente porque está vinculado a el proyecto: HT22B-proyectos-nombre. Reasigna o elimina los proyectos pri… |
| `DELETE /cronograma/proyectos/:proyectoId/dias-campo/:diaId` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: cronograma_dias |
| `DELETE /cronograma/proyectos/:proyectoId/dias-descanso/:diaId` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `DELETE /cronograma/proyectos/:proyectoId/dias-gabinete/:diaId` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `DELETE /cronograma/proyectos/:proyectoId/dias-induccion/:diaId` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `DELETE /cronograma/proyectos/:proyectoId/dias-traslado/:diaId` | B | 404 | 403 | AISLADO | estados distintos sin datos de B (B 404, control 403) |
| `DELETE /equipos/:id` | B | 403 | 403 | AISLADO |  |
| `DELETE /monitoreo/analisis-datos/importaciones` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: gas_archivos_originales, gas_importaciones, gas_lecturas, gas_lectura_fuentes |
| `DELETE /monitoreo/analisis-datos/importaciones/:id` | B | 204 | 403 | FUGA_ESCRITURA | cambió B en: gas_archivos_originales, gas_importaciones, gas_lecturas, gas_lectura_fuentes |
| `DELETE /monitoreo/base-datos/columnas/:agenteId` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: exportacion_columnas_agente |
| `DELETE /monitoreo/fichas/:id` | B | 409 | 403 | AISLADO | estados distintos sin datos de B (B 409, control 403) |
| `DELETE /monitoreo/fichas/:id/firmas/:rol` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `DELETE /monitoreo/fichas/:id/fotos/:fotoId` | B | 409 | 403 | AISLADO | estados distintos sin datos de B (B 409, control 403) |
| `DELETE /personal/:id/jornadas/:proyectoId` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: personal, jornadas_campo |
| `DELETE /personal/sap/:codSap` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: personal |
| `DELETE /personal/simple/:id` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: personal, proyecto_personal |
| `DELETE /personal/simple/:id/asignar/:proyectoId` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: personal, proyecto_personal |
| `DELETE /programas/:codigo` | B | 403 | 403 | AISLADO |  |
| `DELETE /proyectos/:id` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: retencion_recursos, proyectos, proyectos_historial |
| `DELETE /proyectos/:proyectoId/headcounts/:headcountId` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: proyecto_headcounts |
| `DELETE /push-tokens` | B | 500 | 500 | AISLADO |  |
| `DELETE /sedes-mineras/:id` | B | 200 | 403 | FUGA_ESCRITURA | cambió B en: sedes_mineras |
| `DELETE /usuarios/:id` | B | 204 | 404 | FUGA_ESCRITURA | cambió B en: notificaciones_espacio, retencion_bloqueos, usuario_programa_rol, usuarios |
| `DELETE /usuarios/invitaciones/:id` | B | 204 | 404 | FUGA_ESCRITURA | cambió B en: invitaciones_organizacion |
| `DELETE /usuarios/invitaciones/:id` | ruta-A | 404 | 404 | AISLADO |  |
| `DELETE /usuarios/monitoristas/:id` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |
| `DELETE /usuarios/monitoristas/:id/firma` | B | 400 | 403 | AISLADO | estados distintos sin datos de B (B 400, control 403) |

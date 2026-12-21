# SIGMA — Evidencias de entrega para QA

**Fecha:** 03/12/2026, hora de Lima. **Desarrollador:** Josmer Jauregui. **Rama revisada:** `develop`.

**Base del checkout:** `08dc59cc0df5c7274a07aed85c3e2b7e468b1e04`. Las correcciones descritas en esta entrega están en el árbol de trabajo; falta publicar su nuevo SHA y vincular el PR. Esta base no se presenta como si ya incluyera el trabajo pendiente de commit.

**Alcance:** HU-15 / SS-19, HU-19 / SS-21, HT-06 / SS-18, HT-10 / SS-26, HT-11 / SS-27, HT-12 / SS-28 y HT-15 / SS-32. Documento de desarrollo para adjuntar a Jira; no es el veredicto ni la aprobación de QA.

## 1. Resultado de la entrega

Se adjuntan resultados verificables de desarrollo y la trazabilidad de las siete historias. Se corrigieron problemas de compilación y fixtures desactualizadas, y se agregó la conservación automática de reportes sanitizados en Actions.

**El cierre global del DoD sigue pendiente.** Faltan una ejecución remota completa en verde del SHA final, un PR aprobado y evidencias operativas específicas de secretos, purga de Git y protección efectiva de main. Un Markdown adjunto o una simulación no sustituyen esas comprobaciones.

| Historia | Implementación y comprobación local | Pendiente para cierre |
|---|---|---|
| HU-15 / SS-19 | Cobertura mínima del TWA, cadencia y motivos por jornada; DEF-45/46 y aviso duplicado tratados | Retest SS-254 de Panel/Jornadas, CI y PR del SHA final |
| HU-19 / SS-21 | Identificación, asociación y resolución de duplicados desde Gases; DEF-47 tratado | Retest SS-255 / CP-376, CI y revisión del PR |
| HT-06 / SS-18 | Día/turno, medianoche y normalización de fechas del filtro; DEF-48 tratado | Retest SS-256 / CP-386 desde la página completa, CI y PR |
| HT-10 / SS-26 | Inventario, cargador y verificadores con pruebas sintéticas | Revocación/continuidad reales por ambiente, estado operativo de SMTP/EMOs y revisión SS-257 |
| HT-11 / SS-27 | Endpoint autorizado, validación del almacenamiento, PDF y exclusión de caché | HTTP/JWT real en el entorno y proxy/CDN sin publicación estática |
| HT-12 / SS-28 | Árbol actual limpio; ignore, bloqueo y auditor del historial presentes | Cinco blobs históricos aún detectados; purga controlada y responsable de datos |
| HT-15 / SS-32 | Etapas de CI, control final, límite y artifacts de evidencia configurados | CI remoto completo, duración real menor de 600 s y protección de main aplicada |

## 2. Comprobaciones ejecutadas el 03/12/2026

Las pruebas SQL utilizaron una base **local, nueva y exclusiva de esta revisión**, creada a partir de Drizzle y `scripts/ci-preparar-base.ts`. No se usaron bases de staging o producción ni se rotaron credenciales reales. Las pruebas de servicios externos usaron dobles/simulación.

Retest final de 23 suites: 03/12/2026, 16:50:09 a 16:51:41 (Lima), salida 0. Se ejecutó con las dependencias ya instaladas localmente: Node 26.4.0 y Next 16.4.1. CI usa Node 24 e instala desde el lockfile; el manifiesto del frontend solicita Next 16.4.6. Por ello el build local no certifica el resultado de una instalación limpia en Actions.

| Comprobación | Resultado observado | Alcance y limitación |
|---|---|---|
| Retest dirigido de backend tras las correcciones | **489 aprobadas, 0 fallidas, 1 omitida; 23 suites** | La omitida es la medición opcional de volumen de `qa-hu08-veredicto.spec.ts`; no se cuenta como aprobada. No equivale a repetir toda la regresión ni a CI remoto |
| Frontend, `npm.cmd test` | **108/108 aprobadas** | Pruebas locales; no son E2E en Edge |
| Typecheck de backend y frontend | Correctos | No acredita ejecución de Actions |
| Lint incremental de los ocho archivos backend modificados | **0 errores nuevos** por regla respecto a HEAD | Se conservan 11 errores heredados en esos archivos; no se declara lint global limpio. Frontend modificado: ESLint sin errores |
| Build backend | Correcto | Compilación local |
| Build frontend | Correcto tras corregir la importación de ExcelJS | `next build` con las dependencias locales; no es un despliegue |
| Verificadores de secretos y simulación | **30/30 aprobadas** | Datos sintéticos, sin credenciales ni revocaciones reales |
| Cargador de secretos | **9/9 aprobadas**, dentro del retest de backend | Gestor simulado; estas nueve no se suman otra vez a las 489 |
| Controles de CI y generación de evidencia | **19/19 aprobadas** | Metadatos sintéticos de jobs/tiempos/protección; no prueban configuración administrativa efectiva |
| Identificación de gas/detector, caso lento repetido aislado | **39/39 aprobadas** en `qa-hu03-identificacion.spec.ts` | Su timeout inicial no se reprodujo aisladamente; no reemplaza otra regresión completa |
| HT-12: pruebas de ignore, inventario, resguardo y bloqueo | **13 aprobadas, 1 omitida** | El hook real falló al arrancar `sh.exe` por una restricción del sandbox Windows; la repetición lo omitió expresamente. CI Linux conserva el hook real sin esa variable |
| HT-12: árbol de HEAD | **PASA**, sin uploads privados versionados | No implica purga del historial |
| HT-12: inventario histórico | **PURGA_PENDIENTE** | 1.378 commits, 92 referencias locales, siete rutas históricas y cinco blobs; 684 rutas externas son candidatos por clasificar, no filtraciones confirmadas |

El retest específico incluye estos grupos, que **se superponen con el total de 489 y no deben sumarse como pruebas adicionales**:

| Grupo | Suites | Aprobadas | Fallidas | Omitidas |
|---|---:|---:|---:|---:|
| Cobertura/cadencia, SS-19 y veredictos relacionados | 4 | 71 | 0 | 1 |
| Identificación y resolución de detectores | 4 | 40 | 0 | 0 |
| Agrupación por jornada, rango HTTP y medianoche | 3 | 39 | 0 | 0 |
| Cargador de secretos | 1 | 9 | 0 | 0 |
| Uploads HT-11 y PDF con almacenamiento seguro | 2 | 34 | 0 | 0 |

### Regresión amplia inicial y fallos restantes

Antes de las correcciones de esta entrega se ejecutó la suite amplia: **1.998 aprobadas, 97 fallidas, 36 omitidas y 1 pendiente de implementar; 152 suites, 13 fallidas**. La ejecución local duró aproximadamente 499 s. **No fue CI aprobado** ni demuestra el tiempo total del pipeline.

El retest dirigido acredita las correcciones siguientes:

- PDF: se reemplaza únicamente el transporte de la cola por la ejecución del renderizador real; se genera y se interpreta el PDF para comprobar BORRADOR/CERRADA. No se habilita generación insegura en producción ni se exige Redis para esta prueba de contenido.
- Norma de oxígeno: la expectativa conserva los valores y comprueba la fuente aclarada que devuelve el producto.
- Veredictos: los registros cortos y con cadencia insuficiente esperan `incompleta`, de acuerdo con el mínimo de 360 min del TWA de SS-19; se conservan los casos de exposición suficiente, alarmas y precedencia.
- Restricción por módulo: el esquema del harness contiene ahora el catálogo, las dependencias y la organización que consulta el guard real. Se comprueba la restricción HTTP sin conceder nuevos permisos.
- Política de módulos: serialización JSON de la fixture y contexto de tenant coherente con la identidad/organización.
- Inventario del controlador y tareas programadas: se incluyen las rutas de resolución de duplicados y el cron de notificaciones incorporados al producto.
- Un gas nuevo sin unidad se rechaza sin crear el umbral ni auditoría; se actualizó la expectativa del contrato del catálogo.

**No se afirma una regresión global posterior en verde.** Permanecen por verificar el volumen de flota (`qa-hu23-flota.spec.ts`, timeout al cargar 160 detectores durante 31 días), la estabilidad de los casos lentos y las comprobaciones de enlaces del sistema de archivos que este sandbox Windows restringe. Durante la ejecución inicial se canceló una consulta de más de 300 s **solo en la base temporal**, después del timeout del caso; no se presenta esa ejecución como una medición satisfactoria de rendimiento.

Los detalles sanitizados de las ejecuciones se conservan en `docs/evidencias/2026-12-03/regresion-inicial.md` y `docs/evidencias/2026-12-03/retest-corregido.md`. No se versionan credenciales, archivos operativos ni los cuerpos completos de errores de fixtures.

## 3. HU-15 / SS-19 — Cobertura o cadencia insuficiente

Antecedente de corrección: commit `3df65e04`; QA SS-254, DEF-45/46 y DEF-40 compartido con SS-17.

| Criterio | Evidencia de implementación y resultado local | Retest de QA |
|---|---|---|
| Criterios definidos | `backend/docs/ss-19-correccion-ronda1.md` y `backend/docs/hu15-cobertura-cadencia.md`: disponibilidad, cobertura relativa, cadencia y mínimo TWA de 360 min | Revisar reglas y frontera de 360 min |
| Detección por jornada | `analisis-datos-ss19*.spec.ts`, `calidad-medicion.spec.ts`, veredictos y consultas SQL | Dos horas, ocho horas con corte de tres horas y varios días con uno de 40 min |
| Motivo visible | Los motivos identifican minutos medidos/requeridos y fecha; el Panel reúne las jornadas | CP-361, CP-362, CP-364 y CP-366 en Panel y Jornadas; un solo aviso de cobertura |
| Completos/incompletos/cortes | Pruebas de cálculo y SQL reales, sin modificar los límites del cliente | Confirmar O₂/LEL sin requisito TWA y prioridad de alarmas |

No se cambió la decisión de permisos de OBS-208: el retest usa un rol con acceso autorizado al módulo. El documento no concede acceso al monitorista ni al usuario de solo lectura.

## 4. HU-19 / SS-21 — Identificar el detector al importar

Antecedente: commit `d7a2611d`; QA SS-255, SS-302 / DEF-47, CP-376.

| Criterio | Evidencia de implementación y resultado local | Retest de QA |
|---|---|---|
| Identificación desde archivo | `detectores-importacion.spec.ts` e integración del importador | Archivo con coincidencia única, ambigua y sin coincidencia |
| Asociación correcta | Integraciones de importación y resolución comprueban el detector asociado | Consultar las lecturas importadas y su detector |
| Resolver no identificado/ambiguo | `detectores-ss21*.spec.ts`, flujo en la importación y endpoint `PUT /monitoreo/analisis-datos/detectores-inventario/:id/desactivar-duplicado` | Espacio con solo Gases habilitado; duplicados visibles, desactivar sobrante y volver a revisar |
| Autorización e integridad | Permiso `equipos:editar`, programa del contexto, auditoría, protección del último activo; se conserva 409 mientras exista ambigüedad | Sin permiso/otro programa no puede resolver; no se borran lecturas históricas |

La desactivación es lógica y no importa automáticamente. Ver `backend/docs/ss-21-correccion-ronda1.md`. Los tests HTTP simulan autenticación; no se declaran como login/JWT o E2E real.

## 5. HT-06 / SS-18 — Jornada por día o turno

Antecedente: commit `0e89e9b4`; QA SS-256, SS-303 / DEF-48, CP-386.

| Criterio | Evidencia de implementación y resultado local | Retest de QA |
|---|---|---|
| Reglas | `backend/docs/ht06-agrupacion-jornadas.md`: inicio incluido, fin excluido y turno nocturno en la fecha de inicio | Día y turnos de 8/12 h |
| Agrupación | `exposicion-jornadas.spec.ts`, `analisis-datos-agrupacion-jornadas.spec.ts` | Varios días, cambios de turno y sin duplicación de lecturas |
| Consulta y tabla | Normalización de fecha/hora del filtro a fecha de calendario para agrupación; `analisis-datos-ss18-http.spec.ts` | Desde 01/01/2026, Hasta 31/01/2026 23:59; HTTP 200 por día y por turno |
| Cruce de medianoche | Pruebas SQL y HTTP del último turno | Conservar las lecturas posteriores a medianoche del último turno nocturno |

La normalización de agrupación no modifica los filtros con hora de otras consultas. Ver `backend/docs/ss-18-correccion-ronda1.md`. La validación visual de la página completa sigue pendiente de QA.

## 6. HT-10 / SS-26 — Secretos y rotación

Antecedente: commit `08dc59cc`; QA SS-257.

| Criterio | Evidencia disponible | Estado operativo |
|---|---|---|
| Inventario JWT/BD/SMTP/EMOs | `docs/seguridad/inventario-secretos.md`, `backend/docs/ss-26-evidencia-operativa.md` | EMOs retirado según lo indicado por Josmer; no se aportó comprobante de revocación |
| Gestor por ambiente | Cargador y procedimiento, 9 pruebas con gestor simulado | Staging y producción requieren versión del gestor y evidencia de arranque/recarga reales |
| Nueva funciona/anterior revocada | Verificadores y 30 pruebas sintéticas | Pendiente CP-395 a CP-398: JWT, PostgreSQL, SMTP y proveedor/retiro de EMOs según corresponda |
| Escaneo activo | `.github/workflows/secretos.yml`, escaneo histórico y control de detección/redacción configurados | Adjuntar el run del SHA final; no se ejecutó Gitleaks local en esta revisión |

`backend/docs/ss-26-reporte-prueba.json` está marcado **SIMULACIÓN**. Solo demuestra el verificador: **no acredita revocación, CP-391, CP-395 a CP-398, CP-402 ni cierre**. El responsable indicado es el supervisor; faltan su identificación nominal y las constancias por ambiente.

`CENERIS_DB_URL` sigue alimentando Personal; no debe revocarse como si fuese una cuenta exclusiva de EMOs. La baja del código o un fallo DNS no demuestran revocación. No adjuntar contraseñas, tokens, URLs de conexión ni capturas que los contengan.

## 7. HT-11 / SS-27 — Descargas de uploads protegidas

Implementación documentada en `backend/docs/ht11-uploads-protegidos.md`; integración original en `af03f387`.

| Criterio | Evidencia local | Verificación del entorno pendiente |
|---|---|---|
| Endpoint autenticado y autorización de entidad | `upload-ht11.spec.ts` y `upload-download.spec.ts`; GET de uploads por guard/servicio | Sin token o con token inválido: 401/404 |
| Firmas/sustentos por programa y permisos | Resolución de entidad y programa; permisos vigentes, incluidos roles personalizados | Autorizado descarga; otro programa/no autorizado no obtiene bytes |
| PDF desde almacenamiento seguro | `pdf-storage.spec.ts`, validación de rutas y renderizado real de firma de prueba | Generar/descargar PDF desplegado con sus recursos |
| Sin acceso estático ni caché residual | Arranque sin publicación estática y `frontend/lib/service-worker-uploads.test.mjs` | Revisar Nginx/Apache/CDN y actualización del service worker, incluida sesión cerrada |

34 pruebas del grupo HT-11/PDF aprobaron en el retest. La regresión amplia encontró la restricción local de creación de enlaces en `upload-path.spec.ts`; CI Linux debe ejecutar esa protección real. No se habilita la variable de omisión en CI.

## 8. HT-12 / SS-28 — Archivos sensibles en Git

Antecedente: commit `621a2236`. Registro actualizado: `docs/seguridad/incidente-ss28.md`; procedimiento: `docs/runbooks/purga-git-ht12.md`.

| Criterio | Evidencia | Estado |
|---|---|---|
| Identificar firmas/documentos y traslado | Auditor/inventario y procedimiento de resguardo; clasificación de candidatos | La custodia autorizada debe confirmarse con el responsable de datos |
| Retirar árbol e historial | Árbol de HEAD limpio; auditoría de todas las referencias locales | **Historial pendiente: cinco blobs**; no se hizo force push ni purga remota |
| Ignore y pre-commit | `scripts/seguridad/ht12.test.mjs` y workflow `proteccion-uploads.yml` | 13 pruebas locales aprobadas; hook real pendiente de ejecución en Linux |
| Verificar commits e incidente | 1.378 commits locales revisados y registro de incidente presente | Falta responsable de datos, decisión/custodia, verificación posterior a la purga y copias externas |

El inventario privado no se adjunta públicamente. No se incluyen nombres, documentos ni firmas de personas. Retirar archivos del último commit no equivale a eliminar sus blobs de la historia. La reescritura compartida requiere coordinación del administrador y del responsable de datos.

## 9. HT-15 / SS-32 — Pipeline CI y protección de main

Antecedente: commit `eb49e132`. Ver `docs/runbooks/ci-main-ss32.md`, `docs/ci.md` y `.github/workflows/ci.yml`.

| Criterio | Evidencia local | Evidencia externa requerida |
|---|---|---|
| Lint/tipos/pruebas/build de ambos proyectos | Workflow y compilaciones locales; pruebas del control final | Jobs funcionales y de seguridad en verde para el SHA final |
| Main exige CI y revisión | Plantilla y verificador de solo lectura `scripts/ci/verificar-main.mjs` | Regla efectiva de main, PR obligatorio, revisión aprobada y rechazo real sin CI/revisión |
| Menos de 10 minutos | Control del intento vigente con límite estricto menor de 600 s; 19 pruebas del control y reportes | Timestamps reales y resultado de `CI aprobado`; no basta con los timeouts configurados |

La política de lint es no introducir errores nuevos por regla frente a la base; no se presenta como eliminación de toda la deuda histórica. Guardar un ruleset no demuestra que esté aplicado por el plan de GitHub.

## 10. Cómo obtener la evidencia de CI que debe adjuntarse

1. Publicar estas correcciones con un nuevo commit y abrir el PR hacia `develop`. Registrar el SHA exacto de la cabeza y, después de integrar, el de `develop`.
2. En [GitHub Actions](https://github.com/Ceneris-team/Sigma/actions), abrir las ejecuciones correspondientes a ese SHA, no una corrida antigua de otra historia.
3. Comprobar `CI`, `Análisis de datos`, aislamiento, secretos y protección de uploads según los controles exigidos por el repositorio. Si hay un fallo o una omisión, conservarlo y corregirlo; no registrarlo como aprobado.
4. Descargar estos artifacts de las ejecuciones que incorporen esta entrega:

| Workflow | Artifact | Contenido |
|---|---|---|
| CI | `ci-backend-pruebas-<SHA>-<intento>` | Resumen sanitizado con aprobadas, fallidas, omitidas, pendientes y suites fallidas |
| CI | `ci-general-<SHA>-<intento>` | Estado global del control y duración medida, o motivo de no aprobación |
| Análisis de datos | `analisis-datos-pruebas-<SHA>-<intento>` | Resumen de las suites del módulo |

Los artifacts se conservan 30 días y se generan también ante fallos. El SHA y el enlace del run se incorporan al resumen desde Actions. Los informes locales dicen que la ejecución remota está pendiente. No se copiaron tokens, mensajes de proveedor o datos completos de fixtures a los informes adjuntables.

5. Adjuntar el enlace al PR con al menos una revisión aprobada. Un push directo, un commit o un MD sin revisión no acreditan ese punto del DoD.
6. Adjuntar las evidencias de retest y las operativas de las secciones 3 a 9, y solicitar el veredicto de QA/PO.

### Datos que deben completarse con hechos verificables

| Dato de cierre | Valor al generar este documento |
|---|---|
| SHA publicado de estas correcciones | PENDIENTE |
| PR hacia develop | PENDIENTE |
| Revisor y aprobación | PENDIENTE |
| Run CI y resultado general | PENDIENTE |
| Run Análisis de datos | PENDIENTE |
| Runs aislamiento/secretos/uploads | PENDIENTE |
| Duración final observada del CI | PENDIENTE |
| Comprobantes de secretos por ambiente | PENDIENTE |
| Purga completa y responsable de datos | PENDIENTE |
| Protección efectiva de main | PENDIENTE |
| Veredicto QA/PO por historia | PENDIENTE |

## 11. Comandos de reproducción

Desde frontend:

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

Desde la raíz:

```powershell
node --test scripts/ci/pipeline.test.mjs scripts/ci/resumir-jest.test.mjs
node --test scripts/seguridad/ht12.test.mjs
node scripts/seguridad/ht12.mjs --arbol
node scripts/seguridad/ht12.mjs --inventario
```

El inventario imprime cantidades y estado. No invocar opciones que exporten el inventario privado a una carpeta pública. La prueba del hook y las de enlaces deben ejecutarse completas en Linux; si se omiten localmente por la restricción indicada, registrar la omisión y no trasladar esa variable al workflow.

Desde backend, con `DATABASE_URL` ya configurada **exclusivamente para una base preparada de pruebas**, nunca producción:

```powershell
npm.cmd run typecheck
npm.cmd run build
node --test scripts/verificar-rotacion-secretos.test.mjs scripts/verificar-accesos-rotacion.test.mjs scripts/simular-evidencia-ss26.test.mjs
npm.cmd run test:ci -- --json --outputFile=reportes/ci-jest.json
node ../scripts/ci/resumir-jest.mjs reportes/ci-jest.json reportes/ci-evidencia.md
```

La preparación debe realizarla el operador en una base vacía aislada con `drizzle-kit push --force` y `scripts/ci-preparar-base.ts`, como CI. No ejecutar `push --force` contra una base de negocio. Los comandos específicos y listas de suites por historia están en sus documentos enlazados arriba.

## 12. Comentario para Jira

> Se adjunta la matriz de evidencias de desarrollo de HU-15, HU-19, HT-06, HT-10, HT-11, HT-12 y HT-15, con trazabilidad de cambios, resultados locales y pendientes de cierre. Se corrigieron el build de ExcelJS y fixtures de PDF, norma, cobertura, rutas, módulos y auditoría. El retest dirigido pasó 489 pruebas en 23 suites, con una medición opcional omitida y ningún fallo; el frontend pasó 108 pruebas. CI incorpora artifacts sanitizados con SHA, resultados y duración para adjuntarlos al ticket. Esta entrega no declara el DoD completo: quedan pendientes PR revisado, ejecución remota completa en verde y evidencias operativas de secretos, purga de Git y protección de main. Se solicita retest de los casos de cada historia cuando el SHA corregido esté publicado.

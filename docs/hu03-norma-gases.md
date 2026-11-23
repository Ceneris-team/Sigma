# HU-03 / SIG-52 — Revisión de la corrección

Revisión local: 23/11/2026. Subtareas SIG-274, SIG-275 y SIG-276.
Fuente de hallazgos: Informe_QA_HU-03_2026-11-23.pdf, SIG-277 (20 de 23 casos aprobados sobre develop).
El informe revisó develop; los cambios de este árbol de trabajo aún no tienen commit ni se han publicado.

## Resultado

**La corrección anterior no estaba completa.** Seguía aceptando límites negativos y conservaba la prueba que exigía sincronizar la plantilla activa con una migración histórica. La cita del máximo de O2 tampoco estaba aclarada. Se corrigieron estos puntos localmente.

| Subtarea / criterio | Comprobación y estado |
|---|---|
| SIG-274 / CA-1 | Se puede registrar un gas antes de importar lecturas, con unidad, límites, evacuación, STEL, TWA y fuente. La prueba SQL verifica dos espacios con normas distintas y auditoría. Rechazo de valores negativos en DTO y servicio. |
| SIG-275 / CA-2 | UMBRALES_REFERENCIA está retirada del código productivo. 0079 contiene solo estructura, sin sembrar límites. Se retiró la comparación CP-109 entre la plantilla y 0113; no hay una obligación de sincronizar esas copias. |
| SIG-275 / CA-3 | CP-018 comprueba los valores de los siete gases. OBS-02 queda visible como fuente del máximo de O2 pendiente de validación. No se afirma aprobación de la fuente ni cierre del criterio. |
| SIG-276 / CA-4 | KpiGrid contiene el texto «Sin umbral configurado para este gas». La prueba SQL comprueba que un gas sin norma mantiene límites, fuente y norma en null. Navegador pendiente de reverificación. |

## Correcciones de esta revisión

- **DEF-HU03-01:** limiteInferior, limiteSuperior, evacuacion, holgura, stel y twa deben ser mayores o iguales a cero. El servicio también rechaza números no finitos y negativos en llamadas internas. Una unidad null no pasa la validación para luego fallar en trim.
- **DEF-HU03-02:** la plantilla opcional vive en normas-gases.catalogo.ts. La prueba de sincronía con 0113 se sustituyó por comprobaciones de que 0079 no escribe límites y el servicio no mantiene una tabla paralela. **0113 se conserva como migración histórica**, no como referencia vigente; no se reescribe una migración ya desplegada.
- **OBS-123 / OBS-02:** el mínimo de O2 y su máximo ya no comparten una atribución sin aclaración a §6.1.5.A. Se conserva el rango de CP-018, 19.5–23.5 %vol, pero la etiqueta declara expresamente que falta validar la fuente del máximo. Esto no inventa una fuente normativa.
- La migración **0144_hu03_fuente_o2.sql** aclara las citas heredadas de O2, registra antes/después en auditoría y no altera los límites ni las fuentes propias. La lectura del API también aclara la etiqueta heredada mientras se aplica la migración. Esta compatibilidad no sustituye aplicar la cadena de migraciones.
- **OBS-124:** el texto literal solicitado ya está en la interfaz local; el informe de QA anterior había probado develop.

El catálogo editable por espacio es gas_umbrales. El catálogo global de plantillas opcionales continúa teniendo una norma predefinida. El cliente puede configurar valores propios por gas con su fuente; **no se implementó un administrador de múltiples normas versionadas**. La interpretación adicional de OBS-125 requiere decisión del PO; no se presenta como aprobada.

## Pruebas y límites de la evidencia

Ejecutadas desde backend:

```powershell
npx jest --runInBand --runTestsByPath src/modules/analisis-gases/hu03-norma-cliente.spec.ts src/modules/analisis-gases/normas-gases.spec.ts src/modules/analisis-gases/analisis-datos-umbrales-referencia.contrato.spec.ts src/modules/analisis-gases/qa-cp-ejecucion.spec.ts src/modules/analisis-gases/qa-cp-configuracion.spec.ts
npx jest --runInBand --runTestsByPath src/modules/analisis-gases/hu03-norma-cliente-sql.integration.spec.ts
npm run typecheck
npm run db:verificar-migraciones
```

- Primera ejecución: **68 pruebas aprobadas** en las cinco suites.
- Pruebas SQL nuevas: **4 aprobadas**. Usan PostgreSQL local, tablas temporales y rollback; no modifican datos de negocio. Cubren catálogo previo a lecturas, aislamiento por espacio, auditoría, ausencia de norma y migración de fuente O2 idempotente.
- Segunda ejecución de la suite HTTP: **22 pruebas aprobadas**, incluidos seis casos nuevos (total único de esta revisión: **78 pruebas aprobadas**). Se añadieron seis casos HTTP a qa-cp-configuracion.spec.ts para comprobar 400 ante cada límite negativo y que el servicio no se invoque. Esta suite utiliza controlador, ValidationPipe y guard de permisos reales, con autenticación y almacenamiento sustituidos.
- Lint de los seis archivos nuevos/ajustados de la revisión: aprobado.
- Typecheck del backend aprobado; cadena de **155 migraciones** válida.

No se ejecutó la regresión completa, Playwright ni una nueva prueba integrada contra una base totalmente migrada. La base local usada en la revisión anterior de catálogos no tenía programas.tenant_id; esta revisión no la migra automáticamente. Las pruebas SQL aisladas no certifican RLS ni triggers tenant de producción.

La fuente original del máximo O2 y la norma documental aprobada del cliente deben cotejarse antes de cerrar OBS-02/CA-3. La prueba CP-018 valida la transcripción numérica disponible, no la vigencia de un documento normativo externo. La aceptación final y la reaprobación de SIG-277 siguen pendientes.

## Publicación

La actualización de origin/develop se intentó y falló al escribir .git/FETCH_HEAD por permisos del entorno. No se creó un commit ni se subió ningún cambio. Se conserva la instrucción de publicar todos los cambios trabajados cuando Git tenga acceso de escritura.


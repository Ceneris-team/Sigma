# HU-22 — Ver vista de flota con solo excepciones

## HU-22-T01: definición de excepciones

SS-419 · Un detector sin lecturas aparece en ambas vistas si al cierre del periodo está vencido o sin certificado. Se identifica por programa y serie sin espacios exteriores ni distinción de mayúsculas. Prevalece el catálogo sobre el inventario. Se muestra sin enlace a una serie vacía, con contadores a cero.

Se reutiliza el motor de flota existente, documentado originalmente como HU-23 en `hu23-flota.md`. El ticket vigente solicitado para esta entrega es HU-22.

| Motivo | Condición |
|---|---|
| Alarmas | Uno o más episodios en el rango, aunque su duración sea cero |
| Fuera de límite | Más de cero segundos medidos fuera de los límites del espacio |
| Sin registro | Uno o más días con lecturas válidas sin registro de seguridad |
| Calibración vencida | Vencimiento anterior al último día del rango; sin fecha en inventario se conserva su estado |
| Sin certificado | Detector sin correspondencia de calibración o catálogo sin vencimiento |

Basta una condición y se conservan todos los motivos. «Por vencer» por sí solo no es excepción. No se presume actividad de equipos sin lecturas. Los bump tests se excluyen. La calibración se evalúa al fin del rango, no respecto al reloj actual. Los límites de gases corresponden al mismo programa. Los tiempos simultáneos de varios gases cuentan una sola vez.

## HU-22-T02: consulta y filtro

Pantalla: `/espacios/{codigo}/analisis-datos/flota`. Se abre con «Solo excepciones» activado; puede desactivarse para consultar todos los detectores del periodo. El rango comprende días completos, hasta 31 días inclusivos.

API: `GET /monitoreo/analisis-datos/flota?desde=2026-12-01&hasta=2026-12-02&soloExcepciones=true`. Acepta `true/false` y `1/0`, rechaza otros valores con 400 y mantiene el contrato previo de consulta completa si se omite el parámetro. La interfaz lo envía explícitamente.

`totalEquipos` y `equiposConExcepciones` cuentan la flota completa; `equipos` contiene únicamente el subconjunto solicitado. Cada fila muestra motivo, episodios, minutos fuera de límite, días sin registrar o fecha de vencimiento. El acceso al detalle conserva detector, gas, espacio y rango. Se distinguen «sin mediciones» y «ningún detector requiere atención».

No se agregan tablas ni migraciones. Se conserva la autorización del módulo (`campo:fichas_revisar`), el contexto del programa y la consulta agregada del backend.

## Verificación y revisión

Pruebas de desarrollo: `hu22-excepciones.spec.ts`, `flota-gases.spec.ts` y `flota-enlace.spec.ts`. Cubren cada condición por separado, múltiples motivos, flotas vacías/conformes/mixtas, contadores estables, consulta SQL, aislamiento y navegación. Las pruebas SQL deben usar una base exclusiva de pruebas. Las suites generales se incluyen en el job backend de `.github/workflows/ci.yml` mediante `npm run test:ci`.

Pendientes externos de DoD: PR revisado, CI remoto del SHA publicado, evidencia visual del entorno compartido y aprobación de QA/PO. Este documento no acredita esos puntos por sí solo.

Resultado local del 10/12/2026: **26 pruebas aprobadas en tres suites, ninguna omitida**, incluyendo consulta SQL sobre PostgreSQL local aislado, combinación de condiciones, exclusión de datos de otro programa y flota de 160 detectores. El esquema temporal se eliminó al terminar. El ensayo previo sin la suite SQL aprobó 13 pruebas y no se suma al total de 26. No se ejecutaron pruebas de QA ni se publicaron cambios al remoto.

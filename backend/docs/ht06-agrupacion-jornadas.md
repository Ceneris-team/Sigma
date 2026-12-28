# HT-06 — Jornadas por día o turno en rangos largos

## SS-18 · Ronda 2 · DEF-53 y OBS-224

El resumen divide los rangos largos en periodos de hasta 93 fechas de inicio y abre el más reciente. **Fechas anteriores** y **Fechas posteriores** recorren el historial. El selector de día o turno conserva el periodo visible. El detalle horario y el registro de seguridad usan el rango original. Si Desde supera Hasta, la página muestra un único aviso antes de pedir la agrupación.

| Criterio | Evidencia local |
| --- | --- |
| CA-01 | Reglas de calendario, inicio incluido y fin excluido descritas abajo. |
| CA-02 · CP-410 | Del 01/01/2026 al 01/05/2026, una lectura diaria a las 06:00. La consulta HTTP con PostgreSQL devolvió 93 fechas del 29/01 al 01/05 y 28 del 01/01 al 28/01. Se comprobaron 121 fechas distintas en día y turnos de 8 y 12 horas. |
| CA-03 | La prueba del componente y el cliente HTTP verifica el periodo inicial, la navegación hacia atrás y el cambio de detector. El resumen identifica las fechas visibles y el número de periodo. |
| CA-04 | Se verificaron el cambio de turno, medianoche, año bisiesto, fechas con hora y límites de 93 y 94 días. |

Pasaron 134 pruebas del frontend y 42 de backend en tres suites con PostgreSQL local. El componente se probó con hooks controlados y el controlador con autenticación simulada. Queda pendiente la reprueba de QA en navegador con sesión real.

Desde frontend se ejecuta `npm test`. Desde backend, con PostgreSQL local configurado, se ejecuta `node -r dotenv/config node_modules/jest/bin/jest.js --runInBand "analisis-datos-ss18-http|analisis-datos-agrupacion-jornadas|exposicion-jornadas"`.

Actualización 02/12/2026: [SS-18 — corrección de DEF-48 / SS-303](ss-18-correccion-ronda1.md) documenta la adaptación de los rangos con fecha y hora al contrato de calendario y las comprobaciones de la ronda 1. La evidencia inicial que sigue es histórica.

Implementación para revisión de QA; la aprobación funcional y la revisión del PR siguen pendientes.

## Reglas de agrupación

- Día calendario: de 00:00 a 00:00 del día siguiente.
- Turno: ventanas consecutivas de 8 o 12 horas, con una hora de inicio HH:mm elegida en la consulta. Por ejemplo, 06:00 y 12 horas produce 06:00–18:00 y 18:00–06:00. No se deduce el horario real de trabajo a partir de huecos en las lecturas.
- Se usa `fecha_local`, el reloj local conservado del archivo. No se convierte a la zona horaria del navegador o del servidor.
- Inicio incluido y fin excluido: una lectura exactamente a las 18:00 pertenece al turno que empieza a las 18:00, nunca a ambos turnos.
- La fecha de la jornada es la fecha de su inicio. Un turno que empieza el 1 de enero a las 18:00 incluye las lecturas del 2 de enero anteriores a las 06:00.
- Desde y Hasta seleccionan fechas de inicio de jornada, ambas incluidas, con un máximo de 93 fechas por petición. El último turno se consulta completo, aunque termine después de medianoche de Hasta. Los turnos iniciados antes de Desde se excluyen completos.
- Cada grupo corresponde a un detector dentro del espacio actual. Se admiten filtros por detector y gas. Se excluyen las lecturas marcadas `es_prueba`. Solo se muestran jornadas con registros; los días sin registros no se rellenan con datos inventados.
- La consulta no modifica las lecturas importadas ni su detector.

## Consulta y pantalla

`GET /monitoreo/analisis-datos/jornadas/agrupadas`

Parámetros: `desde`, `hasta`, `agrupacion=dia|turno`, `inicioTurno=HH:mm`, `horasTurno=8|12`, `equipo` y `gas`. El modo predeterminado es día; el turno exige hora y duración válidas. Las fechas imposibles, rangos invertidos o superiores a 93 fechas y formatos inválidos devuelven 400.

Ejemplo: `?desde=2026-01-01&hasta=2026-01-31&agrupacion=turno&inicioTurno=06%3A00&horasTurno=12&equipo=A&gas=CO`.

La ruta usa los guardas existentes de sesión, permiso de consulta del módulo y espacio activo. El programa se resuelve desde el contexto autenticado; no se acepta un programa arbitrario en los parámetros.

En **Análisis de gases → Jornadas → Registros por jornada**, seleccionar el rango superior y después Día calendario o Turno. Para turnos, ajustar duración y hora de inicio. La tabla muestra detector, inicio, fin, primera y última lectura, cantidad de registros y gases. Los cambios de selección descartan respuestas anteriores para evitar presentar resultados de otro rango.

Este entregable agrupa registros reales y presenta su resumen por jornada. Los indicadores de exposición, la simulación, el veredicto de conformidad y el registro de seguridad existentes conservan su semántica diaria; el selector no los recalcula por turno. La pantalla distingue expresamente ambos resultados. No introduce nuevos límites normativos ni cambia fórmulas de exposición.

## Verificación de desarrollo

```powershell
cd backend
npx.cmd jest --runInBand --reporters=default --testPathPatterns=analisis-datos-agrupacion-jornadas
npm.cmd run typecheck
```

La suite incluye validaciones de entrada y aislamiento del contexto. Con `DATABASE_URL` de pruebas se ejecutan además consultas PostgreSQL reales sobre datos sintéticos aislados: varios días, cambios de turno, medianoche, fin de rango, turnos de 8/12 horas, inicio con minutos, un mes, filtros, exclusión de pruebas y otro espacio. No escribe tablas de negocio. Sin `DATABASE_URL`, los casos SQL se omiten explícitamente. El workflow `analisis-datos.yml` incluye esta suite y proporciona PostgreSQL 18.

Para el retest, QA debe comprobar el selector y las filas en el navegador con datos conocidos, incluidos los límites 05:59:59/06:00 y 17:59:59/18:00, y citar el commit y la ejecución de CI correspondientes. No se registra aquí un veredicto de QA ni una aprobación del PR.

Verificación local del 01/12/2026: 19 pruebas de reglas y contexto aprobadas. Las siete pruebas SQL de Jest se omitieron por no disponer de conexión de pruebas en este entorno. Se comprobó por separado la consulta real, con las mismas lecturas sintéticas, en PostgreSQL 18 en modo monousuario: ocho comprobaciones aprobadas (día, noche, último día, 8 horas, gas, vacío, mes e inicio con minutos). Backend y frontend pasaron tipos y lint de los archivos modificados. Las suites nuevas de HU-15 y HU-19 también pasaron en la ejecución conjunta: 37 pruebas aprobadas y siete omitidas. Estas verificaciones locales no constituyen una ejecución de GitHub Actions ni una aprobación funcional de QA.

Se interrumpió una ejecución adicional de las suites existentes `exposicion-jornadas`, `qa-cp-jornada` y `qa-hu19-jornada`, que dependen de conexión a base, al no completar en este entorno. Esa regresión queda pendiente de CI; no se contabiliza como aprobada.

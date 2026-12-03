# SS-18 / HT-06 — Corrección de DEF-48 / SS-303

Fecha: 02/12/2026. Informe de entrada: SS-256, ronda 1 sobre `develop eb49e132`. Caso de retest: CP-386. Estas son verificaciones de desarrollo, no una aprobación de QA.

## Causa y corrección

Los filtros compartidos de Análisis de gases permiten `datetime-local`. `JornadasAgrupadas` recibía, por ejemplo, `hasta=2026-01-31T23:59` y el cliente lo enviaba sin adaptar al endpoint de agrupación, que exige fechas de calendario.

`obtenerJornadasAgrupadas` ahora utiliza `fechasCalendarioDeJornadas` antes de construir la consulta. Convierte ambos extremos del formato local válido a `YYYY-MM-DD`, sin pasar por `Date`, UTC ni otra zona horaria. Conserva los parámetros de detector, gas, modo, duración y comienzo de turno y no modifica el objeto original.

La adaptación se limita al cliente de **agrupación de jornadas**. Las consultas horarias conservan sus valores de fecha y hora. No se reescribe la consulta SQL ni se relaja la validación del backend: entradas inválidas siguen respondiendo 400.

El significado del rango no cambia: selecciona fechas de inicio de jornada. Para un turno de doce horas desde las 06:00, seleccionar Hasta 31/01/2026 23:59 incluye el turno iniciado el 31/01 a las 18:00 completo, hasta el 01/02 a las 06:00 exclusivo. No se corta en la medianoche del 31/01.

## Verificación de desarrollo

- **Backend focalizado: 3 suites, 39 pruebas aprobadas, sin omisiones.** Incluye las siete consultas SQL existentes de agrupación, reglas de entrada, exposición por jornada y cinco pruebas nuevas del controller HTTP con PostgreSQL.
- Las nuevas pruebas HTTP usan el normalizador de producción del cliente y el controller real, con la ejecución SQL de producción sobre filas sintéticas. Verifican respuesta 200 en día, turno de 8 y turno de 12 horas, conservación de las lecturas posteriores a medianoche del último turno y rechazo 400 de fechas imposibles o de un datetime sin convertir. La autenticación se sustituye por un contexto de prueba; no es una prueba de login real.
- **Frontend completo: 108/108 pruebas aprobadas.** Las cuatro pruebas nuevas cubren calendario, datetime-local, formato inválido y el recorrido del componente real `JornadasAgrupadas` por el cliente HTTP real, inspeccionando los parámetros enviados en ambos modos. Los hooks de React se controlan en ese caso; no es navegación de navegador.
- Typecheck frontend, ESLint de los archivos nuevos/modificados y `git diff --check`: sin errores. No hay cambios de lógica de producción en el backend ni migración nueva.
- Se intentó ejecutar la página montada con Playwright y Edge; Edge se cerró al arrancar en este entorno. No se contabiliza como prueba aprobada ni sustituye el retest de la página completa.

Desde frontend:

```powershell
npm.cmd test
npm.cmd run typecheck
```

Desde backend, con `DATABASE_URL` apuntando a PostgreSQL de pruebas:

```powershell
npx.cmd jest --runInBand --runTestsByPath src/modules/analisis-gases/analisis-datos-agrupacion-jornadas.spec.ts src/modules/analisis-gases/analisis-datos-ss18-http.spec.ts src/modules/analisis-gases/exposicion-jornadas.spec.ts
```

## Retest y entrega

### Regresión amplia equivalente al filtro del workflow

Se preparó una base PostgreSQL local temporal vacía con `drizzle-kit push --force` y `ci-preparar-base.ts`, y se lanzó el filtro actual de `analisis-datos.yml`. La ejecución no completó dentro del límite local de cinco minutos y no produjo un recuento final completo. La base temporal se eliminó al terminar.

Entre los fallos observados quedaron:

- `qa-cp-registro.spec.ts`: generación de PDF sin contexto de organización.
- `qa-cp-importacion.spec.ts`: una expectativa conserva la cita antigua de O₂, mientras el producto devuelve la fuente aclarada de SS-17.
- `qa-hu23-flota.spec.ts`: la prueba de volumen de 160 detectores agotó su límite de 240 segundos; su cierre también agotó el límite del hook.

Estos fallos no corresponden al envío de fechas corregido por DEF-48. No se alteraron esas pruebas, no se omitieron suites para producir un resultado verde y no se presenta esta ejecución incompleta como CI aprobado. El DoD global requiere resolver o verificar esos fallos y enlazar una ejecución real sobre el SHA publicado.

1. Publicar backend y frontend del commit corregido y enlazar PR/commit y el resultado real de GitHub Actions. La nueva suite `analisis-datos-ss18-http.spec.ts` queda incluida en el filtro existente de `analisis-datos.yml`.
2. Con un usuario autorizado, abrir **Análisis de gases → Jornadas**, elegir el detector y Desde 01/01/2026, Hasta 31/01/2026 23:59.
3. Verificar filas por Día calendario y después Turno, inicio 06:00 y duración de 12 horas. Repetir con 8 horas.
4. En la red, verificar `desde=2026-01-01` y `hasta=2026-01-31`, respuesta 200 y conservación del último turno nocturno con las lecturas posteriores a medianoche. Probar cambio de rango y una fecha inválida.

La aprobación visual de CP-386 y el resultado remoto de CI siguen pendientes. OBS-213 permanece como observación informativa de trazabilidad; esta entrega no inventa una revisión de PR ni un run remoto en verde.

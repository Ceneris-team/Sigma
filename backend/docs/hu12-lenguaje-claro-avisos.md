# HU-12 — lenguaje claro y avisos agrupados

Entrega de desarrollo: 01/12/2026. Rama local: develop.

Actualización 02/12/2026: [corrección de ronda 1 SS-17 / SS-253](ss-17-correccion-ronda1.md). Resuelve DEF-40 a DEF-44 y aclara OBS-205. Para datos existentes requiere aplicar la migración 0148 en el entorno de pruebas; los resultados históricos de este documento corresponden a la entrega inicial.

## Implementación por criterio

| Criterio | Comportamiento |
|---|---|
| Nombres y siglas | STEL, TWA, EPP, LEL y PPM tienen nombre y definición en el diccionario común. El glosario ahora muestra «Siglas y unidades» incluso sin lecturas o selección; los indicadores conservan sus ayudas contextuales. |
| Avisos agrupados | El bloque se identifica como «Avisos sobre los datos», muestra el total y explica que los prioritarios aparecen primero. Conserva dos visibles por gravedad y todos los restantes en el desplegable de observaciones. Con cero avisos no se muestra el bloque. El texto de muestreo pasa a «Faltan lecturas en parte del periodo». |
| Norma y equipo | El panel identifica «Norma o fuente aplicada» con la fuente guardada del gas. Si falta, mantiene la indicación de fuente pendiente; no atribuye una norma inventada. Los indicadores y gráficos usan límites vigentes; los límites del equipo se consultan en Configuración, con los permisos existentes. |

Se reutilizan Sigla, el diccionario, la agrupación y la separación de límites
existentes. No se cambian cálculos, valores normativos, alarmas ni permisos.
Los valores del modo simulación siguen identificados por su presentación actual.

## Comprobaciones realizadas

- Typecheck frontend: aprobado.
- ESLint de los cuatro archivos TSX modificados: sin errores ni avisos.
- `node --test "app/**/avisos-calidad.test.mjs"`, desde frontend: 5/5 aprobadas
  (límite de visibles, gravedad, orden estable, conservación y títulos).
- Render real mediante ReactDOMServer de AvisosAgrupados: cabecera y total,
  dos prioritarios, restantes plegados con `aria-expanded=false` y ningún bloque
  vacío comprobados. Es una comprobación de render, no de interacción en navegador.
- Suites backend `analisis-datos-comunicacion.spec.ts` y
  `analisis-datos-umbrales-referencia.contrato.spec.ts`: 28 aprobadas, 2 omitidas
  por no disponer de conexión SQL. No se cuentan las omitidas como aprobadas.

## Escenarios pendientes para QA

| Escenario | Resultado esperado |
|---|---|
| Abrir Ayuda y glosario sin datos; elegir Glosario | Las cinco siglas muestran su nombre y definición sin exigir importación. |
| Consultar STEL/TWA con datos | Nombres completos y ayuda accesible por foco/toque; explicación correspondiente a la selección. |
| Cero, uno, dos y más de dos avisos | Sin bloque vacío; total correcto; máximo dos visibles y resto desplegable, sin pérdida. |
| Mezcla de gravedad | Los prioritarios siguen visibles; las advertencias no se confunden con ausencia de riesgo. |
| Abrir y cerrar observaciones con teclado y móvil | El control responde y su estado expandido coincide con lo mostrado. |
| Gas con fuente y gas sin fuente | Se muestra la fuente real o su ausencia; no se atribuye una plantilla por defecto. |
| Usuario lector | Consulta resultados y glosario; no obtiene permisos de configuración nuevos. |
| Usuario configurador | Consulta los límites del equipo en Configuración; no se dibujan como límites normativos en los resultados. |
| Cambiar de gas, equipo y espacio | La fuente, las ayudas y los avisos corresponden a la selección actual. |

No se ejecutó E2E de navegador ni una prueba nueva del despliegue. Antes de pasar
a QA: publicar la entrega, desplegarla en su entorno y adjuntar PR/revisión y CI.
La aceptación de QA/PO sigue pendiente. No se generaron veredictos de QA ni se
modificó su subtarea. La entrega inicial no requería migración; la corrección de ronda 1 añade 0148 para actualizar la cita heredada de oxígeno.

# SS-19 / HU-15 — Corrección de la ronda 1 de QA

Fecha: 02/12/2026. Informe de entrada: SS-254 sobre `develop eb49e132`; casos CP-361, CP-362, CP-364 y CP-366. Estas son verificaciones de desarrollo, no el veredicto de QA.

## Hallazgos corregidos

| Hallazgo | Corrección | Resultado esperado del retest |
|---|---|---|
| DEF-45: registro corto o interrumpido sin aviso | La calidad de los gases que aplican a exposición incluye la cobertura mínima de 360 min medidos del TWA. El Panel y Jornadas reciben el mismo motivo con los minutos observados y requeridos. | Dos horas continuas pueden cubrir el 100 % de su registro, pero muestran que 120 min no alcanzan los 360 necesarios. Un corte de tres horas en ocho horas tampoco queda oculto por su cobertura relativa superior al 50 %. |
| DEF-45: jornada «Conforme» pese a calidad insuficiente | El veredicto usa los motivos de disponibilidad, cobertura y cadencia de cada gas, no solo el mínimo de una hora. Se mantiene la prioridad de las alarmas y del TWA excedido confiable. | Sin alarmas, una jornada con estos motivos es «Incompleta». O₂ y LEL no reciben el requisito TWA de seis horas. |
| DEF-46: el Panel oculta el día incompleto | `serie.calidad.motivos` reúne los motivos de todas las jornadas con fecha ISO cuando el rango incluye varios días. Los escalares y la disponibilidad de la referencia conservan su significado anterior. | El día de 40 min se identifica como `2026-11-26: Indicadores no disponibles…40 min…60 min medidos`, aunque la referencia sea el día completo anterior. |
| DEF-46: descanso nocturno contabilizado como ausencia de lecturas | El porcentaje mostrado en el Panel usa la suma de periodos y minutos medidos de las jornadas. Los cortes dentro de una jornada siguen reduciendo la cobertura. | Ocho horas y cuarenta minutos de registros continuos de dos días se comparan con 520 min de sus jornadas, no con las 16 horas nocturnas intermedias. |
| DEF-40, compartido con SS-17 | El respaldo de muestreo reconoce motivos con fecha y el nuevo motivo TWA. La insuficiencia relativa y la mínima del TWA se explican juntas cuando coinciden. | Un motivo de cobertura por jornada, sin repetirlo como otro aviso del frontend. El aviso de cadencia se conserva. |

## Reglas de calidad

- Disponibilidad: se conserva el mínimo configurado de 60 min medidos, por defecto. Si no se alcanza, el motivo de indisponibilidad es suficiente; no se añade otro aviso TWA sobre esos mismos minutos.
- Con indicadores disponibles, un gas de exposición con menos de 360 min medidos genera el motivo TWA, aun con cobertura del registro del 100 %. Exactamente 360 min cumple este requisito; la cadencia también debe ser adecuada.
- Si además la cobertura relativa es inferior al 50 %, un único motivo indica los minutos medidos frente al periodo y el mínimo para el TWA.
- O₂ y LEL se evalúan por valores instantáneos; conservan sus controles de disponibilidad y cadencia. No se les exige una cobertura TWA.
- La simulación de una jornada más larga no agrega minutos medidos ni elimina sus avisos.
- Son reglas de calidad de datos del producto; no se cambian dosis, concentraciones, límites normativos, umbrales configurados ni permisos.

## Verificación realizada

- **Backend: 9 suites, 149 pruebas aprobadas, 0 fallos y 0 omisiones.** Incluye cálculos, veredictos, paridad con SQL y tres casos nuevos de integración de importación CSV con las consultas reales `serie`, `seguridad` y `jornadas`.
- PostgreSQL 18.4 en una base temporal local creada para esta verificación, con esquema de Drizzle y preparación de CI. La base temporal se eliminó al terminar. No se modificaron datos de producción.
- **Frontend: 100/100 pruebas aprobadas**, incluidas las regresiones de SS-17 y cuatro casos nuevos sobre periodos por jornada y ausencia de avisos duplicados.
- Typecheck de backend y frontend y ESLint de los archivos modificados: sin errores. `git diff --check`: sin errores.
- Las dos suites nuevas del backend se llaman `analisis-datos-ss19*.spec.ts`, por lo que las selecciona el filtro actual de `analisis-datos.yml`. Las pruebas del frontend se incluyen en `npm test`.
- Dos controles SQL anteriores que esperaban «Conforme» usan ahora registros completos de ocho horas. Los nuevos casos conservan registros cortos e interrumpidos y exigen que sean «Incompleta»; no se omiten esos escenarios.

No se ejecutó E2E en Edge ni una ejecución remota de GitHub Actions. Los scripts `qa-ss19-cobertura-cadencia.spec.ts` y `qa-ss19-ui.cjs` citados por QA no estaban disponibles en el repositorio local; no se cambiaron sus `it.failing` ni el informe de QA. Las pruebas añadidas usan aserciones ordinarias.

## Reproducción

Desde backend, con `DATABASE_URL` de una base **exclusiva de pruebas ya preparada**:

```powershell
npx.cmd jest --runInBand --runTestsByPath src/modules/analisis-gases/analisis-datos-ss19.spec.ts src/modules/analisis-gases/analisis-datos-ss19-sql.integration.spec.ts src/modules/analisis-gases/analisis-datos-calidad-jornada.spec.ts src/modules/analisis-gases/calidad-medicion.spec.ts src/modules/analisis-gases/analisis-datos-veredicto.spec.ts src/modules/analisis-gases/exposicion/exposicion.service.spec.ts src/modules/analisis-gases/exposicion/exposicion.paridad.spec.ts src/modules/analisis-gases/exposicion-jornadas.spec.ts src/modules/analisis-gases/analisis-datos-comunicacion.spec.ts
npm.cmd run typecheck
```

Desde frontend:

```powershell
npm.cmd test
npm.cmd run typecheck
```

No requiere migración. Publicar backend y frontend, adjuntar el commit/PR y el enlace real de CI y solicitar retest a 1440 y 375 px de los cuatro casos indicados, tanto en Panel como en Jornadas. Comprobar también O₂/LEL, ausencia de duplicados y prioridad de alarmas.

OBS-208 se mantiene como decisión del PO: no se modifica `campo.fichas_revisar` ni se concede acceso al monitorista o a solo lectura. El retest debe usar un rol con acceso al módulo, como el supervisor utilizado por QA. OBS-204 requiere evidencia de entrega y revisión; no se declara resuelta mediante pruebas locales.

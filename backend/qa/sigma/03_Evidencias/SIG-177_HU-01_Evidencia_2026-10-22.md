# SIG-177 · HU-01 · Validar criterios de aceptación, flujos y errores

Fecha: 22/10/2026. SIGMA Sprint 1. Jira: SIG-177 (validación de HU-01 «Calcular el TWA de cada jornada»;
subtareas SIG-174, SIG-175 y SIG-176). Rama `jorge`, sobre `e1b8ea1`.

**Veredicto: HU-01 cumple sus cuatro criterios de aceptación. No hay defectos abiertos.**

## Qué se ejecutó

- `qa-cp-exposicion.spec.ts`: **32/32** contra PostgreSQL real (hoja de control en VALUES, sin leer ni escribir tablas).
  Resultado en `SIG-177_HU-01_Sprint1_2026-10-22.json`.
- Regresión de toda la carpeta `monitoreo`: **446 en verde, 1 en rojo, 19 suites** (ver «Fuera de HU-01»).
  Resultado en `SIG-177_HU-01_Sprint1_2026-10-22_regresion.json`.
- `npm run build`: código de salida 0.

## Criterios de aceptación

| # | Criterio | Prueba | Resultado |
|---|---|---|---|
| 1 | El TWA de un día es igual solo o dentro de un rango de varios días | «el TWA de un día no cambia porque la consulta abarque más días» (día 24: 4.375 ppm solo y en rango de dos días); «con jornadas de 7 h y 12 h, cada día acaba en su propio TWA, solo o en el rango» (curva del 24: 4.375 solo y en rango; del 25: 4) | **Cumple** |
| 2 | Se usa `twa_cobertura` como divisor | «SIG-27: serie() devuelve el mismo TWA usando la cobertura del día, no el periodo consultado»; `analisis-datos.service.ts` toma `twa.cob` como `twa_cobertura` y calcula `horasJornada(twaJornada ?? periodo_min)` | **Cumple** |
| 3 | La prueba `it.failing` de CP-013 pasa a prueba normal en verde | CP-013 tiene 6 pruebas con `it(...)`, todas en verde. Ningún `it.failing` en `qa-cp-exposicion.spec.ts` (los que quedan en el repositorio son de HU-16, otra historia) | **Cumple** |
| 4 | El caso de regresión usa la jornada del ejemplo (4.375 frente a 2.1875 ppm) | Jornada del 24/08/2026, 06:00–13:00, a 5 ppm: 126000 ppm·s / 28800 s = 4.375 ppm; con el divisor antiguo del rango (57600 s) daba 2.1875 ppm. La prueba afirma ambos valores | **Cumple** |

## Flujos y errores

| Flujo | Resultado |
|---|---|
| Día solo frente a rango de varios días | Mismo TWA (criterio 1) |
| Día de 7 h y día de 12 h en el mismo rango | Cada curva acaba en su propio TWA; ya no cae de 4.375 a 2.92 ppm |
| Jornada de 5 h (menos de 6 h de cobertura) | El TWA sale pero se marca no confiable (CP-014); no se oculta |
| Día con más dosis pero sin 6 h de cobertura | No se elige como día del TWA (CP-013) |
| Jornada por encima de 8 h | Se divide entre las horas reales, no entre 8 |
| KPI, gráfico y asistente | Mismo TWA (2.19 ppm en los tres) |

## Por subtarea

| Subtarea | Qué se verificó | Resultado |
|---|---|---|
| SIG-174 · Revisar el cálculo TWA y reproducir el caso de la jornada | Caso 4.375 / 2.1875 reproducido y afirmado en CP-013 | Cumple |
| SIG-175 · Corregir el divisor usando `twa_cobertura` | Corrección `b2faa92`; criterio 2 | Cumple |
| SIG-176 · Integrar las consultas de un día y de varios días | Corrección `009f1ae` de la curva; criterio 1 | Cumple |

## Fuera de HU-01

`qa-cp-sprint2.spec.ts › CP-048 › el registro no se puede corregir ni borrar después` (HU-17) falla en esta base
local: `auditoria_acciones` no tiene el trigger `trg_proteger_auditoria`, que crea la migración
`0110_auditoria_acciones_inmutable.sql`. Es del entorno y no toca el TWA. No se aplicó la migración para no
modificar la base sin aviso.

## Lo que no se probó

- Los datos son sintéticos; no se hizo una importación real de Excel ni una corrida en navegador.
- La prueba de `serie()` comprueba el montaje de la respuesta del servicio, no es una prueba HTTP.

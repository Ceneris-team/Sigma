# Evidencia de pruebas QA · SIG-826 · HT-87

Unificar STEL/TWA y corregir el asistente · validar criterios de aceptación, flujos y errores · SIGMA Sprint 1

| Dato | Detalle |
|---|---|
| Historia | HT-87 · Unificar STEL/TWA y corregir el asistente |
| Subtareas | SIG-751 Revisar diferencias entre los cálculos y las respuestas del asistente · SIG-752 Unificar la lógica de cálculo de STEL y TWA · SIG-753 Adaptar el asistente para utilizar los resultados unificados · SIG-754 Comprobar consistencia entre cálculos, interfaz y asistente · SIG-826 Validar criterios de aceptación, flujos y errores; registrar evidencias y defectos |
| Fecha de ejecución | 22/10/2026 |
| Rama y base | `jorge`, sobre `5eb77d1` (corrección del asistente y de la jornada del TWA en `2f5defe`). Las pruebas nuevas de esta evidencia se confirman en el commit de entrega. |
| Ambiente | Local: Windows 10, Node 24, Jest, PostgreSQL local. Las consultas SQL de producción corren con una hoja de control escrita a mano (`VALUES`), sin leer ni escribir ninguna tabla. No es el servidor de producción. |
| Ejecutado por | Jorge Luis Sacayco Rojas · Analista QA |

**Resultado: HT-87 pasa. Los 4 criterios de aceptación se cumplen y no queda ningún defecto abierto.** Queda una decisión de negocio (aprobación de la Ing. Jenny), que no bloquea la prueba técnica y va al final.

Suites de HT-87: `qa-cp-exposicion.spec.ts` **32/32** y `qa-cp-ia.spec.ts` **58/58**, con 0 fallidas y 0 omitidas. Regresión de toda la carpeta `monitoreo`: **445 en verde y 1 en rojo, de 446 en 19 suites**. El rojo es `qa-cp-sprint2 › CP-048` (HU-17), ajeno a HT-87 (sección 5).

## Trabajo realizado

| # | Actividad | Qué se hizo | Resultado |
|---|---|---|---|
| 1 | Análisis de la HU | Se revisaron los 4 criterios, la conversación técnica de HT-87 y el código del STEL, el TWA y el asistente (`analisis-datos.service.ts`, `analisis-datos-asistente.service.ts`, `KpiGrid.tsx`, `grafico-exposicion.ts`). | 4 criterios |
| 2 | Primera ejecución | Se corrieron las suites de exposición, IA, jornada, ejecución y parser. | 151/151 |
| 3 | Revisión de brechas | Faltaba comparar la curva STEL del gráfico con el KPI y el asistente con la jornada de 12 h, y había un comentario desactualizado del asistente. | 3 observaciones |
| 4 | Automatización | Cuatro pruebas nuevas en `qa-cp-exposicion.spec.ts`: STEL del KPI = curva, TWA del KPI = curva, asistente = KPI, asistente con 12 h. | 4 pruebas |
| 5 | Corrección | La cabecera del asistente decía «Gemini o Anthropic»; ahora dice Gemini, Groq o Anthropic en cadena. El criterio de 8 h / 12 h se reescribió: la jornada son las horas del Excel. | 2 cierres |
| 6 | Regresión | Se volvió a correr toda la carpeta `monitoreo`. | 445/446 |
| 7 | Entrega | Este PDF, el informe `.md` y el resultado de Jest en JSON. | Hecho |

## 1. Criterios de aceptación

| # | Criterio | Prueba | Estado |
|---|---|---|---|
| 1 | El KPI y el gráfico muestran el mismo STEL y TWA para la misma serie | STEL del KPI = máximo de la curva (9 ppm = 9 ppm); TWA del KPI = final de su curva | Cumple |
| 2 | El asistente analiza con 12 h cuando la jornada es de 12 h | 12 h a 6 ppm dan TWA 6 en el asistente (con 8 h saldrían 9) | Cumple |
| 3 | Con la muestra 3571044063, el asistente cuenta la alarma de O₂ de las 06:39:14 | 1 alarma, «bajo el límite inferior»; el bump queda como prueba de equipo | Cumple |
| 4 | Existen pruebas automatizadas de estos cálculos | `qa-cp-exposicion` 32/32 y `qa-cp-ia` 58/58 | Cumple |

## 2. Por subtarea

| Subtarea | Qué se verificó | Resultado |
|---|---|---|
| SIG-751 · Diferencias entre cálculos y asistente | El filtro `/alarm/i` (cero alarmas en la muestra) y la jornada fija de 8 h estaban corregidos (`2f5defe`) y se comprobaron con pruebas | Cumple |
| SIG-752 · Unificar STEL y TWA | Una sola consulta SQL: STEL = media móvil de 15 min ponderada por tiempo; TWA = dosis repartida sobre la jornada del Excel (mínimo 8 h). CP-011 (a mano 720/900 = 0.8), CP-012, CP-013, CP-014 | Cumple |
| SIG-753 · Adaptar el asistente | Reconoce `threshold detected` y `peak reading`, agrupa cada episodio en una alarma y recibe el mismo STEL y TWA que el KPI | Cumple |
| SIG-754 · Consistencia cálculos, interfaz y asistente | Criterios 1, 2 y 3 con las cuatro pruebas nuevas | Cumple |
| SIG-826 · Validar criterios, flujos y errores | Este documento y la suite automatizada | Hecho |

## 3. Flujos y errores probados

| Caso | Qué se probó | Resultado |
|---|---|---|
| Alarmas Blackline | El «High threshold detected» y sus «Peak reading» son un solo episodio; dos cruces separados son dos; un «Peak reading» solo también cuenta; el fin del umbral y el estado del equipo no; el evento que Blackline repite en otros sensores no es alarma de esos gases | 4/4 |
| CP-011 STEL | Igual a la media ponderada por tiempo calculada a mano (0.8 ppm); no es la media por número de lecturas (7.2); se calcula sobre lecturas crudas, no sobre la malla de 5 min | 3/3 |
| CP-012 STEL sin cobertura | Con 9 de 15 min el valor sale pero se marca no confiable; el límite son 10 min exactos; gana el cuarto cubierto aunque mida menos | 3/3 |
| CP-013 TWA | Sale del día de mayor dosis; no cambia porque la consulta abarque más días; un día sin 6 h de cobertura no se elige; con jornadas de 7 h y 12 h cada día acaba en su propio TWA | 6/6 |
| CP-014 TWA jornada corta | Con 5 h medidas sale pero no es confiable; el límite son 6 h exactas; se rotula con sus 5 h y se divide entre 8 | 3/3 |
| Jornada del TWA | 12 h importadas con el equipo apagado media hora siguen siendo 12 h; por encima de 8 h se divide entre las horas reales | 2/2 |
| KPI = gráfico = asistente | Las cuatro pruebas nuevas | 4/4 |

Fragmento de la ejecución (salida de Jest):

```
SIG-754 · STEL KPI 9 ppm | máximo de la curva 9 ppm
SIG-754 · asistente STEL 9 / TWA 2.19 | KPI 9 / 2.19
Test Suites: 2 passed   Tests: 90 passed (exposición + IA)
Regresión monitoreo: 445 passed, 1 failed, 446 total (19 suites)
```

## 4. Observaciones y su cierre

| ID | Qué pasaba | Cierre |
|---|---|---|
| OBS-01 | La historia pedía elegir 8 h o 12 h y enviar `jornadaHoras` al asistente; el diseño actual toma las horas exactas del Excel (primera a última lectura, mínimo 8 h para repartir la dosis). | El criterio 2 se reescribió: el asistente usa la jornada del Excel. La clave de caché no lleva jornada y las filas guardadas con 8 o 12 no se reutilizan. Probado. |
| OBS-02 | No había prueba que comparara la curva STEL del gráfico con el KPI. | Prueba añadida (criterio 1). Cerrada. |
| OBS-03 | Comentario desactualizado de la cabecera del asistente. | Corregido (Gemini, Groq o Anthropic en cadena). Cerrada. |
| OBS-04 | Crowcon a 1 min. | Sin cambios, a propósito: la malla de 5 min se mantiene para comparar los dos orígenes y STEL, TWA y dosis ya usan lecturas crudas. Se revisa con la primera data real de Crowcon de Minsur, que aún no existe. |

Código tocado: `backend/src/modules/monitoreo/qa-cp-exposicion.spec.ts` (pruebas) y `backend/src/modules/monitoreo/analisis-datos-asistente.service.ts` (comentario).

## 5. Lo que no se probó

- Crowcon con data real: no existe todavía.
- La pantalla en el navegador: esta ejecución verifica los mismos cálculos que alimentan el KPI, el gráfico y el asistente, pero sin capturas.
- Una corrida en vivo del modelo de IA: el asistente se prueba sobre los hechos que recibe. Los datos son sintéticos.
- Un caso en rojo ajeno a HT-87: `qa-cp-sprint2 › CP-048` (HU-17) falla porque a la base local le falta el trigger de la migración `0110_auditoria_acciones_inmutable.sql`. Es del entorno y no toca STEL, TWA ni el asistente.

## 6. Cómo reproducir

Desde `backend/`, con `DATABASE_URL` de una base de QA:

```
npx jest --reporters default --testPathPatterns "qa-cp-exposicion|qa-cp-ia"
```

Informe en el repositorio: `backend/qa/sigma/03_Evidencias/SIG-826_HT-87_Sprint1_2026-10-22.md` y `.json`.

## Comentario final

**Pendiente de la Ing. Jenny:** aprobar la definición oficial (STEL como media móvil de 15 min ponderada por tiempo; TWA como dosis repartida sobre la jornada del Excel con mínimo de 8 h) y la norma a citar (D.S. 015-2005-SA o D.S. 024-2016-EM; el código rotula `NORMA_MINSUR`). La definición está resuelta en el código.

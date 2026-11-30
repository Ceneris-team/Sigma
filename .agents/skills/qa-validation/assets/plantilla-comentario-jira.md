# Plantilla · Comentarios Jira

## Consolidado de la HU o HT

**{CLAVE} · {HU} · {TÍTULO} | {Sí pasa / No pasa} · {VEREDICTO QA}**

**Estado Jira propuesto** · {estado y condición de cierre}

Ronda {N} · {fecha} · `{rama}` @ `{sha}` · QA {responsable} · Evidencia {subtarea QA o referencia}

**Título del ticket** · {clave y título verificado o título propuesto}

**Descripción** · {objetivo y comportamiento que debe cumplir la historia}

{Veredicto general: Sí pasa o No pasa. Identifica el criterio que determina el cierre. Para No pasa incluye CA/RQ, DEF y CP cuando apliquen, esperado, observado, frecuencia, impacto y condición de retest.}

**Resultados** · {diseñados} diseñados · {aprobados} aprobados · {fallidos} fallidos · {bloqueados} bloqueados · {pendientes} pendientes. Cobertura diseñada {x} % y ejecutada-aprobada {y} %.

| Ronda | Fecha | Rama y SHA | Resultado | Hallazgos |
|---|---|---|---|---|
| {N} | {fecha} | {rama y SHA comprobados} | {veredicto y casos aprobados} | {hallazgos y cambios de estado} |

| Criterio | Resultado | Casos |
|---|---|---|
| {CA/RQ o transversal} | {resultado y comportamiento comprobado} | {CP} |

| Subtarea | Esperado | Observado | Veredicto | Justificación | Estado Jira propuesto |
|---|---|---|---|---|---|
| {CLAVE-SUBTAREA} · {título} | {criterio aplicable} | {hecho comprobado} | {Pasa / No pasa / Pendiente} | {relación con el criterio, CP, CA/RQ y EV} | {estado} |

Si expones un caso por separado, usa los mismos cuatro campos.

**Defectos, observaciones y actividades vinculadas**

| Actividad o hallazgo | Esperado | Observado | Veredicto | Justificación |
|---|---|---|---|---|
| {DEF/OBS/CLAVE} · {título y vínculo Jira si aplica} | {comportamiento o condición esperada} | {hecho, frecuencia y estado Jira observado si se conoce} | {fallido, retest aprobado, observación abierta u otro resultado aplicable} | {caso y evidencia, impacto sobre el cierre y acción concreta} |

Omite el bloque si no hay defectos, observaciones ni actividades vinculadas.

| Pruebas | Resultado |
|---|---|
| {prueba o herramienta} | {conteos con su unidad y alcance, fallos esperados o de entorno cuando apliquen} |

**Conclusión y cierre** · {criterios aprobados, impedimentos, acciones de corrección y casos a repetir}

**Informe y evidencia** · {PDF, versión y ubicación} · {EV y salidas originales o ruta del inventario}

## Actividad Jira que requiere acción

Para Bugs, usa el bloque completo de la [plantilla de Bug](plantilla-bug.md). Usa el siguiente bloque para las demás actividades.

**Acción** · {Crear / Actualizar / Reabrir} · {tipo, clave existente si aplica y vínculo con la historia}

**Título** · {nombre listo para Jira}

**Descripción** · {escenario, pasos o comandos, esperado, observado, frecuencia comprobada, evidencia, impacto y condición de retest}

Repite el bloque para cada actividad que requiere acción, incluidas las observaciones técnicas. Si la ronda no requiere acciones Jira, indícalo.

## Comentario individual por subtarea

**{CLAVE-SUBTAREA} · {título} | {Pasa / No pasa / Pendiente}**

**Estado Jira propuesto** · {estado y motivo}

{CLAVE} · {HU} · Ronda {N} · {fecha} · `{rama}` @ `{sha}`

- **Criterios y casos** · {CA/RQ y CP comprobados, por resultado}
- **Justificación** · {esperado y observado. Si falla, incluye frecuencia e impacto. Si queda pendiente, indica el impedimento y la decisión requerida.}
- **Evidencias** · {EV, herramienta y archivo original que respalda el resultado}
- **Acción** · {cierre, corrección o retest y casos concretos} · {DEF/OBS y ticket relacionado, si aplica}

Repite el bloque para cada subtarea en el orden visible de Jira o de la captura indicada por el usuario.

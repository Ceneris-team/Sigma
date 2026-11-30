# Fases 10–11 — Workflow y comentarios en Jira

## Estados (parámetro `estados_jira`)
| Situación | Estado recomendado |
|---|---|
| Validación pendiente | Por hacer |
| Análisis | Revisión |
| Diseño y automatización | En curso |
| Ejecución | En testeo |
| Impedimento | Bloqueado (o bandera) |
| Corregido pendiente de retest | En testeo |
| Evaluación concluida | Listo / Terminado |

**Terminado ≠ Aprobado.** No cambies estados ni cierres tickets sin autorización: recomiéndalo.

## Comentarios
- Entrega en el chat el consolidado completo para la HU o HT con cualquier veredicto, listo para pegar. Incluye los comentarios individuales según el flujo del proyecto. Usa [la plantilla de comentarios](../assets/plantilla-comentario-jira.md) y conserva la misma secuencia visible de Jira que en el PDF. Si hay actividades vinculadas, preséntalas después de las subtareas y conserva el sentido de cada vínculo.
- Abre el consolidado con **Sí pasa** o **No pasa**, el veredicto QA y el estado Jira propuesto. Coloca debajo la ronda, fecha, rama, SHA, responsable QA y referencia de evidencia. Escribe los campos **Título del ticket** y **Descripción** para la historia principal. Usa el título de Jira cuando esté verificado. Si falta, marca el título como propuesto y redacta la descripción con el objetivo y los criterios conocidos.
- Usa el formato de la plantilla para incluir las rondas verificadas, los criterios de aceptación, las subtareas, los hallazgos y actividades vinculadas, y los resultados por prueba o herramienta. Conserva las cifras y su unidad original. Identifica pruebas con fallo esperado, fallos de entorno y controles hechos en otro SHA cuando apliquen. En la conclusión indica qué determina el cierre y compártelo con el enlace al PDF y la referencia de evidencias. Si el usuario da un consolidado como ejemplo de formato, toma los datos del ticket que está en revisión.
- Usa siempre cuatro campos explícitos en este orden para cada subtarea, caso descrito por separado, defecto y observación: **Esperado**, **Observado**, **Veredicto** y **Justificación**. En Esperado cita el criterio o la condición aplicable. En Observado registra el hecho comprobado o indica si falta ejecutarlo. En Veredicto indica el resultado QA o el estado del hallazgo. En Justificación explica cómo la evidencia sostiene ese resultado e incluye los CP, CA/RQ y EV disponibles.
- Muestra el estado Jira propuesto aparte del veredicto QA. En defectos y observaciones indica el impacto sobre el cierre. Si la observación es documental, identifica el texto observado, su relación con el alcance aprobado y la acción concreta. Si una actividad vinculada también es un defecto del informe, presenta su vínculo en el bloque del defecto para evitar repetirlo.
- Si el cierre es **No pasa**, señala el requisito incumplido o sin evidencia, el resultado esperado y observado, la frecuencia cuando aplique, el impacto y la condición para levantar el bloqueo. Aplica el mismo detalle en el comentario de la subtarea afectada.
- Después del consolidado, incluye en el chat los campos **Título** y **Descripción** por cada actividad que requiere una acción en Jira. Esto incluye observaciones técnicas y regresiones confirmadas aunque los criterios funcionales hayan pasado. Indica si se propone crear, actualizar o reabrir, con la clave existente cuando esté verificada y el sentido del vínculo. La descripción explica el esperado, el observado, los pasos o comandos, la frecuencia comprobada, la evidencia, el impacto y la condición de retest. Si pertenece a otra historia, indica su clave. Para un Bug, usa la [plantilla de Bug](../assets/plantilla-bug.md) y verifica que todos sus campos queden dentro de **Descripción**, listos para copiar de una vez. Aplica el mismo formato en el chat y el archivo de comentarios cuando exista. Si ninguna actividad necesita acción, indícalo. El PDF y los archivos complementan la entrega en el chat.
- Sin acceso a Jira (lo normal): entrega el texto listo para pegar. Con un conector de Jira disponible, publica solo con autorización explícita y verifica que quedó publicado.
- **Nunca afirmes haber publicado algo que no se hizo y verificó.**

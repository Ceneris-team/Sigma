# Fase 9 — Hallazgos y defectos

## Tipo de actividad
| Hallazgo | Acción recomendada |
|---|---|
| Defecto nuevo y reproducible | Crear Bug y vincularlo; registrar DEF-nn |
| Defecto ya registrado | Actualizar el Bug y la fila DEF-nn |
| Defecto cerrado que reaparece | Recomendar reapertura |
| Implementación incompleta | Devolver la subtarea a desarrollo |
| Trabajo técnico sin defecto | Crear HT o subtarea |
| Infraestructura o ambiente | HT para DevSecOps |
| Error de automatización QA | Subtarea QA |
| Regla ambigua | Decisión del PO (OBS-nn, tipo «Decisión del PO») |
| Mejora no exigida | OBS-nn o propuesta de HU/HT |
| Dependencia pendiente | Vincular y marcar bloqueo (IMP-nn) |

No crees tickets redundantes: consolida fallos con la **misma causa raíz comprobada**.

## Investigación
Fundamento del esperado → reproducir con frecuencia → descartar ambiente/automatización → módulo, archivos, endpoints, commits → impacto → severidad y prioridad → responsable sugerido → solución verificable. Marca **causa confirmada** vs **hipótesis**. El autor del commit no es necesariamente el responsable.

## Severidad (marco §3; el marco del repo prevalece)
| Severidad | Criterio |
|---|---|
| Crítica | Datos de un programa visibles para otro, pérdida de datos, o cálculo normativo que da una exposición menor que la real |
| Alta | Un requisito del cliente no se cumple y no hay alternativa en la pantalla |
| Media | Se cumple con un rodeo, o falla en un caso poco frecuente |
| Baja | Presentación, textos, nada que cambie un dato |

**Fallo de aislamiento entre programas = siempre Crítica** (`aislamiento: true` en el JSON lo valida). Prioridad = severidad ajustada por exposición y fecha; la final la decide el equipo o el PO.

## Instrucciones exactas para Jira (por hallazgo)
¿Crear ticket? · tipo · proyecto · ticket principal y subtarea · título y descripción completos (plantilla) · responsable · severidad y prioridad · estado inicial y etiquetas · evidencias a adjuntar · vínculo («bloquea» / «se relaciona con») · ¿impide el cierre? · acciones posteriores de QA.

Usa la [plantilla de Bug](../assets/plantilla-bug.md) para cada alta, actualización o reapertura. Dentro de **Descripción**, escribe los estados como campos separados. En **Estado Jira actual**, usa el estado verificado del Bug, «Alta propuesta» para un Bug nuevo o «Pendiente de verificar» si la clave o el estado son desconocidos. Si se conoce el estado de la HU/HT, identifícalo por su propia clave. En **Estado Jira propuesto**, usa el nombre aplicable del tablero y aclara si es inicial o una transición sugerida.

En **Contexto** incluye la historia, el criterio o caso, el entorno, la rama, el SHA y los pasos reproducibles. Usa **Nombre** para el nombre breve del hallazgo. Documenta la frecuencia en **Observado** cuando corresponda y el impacto, severidad, prioridad y efecto sobre el cierre en **Veredicto**. Sustenta **Justificación** con casos y evidencias, e indica el retest y el sentido del vínculo. Si la regresión reproduce un defecto de otra historia, dirige el borrador a esa historia e identifica la clave del Bug y el registro QA cuando estén verificados.

## Formatos (solo en `assets/`)
- Bug: `assets/plantilla-bug.md` · título `[BUG][{CLAVE}] [Módulo] - [Comportamiento incorrecto específico]`
- Tarea técnica: `assets/plantilla-tarea-tecnica.md` · título `{CLAVE} - [Área responsable] | [Acción correctiva o técnica]`

No implementes la solución sin autorización ni estimes el esfuerzo de desarrollo.

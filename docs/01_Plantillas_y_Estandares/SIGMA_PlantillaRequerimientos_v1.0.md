# Requerimientos funcionales y no funcionales del proyecto

Plantilla local propuesta para SIGMA, autorizada por el usuario durante HT-12. No sustituye una plantilla externa aprobada. Versión 1.0, 10/11/2026.

## Control del documento

| Campo | Contenido por completar |
|---|---|
| Proyecto e historia | Código del proyecto y clave Jira |
| Versión y fecha | Versión X.Y y fecha de emisión |
| Responsable | Rol de mantenimiento |
| Línea base | Commit y versiones de documentos fuente |
| Estado | Elaboración, en revisión, aceptado o sustituido |
| Aprobación | Rol/persona, fecha y evidencia; dejar pendiente si no existe |

## Propósito y alcance

Describir qué necesidades consolida el documento, qué productos/programas incluye, cuáles excluye y para qué se utilizará la trazabilidad. Distinguir lo solicitado de lo observado en implementación.

## Fuentes

| ID de fuente | Título | Tipo y autoridad | Ruta o enlace | Fecha o versión | Localizador | SHA256 si corresponde |
|---|---|---|---|---|---|---|
| Fxx | Por completar | Cliente, backlog, decisión, código o QA | Por completar | Por completar | Sección, celda o símbolo | Por completar |

## Catálogo de requisitos

Repetir una ficha por requisito y conservar el ID entre versiones.

| Campo | Contenido por completar |
|---|---|
| Identificador | RF-xx o RNF-xx |
| Título y ámbito | Nombre concreto y programa o capacidad |
| Requisito | Una obligación comprobable |
| Prioridad y aprobación | Crítica, Alta o Media; indicar propuesta o acordada |
| Fuente | IDs de fuente con localizador |
| Criterio verificable | Condición, entrada, resultado y umbral aplicable |
| Verificación prevista | Inspección, prueba funcional, carga, restauración u otra |
| HU/HT | Clave Jira, etiqueta y contexto; sin inventar IDs |
| Estado | Documentado, observado, propuesto o pendiente de definición |
| Decisión | Aceptación, ajuste o descarte con evidencia |

## Requisitos no funcionales mínimos

Incluir rendimiento, disponibilidad, seguridad y aislamiento multi-tenant. Para cada métrica indicar población/escenario, valor objetivo, unidad, ventana de observación, método y responsable. Toda cifra sin fuente aprobada debe indicarse como propuesta, incluyendo p95, SLA, RPO y RTO.

## Trazabilidad

Mantener una relación entre HU/HT y RF/RNF; enlazar casos de QA cuando existan, conservando su namespace y sin trasladar resultados históricos como ejecución actual. Declarar requisitos sin historia e historias sin requisito. No declarar cobertura total si falta el universo completo del backlog.

## Validaciones y control de cambios

Registrar vacíos, decisiones, responsables por rol y evidencia. Al revisar, conservar requisitos retirados como sustituidos o descartados con referencia; no reutilizar sus IDs. Mantener historial de versiones y aceptación.

## Inclusión en entrega

Listar documento, catálogo, matriz, fuentes, pendientes y manifiesto. Indicar carpeta y paquete, versión, hash y fecha. Diferenciar inclusión local de publicación externa. Confirmar el catálogo oficial antes de declarar su conformidad.

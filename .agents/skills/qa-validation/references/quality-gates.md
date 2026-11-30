# Quality gates: veredicto, evidencia, cobertura, salida y retest

## Veredicto general de cierre

| Condición | Portada y conclusión | Clasificación para los libros |
|---|---|---|
| Falla un criterio obligatorio o una comprobación obligatoria, hay un defecto del producto abierto dentro del alcance o sigue abierto un bloqueo explícito | No pasa | NO APTO |
| Falta aprobar un caso obligatorio, falta cobertura, hay una dependencia abierta o el cambio sigue fuera de la rama de integración | No pasa | PENDIENTE DE VALIDACIÓN |
| Pasan los obligatorios y quedan observaciones informativas | Sí pasa | APTO CON OBSERVACIONES |
| Pasan los obligatorios y se cumple el criterio de salida | Sí pasa | APTO |

- En [Ceneris](ceneris-proyecto.md), cualquier DEF abierto impide el cierre. En SIGMA, registra las dependencias aplicables del marco §4 en `dependencias_abiertas`.
- Un requisito se aprueba cuando todos los casos aplicables tienen evidencia aprobada y estable. Un fallo esperado que todavía se manifiesta se registra como fallo. La suma del PR describe las correcciones de ese PR. El cierre incluye todo el alcance obligatorio.
- Registra como obligatorio cualquier criterio adicional que el usuario o el responsable apruebe para el cierre. Conserva su título, evidencia, frecuencia e impacto. Las propuestas aún informativas mantienen su alcance.
- `generar_informe.mjs --solo-validar` devuelve `veredicto.cierre` para el informe y `veredicto.valor` para los libros. `veredicto.declarado` y `veredicto.cierre`, si se incluyen en los datos, deben coincidir con lo calculado.

## Evidencia mínima
Ver `execution-and-results.md` §Fase 6. Caso sin evidencia mínima → no Aprobado.

## Cobertura
- Cada CA con ≥ 1 caso; los huecos se listan.
- Reporta por separado **cobertura diseñada** (requisitos con caso) y **ejecutada-aprobada** (requisitos Aprobados).
- Nunca declares 100 % con obligatorios sin verificar.

## Criterios de salida (si el marco no dice otra cosa)
- Obligatorios aprobados y sin defectos del producto abiertos dentro del alcance. Documenta las pruebas inestables, adjunta evidencias con SHA-256 y sigue las reglas de RTM, libros y métricas del proyecto.

## Retest y regresión (Fase 15)
1. Busca el commit y la rama de la corrección; verifica integración (`git-branch-validation.md`).
2. Identifica los componentes afectados. Ejecuta el caso original y sus regresiones relacionadas dentro del alcance autorizado. Completa las comprobaciones restantes al amparo de la aprobación vigente. Si se usa un control alternativo, indica qué comportamiento demuestra y qué alcance queda sin evidencia.
3. Nuevas evidencias (no reutilices las de la ronda anterior); compara antes/después (`retest` en el JSON).
4. Actualiza el veredicto; DEF cerrado con `fecha_cierre` y `reprueba`; `meta.ronda` +1; `meta.version` del informe +0.1 (v1.1, v1.2…).
5. Comentario Jira y Fase 14 completa como nueva ronda (nueva fila en «Historial de rondas»; commit con «reprueba»).
6. Si la corrección sigue en rama individual, muestra **No pasa** para el cierre y registra «validación pendiente de integración» como motivo técnico.

# Ceneris · Validación QA de CAV

Si el proyecto es Ceneris, el repositorio es CENERIS-WEB/ceneris-web-v2 o el ticket es CAV, estas reglas prevalecen sobre las referencias SIGMA. Usa las mecánicas comunes compatibles. El alcance por defecto es `qa/` en la raíz de `ceneris-web-v2`, al mismo nivel que `apps/` y `docs/`, salvo una ubicación oficial establecida.

## Fases 1–3 · Inspección y diseño

- Empieza cada ronda en **solo lectura**. Puedes leer código, ramas, Jira, CI, configuración y documentos. Hasta la Aprobación 1 quedan en espera las pruebas, las escrituras, la preparación de datos, el levantamiento de servicios y los worktrees.
- Usa **solo `develop`**. Contrasta su punta con `origin/develop`, localiza el commit de integración del ticket y comprueba la ascendencia. Si la referencia local está atrasada, indícalo y prepara la punta remota tras la aprobación. Documenta SHA, autor, fecha, asunto e integración. Excluye otras ramas y otros SHA de los resultados. Lo que falte integrar queda **Bloqueado**.
- Revisa `.github/workflows/` en `develop`. Si CI cubre el mismo SHA y alcance, úsalo como regresión y cita ejecución, enlace y commit. Si CI existe pero no corre en develop, repite sus comandos en PostgreSQL. Si no hay workflows ni comandos CI, usa las suites y comandos documentados del repo e indica la ausencia.
- Revisa los modelos de los seis documentos QA para el cierre. Para el PDF usa la plantilla común incluida en la skill. Si falta el alcance QA, propón inicializarlo con los modelos documentales de Ceneris.
- Identifica la historia como **CAV-nnn · HU-nn** (o HT-nn). Usa claves reales de subtareas o `{CAV-nnn pendiente}`. Copia orden, actividades y estados de Jira. Si solo hay captura, atribuye los estados a ella y deja visible la falta de verificación en vivo.
- Clasifica CA-nn y RQ-nn como obligatorios, transversales, recomendaciones o decisiones abiertas. Usa el ticket, sus reglas de negocio y decisiones aprobadas como esperado. Revisa correlativos CP, RG, EV, DEF, OBS, IMP y RQ y las versiones. Conserva IDs. Sin libros, usa IDs provisionales explícitos o deja el hueco hasta confirmar la numeración.

## Fase 4 · Aprobación 1

Entrega la estrategia en este orden:

1. **Pruebas propuestas** — `Tipo de prueba | Herramienta | Criterio | Justificación`. Vincula cada fila con el CA, requisito, criterio transversal o riesgo que cubre. Justifica en una frase la herramienta elegida y reutiliza las herramientas del repo.
2. **Ticket y código** — `Campo | Valor`. Título QA (`{CLAVE} - QA | acción y alcance`), ticket (clave · HU/HT · nombre), subtareas y estado real, integración en develop (Sí/No/Parcial), punta a probar (SHA corto · autor · fecha · asunto), entorno y qué falta, nivel · SP · dificultad.
3. **Matriz preliminar** — `CP | CA | Tipo | Qué verifica`. Un escenario como mínimo por CA, con huecos visibles.
4. **Riesgos y hallazgos de la lectura** — `# | Riesgo | Impacto | Cómo se cubre`.
5. **Propuestas adicionales** — `Propuesta | Por qué | ¿Entra en esta ronda?`.
6. **Supuestos y cambios previstos** — correlativos, versiones, scripts y carpetas previstas, con la aprobación que habilita cada cambio.
7. **Dudas** — opciones concretas con la recomendación primero. Declara las incertidumbres de plantilla, entorno, Jira y alcance.
8. Cierra con la pregunta literal y espera el sí explícito de **esta ronda**:

> ¿Estás de acuerdo con la estrategia de pruebas, la rama seleccionada, las herramientas, el alcance y la estimación, o deseas modificar algún punto antes de comenzar?

Niveles: Ligero 1–2 SP, Estándar 3–5 SP, Completo 8–13 SP. Estima solo el trabajo QA. En Ceneris cada ronda lleva registro, PDF y RTM. Una autorización anterior o una orden genérica de ejecutar no sustituye esta aprobación. Si cambia el SHA, el entorno o el alcance aprobado, actualiza la estrategia y solicita aprobación de nuevo.

## Fases 5–8 · Ejecución y registro operativo

- Fija el SHA aprobado. Ejecuta las suites en **PostgreSQL** con una base de pruebas aislada y datos ficticios. Verifica los flujos aplicables contra el **entorno QA real** con ese SHA. SQLite y resultados de otras ramas son antecedentes. Si faltan integración, despliegue, datos, configuración o acceso, registra el impedimento y marca el caso **Bloqueado**. Un aprobado local no valida el entorno desplegado. No toques producción.
- Guarda la salida inicial. Reintenta un fallo inesperado hasta **tres veces adicionales** y registra frecuencia y causa. Si alterna, márcalo inestable. Separa suites, casos dirigidos, reintentos y omitidos. Cada Aprobado requiere evidencia. Cada fallo incluye pasos, esperado, obtenido y frecuencia. Enmascara datos personales, tokens y secretos.
- Registra cada ronda de forma persistente tras Aprobación 1. Guarda evidencias crudas en `03_Evidencias/{HU}/`, scripts QA nuevos en `scripts/`, y JSON y PDF en `_trabajo/` excluido de Git (verifica con `git check-ignore`). Este registro no requiere Aprobación 2 ni autoriza modificar los seis documentos oficiales, publicar en Jira o hacer commit. Nada queda solo en una ruta temporal.
- Usa `_trabajo/{CLAVE}_{HU}_datos.json` con `"_estado": {"ronda": N, "fecha": "AAAA-MM-DD", "pendientes": []}`. Vincula evidencias, tamaños y SHA-256. Registra resultados por caso y subtarea.

## Fases 9–13 · Hallazgos, Jira, veredicto e informe

- **Todo incumplimiento verificable del ticket es DEF-nn**, también una regla sin implementar, un rótulo incorrecto o una duplicación que incumpla el esperado. Una diferencia solo de mayúsculas queda fuera. Una regla obligatoria ausente sigue siendo defecto si hay evidencia estática aunque no se pueda ejecutar el caso. Por ejemplo, un tope global de catálogo incumple CA-04 de CAV-252 · HU-01 si se exigen límites por régimen laboral.
- Un bloqueo de ambiente, datos, dependencia o automatización es impedimento. Una decisión genuinamente abierta es OBS para el PO. Aislamiento vulnerado entre clientes u organizaciones es **Crítica**. No relajes las pruebas ni cambies el producto para que pasen.
- **Cualquier DEF abierto, de cualquier severidad, implica NO APTO.** En CAV registra `bloquea_cierre: true` en los DEF abiertos y las acciones correspondientes. Sin DEF abiertos aplica las condiciones de cobertura, evidencia, integración y pendientes comunes. Un caso pendiente o bloqueado nunca cuenta como aprobado. El generador aplica este criterio a las claves CAV. «Listo para QA» y «Resuelto» siguen abiertos para el veredicto hasta el cierre de QA.
- Desarrollo mueve Bug y subtarea a **Listo para QA** cuando se integra la corrección en `develop`. QA reprueba y cierra tras verificar y recibir autorización de Jira. Los comentarios de subtarea se preparan solo para fallos o bloqueos. Entrega el consolidado de historia como borrador en el chat con cualquier veredicto y especifica los DEF abiertos cuando bloqueen el cierre. Cualquier publicación o transición efectiva requiere autorización.
- Genera el PDF con la plantilla común y los originales adjuntos, y la RTM por CA/RQ/CP. Véase [generación y revisión](report-generation.md).
- Define `meta.informe_archivo` como `INFORME_QA_{NOMBRE_TICKET}_v{X.Y}_{APTO|NO_APTO}.pdf`. Usa `APTO` si el veredicto permite cierre y `NO_APTO` en los demás casos, conservando dentro del PDF el dictamen exacto. Guarda el PDF revisable en `_trabajo/` y conserva las versiones anteriores.

## Fase 14 · Entrega y Aprobación 2

Entrega en **el mismo mensaje**, antes de solicitar la aprobación:

1. Resultados por suite, caso y hallazgo DEF/OBS, con evidencia.
2. Veredicto con la regla de cualquier DEF abierto.
3. Tablero de Jira con todas las subtareas en su orden visible. Usa `Subtarea | Actividad | Estado actual | ¿Pasa? (✅/❌/⏸) | Estado propuesto | Motivo`. El motivo cita CP y DEF/OBS.
4. PDF generado y revisado página por página, como archivo descargable con vínculo válido.
5. Comentario consolidado de la historia en el chat con el veredicto y el estado propuesto. Incluye un bloque listo para pegar por cada subtarea fallida o bloqueada.
6. Bug por cada DEF en tres bloques de código rotulados **Título**, **Descripción** y **Configuración y vínculos**. Para el contenido de **Descripción**, usa la [plantilla de Bug](../assets/plantilla-bug.md) con todos sus campos, incluidos los estados. Incluye el responsable sugerido en **Configuración y vínculos**. Si el Bug ya existe, cita su clave verificada y qué se actualiza.
7. Qué mueve Desarrollo y qué mueve QA, con el requisito de integrar la corrección en develop.
8. Diff en seco **por libro**, con altas, celdas `antes → después`, versión del plan y destino del PDF. Al final del contenido, muestra el mensaje de commit propuesto en una sola línea. Luego pregunta literalmente:

> ¿Apruebas los resultados de {CLAVE} ({HU}) para actualizar los 6 documentos QA?

Aplica el lote al cierre del sprint o cuando el usuario lo solicite. Si lo difiere, conserva el registro operativo. Si no existe el alcance, muestra en el diff las seis altas y el esquema tomado de la plantilla oficial. Prepara la inicialización en `_trabajo/` y publica después de Aprobación 2. El actualizador requiere libros existentes y compatibles: si faltan o cambia el esquema, prepara las altas o el mapeo y muestra su diff antes de aplicar. Respalda cada archivo modificado, aplica en lote y relee lo escrito.

| Carpeta | Actualización tras Aprobación 2 |
|---|---|
| 01_Plan_de_Pruebas | Versión siguiente, conservando la anterior. Si es el primer plan verificado, v1.0. |
| 02_Casos_de_Prueba | CP y RG con correlativos y sin duplicados. |
| 03_Evidencias | Evidencias por HU y registro EV con tamaño y SHA-256. |
| 04_Defectos | DEF, OBS, impedimentos y pendientes, más una fila del historial por ronda e historia. |
| 05_Matriz_Trazabilidad_RTM | RQ e Historias sincronizados con casos y defectos, conservando las hojas Fuente. |
| 06_Informes | Copiar el PDF revisado desde `_trabajo/` con el mismo nombre, sin reemplazar versiones anteriores. |

Protege portada, resumen, fórmulas y hojas **Fuente**. El actualizador CAV comprueba el PDF en `_trabajo/`, muestra su alta en el diff y lo copia a `06_Informes/` con `--aplicar`. Omite el README, la sincronización de Fuente y la edición automática del plan de SIGMA. Incluye el diff del plan versionado por separado y publícalo tras Aprobación 2, respetando portada, resumen y demás secciones protegidas. Si hay una dependencia con una hoja protegida, declara el impedimento antes de aplicar.

## Aprobación 3 · Commit

Tras verificar la actualización, presenta `git status --short`, `git diff --stat` y el mensaje exacto en una sola línea. Pregunta:

> ¿Apruebas este commit con este mensaje?

Solo tras el sí agrega los archivos aprobados y crea el commit. Push y PR requieren petición expresa.

## Fases 15–16 · Retest y entrega

Una corrección vuelve a Fase 1 con nueva ronda, SHA de develop, Aprobación 1 propia y versión nueva. Repite el caso original y su regresión con evidencia nueva, y registra el historial tras el cierre autorizado. En Fase 16 incluye la tabla final de acciones Jira. Si esperas Aprobación 1, termina con la pregunta de Fase 4.

# Fases 5–8 — Implementación, ejecución y resultados

## Fase 5 · Implementación y ejecución
1. Comprueba rama y commit (`git rev-parse HEAD` en el worktree) = los aprobados.
2. Verifica el ambiente (DB de pruebas, variables, servicios); nunca producción.
3. Prepara datos, usuarios y roles **ficticios**; reutiliza automatizaciones existentes.
4. Ejecuta las pruebas del alcance autorizado, incluidas las comprobaciones restantes del retest. Registra el resultado real y las limitaciones del entorno o de un control alternativo.
5. Guarda las salidas de las herramientas **directamente en `03_Evidencias/{HU}/`**. Usa las capturas nativas que produzca la ejecución y conserva el archivo original y su SHA-256. Identifica los registros producidos por un script de QA como salidas de la automatización. Si la herramienta emitió JSON, texto, HTML o una traza, conserva ese formato.
6. Investiga fallos; ejecuta regresiones (hoja «Regresión»); limpia datos temporales.

En cada evidencia registra los IDs de subtarea y caso, el resultado del caso, la herramienta que ejecutó la prueba y el formato que emitió. Cuando Supertest corre dentro de Jest, identifica ambas herramientas y conserva la salida de esa misma ejecución.

### Reportes HTML por herramienta

1. **Antes de correr las pruebas**, identifica el reporter HTML nativo o el reporter compatible ya configurado o disponible. Define el comando, la ruta de salida y un nombre diferente por ejecución para impedir que un archivo previo se confunda con uno nuevo. Conserva la configuración del runner y evita instalaciones sin autorización.
2. **En la misma ejecución**, activa el reporter y guarda el archivo que emite, aunque la suite falle. En Jest usa el reporter HTML del proyecto o uno compatible disponible, como jest-html-reporter, con la ruta de salida configurada antes de lanzar Jest. Cuando Jest ejecuta Supertest, registra ambos nombres. En Playwright y otros runners habilita su reporter HTML durante el test.
3. **Conserva el original byte a byte.** Abre el HTML recién emitido y contrasta sus casos, conteos y fecha con la salida de la misma corrida. Registra runner, reporter, comando sin credenciales, SHA del commit y huella SHA-256. Toma la captura directamente del HTML original abierto en el navegador o visor. Adjunta el HTML y, si usa recursos relativos, el ZIP de la carpeta emitida. Evita que Git transforme los saltos de línea de las evidencias originales.
4. **Nunca reconstruyas un HTML de evidencia.** No uses JSON, texto, logs, imágenes o datos de otra corrida para fabricar un reporte, ni siquiera si una función del reporter admite importar resultados. Una captura donde se ve una consola se registra como evidencia de consola. La plantilla HTML que se usa para componer el PDF no cuenta como salida del runner.
5. **Si falta el original**, busca el reporte de esa misma ejecución en su carpeta de salida, artefactos de CI o adjuntos disponibles. Si el runner no emitió HTML o el archivo histórico ya no está disponible, conserva las salidas originales existentes y registra el motivo en el PDF. Si un reporter disponible falló, investiga y recupéralo dentro del alcance aprobado. Una reejecución autorizada produce evidencia complementaria con su propio comando, fecha, SHA y conteos.

Consulta el [registro y la validación en el generador](report-generation.md).

### Evidencias en el PDF

1. Incluye la salida prevista de cada herramienta y su destino en la estrategia **Tipo de prueba | Herramienta | Criterio | Justificación**. Para cada HTML emitido, incorpora en el PDF una captura directa del reporte abierto en el visor y adjunta el archivo utilizable.
2. **Prisma Migrate y `psql`.** Guarda la salida original de cada herramienta y una captura directa de la consola o del archivo abierto como texto en el visor. Identifica qué comprobó cada una y su resultado, incluso si ambas respaldan el mismo caso.
3. **Navegador y DevTools.** Incorpora la captura de la ejecución y conserva la traza o medición cuando exista. Identifica qué acción, estado visible o dato de red acredita la captura.
4. Identifica por separado cada original y su captura directa, con el SHA-256 de ambos. Si la salida contiene secretos o datos reales, protege el acceso y obtén una ejecución con datos ficticios antes de incorporarla al PDF compartido.
5. Presenta un bloque por herramienta o ejecución compartida. En cada imagen y fila del inventario identifica herramienta, EV, CP, subtarea y veredicto. Para un reporte con varios casos, presenta sus resultados individuales y el resultado agregado de la ejecución.

### Reglas de pruebas automáticas SIGMA (marco §6)
- `it.failing` en verde = **el defecto sigue**. Al reportar «N de N en verde» di cuántas lo están por esa razón (`failing_en_verde` en el JSON).
- El `describe` raíz no nombra ningún CP; cada `describe` hijo nombra **uno solo** (`CP-nnn …`) para que `qa-trazabilidad` lo encuentre.
- Las pruebas que escriben en la base usan un **programa propio de usar y tirar**, borrado en `finally`, y comprueban que no quedó nada.

### Intermitentes (`reintentos_flaky`, defecto 3)
Reejecuta hasta N veces: falla siempre → **Fallido** (tras investigar); falla a veces → **inestable** con frecuencia (p. ej. 2/4) y causa (producto o automatización). Nunca reportes Aprobado tras reintentos sin documentarlo (`inestable: true`, `frecuencia`).

### Protección de datos
Datos ficticios o anonimizados. Enmascara datos personales, tokens, credenciales y secretos en capturas, logs, payloads e informes (`Bearer ***`, `email: u***@***`).

### Restricciones
No modifiques código funcional para que pase. No toques producción. Nada destructivo ni de seguridad fuera de alcance. Ampliar alcance = nueva aprobación.

## Fase 6 · Clasificación
**Veredictos por caso** (valores del libro): Aprobado (PASA) · Fallido (NO PASA) · Bloqueado · Pendiente (NO EJECUTADO) · No aplica.

**Cierre de la ronda:** muestra **Sí pasa** o **No pasa**. Un obligatorio sin evidencia impide aprobar el cierre. Conserva su estado individual y la causa del impedimento.

**Evidencia mínima**
| Veredicto | Evidencia mínima |
|---|---|
| Aprobado | ≥ 1 evidencia verificable registrada como EV-… |
| Fallido | Evidencia del observado + pasos reproducibles + frecuencia |
| Bloqueado | Impedimento + evidencia del bloqueo |
| Pendiente / No aplica | Justificación |

Un caso sin evidencia mínima **no puede quedar Aprobado** (`generar_informe.mjs --solo-validar` lo bloquea).

**Origen del resultado**: defecto del producto · error de automatización · ambiente · configuración · dependencia externa · datos de prueba · implementación no integrada · requisito ambiguo · observación · mejora. Un 403 esperado no es defecto. No ocultes fallos ni pendientes.

## Fase 7 · Resultados por caso
Usa el bloque de detalle de `assets/plantilla-casos-prueba.md`: ID, {CLAVE}, subtarea, CA, RQ, tipo, herramienta, ambiente, rama y commit, precondiciones, datos, pasos, esperado, observado, veredicto, justificación, evidencia (EV-…) y defecto. Pasos reproducibles por otro QA o dev (endpoint, método, payload anonimizado, respuesta, comando).

## Fase 8 · Resultados por subtarea
| Subtarea | CA evaluados | Casos | Esperado | Observado | Veredicto | Justificación | Evidencia | Estado propuesto |
|---|---|---|---|---|---|---|---|---|

Evalúa **todas** las subtareas, no solo la de QA. No apruebes una subtarea con obligatorios incumplidos o pendientes. Diferencia el estado del trabajo QA del resultado del producto.

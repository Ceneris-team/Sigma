# Fase 14 — Aprobación de cierre, 6 carpetas y commit

En CAV, usa [el formato y la pregunta de Ceneris](ceneris-proyecto.md). El actualizador preserva las hojas Fuente. Prepara el diff del plan por separado usando la plantilla del proyecto.

Localiza las carpetas oficiales y comprueba la ubicación de los libros. Para el diff, usa el PDF revisado bajo `_trabajo/` y las evidencias en las rutas del JSON. El script propone el alta del PDF en `06_Informes/` y copia el archivo con `--aplicar` en el alcance aprobado. Si el proyecto distribuye libros y evidencias en distintas rutas, identifica sus destinos oficiales en el diff antes de aplicar.

## 1. Diff en seco (siempre primero)
```bash
python <skill>/scripts/actualizar_documentos.py --datos <json> --alcance <raiz_qa>/<alcance>
```
Muestra por carpeta qué filas se crean (ALTA) o cambian (ACTUALIZA, con antes → después), qué se omite (fórmulas) y la versión nueva del plan. Requiere `veredicto.declarado` (= calculado) y el PDF generado y revisado en cualquier nivel.

## 2. Aprobación 2
Presenta veredicto, resumen de casos, defectos, observaciones y el diff. Pregunta:
> ¿Apruebas los resultados de {CLAVE} ({HU}) para actualizar los 6 documentos QA de <alcance>?

Sin un sí explícito no se escribe nada. La excepción de la Fase 4 no aplica.

## 3. Aplicar
```bash
python <skill>/scripts/actualizar_documentos.py --datos <json> --alcance <raiz_qa>/<alcance> --aplicar
```
| Carpeta | Qué hace el script |
|---|---|
| 01_Plan_de_Pruebas | Copia `{PRY}_PlanDePruebas_vX.Y.docx` a la versión siguiente (nunca sobrescribe): Versión, Fecha (+ sprint y HU), historial de versiones si existe, fila en «Resumen por HU», párrafo en «Resultados», entrada en «Alcance» |
| 02_Casos_de_Prueba | Upsert CP-nnn en «Casos de Prueba»; RG-nnn (numeración continua) en «Regresión» para casos con `regresion: true` |
| 03_Evidencias | Upsert EV-… con Tamaño (KB), SHA-256 y Fecha y hora (Lima) calculados del archivo real |
| 04_Defectos | Upsert DEF/OBS/IMP; fila en «Historial de rondas» (clave Ronda + Historia) |
| 05_Matriz_Trazabilidad_RTM | Upsert RQ en «RTM» e Historia en «Historias»; ejecuta `sincronizar_rtm.py` si existe |
| 06_Informes | Propone el alta desde `_trabajo/` y verifica la copia al aplicar. Conserva las versiones publicadas. |
| README.md | Actualiza la celda Estado de la fila de la HU, si hay tabla |

Garantías: edita el XML en sitio (conserva estilos, validaciones, formato condicional, gráficos y tablas; extiende tablas/rangos y fórmulas de columna en filas nuevas) · columnas por encabezado (falla nombrando la que falta) · nunca duplica · no escribe en Portada/Resumen ni celdas con fórmula · detiene si el libro está abierto (`~$archivo`) · respaldo en `_local/respaldos/<fecha-hora>/` · fuerza recálculo al abrir · relee y verifica.

Si los encabezados reales difieren: `--mapeo mapeo.json` con `{"defectos": {"cols": {"titulo": ["Resumen del bug"]}}}`. Hojas no previstas («Escenarios Estrés y Carga», «Pruebas No Funcionales»): `--mapeo` o a mano, y dilo.

Después: `npm run test:trazabilidad` si existe; `git add -f` para las evidencias `.png`/`.html` que lista el script.

## 4. Commit (aprobación 3)
Muestra `git status` y `git diff --stat`, propone el mensaje con `assets/plantilla-commit.md` y pregunta:
> ¿Apruebas este commit con este mensaje?

Solo con un sí: `git add` de los archivos listados (+ `-f`) y `git commit`. Sin push ni PR salvo petición. Si dice que no, ajusta el mensaje o deja los cambios sin commitear.

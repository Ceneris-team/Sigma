# Fases 12–13 — Informe PDF y RTM

El PDF se entrega en todos los proyectos y niveles. El modelo oficial es [Plantilla_Informe_QA.pdf](../assets/Plantilla_Informe_QA.pdf), guardado dentro de esta skill. El generador rellena su [versión HTML](../assets/plantilla-informe.html) con los datos de la ronda. Para CAV, aplica [su convención de nombre](ceneris-proyecto.md) en `meta.informe_archivo`.

## Plantilla de referencia
Usa el PDF guardado como referencia aunque el repositorio aporte otro modelo. Respeta el formato A4 vertical, la banda de proyecto, el título único, la línea de fecha, rama, commit y ronda, y el bloque semaforizado con la tabla **Hallazgo | Esperado | Observado | Veredicto | Justificación**. Muestra debajo los cinco indicadores y el detalle de subtareas. Conserva el orden de secciones del PDF y deja que se distribuya según el contenido. Adjunta las evidencias originales de la ronda. Usa `--plantilla` para un diseño distinto solicitado expresamente.

## JSON de datos
`{alcance}/_trabajo/{CLAVE}_{HU}_datos.json` (no se sube). Esquema completo y ejemplo: `assets/ejemplo-datos-qa.json`. Bloques: `meta`, `veredicto` (`declarado`, `resumen`), `dependencias_abiertas`, `requisitos`, `casos`, `subtareas`, `fallos_previos`, `matriz` (`tipo: roles|esperado`), `herramientas`, `datos_extra`, `carga`, `retest`, `acciones`, `evidencias` (rutas relativas al alcance; `captura: true` = sale en la sección 6), `defectos`, `observaciones`, `pendientes_entrega`, `conclusion`, `pendientes`, `historia_rtm`, `plan`. Texto admite `**negrita**`.

- Guarda `subtareas` en el orden exacto visible en Jira. Usa `tarea` para el nombre, `esperado`, `observado` y `justificacion` para el resultado en lenguaje directo. Conserva `resultado` como **Pasa**, **No pasa** o **Pendiente**, `estado` como propuesta Jira y `fundamento` para los libros QA. Guarda `actividades_vinculadas` con `clave`, `titulo`, `vinculo` y `estado`.
- Para el cierre, vincula los casos y sus evidencias a `requisitos[].casos` y marca `obligatorio` según el alcance acordado. Registra el esperado, el observado, la frecuencia y la justificación del caso. Para una validación de cierre abierta registrada como observación, usa `bloquea_cierre: true` y aporta `nombre`, `esperado`, `observado` y `justificacion`. Un fallo en la matriz o en una herramienta del alcance impide el cierre. Registra los fallos de las herramientas en `fallidas` y los fallos esperados que siguen manifestándose en `failing_en_verde`. Usa `obligatoria: false` en la herramienta o fila de la matriz solo para comprobaciones informativas fuera del criterio de cierre acordado.
- `veredicto.resumen` describe el alcance o el balance del PR. El generador calcula por separado `veredicto.cierre` y lo imprime en portada y conclusión. Para un informe con varios bloqueos, la portada destaca los primeros y el detalle conserva los demás. `veredicto.declarado` usa la clasificación técnica de `--solo-validar` para mantener la compatibilidad con los libros QA.
- Registra cada HTML emitido con su propia entrada en `evidencias`. Usa la ruta relativa en `archivo`, la huella del original en `sha256`, `captura: false`, `reporter` y `comando` de la ejecución real sin credenciales. Vincula su ID con `herramientas[].reportes_html`, que incluye todos los HTML emitidos por esa herramienta. Para la captura directa, agrega otra entrada con la imagen en `archivo`, su propia huella, `captura: true` y la ruta exacta del original en `html`. Si hay recursos relativos, registra también el ZIP de la carpeta emitida. Usa `nombre_adjunto` para distinguir originales con el mismo nombre.
- El generador exige que las herramientas registradas como Jest o Playwright declaren sus `reportes_html` o la causa real en `html_no_disponible`. Usa esta causa solo cuando no se emitió HTML o el original histórico ya no está disponible. El PDF muestra esa limitación. Para otros runners registra `reportes_html` cuando emitan HTML. Los IDs declarados deben apuntar a archivos HTML originales inventariados con reporter, comando, huella y captura directa. Si regeneras un informe archivado, declara sus originales existentes o documenta su ausencia.
- Cada evidencia lleva `id`, `caso` registrado o `casos` para una salida compartida, `herramienta`, `tipo`, `que_muestra`, `archivo` relativo al alcance y `sha256`. Usa `subtareas` con claves reales cuando la relación difiera de la que indican los casos. Una regresión de otra historia puede registrar `CP-nnn (CLAVE-JIRA)` y la subtarea local a la que aporta, si aplica. Usa `grupos_capturas` con `titulo`, `herramientas` y, cuando convenga, `resultados` por caso. Identifica una captura de texto original con `tipo: Captura del visor de consola`.
- Usa `meta.rama_evaluada` cuando el SHA se ejecutó en una rama distinta a `meta.rama_integracion`. Mantén la fecha y el SHA originales si solo corriges el formato del informe de una ronda ya ejecutada. Incrementa la versión y describe el cambio editorial sin presentarlo como retest.

## Generación
```bash
node <skill>/scripts/generar_informe.mjs --datos <json> --alcance <raiz_qa>/<alcance> --solo-validar   # valida + veredicto calculado
node <skill>/scripts/generar_informe.mjs --datos <json> --alcance <raiz_qa>/<alcance>                  # PDF + PNG
```
- Salida inicial `_trabajo/Informe_QA_{CLAVE}_{HU}_v{X.Y}.pdf` (primera v1.0), con el nombre propio definido para CAV. Archiva el informe verificado en `06_Informes/` tras aprobar el cierre. Para una nueva versión, incrementa `meta.version`.
- Conversión: Playwright (del repo o global) → si no tiene navegador, Chrome/Edge instalado → sin Playwright, Chrome/Edge por DevTools (Node ≥ 22). `QA_CHROME_PATH` fuerza el ejecutable. Lo indica en `conversion`.
- PNG por página en `_local/revision_informe/<nombre>/` (pdftoppm o PyMuPDF).
- El PDF final adjunta los archivos originales registrados, incluidos los HTML de cada herramienta y sus ZIP de recursos. El generador usa Python con `pypdf`, comprueba el SHA-256 y reabre el PDF para verificar los adjuntos byte a byte. Si `pypdf` está en el runtime de Codex u otro Python disponible, localízalo y configura `QA_PYTHON` apuntando a ese ejecutable. Si falta, informa de la dependencia y pide autorización antes de instalarla. Usa `--borrador` solo para revisión preliminar.
- Opciones: `--borrador` (capturas faltantes como recuadro), `--plantilla`, `--salida`, `--png-dir`, `--sobrescribir`.
- Códigos: 0 OK · 1 datos inválidos · 2 falta dependencia · 3 requiere revisión.

## Verificación (obligatoria)
1. Lee `problemas_maquetacion` del resultado.
2. **Mira cada PNG**. Verifica el formato A4 vertical en todo el documento. El título completo «CLAVE · HU/HT · Nombre del ticket» aparece una sola vez en la primera página. Revisa tablas, desbordes, alineación, imágenes y paginación. Comprueba que la primera página, la conclusión y Jira coincidan en el cierre.
3. Contrasta el inventario con todos los HTML emitidos durante las pruebas. Abre el HTML original con sus recursos, contrasta sus conteos con la ejecución y verifica que la huella del archivo coincida con la del adjunto. Ajusta el tamaño proporcional de las capturas directas. Usa los archivos nativos para trazas, JSON y logs.

## Contenido (igual que la plantilla)
La cabecera muestra el proyecto y la referencia de evidencia. En la primera página aparecen el resumen, los hallazgos por nombre y los cinco indicadores: casos funcionales aprobados, defectos abiertos, pruebas automatizadas, requisitos aprobados por trazabilidad y observaciones. El pie muestra versión, fecha, responsable y paginación. El bloque **Veredicto general** muestra **Sí pasa** o **No pasa** y el balance del PR conserva su alcance.

Mantén esta secuencia después del resumen ejecutivo en todos los proyectos.

1. Subtareas y estado propuesto, con las actividades vinculadas justo después.
2. Ajustes durante la ejecución o fallos previos y cómo se resolvieron.
3. Cobertura por criterio de aceptación.
4. Matriz por rol o comportamiento esperado y observado.
5. Herramientas, tipo de prueba, resultados y, si aplican, defectos, rendimiento, regresiones y tickets recomendados.
6. Evidencias de ejecución agrupadas por herramienta e inventario de originales por subtarea y caso.
7. Observaciones.
8. Conclusión y pendientes.

Comprueba que la primera página, la tabla de subtareas y la última página concuerdan con el comentario consolidado. En las páginas de evidencias verifica que se distinguen herramienta, archivo, caso, subtarea y estado. Usa espacio adicional o una página propia para un reporte HTML denso y conserva la imagen completa. Valida el PDF final con los adjuntos y entrega un enlace al archivo.

## RTM (Fase 13)
`assets/plantilla-rtm.md` con las columnas de la hoja «RTM» (N casos y Cobertura son fórmulas). Cada CA con ≥ 1 caso; huecos explícitos; cobertura diseñada vs ejecutada-aprobada; lo compartido como `SIG:CP-nnn`. Las filas se escriben con `actualizar_documentos.py` (Fase 14).

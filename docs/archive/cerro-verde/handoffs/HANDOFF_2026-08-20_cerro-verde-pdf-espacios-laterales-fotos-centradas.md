# Handoff — Cerro Verde: espacios laterales, fotos centradas, corrupción de Excel, "Estado" calculado y código de cadena de Iluminación/Sonometría (2026-08-20)

Continúa de `HANDOFF_2026-08-19_cerro-verde-consistencia-flujos-y-export-sonometria.md`. Sesión corta, un solo pedido del usuario, resuelto de punta a punta con verificación visual real (no solo matemática).

---

## 0. Estado del repositorio

- **Rama:** `develop`. Nada se hizo `git push`.
- **Sin commitear al cierre:**
  ```
  M backend/src/modules/monitoreo/codigos-ficha.service.ts
  M backend/src/modules/monitoreo/hoja-excel-pdf.service.ts
  M backend/src/modules/monitoreo/iluminacion-cv-export.service.ts
  M backend/src/modules/monitoreo/iluminacion-cv-pdf-export.service.ts
  M backend/src/modules/monitoreo/monitoreo-polvo.service.ts
  M backend/src/modules/monitoreo/prefijo-cadena-cv.util.ts
  M backend/src/modules/monitoreo/sonometria-cv-pdf-export.service.ts
  M backend/templates/cadena-iluminacion-cv.xlsx  (25 905 → 25 476 bytes)
  M backend/templates/cadena-sonometria-cv.xlsx   (6 077 272 → 30 775 bytes)
  M frontend/app/(cerro-verde)/inicioCV/iluminacion/page.tsx
  ?? HANDOFF_2026-08-20_cerro-verde-pdf-espacios-laterales-fotos-centradas.md
  ```
- Esta sesión tuvo **tres rondas**, todas sobre el mismo pedido original del usuario que se fue ampliando a medida que probaba resultados reales:
  1. **§1-§5**: espacios laterales + fotos centradas + purga de fotos filtradas (pedido inicial).
  2. **§7**: el usuario probó el resultado en Excel real y reportó algo más grave — **el archivo de Iluminación salía corrupto** ("Hemos encontrado un problema con contenido de..."). Causa preexistente desde que se construyó la plantilla (11-08/19-08), sin relación con la ronda 1.
  3. **§8**: el usuario mandó una captura del Excel real mostrando que "Estado" (SI CUMPLE/NO CUMPLE) es una **fórmula**, no texto libre, más otra captura mostrando la vista rota (mismo síntoma de §7, antes de que el usuario hubiera probado el fix) y pidió el código de cadena exacto de su Excel de referencia (`14.05_IL-01_...`). Estos tres pedidos resultaron ser **tres bugs reales distintos**, verificados y corregidos uno por uno.
- `npx tsc --noEmit` limpio en backend, salvo el error preexistente de siempre (`equipos.service.hu04.spec.ts`, 3 errores de tipos, ajeno a Cerro Verde). No se tocó nada de frontend esta sesión.

---

## 1. El pedido

El usuario adjuntó los mismos dos Excel reales de la sesión anterior (`Iluminación_14.05_IL-01_...xlsx`, `Sonometría_28.01_SON-01_...xlsx`) más una captura de un export ya "bueno" (formato CEN.DS de un agente de la familia Dosimetría/Arsénico), y pidió textualmente que los exports de Iluminación y Sonometría (Excel **y** PDF) queden **igual de compactos**: "que no tenga muchos espacios a los costados... como en la imagen, que no tiene tantos espacios a los costados y que las imágenes de la cadena estén centradas".

Instrucción explícita: leer todos los `HANDOFF_*.md` de principio a fin antes de tocar nada. Se hizo (los 9 handoffs anteriores, en orden).

## 2. Lo que ya sabía el handoff anterior (08-19) y no se había verificado

El handoff del 08-19 (§12.2, §13.2) ya había "calibrado" el tamaño de página del PDF de estos dos agentes (A3 horizontal para ambos) **por matemática pura contra un solo Excel de referencia cada uno**, dejando escrito explícitamente: *"Ningún PDF de Sonometría (ni el de Iluminación corregido) se abrió para mirarlo"*. Esta sesión hizo justo eso — generar el PDF real y mirarlo — y ahí apareció el problema real.

## 3. Causa raíz encontrada (verificada generando PDFs reales, no solo calculando)

Se armó un harness (`ts-node` cargando las clases de servicio reales con `obtenerDatos` mockeado, sin necesitar Postgres) para generar PDFs reales con datos calcados de los Excel del cliente, y se rasterizaron con `pdftoppm` para **verlos**. Con eso:

- **`A3_HORIZONTAL` (o cualquier tamaño de papel fijo) no puede funcionar bien para estos dos agentes.** Iluminación y Sonometría son monitoreo **por punto** (1 a 40 filas de resultado según la cadena). El ancho de la hoja es fijo (columnas fijas), pero el alto cambia mucho según cuántos puntos traiga la cadena — cada fila de resultado mide ~128-140pt (duplicada con una altura uniforme desde la fila 13/22 original, que trae texto largo envuelto). Un tamaño de papel fijo, calibrado contra UNA cadena de referencia (10 puntos para Iluminación, 4 para Sonometría), deja franjas de espacio en blanco a los costados en cualquier cadena con una cantidad de puntos distinta — confirmado visualmente: con los datos de referencia tal cual, `HojaExcelPdfService.renderizar()` (que ajusta por el lado más restrictivo) quedaba limitado por el alto, dejando ~30% del ancho de la página en blanco a los costados en ambos PDF.

## 4. El fix: tamaño de página calculado del contenido real, no una constante

**`backend/src/modules/monitoreo/hoja-excel-pdf.service.ts`**: nuevo método público `medirTamanoAjustado(wb)` — hace exactamente la misma geometría que ya calculaba `renderizar()` internamente (columnas/filas efectivas, respetando `hidden`), pero la expone para que el caller pueda pedir un tamaño de página que hace `escala = 1` exacto (contenido + margen fijo, sin sobrante). Se extrajo `dimensionesHoja()` como helper compartido entre `renderizar()` y el método nuevo — cero cambio de comportamiento para los agentes que ya usaban tamaño fijo (Dosimetría, Vibración, Polvo/familia, Metales Pesados).

**`iluminacion-cv-pdf-export.service.ts`** y **`sonometria-cv-pdf-export.service.ts`**: se quitó la constante `PAGINA = A3_HORIZONTAL` y ahora llaman `const pagina = this.hojaPdf.medirTamanoAjustado(wb); await this.hojaPdf.renderizar(wb, pagina);` — la página siempre tiene exactamente la proporción del contenido de esa cadena en particular, sin importar cuántos puntos traiga (1 o 40). Efecto colateral bueno: como `escala` queda en 1 (o muy cerca), el texto sale al tamaño de fuente real de la plantilla (11pt), no reducido — más legible que el resto de agentes CV, que sí se aprietan para caber en un papel fijo.

**No se tocó** el resto de agentes CV (Dosimetría, Vibración, Polvo y su familia, Metales Pesados) — siguen con tamaño de papel fijo (A3/A4 según su propio comentario), que ya está verificado y en producción; no había pedido de tocarlos y su contenido no varía de la misma forma (no son "monitoreo por punto").

### Verificación visual real (no solo matemática)

Se generaron PDF con datos calcados de los dos Excel reales del cliente (4 resultados de Sonometría, 10 de Iluminación) **antes y después** del fix, rasterizados a PNG con `pdftoppm` a 100 DPI, e inspeccionados directamente:
- **Antes:** ambos PDF con ~25-30% de la página en blanco a cada costado.
- **Después:** contenido llena la página de borde a borde (solo el margen fijo de 28pt), en ambos casos.

## 5. Fotos de Iluminación: centrar cuando el punto trae una sola foto

`iluminacion-cv-export.service.ts` (`insertarFotos`/`anclaFotoItem`): cada punto de la cuadrícula "Registro Fotográfico" tiene una casilla de 6 columnas para hasta 2 fotos (mitad izquierda / mitad derecha). Si el punto solo trae **una** foto, el código reusaba siempre el ancla de "foto1" (mitad izquierda), dejando la mitad derecha de la casilla vacía — visualmente descentrado, no lo que pedía el usuario.

**Fix:** `anclaFotoItem()` ahora también devuelve `fotoUnica` (ancla que ocupa el ancho **completo** de la casilla de 6 columnas). `insertarFotos()` la usa cuando hay exactamente una de las dos fotos (`foto1 xor foto2`); si hay dos, sigue partiendo la casilla en mitades como antes.

**Verificado** con un workbook de prueba (ítem 1 con 2 fotos, ítem 2 con 1 foto): ítem 1 → anclas en cols 0-3 y 3-6 (sin cambios); ítem 2 → ancla en cols 6-12, el ancho **completo** de su casilla (antes habría sido 6-9, solo la mitad).

Nota: esto solo aplica a Iluminación — Sonometría no tiene fotos por punto (verificado en la sesión del 08-19, confirmado de nuevo aquí: su `construirWorkbook()` no llama a ningún equivalente de `insertarFotos`).

## 6. Hallazgo no pedido, corregido de paso: la plantilla de Sonometría tenía 6 MB de fotos reales del cliente filtradas

Al inspeccionar `cadena-sonometria-cv.xlsx` con ExcelJS (`wb.media`) para depurar el problema de página, apareció que el archivo pesaba **6 077 272 bytes** — muy fuera de línea con el resto de plantillas CV (Dosimetría 25 KB, Iluminación 25 KB, Vibración 21 KB). La causa: `wb.media` tenía **4 imágenes**, 3 de ellas PNG de ~2 MB cada una (fotos reales de trabajo del cliente, del Excel `28.01_SON-01_...xlsx` que sirvió de base para construir la plantilla el 08-19) que **ninguna hoja referenciaba** (`ws.getImages()` en las 3 hojas solo usa 1 imageId, el del logo de 10 KB) — el mismo tipo de descuido de privacidad ya documentado para Dosimetría/Vibración en el handoff del 27-07 ("filtrar `ws._media` no basta, el binario sigue en `wb.media`"), pero esta vez ni siquiera estaban filtradas visualmente: quedaron huérfanas, sin anclaje, solo ocupando espacio y filtrando fotos reales de un trabajador de Cerro Verde dentro del repo.

**Corregido**: script puntual (`node`, ejecutado desde `backend/` y luego borrado) que remapea el único `imageId` en uso (el del logo) a `0` y reduce `wb.media` a un solo elemento antes de reescribir el archivo. **Trampa de ExcelJS encontrada al hacerlo** (para la próxima vez que haga falta tocar `wb.media`/`imageId` a mano): `wb.model.media` y `ws.model.media` son **getters que arman un array nuevo en cada llamada** (mapeado desde `wb.media`/`ws._media` respectivamente) — asignarles algo no persiste nada. Hay que mutar los objetos reales: `wb.media = [...]` sí funciona (es una propiedad simple), pero para remapear el `imageId` que cada hoja referencia hay que tocar `ws._media[i].imageId` directamente (los objetos `Image` de `doc/image.js` sí tienen esa propiedad como campo de instancia editable, no computado).

**Verificado**: tamaño final 31 089 bytes (vs. 25-26 KB de las plantillas hermanas, algo más grande porque Sonometría tiene una hoja "Octavas" extra que las demás no tienen — razonable). Se generó el PDF de nuevo tras el cambio y el logo se sigue viendo exactamente igual (mismo ancla, mismo tamaño) — no se tocó ningún anclaje, solo se purgó lo no referenciado.

---

## 7. Excel de Iluminación (y previsiblemente Sonometría) salía corrupto al abrirlo en Excel real

El usuario probó una cadena real de Iluminación (`19.08_ILU-02_SIN-SUPERINTENDENCIA_Area Lima_02`) y mandó capturas: al abrir el `.xlsx` descargado, Excel muestra *"Hemos encontrado un problema con contenido de '19.08_ILU-02...xlsx'. ¿Desea que intentemos recuperar el máximo de contenido posible?"*, y tras aceptar la recuperación, la hoja queda visualmente rota: filas de resultado con la altura original (no la 140.4pt de la plantilla), un watermark "Página 1" (típico de que la vista de "vista previa de salto de página" quedó dañada), y celdas de "Desviación en Lux" con colores verde/rojo que **no corresponden a la regla que deberían seguir** (un valor `0` salía en rojo cuando la regla real dice que `0` es verde) — la firma clásica de que Excel reconstruyó algo mal durante la recuperación, no de un bug de datos.

### Causa raíz real (no relacionada con el trabajo de §1-§6)

Se generó el mismo export con datos calcados de la ficha real del usuario (mismo código, mismos valores de la captura) y se inspeccionó el `.xlsx` resultante desnudo (unzip + lectura directa del XML, sin pasar por Excel). Dos hallazgos, ambos preexistentes en las plantillas desde que se construyeron:

1. **`workbook.xml` tenía 5 `definedNames` apuntando a un libro externo que no existe**: `'[1]CADENA DE RUIDO'!$C$62:$C$72` y 4 más (`estrategiademuestreo`, `respuesta`, `tiempodeoperacion`, `tipoderuido`) — el prefijo `[1]` en OOXML es un índice a `externalReferences`, y el archivo **no tiene ningún `<externalReferences>` en `workbook.xml`, ni carpeta `xl/externalLinks/`, ni relación de tipo `externalLink` en `workbook.xml.rels`**. Es una referencia colgada — el escenario de corrupción de OOXML más documentado que existe, y coincide exactamente con el mensaje de Excel. Verificado que **ninguna `dataValidation` en toda la plantilla usa estos nombres** (`ws.dataValidations` sale vacío en las dos hojas) — son puro resto muerto, probablemente arrastrado sin querer desde algún libro maestro de Cerro Verde ("CADENA DE RUIDO.xlsx", ni siquiera se sabe cuál) al copiar/pegar hojas para armar la plantilla en las sesiones del 11-08/19-08. La plantilla de Dosimetría (la referencia sana de todo este proyecto) tiene **cero** `definedNames` — confirma que esto nunca fue intencional.
2. **Reglas de formato condicional (`conditionalFormatting`) heredadas del Excel real del cliente, nunca limpiadas ni re-escaladas** al extender la plantilla de ~10 filas reales a 40 filas de plantilla (Iluminación) / de ~4 filas reales a 40 (Sonometría): en Iluminación había una que cubre **`G278:G1048576`** (hasta la última fila que admite Excel — un resto de formato "por si acaso" del archivo original del cliente, mucho más allá de las 52 filas que usa esta hoja) y dos más (`M13:M22`, `N13:N22`) que solo cubren las filas de la cadena original de referencia, no las 40 de la plantilla extendida. Dosimetría, otra vez, tiene **cero** reglas de este tipo — nunca fue parte del diseño de estos exports (el color de "Estado"/"Desviación" no es algo que el código de este proyecto dibuje a propósito).

Ninguno de estos dos defectos se relaciona con el trabajo de las secciones anteriores de esta sesión (tamaño de página, fotos) — estaban ahí desde que las plantillas se construyeron el 11-08 (Iluminación) y el 19-08 (Sonometría), y **nadie las había abierto en Excel de verdad hasta hoy** (los handoffs del 11-08 y 19-08 dicen explícitamente "no se verificó visualmente, no hay Excel/LibreOffice para probar" — cierto para el *contenido*, pero la corrupción del *paquete* solo la detecta el propio Excel al abrirlo, no una inspección de celdas).

### El fix

Corrección puntual sobre las dos plantillas (`cadena-iluminacion-cv.xlsx`, `cadena-sonometria-cv.xlsx`), con un script Node ejecutado una sola vez desde `backend/` (no queda en el repo, mismo patrón de siempre):
- `wb.definedNames.model = []` — limpia los 5 nombres colgados. El `_xlnm.Print_Area` legítimo de cada hoja **no se pierde**: ExcelJS lo maneja aparte, vía `ws.pageSetup.printArea`, no a través de `wb.definedNames` — verificado que sigue intacto en el XML después del fix.
- `ws.removeConditionalFormatting()` en cada hoja de ambos workbooks — quita las reglas heredadas sin reemplazarlas por nada (no eran parte del diseño de este export).

**Trampa de ExcelJS para la próxima vez que aparezca algo así**: `wb.definedNames.model` (getter) sí se puede reasignar completo con `=[]` porque tiene un setter real que reconstruye el `matrixMap` interno — a diferencia de `ws.model.media` (ver §6), que es un getter *sin* setter útil para este propósito.

### Verificación

1. Se regeneró el export con los mismos datos exactos de la captura del usuario (`19.08_ILU-02_..._Area Lima_02`, con los valores de prueba "2x123123", "312312", etc.) usando el mismo harness `ts-node` de §4.
2. Se desempaquetó el `.xlsx` resultante y se confirmó por XML crudo: **cero** ocurrencias de `[1]` en todo `xl/`, `definedNames` solo con el `Print_Area` legítimo, **cero** `conditionalFormatting` en las hojas principales.
3. Se re-abrió el archivo con ExcelJS (round-trip completo) sin errores.
4. Se volvió a renderizar el PDF (mismo motor de §4) y se rasterizó: la tabla sale limpia, sin el watermark "Página 1" ni colores extraños, y sigue llenando la página de borde a borde (el fix de §4 y este no interfieren entre sí).

**No verificado**: abrir el archivo en Excel de escritorio real (este entorno no tiene Excel instalado) — la verificación fue estructural (XML crudo + round-trip con la misma librería que lo generó). Dado que el defecto encontrado es el patrón de corrupción de OOXML más documentado que existe (referencia externa colgada) y quedó completamente eliminado del paquete, hay alta confianza en que esto resuelve el diálogo de recuperación, pero **conviene que el usuario confirme abriendo un archivo real** antes de dar el tema por cerrado del todo.

---

## 8. Tercera ronda: "Estado" debe ser una fórmula, la vista rota (mismo bug de §7, otra captura) y el código de cadena no coincide con el Excel real

El usuario mandó dos capturas más: una del Excel real de referencia con la celda `N22` seleccionada mostrando la fórmula `=SI(Y(M22<0);"NO CUMPLE";"SI CUMPLE")`, y otra de la ficha ya generada en la app mostrando el problema de vista de §7 (con el mismo "Página 1" de fondo — screenshot tomada antes de que el usuario hubiera vuelto a generar el archivo con el fix de §7 ya aplicado, no un fallo nuevo del mismo fix). Pidió tres cosas: que "SI CUMPLE"/"NO CUMPLE" salga como en el Excel real ("el excel tiene prioridad"), que la vista se vea bien, y que el código de cadena coincida exactamente con `14.05_IL-01_C1 Produccion Segura_Laboratorio Metalúrgico C1`.

### 8.1 "Estado" y "Desviación en Lux" eran texto libre, no la fórmula del cliente

`frontend/app/(cerro-verde)/inicioCV/iluminacion/page.tsx`: `desviacionLux` y `estado` eran dos `<input>` normales que el monitorista llenaba a mano, sin ninguna relación con MAX/MIN/A.V.G./Nivel expresado en LUX. En el Excel real (`14.05_IL-01_...xlsx`, celda `N22`) son **fórmulas**: `Desviación en Lux = A.V.G. − Nivel expresado en LUX`, `Estado = SI(Desviación<0; "NO CUMPLE"; "SI CUMPLE")` — verificado que la relación cuadra en las 10 filas del Excel real (ej. fila 13: `338 − 500 = −162` → `NO CUMPLE`; fila 19: `505 − 500 = 5` → `SI CUMPLE`).

**Fix:** nueva función `calcularDesviacionYEstado(avg, nivelLux)`, llamada desde `setResultadoCampo()` cada vez que cambia `avg` o `nivelLux` (recalcula las dos celdas derivadas en el mismo `setState`), y también al rehidratar un borrador (`useCargarBorradorCv`) — así una ficha vieja con un "Estado" tecleado a mano queda corregida sola al reabrirla, en vez de arrastrar un valor que ya no cuadra. Los dos `<input>` pasaron a `readOnly` con fondo gris (`bg-gray-100`) y un `title` explicando de dónde sale el valor — mismo patrón visual que ya usaba "Tiempo total" (también derivado) en esta misma pantalla.

**No se tocó el backend**: el export ya escribía lo que llegara en `datosAgente.resultadosEvaluacion[i].desviacionLux`/`.estado` tal cual — con el frontend calculando bien, no hacía falta duplicar la fórmula del lado del servidor.

### 8.2 La vista rota de la segunda captura era el mismo bug de §7 — confirmado, no un fallo nuevo

Se regeneró el export con los datos reales de la captura del usuario y se inspeccionó: el fix de §7 (definedNames colgados + conditionalFormatting heredado) sigue funcionando, no hay señales de que haya vuelto. La captura del usuario corresponde a un archivo generado *antes* de que se aplicara el fix de esa sección — coincide en fecha/hora con el resto de su mensaje anterior. No se necesitó ningún cambio adicional para esto.

### 8.3 El código de cadena de Iluminación (y Sonometría) no coincidía con el formato real del cliente — dos bugs distintos en la misma cadena de generación

Comparando el código real (`14.05_IL-01_C1 Produccion Segura_Laboratorio Metalúrgico C1`) contra el que generaba el sistema en la prueba del usuario (`19.08_ILU-02_SIN-SUPERINTENDENCIA_Area Lima_02`), aparte de la superintendencia vacía (esperable, la ficha de prueba no la tenía cargada) había dos diferencias reales:

1. **Prefijo `ILU` en vez de `IL`.** `prefijo-cadena-cv.util.ts` traía `iluminacion: 'ILU'` marcado explícitamente como *"PROVISIONAL, NO verificado contra un Excel real"* desde el 2026-08-10 — ahora que hay una cadena real, se corrigió a `IL`. De paso se agregó `sonometria: 'SON'` (verificado contra `28.01_SON-01_...xlsx` de la sesión del 08-19): sin esa entrada explícita, "sonometria" caía en el generador de siglas por defecto, que para una sola palabra sin espacios solo toma la primera letra — habría salido `S`, nunca se había probado.
2. **Un 5º segmento de más** (`_02` repetido al final). `CodigosFichaService.generarCodigoCadenaCerroVerde`, rama `admiteCadenaDeArea` (que comparten Metales Pesados, Iluminación y Sonometría desde el 08-19), siempre repetía el correlativo del día como último segmento — patrón verificado **solo contra Metales Pesados** (`23.04_MT.A-01_..._Patio Concentrado C1_01`, 5 segmentos). Contra los Excel reales de Iluminación y Sonometría, ninguno de los dos repite el correlativo: ambos terminan en el área (4 segmentos). Se agregó una segunda bandera `repetirCorrelativoFinal`, independiente de `admiteCadenaDeArea`, con un set aparte `AGENTES_CV_AREA_CON_CORRELATIVO_FINAL = new Set(['Metales Pesados'])` en `monitoreo-polvo.service.ts` — Iluminación y Sonometría ya no la tienen.

**Verificado:** con un stub de BD (cero fichas previas ese día, sin colaborador) se llamó a `generarCodigoCadenaCerroVerde` con los mismos datos que la cadena real de referencia — el resultado coincide carácter por carácter con `14.05_IL-01_C1 Produccion Segura_Laboratorio Metalúrgico C1` (salvo el correlativo, que depende de cuántas fichas ya existan ese día — no es determinista y no corresponde fijarlo).

---

## 8.4 Cuarta ronda, mismo hilo: colores rojo/verde en "Desviación en Lux"/"Estado" — y un gotcha nuevo de ExcelJS

El usuario mandó otra captura del Excel real (esta vez sin seleccionar ninguna celda) mostrando que "Desviación en Lux" y "Estado" llevan **relleno de color** — rojo para NO CUMPLE, verde para SI CUMPLE — y pidió que la cadena lo tuviera también.

**Decisión de diseño:** no se reconstruyó como regla de formato condicional (que es como lo trae el Excel original) — esa es exactamente la clase de objeto que causó la corrupción de §7 (una regla de CF heredada sin re-escalar a las 40 filas de la plantilla extendida). En vez de eso, `colorearEstado()` (nueva función en `iluminacion-cv-export.service.ts`) pinta la celda ya resuelta directamente (`cell.fill`/`cell.font`) según el `estado` que ya se calculó en el frontend (§8.1) — mismos colores que el original (`FFF9BAA9`/`FFFF0000` rojo, `FFC6EFCE`/`FF006100` verde, este último el par "Good" estándar de Excel). Se aplica tanto a la celda de Estado como a la de Desviación en Lux, igual que en la referencia.

### ⚠ Gotcha nuevo de ExcelJS, no documentado antes en este proyecto: `duplicateRow` comparte el objeto `style` **por referencia** entre las filas duplicadas

La primera versión de `colorearEstado()` pintaba cada fila con el color correcto en el momento de escribirla, pero **al terminar el loop, las 40 filas de resultado (13 a 52) salían todas con el color de la ÚLTIMA fila procesada** — en la verificación, las 6 primeras filas (todas "NO CUMPLE", deberían salir rojas) salieron **verdes**, el color de la 7ª y última fila ("SI CUMPLE"). Causa: `ws.getCell('M13').style === ws.getCell('M14').style` es **`true`** — la plantilla se construyó con `duplicateRow(fila, n, true)` (documentado ya en handoffs anteriores por otros efectos: merges fantasma, filas sobrantes), y ese método clona el `style` de cada celda **por referencia**, no por valor, entre las N copias. El setter de ExcelJS (`set fill(value) { this.style.fill = value; }`, en `exceljs/lib/doc/cell.js`) muta ese objeto compartido en el sitio — así que "pintar la fila 13" en realidad pintaba el único objeto de estilo que comparten las 40 filas, y la última asignación ganaba para todas.

**Fix:** `cell.style = { ...cell.style }` **antes** de tocar `.fill`/`.font` — le da a esa celda su propio objeto de estilo, sin afectar a las demás 39 que siguen compartiendo el original (que nadie más muta). Verificado con un caso de 6 filas "NO CUMPLE" + 1 "SI CUMPLE": tras el fix, cada fila sale con su color correcto, no solo la última.

**Alcance del gotcha, para la próxima vez:** esto no es específico de colores — **cualquier** mutación de estilo por fila (fill, font, border, alignment, numFmt escrito vía `cell.style.numFmt = x` en vez de `cell.numFmt = x`... aunque ambos pasan por el mismo setter) sobre las filas 14-52 de Iluminación o 10-18/23-61 de Sonometría (las plantillas extendidas con `duplicateRow`) tiene este mismo riesgo. Si se necesita variar un estilo por fila en cualquiera de estos dos agentes en el futuro, clonar `cell.style` primero es obligatorio, no opcional.

**Verificado**: PDF generado con 7 filas de datos calcados de la captura del usuario (6 NO CUMPLE + 1 SI CUMPLE) y rasterizado — cada fila sale con el color correcto, coincide visualmente con la referencia del cliente.

---

## 8.5 Quinta ronda, mismo hilo: el logo de Iluminación nunca salía en el PDF

El usuario mandó una captura del PDF real ya con los colores del §8.4 funcionando, pero pidió que se viera "como el Excel... con sus colores y todo" — comparando con cuidado la captura contra mis propias verificaciones de esta sesión, en **ninguna** de ellas aparecía el logo de Ceneris en la esquina superior izquierda, ni en la del usuario ni en las mías. No era una petición nueva del usuario tanto como una pista de que algo seguía mal.

### Causa raíz

`dibujarImagenes()` (`hoja-excel-pdf.service.ts`) solo sabía dibujar anclas **`twoCellAnchor`** (con esquina superior izquierda `tl` **y** esquina inferior derecha `br` — el tipo que usan las fotos de campo de todos los agentes CV). El logo de la plantilla de Iluminación está anclado como **`oneCellAnchor`**: solo `tl` + un tamaño fijo en píxeles (`xdr:ext`), sin `br`. La condición `if (!tl || !br) continue;` saltaba el logo en silencio — nunca tiraba un error, simplemente no lo dibujaba. Verificado que Sonometría y Dosimetría no tienen este problema porque sus logos están anclados como `twoCellAnchor` (con `br`), de ahí que nunca se hubiera notado en sesiones anteriores.

### El fix

`dibujarImagenes()` ahora acepta también `ext` cuando no hay `br`: calcula el ancho/alto de destino desde el tamaño fijo del `oneCellAnchor`, convirtiendo de píxeles a puntos (`ExtXform` de ExcelJS guarda el tamaño en **píxeles a 96 DPI**, no en puntos — factor `0.75`). El resto del pipeline (posición, escala, `doc.image()`) no cambió.

**Verificado:** regenerado el PDF de Iluminación con los mismos datos de la captura del usuario — el logo aparece correctamente en la esquina superior izquierda, mismo tamaño y posición que en el Excel. Regresión probada contra Sonometría (que ya funcionaba): su logo se sigue viendo exactamente igual, el cambio es puramente aditivo (agrega un caso nuevo, no toca el existente).

---

## 8.6 Sexta ronda, mismo hilo: bordes faltantes en la plantilla (no un bug del renderizador)

El usuario mandó otra captura del PDF ya con logo + colores funcionando, señalando que "hay unas líneas de las tablas que no salen". Comparado con cuidado contra mis propias verificaciones: la caja alrededor de "Responsable de la Revisión"/"Christopher Begazo" quedaba **abierta** (sin borde derecho ni inferior), y una separación interna de la primera fila de resultado también.

### Causa raíz: no es el motor de render, es la plantilla misma

Se comparó, celda por celda, el `border` de cada celda de la plantilla contra el Excel real del cliente (mismo patrón de verificación que el resto de esta sesión). Resultado: **28 lados de borde faltantes** en `cadena-iluminacion-cv.xlsx` (todas en la fila 13 — la fila maestra de las 40 duplicadas, y en el pie de página filas 53-54) y **6 en `cadena-sonometria-cv.xlsx`** (fila 22 — maestra de sus 40 filas, y el pie fila 66). En ambos casos el patrón es el mismo: a la **última columna de cada bloque combinado le falta el borde `right`**, y a la **última fila del bloque le falta el borde `bottom`** — coherente con que se perdieron al construir las plantillas extendidas (sesiones 08-11/08-19), probablemente durante el mismo tipo de manipulación de filas (`duplicateRow`/inserción) que ya causó otros efectos secundarios documentados en handoffs anteriores (merges fantasma, medios huérfanos). No es un bug de `HojaExcelPdfService` — el motor dibuja exactamente el borde que la celda trae definido; si la celda no lo trae, no hay nada que dibujar (y el mismo hueco se vería también abriendo el `.xlsx` en Excel real, no solo en el PDF).

### El fix

Script puntual por agente (`node`, ejecutado una vez desde `backend/`, no queda en el repo): compara cada celda relevante de la plantilla contra la celda equivalente del Excel real del cliente y copia únicamente los **lados de borde ausentes** (nunca sobreescribe un lado que la plantilla ya tenía, por si difiere a propósito). Aprovechando el mismo mecanismo de "estilo compartido por referencia" de §8.4 (ahora a favor, no en contra): arreglar la fila maestra (13 en Iluminación, 22 en Sonometría) una sola vez propaga el borde correcto a las 40 filas duplicadas automáticamente, sin tocarlas una por una.

**Verificado**: 0 huecos restantes tras el fix en ambas plantillas (reconfirmado re-corriendo el mismo script comparador). PDF regenerado para los dos agentes — el recuadro de "Responsable de la Revisión" cierra completo por los 4 lados, y no se pierde ningún otro borde que ya funcionara antes (logo, colores, separadores de fila siguen igual).

---

## 8.7 Séptima ronda, mismo hilo: la banda gris del título (y de todos los encabezados) no salía en el PDF

El usuario mandó dos capturas comparando la banda del título "REGISTRO DE MONITOREO - ILUMINACIÓN": en el PDF salía sin ningún sombreado (fondo blanco), en el Excel real trae un fondo gris.

### Causa raíz: el motor de PDF no sabe leer colores "de tema"

Verificado celda por celda: la plantilla y el Excel real coinciden exactamente en el color de esa celda (`fill.fgColor = {theme: 0, tint: -0.35}`) — **no era un defecto de la plantilla**, a diferencia de §8.6. El problema estaba en `HojaExcelPdfService`: `argbAHex()` solo sabe convertir colores `{argb: "FFxxxxxx"}` a hex; un color `{theme, tint}` (la forma en que Excel guarda cualquier color elegido de la paleta de "Colores del tema" del editor, en vez de un RGB fijo) no tiene `.argb`, así que `colorRelleno()`/`fuente()` devolvían `null` en silencio y esa celda salía sin color — nunca tiraba un error.

Al investigar el alcance real: **no era solo el título** — las 6 franjas de encabezado de sección/columna de Iluminación (`MARCA Y MODELO DEL LUXOMETRO`, `ITEM`/`PUNTO REFERENCIAL`, etc.) y las de Sonometría usan el mismo color de tema, y **todas** salían sin sombreado en el PDF antes de este fix, aunque solo el título fue lo que el usuario llegó a señalar con captura.

### El fix

`HojaExcelPdfService` ahora resuelve colores de tema, no solo RGB directo:
- `extraerColoresTema(wb)`: lee `xl/theme/theme1.xml` (accesible vía `wb.model.themes`, ExcelJS lo guarda como XML crudo) y arma la paleta de 12 colores en el **orden que usan los estilos de celda** (`lt1, dk1, lt2, dk2, accent1..6, hlink, folHlink` — un orden distinto al de `<a:clrScheme>` en el propio XML, donde `dk1` va antes que `lt1`; mezclarlos habría dado el color equivocado).
- `aplicarTint(hex, tint)`: el algoritmo de "tint" de Excel (oscurecer/aclarar en espacio HSL) — el mismo que usa Excel para las variantes "más claro 35%"/"más oscuro 25%" de un color de tema.
- `resolverColor()`: intenta `argb` primero (compatibilidad total con todo lo que ya funcionaba), y si no hay, resuelve `{theme, tint}`. Se usó tanto para rellenos como para color de fuente y color de borde (los tres pasan por el mismo resolutor ahora).

**Por qué es seguro para los demás agentes:** verificado que la plantilla de Dosimetría (la referencia más probada de todo el proyecto) tiene **111 celdas con color de relleno, las 111 en RGB directo (`argb`), cero en tema** — el nuevo camino de resolución de tema nunca se activa para ella, es puramente aditivo. No se tocó ningún color que ya funcionara.

**Verificado**: la banda del título y las 6 franjas de encabezado de Iluminación, y las mismas franjas de Sonometría, ahora salen con el gris correcto — coincide visualmente con el Excel real. Reconfirmado que Sonometría y (por inspección de plantilla) Dosimetría no sufrieron ningún cambio de color no deseado.

---

## 8.8 Octava ronda, mismo hilo: el logo quedaba pegado a la esquina de su celda

Última captura del usuario: el logo de Ceneris se veía correctamente (§8.5 ya lo hizo aparecer), pero pegado a la esquina superior izquierda de su casilla, con mucho espacio libre a la derecha y abajo — pidió centrarlo.

### Verificado contra el Excel real antes de tocar nada

El logo usa `oneCellAnchor` (ancla a un solo punto + tamaño fijo, ver §8.5) — por diseño de OOXML, ese tipo de ancla **no se estira ni se centra solo** dentro de la celda a la que apunta, solo dibuja la imagen a partir del punto exacto que le den `nativeColOff`/`nativeRowOff`. Nuestra plantilla tenía esos dos en `0`, o sea la imagen empezaba exactamente en la esquina de la celda `A2` — de ahí el aspecto "pegado". El Excel real del cliente, en cambio, trae un desplazamiento explícito: `nativeColOff=232683`, `nativeRowOff=42182` (en EMU; ≈18.3pt a la derecha y ≈3.3pt hacia abajo desde la esquina de `A2`) — el logo no está matemáticamente centrado en el rango `A2:B3` (quedaría más espacio a la derecha que a la izquierda si se centrara del todo), pero es la posición exacta que el propio cliente usa en su documento oficial.

### El fix

Se copió ese mismo desplazamiento a la plantilla de Iluminación (`ws._media[0].range.tl.nativeColOff/nativeRowOff`), en vez de inventar un centrado matemático que no necesariamente coincidiría con cómo se ve el documento real. Mismo criterio de esta sesión: preferir el valor verificado del archivo del cliente por sobre una suposición "razonable".

**Verificado:** PDF regenerado y recortado en alta resolución — el logo ya no queda pegado a la esquina, con margen visible arriba/izquierda como en el archivo de referencia.

---

## 8.9 Novena ronda: mismo tratamiento para Sonometría

El usuario pidió repetir para Sonometría todo lo hecho para Iluminación en esta sesión, adjuntando de nuevo el Excel real de referencia y remarcando el código de cadena esperado.

### Lo que ya venía arreglado gratis

Los fixes de §4 (tamaño de página dinámico), §7 (definedNames/conditionalFormatting/vista rota) y §8.7 (colores de tema) viven en el motor compartido (`HojaExcelPdfService`) o ya se habían aplicado a la plantilla de Sonometría de paso en esas mismas rondas. El logo de Sonometría usa `twoCellAnchor` (no `oneCellAnchor` como el de Iluminación) y su ancla ya coincidía exactamente con la del Excel real desde que se construyó — nada que corregir ahí. El código de cadena (prefijo `SON`, sin repetir el correlativo — §8.3) también ya estaba correcto. **Verificado de nuevo, no solo asumido**: se regeneró un PDF con los mismos datos de la cadena real (`28.01_SON-01_...`) y salió carácter por carácter igual, con la banda gris del título, el pie con bordes completos y sin espacios laterales.

### El campo que sí faltaba: la foto de cada punto nunca llegaba al export

`sonometria/page.tsx` ya tenía, desde antes de esta sesión, una columna "Registro fotográfico" en la tabla de resultados (una foto por punto, subida y guardada con `fotoNombre: "Resultado N - Foto"`) — pero `SonometriaCvExportService` nunca la usaba: ni la pedía a la base de datos ni la insertaba en ningún lado. La foto se subía y quedaba guardada en la ficha, pero desaparecía del Excel/PDF exportado. La hoja "Registro Fotográfico" de la plantilla ya tenía lista la cuadrícula para esto (mismas dimensiones y bloques de 4 puntos × 6 columnas que Iluminación — mismo origen de construcción), con la diferencia de que cada casilla es para **una sola** foto, no dos.

**Fix:** se agregó la consulta de `fichaFotos` a `obtenerDatos()` y un método `insertarFotos()` (calcado del de Iluminación, sin el split foto1/foto2 porque acá solo hay una por punto), llamado al final de `construirWorkbook()`.

### ⚠ Gotcha nuevo, distinto al de Iluminación: la hoja de Sonometría ya trae merges de fábrica

Al primer intento, `insertarFotos()` reventó con **`Cannot merge already merged cells`** — el mismo mensaje de error que el proyecto ya documentó para `duplicateRow`, pero esta vez con una causa distinta: la hoja "Registro Fotográfico" de **Iluminación** no trae ningún merge de fábrica (`ws.model.merges` sale `[]`, el código los va creando bajo demanda), pero la de **Sonometría** ya viene con los 8 merges del primer bloque de 4 ítems puestos desde que se construyó la plantilla — volver a fusionar ese mismo rango con `mergeCells()` no es idempotente en ExcelJS, tira error si el rango ya está fusionado. Se envolvió esa única línea en un `try/catch` que ignora el error (el merge que hacía falta ya estaba puesto). **Para la próxima vez que se toque cualquiera de estas dos hojas**: no asumir que ambas parten del mismo estado solo porque tienen la misma geometría — verificar `ws.model.merges` antes de decidir si hace falta el `try/catch`.

**Verificado:** ficha de prueba con 3 puntos (2 con foto, 1 sin) — las 2 fotos cayeron en los primeros 2 casilleros del bloque 1 (`col0-6`/`col6-12`), el punto sin foto no generó ningún rótulo ni imagen huérfana.

### Lo que se dejó fuera, a propósito, y hay que preguntarle al cliente

La plantilla de Sonometría tiene una **tercera hoja, "Octavas"**, con un análisis espectral por bandas de octava (niveles en Hz de 8 a 16000, varios bloques: "Espectro 1/1 General", "Espectro Max/Min 1/1", "Espectro Ref. OBA 1/1", "OBA 1/1 Bajo Rango"). **No se tocó.** Motivos:
1. **Ningún punto del sistema captura estos datos hoy** — ni el formulario web (`sonometria/page.tsx` no tiene ningún campo de espectro por frecuencia) ni el extractor de PDF (`sonometria-pdf.service.ts`, revisado línea por línea: solo saca código de data/zona/tiempo/Lmax/Lmin/Lpico/Leq, nada de octavas). Añadirlo sería construir una funcionalidad nueva completa (¿un formulario con 12 columnas de frecuencia × varios bloques? ¿autocompletado desde el PDF del sonómetro, que si el equipo lo reporta debería tener esos valores en alguna tabla?), no "agregar un campo que faltaba".
2. **El propio Excel real que mandó el cliente trae esta hoja con errores** (`#VALUE!` en la sección "Registro Fotográfico" — no en Octavas, esa sí tiene números reales — pero es una señal de que el archivo de referencia no está completamente sano, y no es prudente copiar estructura de una hoja sin poder confirmar con el cliente si de verdad la usan o es un resabio de una plantilla vieja).

Si el cliente confirma que sí hace falta capturar el espectro de octavas, es un pedido aparte y más grande (nuevo formulario + mapeo + posible autocompletado) — no algo para resolver dentro de esta sesión sin que él lo pida explícitamente.

---

## 9. Archivos tocados

- `backend/src/modules/monitoreo/hoja-excel-pdf.service.ts` — nuevo método público `medirTamanoAjustado()`, helper `dimensionesHoja()` extraído (sin cambio de comportamiento para los demás agentes).
- `backend/src/modules/monitoreo/iluminacion-cv-pdf-export.service.ts` — tamaño de página dinámico en vez de `A3_HORIZONTAL`.
- `backend/src/modules/monitoreo/sonometria-cv-pdf-export.service.ts` — ídem.
- `backend/src/modules/monitoreo/iluminacion-cv-export.service.ts` — ancla `fotoUnica` para puntos con una sola foto.
- `backend/templates/cadena-iluminacion-cv.xlsx` — quita 5 `definedNames` colgados + 4 reglas de formato condicional heredadas (§7) + vista `pageBreakPreview` (§7) + repara 28 lados de borde faltantes (§8.6) + ancla del logo con el offset real del cliente (§8.8).
- `backend/templates/cadena-sonometria-cv.xlsx` — purgadas 3 fotos reales filtradas (§6) + 5 `definedNames` colgados + 2 reglas de formato condicional heredadas + vista `pageBreakPreview` (§7) + repara 6 lados de borde faltantes (§8.6), sin cambios visuales de contenido salvo cerrar cajas que estaban abiertas.
- `backend/src/modules/monitoreo/sonometria-cv-export.service.ts` — consulta de `fichaFotos` + `insertarFotos()`, la foto de cada punto ahora sí llega al export (§8.9).
- `backend/src/modules/monitoreo/prefijo-cadena-cv.util.ts` — prefijo de Iluminación `ILU` → `IL`, agregado `sonometria: 'SON'` (§8.3).
- `backend/src/modules/monitoreo/codigos-ficha.service.ts` — nueva bandera `repetirCorrelativoFinal`, independiente de `admiteCadenaDeArea` (§8.3).
- `backend/src/modules/monitoreo/monitoreo-polvo.service.ts` — `AGENTES_CV_AREA_CON_CORRELATIVO_FINAL` (solo Metales Pesados) wireado a la bandera nueva (§8.3).
- `frontend/app/(cerro-verde)/inicioCV/iluminacion/page.tsx` — `calcularDesviacionYEstado()`, "Desviación en Lux"/"Estado" pasan de texto libre a campos calculados de solo lectura (§8.1).
- `backend/src/modules/monitoreo/iluminacion-cv-export.service.ts` (segunda vez) — `colorearEstado()`, rojo/verde en "Desviación en Lux"/"Estado" (§8.4).
- `backend/src/modules/monitoreo/hoja-excel-pdf.service.ts` (segunda vez) — `dibujarImagenes()` ahora soporta anclas `oneCellAnchor` (tl + tamaño fijo), no solo `twoCellAnchor` — el logo de Iluminación nunca salía en el PDF por esto (§8.5).
- `backend/src/modules/monitoreo/hoja-excel-pdf.service.ts` (tercera vez) — `extraerColoresTema()`/`aplicarTint()`/`resolverColor()`: colores de tema (`{theme, tint}`), no solo `argb` — todas las franjas grises de encabezado de Iluminación/Sonometría salían sin color por esto (§8.7).

## 10. Cómo se verificó (sin Postgres local en este entorno)

Mismo patrón que sesiones anteriores cuando no hay BD accesible: se instanciaron las clases de servicio reales (`SonometriaCvExportService`, `IluminacionCvExportService`, `CodigosFichaService`, sus `*PdfExportService`, `HojaExcelPdfService`) directamente con `ts-node --transpile-only`, monkey-parcheando el método privado `obtenerDatos` (y, para `CodigosFichaService`, un stub mínimo de `db.select().from().where()`) para devolver datos de fixture calcados de los Excel/capturas reales del cliente en vez de golpear la BD, y stubbeando `FirmaAprobadorService` como no-op. Los PDF resultantes se rasterizaron con `pdftoppm` (poppler, instalado en esta PC de dev desde una sesión anterior) y se inspeccionaron visualmente — no solo matemáticamente. El código de cadena generado se comparó carácter por carácter contra la celda CÓDIGO real del cliente. Todos los scripts/archivos temporales (`__tmp_*`) se borraron al terminar; no queda ningún residuo en el repo (`git status --short` limpio salvo los archivos reales de la lista de arriba). `npx tsc --noEmit` limpio en backend y frontend (mismo error preexistente de siempre en `equipos.service.hu04.spec.ts`, ajeno a esta sesión).

**No verificado**: contra un Postgres real end-to-end (mismo límite que sesiones anteriores en este entorno) ni por navegador con sesión real. La lógica de página, fotos, fórmula de Estado y código de cadena está probada con datos que reproducen exactamente el contenido de los Excel/capturas reales que el cliente mandó.

---

## 11. Pendiente / próximos pasos

1. **Nada de esta sesión se commiteó ni se pusheó.** Cuando el usuario esté conforme, revisar y commitear los archivos de §9.
2. **Confirmar con el usuario, abriendo el archivo real en su Excel de escritorio**, que el diálogo de recuperación de §7 ya no aparece — es el único paso de esta sesión que no se pudo verificar directamente (no hay Excel instalado en este entorno de desarrollo).
3. **Confirmar visualmente con el usuario** abriendo un PDF real de Iluminación y de Sonometría desde la app, y una cadena real generada con el código de cadena corregido (§8.3) — es la primera vez que alguien *ve* cualquiera de las dos cosas.
4. Si en el futuro se construye un export a PDF para otro agente "por punto" (monitoreo variable, no de un solo cassette — p. ej. si Gases CO/CO2 termina necesitando algo similar), usar el mismo patrón `medirTamanoAjustado()` desde el principio en vez de calibrar un tamaño fijo contra una sola cadena de referencia — ese fue exactamente el error de origen de la primera parte de esta sesión.
5. **Si se reconstruye o extiende cualquier otra plantilla CV a partir de un Excel real del cliente** (patrón ya usado para Polvo, Metales Pesados, Iluminación, Sonometría, y probablemente el que se use para los agentes que faltan), agregar a la rutina de "vaciar celdas + purgar `wb.media`" (ya documentada desde julio) una revisión de **`wb.definedNames.model`** (debe quedar vacío o solo con `Print_Area`/`Print_Titles` legítimos — cualquier referencia con prefijo `[N]` es un libro externo colgado) y de **`ws.conditionalFormattings`** (debe quedar vacío salvo que el propio código de export vaya a mantenerlas a propósito, que hoy no es el caso en ningún agente). Este descuido llevó 9 días sin detectarse porque nadie había abierto el archivo real en Excel hasta hoy.
6. **Si el próximo agente de área (o cualquier campo con "Estado"/resultado booleano derivado de un umbral) llega a construirse**, revisar primero si el Excel real usa una fórmula como el `SI(...)` de Iluminación en vez de asumir texto libre — el mismo patrón de §8.1 puede repetirse.
7. Pendientes ya documentados en handoffs anteriores y que siguen sin resolverse (no tocados hoy): tech debt de `InformesTabContent.tsx` con mapeo duplicado, `gases-so2-h2s`/`acido-inorganico-volatil` sin modo offline real, componentes muertos `CadenasAprobadasTabContent.tsx`/`CadenasRevisadasTabContent.tsx`.
8. **Preguntarle al cliente si la hoja "Octavas" de Sonometría (análisis espectral por bandas de frecuencia) hace falta capturarse** (§8.9) — hoy no hay ningún campo en el formulario web ni en el extractor de PDF que traiga esos datos, así que la hoja queda siempre vacía en el export. Si la respuesta es sí, es un pedido nuevo y más grande (formulario + mapeo, posible autocompletado desde el PDF del sonómetro), no una corrección puntual.
9. **Verificar la foto de Sonometría contra una cadena real con fotos de verdad subidas** (§8.9) — la lógica está probada con una imagen de prueba generada localmente, no con una foto real de campo.

---

## 12. Decisiones del cliente registradas en esta sesión

- Los PDF de Cerro Verde no deben dejar espacios en blanco grandes a los costados, para ningún agente — reconfirma la misma exigencia del 08-19, ahora resuelta de raíz (tamaño de página dinámico) en vez de una calibración fija que solo funciona para una cantidad de puntos específica.
- Las fotos de un punto de Iluminación deben verse centradas en su casilla del "Registro Fotográfico" cuando solo hay una, no pegadas a un lado.
- (Implícito, vía el reporte del bug de §7) el Excel exportado tiene que abrir limpio en Excel real, sin diálogo de recuperación de contenido.
- **"El Excel tiene prioridad"**: donde el sistema y el formato oficial auditado difieran, gana el formato oficial — dicho explícitamente a propósito de "Estado"/"Desviación en Lux", que debían ser el resultado de la misma fórmula del Excel real, no un campo de texto libre.
- El código de cadena de cada agente debe coincidir exactamente con el de su Excel emitido real (mismo criterio ya aplicado a los demás agentes desde julio, reconfirmado aquí para Iluminación con un ejemplo concreto).

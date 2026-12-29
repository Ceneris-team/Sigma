# Handoff — Cerro Verde: export PDF, navegación, roles y Vibración completa (2026-08-03)

Continuación de `HANDOFF_2026-07-27_cerro-verde-dosimetria.md` (que a su vez continúa `HANDOFF_2026-07-22_cerro-verde-borradores.md`). Este documento resume **todo** lo hecho en esta sesión (que corrió entre 2026-07-30 y 2026-08-03) para que otra IA — o el mismo Claude en un chat nuevo — pueda seguir sin releer la conversación.

> **Regla de oro, ya probada varias veces en este proyecto:** suposiciones "obvias" sobre el formato del cliente resultan falsas con frecuencia. Antes de dar por bueno un mapeo de datos, un valor autocompletado o una condición de negocio, **contrástalo contra un Excel/PDF emitido real** del cliente. Casi todos los hallazgos importantes de esta sesión (ver más abajo) salieron de hacer justo eso.

---

## 0. Estado del repositorio

- **Rama:** `develop`. Commit actual: `a64d7c4 Merge pull request #79` (un compañero fusionó cambios de San Martín durante esta sesión — ver §1).
- **Todo el trabajo de esta sesión sigue sin commitear.** Lista completa de archivos en §9.
- Backend y frontend compilan limpio (`npx tsc --noEmit`).
  - Excepción preexistente y ajena a esta sesión: `equipos.service.hu04.spec.ts` tiene 3 errores de tipos previos.
- **Migraciones:** hasta `0057_personal_sap.sql` (creada en esta sesión, ver §12). `0001`-`0056` ya estaban en **producción AWS** (confirmado por el usuario: 56 filas en la tabla de tracking, incluidas las `0049`/`0052` duplicadas de nombre distinto — ver §1). **`0057` solo se aplicó en local** por ahora — falta correrla en producción (`npm run db:migrate`) antes de que el import SAP funcione ahí.
- **La BD local ya tiene el listado SAP real importado** (5402 filas, tabla `personal_sap`) — se cargó al verificar §12 con el Excel real del cliente. Si se resetea la BD local, hay que reimportarlo desde `/inicioCV/personal` con el archivo `Listado de Nombres Junio 2026 - base de datos de usurioa monitoreados.xlsx`.
- **Usuarios de prueba** (de la sesión anterior, se mantienen):

  | Email | Contraseña | Rol | Programa |
  |---|---|---|---|
  | `monitorista.cv.prueba@sigma.pe` | `M0n1t0r1staCV@2026!Prueba` | monitorista | CV |
  | `gabinete.cv.prueba@sigma.pe` | `GabineteCV@2026!Prueba` | gabinete | CV |

  **Proyecto CV de pruebas:** `fcaf771c-995e-44f9-9af0-df76adf86641` ("Monitoreo"). **Agente Dosimetría:** `e775ec7e-9c52-4821-bbf4-b466b63eb5e0`.

### Archivos de referencia del cliente (fuera del repo)

En `C:\Users\Josmer\Downloads\Cadenas\Nuevo Modulo\` hay pares PDF+XLSX que son la fuente de verdad:

| Archivo | Agente | Particularidad |
|---|---|---|
| `20.07_DOS-01_..._Op. Camión_73091` | Dosimetría | Trabajador **con** equipo |
| `20.07_DOS-05_..._Técnico de Señalización_73798` | Dosimetría | Trabajador **sin** equipo |
| `30.01_DOS.MC-09_..._Técnico Soldador_72177` | Dosimetría | **Data cortada** ("Resultados Modificados") |
| `20.07_VIBCC-01_..._Op. Camión_73065` | Vibración Cuerpo Completo | PDF = reporte HVM200; XLSX = CEN.VB-01 |

---

## 1. Merge con el compañero (San Martín) — verificado seguro

El usuario hizo `git pull origin develop` y trajo ~110 archivos de un compañero enfocado en San Martín (rediseños de PDFs de fichas de campo: psicosocial, factores disergonómicos, uso de pantallas, biológicos, gases, radiación UV, estrés térmico, vibración SM, sonometría, etc. — todo en `app/(dashboard)/campo/` y `cadenas-custodia-pdf.service.ts`).

**Verificación hecha (no solo asumida):**
- Los commits traídos son commits reales de otra rama de trabajo (`jorge`), todos sobre archivos de San Martín.
- Se comparó archivo por archivo qué tocó el pull dentro de Cerro Verde: 9 archivos, todos cambios benignos (refactors de React — mover chequeos de permisos dentro de efectos async, banderas `vivo` para evitar `setState` tras desmontar, `crypto.randomUUID()` → helper `nuevoId()`). **Ninguna pérdida de funcionalidad.**
- Se armó un script que verificó 43 marcadores de código de todo lo construido en Cerro Verde hasta ese punto (servicios, endpoints, componentes, migraciones): **43/43 intactos**.
- Migraciones: el compañero agregó `0049_personal_programa_origen.sql` (arregla un bug que afectaba a CV: el personal creado sin proyecto asignado desaparecía del listado) y `0052_equipos_fuente_vibracion.sql` (tabla nueva solo para TARMA/San Martín). Los números `0049` y `0052` quedaron duplicados con nombres distintos, pero el runner de migraciones usa el **nombre de archivo** como clave (`WHERE filename = ...`), no el número — sin conflicto. La próxima migración nueva debe llamarse **`0057`**.
- `tsc --noEmit` limpio en ambos lados tras el merge.

**Pendiente de un tercero, no de este chat:** el compañero commiteó por error 3 archivos temporales (`backend/__tmp-gen-humos.ts`, `__tmp-gen-quimico.ts`, `__tmp-gen-vmb.ts`) que deberían salir del repo.

---

## 2. Export a PDF de Dosimetría (CEN.DS-01.1)

Esto estaba pendiente en el handoff anterior ("no hay LibreOffice ni navegador headless"). Se implementó **sin** esas dependencias.

### Enfoque: renderizar la misma hoja Excel, no redibujar el formato

`HojaExcelPdfService` (`backend/src/modules/monitoreo/hoja-excel-pdf.service.ts`) es el **motor común**: recibe un workbook de ExcelJS y un tamaño de página, y lo dibuja con **PDFKit**. `DosimetriaPdfExportService` (`dosimetria-pdf-export.service.ts`) solo pide el workbook a `DosimetriaExportService.construirWorkbook()` (extraído de `generarExcel()` para que ambos exports compartan el mismo relleno de plantilla) y se lo pasa al motor. El PDF **no duplica el mapeo de datos ni el layout** — si la plantilla Excel cambia, el PDF la sigue automáticamente.

> El motor nació dentro del servicio de Dosimetría y se extrajo al añadir el PDF de Vibración (§7.5). **No volver a duplicarlo:** las cuatro trampas de PDFKit de abajo están resueltas una sola vez ahí. Un agente nuevo que quiera PDF solo necesita un servicio de ~20 líneas.

El renderizador recorre la hoja en 4 pasadas: rellenos → bordes → imágenes → textos, respetando merges, colores `argb`, fuentes, alineación y anclas de imagen.

- **Endpoint:** `GET /monitoreo/fichas/:id/export/dosimetria-pdf` (mismo guard que el Excel).
- **Frontend:** `descargarCadenaDosimetriaPdf()` en `export.api.ts`; botón PDF en *Aprobadas*, *Autorizadas* e *Informes*.
- **Formato:** A3 vertical, una sola página. La hoja mide 1614×2045 pt; en A3 entra completa a escala ~0.49 (fuentes de 11pt → 5.4pt, legibles). En A4 haría falta 0.33 → 3.7pt, ilegible. Constante `PAGINA` en el servicio si hay que cambiarlo.

### ⚠ Cuatro trampas de PDFKit encontradas y corregidas (no reintroducir)

1. **`doc.translate().scale()` produce paginación falsa.** El primer intento generaba **23 páginas**: PDFKit ignora la matriz de transformación al decidir si un texto desborda la página, así que comparaba coordenadas de hoja (hasta 2045 pt) contra el alto de página real y paginaba solo. Solución: escalar las coordenadas **en JS antes de dibujar**, pasando todo ya en espacio de página. Además hay que pasar `height` explícito en las opciones de `doc.text()` — el `clip()` solo no evita que PDFKit pagine por su cuenta.
2. **Los colores se emiten como `/DeviceRGB cs … scn`, no como `rg`.** Si verificas colores en el content stream del PDF, busca `scn`.
3. **Bordes de celdas combinadas.** La primera versión dibujaba el borde de *cada celda*, incluidas las que están dentro de un rango combinado — Excel muestra el rango combinado como una sola caja sin rejilla interna, así que cada campo salía troceado en cuadritos y la ficha era ilegible. `dibujarBordes` ahora salta las celdas cubiertas y dibuja el **perímetro** del rango (tomando el estilo de las celdas de cada lado, no el de la maestra). Efecto: 4550 → 962 segmentos. Verificación específica: reconstruir la geometría y comprobar que ningún segmento cae *dentro* de alguno de los 185 rangos combinados.
4. **Anclas de imagen 0-indexadas mal calculadas.** `interpolar()` usaba `ejes[entero + 1]` cuando `ejes[i]` ya es el borde de la celda 0-indexada `i` (el `rect()` de celdas usa `xs[c-1]` porque ahí `c` es 1-indexada — son convenciones distintas, fácil de confundir). Con el `+1`, cada foto salía corrida una celda **y tomaba el alto de la fila siguiente**: la fila 74 mide 203.45 pt pero la 75 solo 5.1 pt, así que las fotos del ambiente se dibujaban de 2.5 pt — un puntito invisible. Si tocas las anclas, verifica los tamaños dibujados extrayendo la matriz `cm` que precede a cada operador `Do` del PDF generado.

Las imágenes se **estiran** al rectángulo del ancla (`{width, height}`, no `fit`), igual que hace Excel con un `twoCellAnchor`. Con `fit` quedaban centradas y pequeñas en casillas cuya proporción no coincide con la foto.

**Nota de pruebas:** `pdf-parse` lanza `bad XRef entry` de forma intermitente al leer el PDF **desde un Buffer**, pero lo lee bien **desde disco**. No es un PDF corrupto — escribe el archivo y parsea desde la ruta si necesitas verificar contenido.

**Verificado:** 1 página, A3 exacto, 0 puntos de dibujo fuera de página, 7 imágenes, colores correctos, 19/19 valores recuperables, 0 segmentos de borde dentro de celdas combinadas, ~85 ms y ~36 KB. **No se verificó visualmente** (no hay poppler/pdfjs en el entorno, y el panel del navegador no siempre está disponible para capturar).

---

## 3. Campo SUPERVISOR agregado a Dosimetría

El Excel CEN.DS trae un campo **SUPERVISOR** en la sección A (celdas `J6`/`B6` del export), distinto de "Supervisor Responsable" del pie. Se agregó al formulario justo después de Superintendencia (su orden en el Excel), como select con catálogo propio `dosimetria_supervisor`, administrable desde `/inicioCV/catalogos`. No hizo falta migración (`CatalogosService.crear()` acepta cualquier `campo`). **El catálogo arranca vacío** — hay que cargarle nombres desde la UI antes de que el select ofrezca opciones.

---

## 4. Navegación de Cerro Verde reorganizada

- **Equipos** se quitó del sidebar y se **borró** `app/(cerro-verde)/inicioCV/equipos/page.tsx` (era un wrapper del contenido de San Martín dentro del shell CV). `/equipos` de San Martín queda intacto.
- **"Fichas de campo" → "Cadenas"** en sidebar y topbar. La ruta sigue siendo `/inicioCV/nueva-ficha`.
- **Informes dejó de ser pestaña** y pasó a ser **módulo propio del sidebar**, debajo de Catálogos, en `/inicioCV/informes` (esa ruta antes era un *redirect* a `?tab=informes`; ahora es la página real). Se quitó `'informes'` de `FichasCampoTab`.
- `NavItem` del sidebar ahora acepta `roles?: string[]` (antes el filtrado por rol estaba hardcodeado solo para Catálogos). **Informes está limitado a `['gabinete']`** — deja fuera también a `administrador` y `lider_proyecto`; si eso no es lo que se quiere, ajustar la lista.

### ⚠ Informes no era lo que parecía — reescrito

`InformesTabContent` **no listaba cadenas aprobadas**: leía `fichas/firmas-pendientes` y filtraba `estadoFicha === 'completa'`. Como al aprobar una ficha su estado pasa a `aprobada`, **nunca podía mostrar nada** — de ahí el "0 informes" en todos los agentes. Sus tres botones (Ver ficha / PDF / Excel) estaban `disabled` con "Disponible próximamente": era una maqueta.

Se reescribió sobre `GET /monitoreo/fichas/aprobadas-por-mi` (el mismo endpoint de *Aprobadas*, exige permiso `campo:fichas_revisar`), conservando la rejilla de agentes. Los botones Excel/PDF ahora son los reales.

---

## 5. Rol "Gabinete" en el panel del Owner

El ciclo de "cambiar rol" y el modal de creación de usuarios en `/espacios/[id]/usuarios` no incluían `gabinete` como opción, y **el backend tampoco lo traducía**: el mapeo `ROL_DB_A_FRONTEND` no tenía entrada para `gabinete`, así que cualquier usuario con ese rol en BD se mostraba como "Monitorista" por el fallback `?? 'monitorista'`. Esto era más grave de lo que parecía: si alguien le daba clic al botón de "cambiar rol" sobre un gabinetista mostrado como monitorista, el ciclo lo habría convertido en `administrador` sin querer.

Corregido en 5 capas: `usuarios.constants.ts` (backend, ambas direcciones de traducción), `UsuarioFormModal.tsx`, `UsuariosTab.tsx` (ciclo + color de badge), `modules/espacios/constants.ts` (etiqueta), `modules/espacios/types.ts` (tipo). Verificado contra la API real antes/después del fix.

---

## 6. Bloque "Estado del equipo" / "Verificación de controles" — comportamiento final

**Este bloque pasó por dos iteraciones; la que importa es la segunda.** La primera (checkbox manual "¿opera equipo?") quedó **reemplazada**. Documento aquí solo el comportamiento final correcto.

### Qué es y cuándo cambia

El bloque inferior derecho de la cadena (dosimetría + los otros 6 agentes de higiene con esta sección: polvo, arsénico, humos metálicos, plomo, neblina ácida, metales pesados) cambia de contenido según si el colaborador opera equipo:

| ¿Número de equipo con contenido? | Encabezado (`AK56`) | Filas |
|---|---|---|
| Sí | `ESTADO DEL EQUIPO LINEA AMARILLA O PESADO` | sello de puerta, gomas, ventilación, láminas |
| No | `VERIFICACIÓN DE CONTROLES IMPLEMENTADOS` | controles de ingeniería del área (texto libre + catálogo) |

**La condición es automática, no un checkbox.** Confirmado por el cliente en reunión, dos veces ("Correcto"): *"Si el monitorista llena el número de equipo, aparece la línea amarilla o pesada. Si no lo rellena, aparece verificación de controles implementados"* — *"porque naturalmente todos los equipos de línea amarilla tienen un número, así que lo puedes condicionar de esa manera."*

Implementación: `numeroEquipo` es un campo **siempre visible** en las 8 pantallas CV con este patrón (los 7 de arriba + Vibración, que usa el mismo derivado para su propio bloque de "Estado de asiento", ver §7). `operaEquipo` **ya no es un `useState`**, es un valor derivado:

```ts
const operaEquipo = numeroEquipo.trim() !== '';
```

No hay que recuperarlo del borrador ni sincronizarlo a mano. El payload lo sigue mandando (por compatibilidad con lecturas existentes), pero es el mismo derivado.

**Backend robustecido igual:** `DosimetriaExportService` no lee `da.operaEquipo` para decidir `AK56` — deriva `!!String(da.numeroEquipo ?? '').trim()` directamente, así el export no depende de que el frontend haya calculado bien ese flag (protege contra datos viejos inconsistentes). Verificado con 4 casos adversariales, los 4 caen del lado correcto.

### Catálogo de controles (cuando no opera equipo)

Cada fila es un control de ingeniería elegido del catálogo **`cv_control_implementado`** (migración `0056`, 8 valores sembrados: colectores de polvo, conectores de agua en fajas, sistema de supresión de polvo, campanas extractoras, ventilación forzada, encapsulamiento de equipos, aislamiento acústico, cabina insonorizada) pero **de texto libre** — si el control no está en la lista se escribe a mano. Administrable desde `/inicioCV/catalogos` → "Controles implementados (todos los agentes)". **No lleva prefijo de agente** a propósito: la misma lista sirve para los 7.

### Alcance y pendiente

- Vibración mano-brazo/cuerpo-completo **no tiene este bloque de controles** (tiene el suyo propio, "Estado de asiento", ver §7) — decisión explícita del cliente.
- El cliente pidió que la capacidad exista **en los 12 agentes** (por si algún día piden vigilar equipo en otros), pero **solo hay páginas CV construidas para 8**: dosimetría, polvo, arsénico, humos metálicos, plomo, neblina ácida, metales pesados y vibración. Los 4 restantes del mapeo de `InformesTabContent` (`gases-voc`, `gases-voc-blackline`, `iluminacion`, `sonometria`) **no tienen pantalla de Cerro Verde todavía**. Cuando se construyan, replicar el mismo patrón: `numeroEquipo` siempre visible + `operaEquipo` derivado, sin checkbox.

> **⚠ Las 7 pantallas de higiene NO son idénticas entre sí en el markup**, aunque compartan el mismo dato. Al parchearlas en lote aparecieron: la etiqueta "Número equipo" / "Número de equipo" / "Número Equipo"; el título del bloque como `<h3>` en cinco y `<span>` en neblina-ácida; `<Field label={etiqueta}>` con `className` extra en arsénico; y neblina-ácida arma el `datosAgente` en una sola línea en vez de un campo por línea. Los archivos están en **CRLF**. **Si vuelves a parchear en lote, haz siempre una pasada de verificación en seco que exija exactamente 1 coincidencia por patrón antes de escribir** — así se detectaron las 4 divergencias sin romper nada.
>
> Dosimetría usa el componente compartido `components/cerro-verde/BloqueEstadoEquipo.tsx`; los otros 6 conservan su markup propio y solo se les cambió lo imprescindible.

---

## 7. Vibración Cuerpo Completo / Mano-Brazo — ahora funcional de punta a punta

Al empezar esta sesión, Vibración CV tenía tres problemas de fondo que se fueron descubriendo en cadena. Ahora está completo: guardar, autocompletar desde PDF y exportar a Excel.

### 7.1 Bug: la ficha no se podía guardar, nunca

`tipoVibracion` (`'Cuerpo Completo' | 'Mano - Brazo'`) existía en el estado, se recuperaba del borrador, viajaba en el payload y **era obligatorio para guardar** (`if (!tipoVibracion) → error`)… pero **no tenía ningún control en el JSX** ni llegaba por la URL. En una ficha nueva siempre valía `''`, así que guardar fallaba siempre con "Seleccione el tipo de vibración". Se agregó el selector (radio Cuerpo Completo / Mano - Brazo) en "Información técnica", junto a vibrómetro y n.º de serie (su posición en el Excel).

**Los campos del formulario son los mismos para ambos tipos** — confirmado por el cliente: *"Los valores son los que varían, no los campos"* (cambian los coeficientes de frecuencia y la posición del colaborador, no la estructura). El selector solo decide contra qué agente se guarda la ficha: `Vibración Cuerpo Completo` o `Vibración Mano Brazo` (ambos existen en `agentes_monitoreo` con esos nombres exactos y `activo=true`, verificado — el lookup es por nombre exacto, si alguien los renombra el guardado rompe). Hay **una sola tarjeta "Vibración"** en el selector de agentes; el tipo se elige dentro del formulario.

### 7.2 Estado de asiento (bloque propio, no el de §6)

El bloque de la derecha en "Información técnica" (antes sin título, `<h3>&nbsp;</h3>`) es **"Estado de asiento del equipo línea amarilla o pesado"**: sistema de amortiguación, estado del asiento, otros y estado de vías. Usa el mismo patrón derivado que §6 (`operaEquipo = numeroEquipo.trim() !== ''`, sin checkbox):

- **opera** → se muestran los campos.
- **no opera** → se ocultan y el payload manda `'-'` en los cuatro campos (constante `NO_APLICA`), que es como el cliente rellena el formato oficial cuando no aplica.

### 7.3 Autocompletado real desde PDF (antes era un mock)

`mockExtractPdfDataVibracion()` devolvía 4 valores hardcodeados sin leer el archivo — mismo tipo de bug que tuvo Dosimetría antes de corregirse. Reemplazado por `VibracionCvPdfService` (`backend/src/modules/monitoreo/vibracion-cv-pdf.service.ts`), `POST /monitoreo/vibracion-cv/extraer-pdf`.

El reporte es **"HVM Informe Sumario" (Larson Davis HVM200)**, distinto del Spartan 730 de Dosimetría. Mapeo verificado 10/10 contra `20.07_VIBCC-01_..._73065.pdf`, incluida la hora final que el cliente confirmó de palabra ("las 11:30"):

| Campo del formulario | Origen en el PDF |
|---|---|
| Modelo del vibrómetro / N.º de serie | `Modelo` / `Número de Serie` |
| Hora inicio | `Tiempo de inicio` |
| Hora fin | `Tiempo de inicio` + `Tiempo de ejecución`, **sumados** (no viene directo) |
| AEQ eje X/Y/Z | fila `aRMS` |
| Nivel de acción / LMP | `Accion Exposicion` / `Limite de exposicion` (valores únicos, no por eje) |
| AEQ(8) eje X/Y/Z | **calculado**, ver ⚠ abajo — NO es la fila "A(8)" del PDF |
| Coeficiente de frecuencia, Serie 1 | `Factores k` |

**No se extraen del PDF** (y no hay forma de que lo hagan):
- **Coeficiente de frecuencia, Serie 2**: el reporte solo trae un set de factores k, no dos. Queda manual.
- **Posición del colaborador**: no es un dato del reporte (`Modo Funcionamiento: WholeBody` es el tipo de exposición, no la postura). Manual.

### ⚠ Hallazgo importante: AEQ(8) NO es la fila "A(8)" del PDF

Al cruzar la extracción contra el Excel realmente emitido, las celdas "AEQ(8)" **no coincidían** con la fila "A(8)" del reporte (esa fila da 0.1657/0.1230/0.1889). La relación real, verificada exacta en los 3 ejes:

**AEQ(8) = AEQ (aRMS) × Factor k** → 0.2368×1.4=0.33152, 0.1757×1.4=0.24598, 0.3778×1.0=0.3778.

`VibracionCvPdfService` calcula AEQ(8) así (no lee la fila "A(8)", que es otra métrica del equipo, normalizada por su duración configurada — no la que usa este formato). Esto corrige tanto el autocompletado como, indirectamente, el export (§7.4), que dependía de este mismo cálculo.

### ⚠ El gráfico de la página 2 no se pudo extraer — y no es un descuido

El cliente ofreció explícitamente la salida de dejarlo manual ("no hay ningún problema"), y hizo falta usarla: a diferencia del Spartan 730 (Dosimetría), donde el gráfico viaja como imagen rasterizada embebida, **este reporte dibuja "Historia del tiempo" con operadores de trazo vectorial** (`m`/`l`/`c`/`re`/`S` — 861 en la muestra) directamente en el content stream. Verificado exhaustivamente con `pdf-lib`: **cero XObjects de imagen en todo el documento**. Reconstruirlo exigiría un rasterizador de PDF (mismo límite que el export a PDF: no hay poppler ni navegador headless). Queda manual.

Los 14 campos autocompletados se sombrean en verde (mismo patrón `autocompletado`/`estiloAuto` que Dosimetría).

### 7.4 Export a Excel CEN.VB-01

Mismo patrón que Dosimetría (plantilla real vaciada + servicio que la rellena). Construida desde `20.07_VIBCC-01_..._73065.xlsx` (Cuerpo Completo); un solo servicio exporta ambos tipos porque comparten formato (§7.1).

- **Plantilla:** `backend/templates/cadena-vibracion-cv.xlsx` — ~42 celdas de dato vaciadas, fotos purgadas (solo el logo, 21 KB).
- **Servicio:** `backend/src/modules/monitoreo/vibracion-cv-export.service.ts`
- **Endpoint:** `GET /monitoreo/fichas/:id/export/vibracion-cv-excel`
- **Frontend:** `descargarCadenaVibracionCvExcel()` en `export.api.ts`; botón Excel en Informes, Aprobadas y Revisadas.

**Bug bloqueante encontrado y corregido:** `subirFotos()` en `vibracion/page.tsx` **nunca mandaba `fotoNombre`** (a diferencia de Dosimetría, donde ese bug ya se había corregido hace tiempo) — sin esa etiqueta, `ficha_fotos.foto_nombre` quedaba `NULL` para todas las fotos de Vibración y el export no tenía forma de saber cuál foto es cuál. Tampoco limpiaba el `File` del estado tras subir (mismo bug de duplicados que tuvo Dosimetría). Corregido con el mismo patrón `subirYLimpiar`.

**Otras decisiones de mapeo verificadas contra el Excel real:**
- **Ponderación por eje (Wd/Wd/Wk):** se hardcodea como constante (ISO 2631-1: X/Y horizontales usan Wd, Z vertical usa Wk). No es un dato variable — el Excel de referencia y el propio PDF lo traen exactamente así.
- **N.º de serie del vibrómetro:** en el Excel emitido es una celda **numérica** (`5203`, sin ceros a la izquierda), no texto. El export usa `Number()`.
- **Ciclo de trabajo (filas 29/30):** el número de ciclo ("1"/"2") solo se escribe si esa fila tiene dato — verificado que el Excel real deja la fila 30 completamente en blanco cuando solo hubo un ciclo.
- **Ancla de imagen del gráfico histórico:** `ws.getImages()` devuelve `br.col = -Infinity` para esta imagen puntual (bug de ExcelJS, no del archivo). Se leyó el XML crudo del drawing (`xl/drawings/drawing1.xml`) para sacar las coordenadas EMU exactas y calcular la fracción de fila a mano.

**Bug adicional encontrado y corregido de paso:** `CadenasAprobadasTabContent.tsx` **no filtraba por agente en absoluto** — el botón Excel llamaba siempre a `descargarCadenaDosimetriaExcel`, sin importar el agente de la ficha (bug preexistente). Se generalizó a un helper `formatosExportables(agenteNombre)` en los 3 componentes (Informes, Aprobadas, Revisadas): Dosimetría tiene Excel+PDF, Vibración tiene solo Excel, el resto no tiene ninguno.

**Verificación:** comparación celda por celda contra el Excel real emitido, con datos idénticos: **54/55 exactas** (la única diferencia es cosmética). 7 imágenes insertadas, ninguna con ancla degenerada.

### 7.5 Export a PDF CEN.VB-01

Mismo enfoque que Dosimetría (§2), ahora sobre el motor compartido: `VibracionCvPdfExportService` (`backend/src/modules/monitoreo/vibracion-cv-pdf-export.service.ts`) pide el workbook a `VibracionCvExportService.construirWorkbook()` y lo pasa a `HojaExcelPdfService`. **No hay código de dibujo nuevo** — el render, los merges, las anclas de imagen y las cuatro trampas de PDFKit son los mismos ya verificados.

- **Endpoint:** `GET /monitoreo/fichas/:id/export/vibracion-cv-pdf` (mismo guard que el Excel).
- **Frontend:** `descargarCadenaVibracionCvPdf()` en `export.api.ts`; `formatosExportables()` de los 3 componentes (Informes, Aprobadas, Revisadas) pasa a `{ excel: true, pdf: true }` para Vibración.
- **Formato: A3 *horizontal*, una página** (Dosimetría es A3 vertical). La hoja CEN.VB-01 es casi cuadrada (2012×2046 pt, contra 1614×2045 de Dosimetría) y su propio `pageSetup` en el Excel del cliente está en apaisado. Entra completa a escala **0.384**: fuentes de 11 pt → **4.2 pt**. Es más pequeño que Dosimetría (5.4 pt) y no hay margen: en vertical la escala sería 0.391, prácticamente igual, porque el que manda es el lado cuadrado. **Si el cliente lo pide más grande, la única salida real es A2** (escala 0.56 → 6.2 pt); basta cambiar la constante `PAGINA` del servicio.

Al extraer el motor se añadió **centrado vertical** (antes solo horizontal). Efecto colateral en Dosimetría: su contenido baja ~69 pt y queda centrado en la página, en vez de pegado al margen superior. Nada se sale de página.

**Verificado** (script temporal con stub de Drizzle vía `Proxy`, ya descartado): 1 página, A3 horizontal exacto (1190.55×841.89), 1656 puntos de dibujo y **0 fuera de página**, 7 imágenes y **ninguna degenerada** (el gráfico histórico sale de 478×130 pt, las fotos ~110-155×93), **0 de 736 segmentos de borde dentro de los 143 rangos combinados**, 21/21 valores del formulario recuperables del texto, 7 marcas "X", ~65 ms y ~42 KB. Regresión de Dosimetría tras la extracción: 1 página, A3 vertical, 0 puntos fuera, 8 imágenes sin degenerar. **No se verificó visualmente** (mismo límite de siempre: no hay poppler ni pdfjs en el entorno).

---

## 8. Listado SAP de referencia — importar y validar (no autocompletar) la Superintendencia

Pedido del cliente (llamada 2026-07-31, punto 13 del backlog): importar el Excel que RRHH le entrega al monitorista con **5402 filas** (Registro, Apellidos y Nombres, Posición, Gerencia General, Gerencia, Superintendencia — archivo `Listado de Nombres Junio 2026 - base de datos de usurioa monitoreados.xlsx`).

### La aclaración del cliente cambió el diseño

La primera lectura del pedido ("importar personal") sugiere autocompletar campos de la cadena desde este Excel. **El cliente fue explícito en que NO es así**, con un ejemplo detallado: un colaborador de "Concentrado de Ventas" puede estar apoyando ese día a Logística; si el sistema autocompletara la superintendencia desde SAP, mostraría "Logística" aunque la cadena real deba decir "Concentrado de Ventas" (la superintendencia del puesto evaluado ese día, no la de SAP). Cita: *"No quiero que sea todo complete, quiero que se valide la información... cuando no dé la validación, que emita una alerta visual y el monitorista tenga que revisar."* Y sobre dónde debe vivir esto: *"eso puede haberse en tu ficha de campo, más no en el producto final."*

Por eso la implementación es:
1. **Import**: tabla nueva `personal_sap` (migración `0057_personal_sap.sql`), sin relación con `personal` (el Excel de origen no trae DNI, solo el código SAP/"Registro"). Es de solo lectura para comparar, nunca se usa para escribir en `personal` ni en la ficha.
2. **Validación en pantalla, no en el export**: cada una de las 8 pantallas CV con campo "Superintendencia" (los 7 agentes de higiene + Vibración) muestra, debajo del input manual, un recuadro de `SuperintendenciaSap` con la superintendencia SAP del colaborador seleccionado. Se pinta en **rojo solo si no coincide** (comparación insensible a mayúsculas/tildes/espacios) con lo que escribió el monitorista. Este recuadro **no se guarda en `datosAgente` ni aparece en ningún PDF/Excel exportado** — se recalcula en vivo desde el frontend cada vez que se abre la ficha.
3. **La conexión es por `personal.codSap`**, no por una búsqueda nueva: se reutiliza el código SAP que ya existe como campo opcional en `/inicioCV/personal` (`personal.cod_sap`), añadido ahora también al roster que alimenta el buscador de colaborador de las 8 pantallas (`GET /monitoreo/personal-proyecto`). Si el colaborador no tiene código SAP guardado, o el código no está en el listado importado, el recuadro solo muestra un aviso neutro (gris), nunca un error — evita falsos positivos por datos incompletos.

**Decisión de diseño deliberadamente NO tomada:** no se auto-deriva "Nombre del colaborador" ni "Puesto" desde este listado (aunque el cliente mencionó explícitamente tomar "el primer nombre y el primer apellido" del registro SAP para el nombre). Esos campos ya vienen bien derivados del registro `personal` existente (DNI-based, con nombres/apellidos ya separados correctamente) — reimplementar esa derivación desde el Excel de 5402 filas habría sido una segunda fuente de verdad redundante y arriesgada de desincronizar. La función `derivarNombreColaboradorSap()` (`backend/src/modules/personal/personal-sap-excel.parser.ts`) sí existe y guarda el nombre derivado en `personal_sap.nombre_colaborador` — se usa únicamente como dato de referencia dentro del recuadro `SuperintendenciaSap` ("SAP: Maria Rodriguez · Asistente Gerencia Gral Administracion"), para que el monitorista tenga contexto completo al investigar un desajuste, pero nunca escribe el campo real del formulario.

> **Esto pasó exactamente lo que se anticipaba aquí.** La ingeniera Jenny confirmó después que en campo identifican al colaborador por su código SAP, no por nombre — ver §8.1: se rediseñó el buscador de las 8 pantallas para buscar por código SAP en vez de por nombre/DNI.

### 8.1 Cambio posterior: el buscador de colaborador pasó a ser por código SAP

Pedido explícito de seguimiento: *"la ingeniera Jenny nos dijo que para cada cadena en vez de buscar por nombre como está actualmente, ellos lo hacen con el número del SAP"*.

`ColaboradorBuscador` (duplicado en las 8 pantallas — 7 de ellas byte-idénticas, `neblina-acida` con su propio formato compacto, verificado con hash antes de tocar) filtraba el roster por `apellidos`/`nombres`/`dni`. Ahora filtra **solo por `p.codSap`** (substring, insensible a mayúsculas). El placeholder pasó de "Apellido Nombre" a "Código SAP", y cada sugerencia del dropdown ahora encabeza con `SAP {código} · {apellidos} {nombres}` (el nombre queda como confirmación visual antes de elegir, no como criterio de búsqueda). El resto del flujo no cambió: al elegir una sugerencia se siguen autocompletando DNI/puesto/área/`codSapEvaluado` igual que antes.

**Consecuencia importante, no oculta:** un colaborador **sin código SAP cargado en `/inicioCV/personal` ya no aparece en ningún buscador de las 8 cadenas** — antes se le podía encontrar por nombre aunque no tuviera el campo lleno. El mensaje de "sin resultados" ahora lo dice explícitamente ("Verifica que el colaborador tenga su código SAP cargado en /inicioCV/personal") para que el monitorista sepa qué falta, pero **antes de que esto vaya a producción hay que asegurarse de que el personal de Cerro Verde que ya está registrado tenga su código SAP cargado**, o quedarán invisibles para las fichas nuevas. No se hizo ningún backfill automático — no hay forma de inferir el código SAP de un registro que no lo tiene.

**No se tocó:** el campo "Nombre del colaborador" sigue siendo el resultado final tras elegir (no cambió de nombre ni de rol), y el import/validación de §8 (recuadro `SuperintendenciaSap`) sigue funcionando igual, ahora alimentado por el mismo `codSapEvaluado` que ya usaba antes de este cambio.

### Piezas nuevas

**Backend:**
- `drizzle/0057_personal_sap.sql` — tabla `personal_sap` (cod_sap único, nombre_completo_sap, nombre_colaborador, puesto, gerencia_general, gerencia, superintendencia).
- `src/db/schema/personal.ts` — export `personalSap`.
- `src/modules/personal/personal-sap-excel.parser.ts` — parser + `derivarNombreColaboradorSap()`. **Trampa evitada:** la columna "Registro" es un entero puro (23981, 74652...) y **26 de los 5402 códigos caen en el rango 30000-60000**, exactamente donde la heurística de fecha-serial de `cellText()` (usada por el parser genérico de `personal-excel.parser.ts`) los habría convertido en fechas absurdas. Por eso este parser tiene su propio `parseCodSapCelda()` en vez de reusar `cellText` para esa columna — verificado con el Excel real: 0 códigos mal-parseados.
- `src/modules/personal/personal-sap.service.ts` — `importarExcel()` (upsert por lotes de 500, `onConflictDoUpdate`) y `buscarPorCodSap()`.
- `PersonalController`: `POST /personal/sap/importar-excel` y `GET /personal/sap/:codSap`, ambos `@Public()` (mismo patrón que el resto de endpoints CV de este controller).
- `monitoreo.service.ts` → `listarPersonalProyecto()` ahora también selecciona `personal.codSap`, que es lo que llega al roster de las 8 pantallas.

**Frontend:**
- `modules/personal/personal-sap.api.ts` — `importarPersonalSapExcel()`, `buscarPersonalSap()`.
- `components/cerro-verde/SuperintendenciaSap.tsx` — el recuadro de validación (componente compartido por las 8 pantallas).
- `app/(cerro-verde)/inicioCV/personal/page.tsx` — sección nueva "Listado SAP (validación)" con botón de importar Excel y resumen del resultado.
- Las 8 pantallas CV (`dosimetria`, `polvo`, `arsenico`, `humos-metalicos`, `plomo`, `neblina-acida`, `metales-pesados`, `vibracion`): `RosterPersonalCV` ahora incluye `codSap`, nuevo estado `codSapEvaluado` (seteado/limpiado junto con el resto del colaborador), y `<SuperintendenciaSap>` renderizado junto al campo "Superintendencia". `neblina-acida` es la única de las 8 con un layout distinto para ese campo (dropdown de opciones fijas en vez de `<input>` libre — ver ⚠ de §6); ahí el componente se insertó fuera del bloque del dropdown, no dentro.

### Verificado

- **Parser contra el Excel real:** 5402/5402 filas, 5402 códigos SAP únicos, 0 filas sin superintendencia, 0 códigos mal-interpretados como fecha (de 26 que caían en el rango peligroso).
- **Casos de nombre derivado:** "RODRIGUEZ ACOSTA, MARIA LOURDES TERESA" → "Maria Rodriguez"; "CONDORPOCCO HUAMAN, OSWALDO" → "Oswaldo Condorpocco".
- **End-to-end contra Postgres local** (con el driver real, no un stub): primera importación → 5402 creados/0 actualizados; segunda importación del mismo archivo → 0 creados/5402 actualizados (upsert idempotente confirmado); búsqueda por código real devuelve el registro completo; búsqueda por código inexistente devuelve `null`.
- `tsc --noEmit` limpio en backend y frontend.
- **La BD local quedó con las 5402 filas reales importadas** (útil para probar el recuadro de inmediato: cualquier colaborador de `/inicioCV/personal` que tenga cargado un código SAP real de este listado en su campo "Código SAP" mostrará el recuadro al abrir cualquiera de las 8 fichas).
- **No verificado visualmente en navegador** (mismo límite de siempre — requiere login).

### 8.2 Cambio posterior: administrar el listado SAP importado (listar, editar, eliminar)

El usuario probó el import (screenshot: "Listado SAP actualizado: 5402 filas") y señaló que **la tarjeta no mostraba nada del personal cargado**, y que faltaban acciones básicas de editar/eliminar. Dos huecos reales:

1. La tarjeta "Listado SAP (validación)" solo tenía el botón de importar — ningún listado visible de lo que ya se había cargado. El éxito del import (mensaje verde) sin ninguna tabla debajo generaba la duda razonable de "¿en verdad se cargó algo?".
2. El listado principal "Personal registrado" (el roster CV por DNI, no el SAP) tampoco tenía botón de editar — solo eliminar.

**Se agregó:**
- Backend: `PersonalSapService.listar()` (paginado, `pageSize` 20 por defecto, búsqueda `ILIKE` sobre código/nombre/puesto/superintendencia), `.actualizar()` (corrige cualquier campo salvo el código SAP, que es la clave) y `.eliminar()`. Endpoints `GET /personal/sap`, `PUT /personal/sap/:codSap`, `DELETE /personal/sap/:codSap` (`@Public()`, mismo patrón que el resto). DTO `ActualizarPersonalSapDto`.
- Frontend: dentro de la misma tarjeta "Listado SAP (validación)", debajo del botón de importar, ahora hay un buscador + tabla paginada (código SAP, nombre SAP, puesto, superintendencia) con iconos de editar/eliminar por fila, y "X registros" como contador. Al importar, la tabla se recarga sola (antes quedaba muda tras el éxito).
- También en "Personal registrado" (el roster CV): se agregó el ícono de editar, reutilizando el mismo modal de "Nuevo personal" pero con el DNI bloqueado (no editable) para no arriesgar que al corregir un dato se cambie por error la identidad del registro — `crearPersonalCerroVerde()` ya hacía upsert por DNI, así que reutilizarlo para editar fue directo.

**Verificado end-to-end contra Postgres local** (driver real): listar sin filtro, buscar por texto ("rodriguez" → coincidencias correctas) y por código exacto, actualizar un campo y revertirlo, actualizar un código inexistente (lanza `NotFoundException` correctamente), eliminar una fila y confirmar que el total baja, y reimportar el Excel para dejar la BD tal como estaba (el import es upsert, así que fue seguro). `tsc --noEmit` limpio en ambos lados.

**No verificado visualmente en navegador** (mismo límite de siempre).

### 8.3 Cambio de arquitectura: el import ya crea colaboradores reales, y CV elimina la asignación a proyecto

El usuario probó buscar "23981" (ya visible en el listado SAP) dentro de una cadena real y no aparecía — porque `personal_sap` (§8) siempre fue una tabla de solo referencia, separada de `personal` (el roster real con el que se guardan fichas). Le pregunté explícitamente cómo debía comportarse esto (ver pregunta de esta sesión) y la respuesta trajo dos decisiones de una vez:

1. **"Cuando suba el Excel, todo el personal que suba debe estar disponible para que cuando pongamos su código en la cadena nos refiera a ese personal."** → el import ahora hace *dual-write*: además de `personal_sap`, crea/actualiza el registro real en `personal` para cada fila.
2. **"Le presentamos nuestro avance a la ingeniera Jenny y nos dijo que eliminemos la parte de proyecto, que acá sea de frente, directamente que se vaya a las cadenas."** → Cerro Verde deja de exigir que un colaborador esté *asignado* a un proyecto puntual (`proyectoPersonal`) antes de poder evaluarlo. Cualquier colaborador del programa CV sirve para cualquier proyecto/cadena CV. **San Martín no se tocó**: sigue exigiendo la asignación de siempre.

**Cómo quedó:**

- `PersonalSapService.importarExcel()` → nuevo método privado `sincronizarPersonal()`: por cada fila, busca un `personal` existente **por `codSap`** (no por DNI) y lo actualiza (nombres/apellidos/cargo/área — sin tocar su DNI si ya tenía uno real); si no existe ninguno con ese código, lo crea. **Esta fuente no trae DNI**, así que en el registro nuevo `personal.dni = código SAP` (columna que ya acepta cualquier numérico de hasta 15 dígitos, según `CrearPersonalCerroVerdeDto`). Consecuencia visible: el campo "DNI del colaborador" en la cadena mostrará el código SAP, no un DNI real, hasta que alguien lo corrija a mano en `/inicioCV/personal`. `nombres`/`apellidos` se derivan con `parseNombresCompletos()` sobre el nombre completo tal como viene en el Excel (no la versión abreviada "primer nombre + primer apellido" de §8, que sigue existiendo solo como dato de referencia en `personal_sap`).
- `PersonalSapService.actualizar()` y `.eliminar()` ahora también sincronizan `personal`: corregir un dato en el listado SAP lo corrige en el colaborador real; eliminar una fila SAP desactiva (`activo = false`, mismo patrón de soft-delete del resto del módulo) al colaborador correspondiente, no lo borra.
- `MonitoreoService.listarPersonalProyecto()` (el roster que alimenta `ColaboradorBuscador` en las 8 pantallas): antes hacía `INNER JOIN proyectoPersonal` filtrado por `proyectoId`. Ahora, si el proyecto pertenece al programa CV, ignora esa asignación y devuelve **todo el personal activo con ese `programaOrigenId`** — es decir, todos los importados/creados vía SAP. San Martín sigue con el filtro de asignación de siempre.
- `monitoreo-validacion-trabajador.util.ts::validarTrabajadorEvaluadoParaFichaCampo()` (se ejecuta al *guardar* la ficha, en los ~13 servicios de agente que la usan): la comprobación "el trabajador no está asignado al proyecto" ahora se **salta por completo cuando el proyecto es de programa CV**. Sin este cambio, el roster hubiera mostrado a todos pero el guardado habría seguido fallando con "El trabajador no está asignado al proyecto seleccionado".

**Consecuencia aceptada, no oculta:** si alguien ya estaba registrado a mano con su DNI real y **también** aparece en el Excel de RRHH pero sin su código SAP cargado en su ficha manual, el import creará un **segundo** registro `personal` (con el código SAP como DNI) para la misma persona — el emparejamiento es por código SAP, no hay forma de saber que son la misma persona sin ese dato en común. No hay deduplicación automática por nombre.

**Efecto colateral que se corrigió de paso:** el dual-write puede volcar miles de filas en "Personal registrado" (`/inicioCV/personal`), que no tenía paginación. Se agregó paginación + búsqueda **del lado del cliente** ahí (20 por página) — no se tocó el endpoint `GET /personal/cerro-verde`, que sigue devolviendo el array completo porque `/inicioCV/proyectos` también lo consume esperando la lista completa (para asignar personal a proyectos — pantalla que, dado este cambio, probablemente ya no tiene sentido para el flujo de fichas de CV, pero no se tocó: no se pidió y podría servir para otro propósito, como headcount).

**Verificado end-to-end contra Postgres local** (driver real, reimportando el Excel real): 5402 filas de `personal` creadas con `programaOrigenId` = Cerro Verde; el registro de "23981" quedó con `dni = '23981'`, nombres/apellidos completos correctos; el proyecto CV de prueba ("Monitoreo") comparte el mismo `programaId` que esos 5402 registros (confirma que el roster los va a listar a todos); `validarTrabajadorEvaluadoParaFichaCampo` para ese trabajador y proyecto **no lanza** el error de asignación (antes sí lo habría hecho, porque no existía ningún `proyectoPersonal`). `tsc --noEmit` limpio en ambos lados.

**No verificado visualmente en navegador** (mismo límite de siempre) — recomendado: recargar una cadena CV y buscar "23981" para confirmar en pantalla.

---

### 8.4 Cambio posterior: se elimina por completo la pantalla de crear/gestionar proyectos

Pedido explícito: *"quiero que quites los proyectos que permiten hacer cadenas en cerro verde, la ingeniera jenny nos dijo que vaya directamente a lo crear cadenas, sin tener que crear proyecto y que lo eliminemos"*. Esto va un paso más allá de §8.3 (que ya había quitado la exigencia de *asignación* a proyecto): ahora se quita también el *paso de elegir/crear* un proyecto al armar una cadena, y la pantalla entera que servía para eso.

Antes de tocar nada se verificó cuántos proyectos CV existían realmente: solo dos — `Monitoreo` (activo, 6 fichas reales) y `Proyecto Prueba Eliminar` (ya inactivo, 0 fichas). Al haber uno solo activo con datos reales, no hacía falta ninguna migración de datos ni consolidación: bastaba con dejar de pedir el proyecto y resolverlo solo.

**Se hizo:**
- `app/(cerro-verde)/inicioCV/nueva-ficha/page.tsx`: se quitó la sección "Proyecto" (dropdown) y el gateo del botón "Continuar" por `proyectoId`. En su lugar, `resolverProyectoCvPorDefecto()` corre en silencio al montar la página: reutiliza el primer proyecto CV activo (`GET /monitoreo/proyectos?programa=CV`) o, si no hubiera ninguno, crea uno con datos por defecto (`nombre: 'Monitoreo'`, `sedeNombre: 'Cerro Verde'`, `fechaInicio` hoy, `fechaFin` +5 años) contra el mismo endpoint que ya usaba la pantalla eliminada. El campo `proyectoId` sigue viajando en la URL hacia cada pantalla de agente exactamente igual que antes — nada cambió del lado de los 8 formularios.
- **Se eliminó** `app/(cerro-verde)/inicioCV/proyectos/page.tsx` completo (crear/editar/eliminar proyectos + asignar/desasignar personal a ellos) y su entrada en el sidebar (`CerroVerdeSidebar.tsx`), el título del topbar (`layout.tsx`) y la tarjeta de acceso rápido del inicio (`page.tsx`).
- En `/inicioCV/personal`: se quitó la columna "Proyecto" de la tabla y el selector "Proyecto (opcional)" del modal de alta/edición — ya no había ninguna pantalla para gestionar esa relación. El backend (`crearParaCerroVerde`, `asignarPersonalCerroVerde`/`desasignarPersonalCerroVerde`, el campo `proyectoId` del DTO) **no se tocó** — queda como capacidad sin usar desde la UI, no se justificaba borrar código de backend que funciona por una limpieza de frontend.

**Verificado:** con el backend y frontend reales corriendo (`localhost:3001`/`3000`), `curl` directo a `GET /monitoreo/proyectos?programa=CV` confirmó que devuelve exactamente `Monitoreo` — la resolución automática lo toma de inmediato, sin crear nada nuevo ni duplicar. `tsc --noEmit` limpio en frontend (este cambio no tocó backend). **No verificado visualmente en navegador** — la pantalla requiere sesión iniciada y no se ingresan credenciales en formularios desde el asistente, aunque ambos servidores ya estaban arriba.

**Pendiente:** confirmar si `/inicioCV/proyectos` debía eliminarse también a nivel de otras posibles referencias futuras (por ejemplo si alguna vez se quisiera reportar headcount por proyecto); por ahora el backend de asignación sigue intacto por si hiciera falta reactivarlo.

---

### 8.5 Hallazgo: 5 pantallas CV nunca tuvieron su agente real en `agentes_monitoreo`

El cliente pidió alinear los nombres de las cadenas con una taxonomía oficial ("Tipos de Monitoreo y sus Agentes Evaluados"). Al revisar la BD real antes de renombrar nada, apareció algo más grave que un simple desajuste de nombre: **Arsénico, Plomo, Neblina Ácida, Metales Pesados y Polvo — pantallas ya construidas en sesiones anteriores — no tenían ninguna fila en `agentes_monitoreo`**. Cada una busca su agente así: `agentes.find(a => a.nombre === 'X')` contra `GET /monitoreo/agentes`; sin la fila, la búsqueda falla y el guardado de la ficha nunca podía completarse. No quedó claro cuándo se perdió (o si nunca se creó) esa semilla — no era parte de lo reportado hasta ahora porque nadie había probado a guardar una ficha completa en esas 5 pantallas.

**Decisiones del cliente para resolverlo (confirmadas explícitamente):**
- La lista de agentes de la taxonomía está completa tal como se envió (categoría 4 solo trae "Factores de Riesgo Disergonómicos").
- Los agentes que se repiten entre "tipos de monitoreo" (Ruido, Arsénico, Plomo, Ácido Sulfúrico, Polvo Respirable y Sílice) **siguen siendo una sola cadena/agente**, igual que antes — el "tipo de monitoreo" no es una dimensión nueva del sistema, solo se renombra si hace falta.
- **Alcance: solo Cerro Verde.** Los agentes que ya comparte San Martín (Dosimetría, Sonometría, Iluminación, Vibración Cuerpo Completo/Mano Brazo, Humos Metálicos) **no se tocaron** — sus nombres ya coincidían con la taxonomía de todas formas (Vibración e Iluminación) o se dejaron como están a propósito.

**Se creó** `drizzle/0058_agentes_cerro_verde_faltantes.sql`: inserta los 5 agentes faltantes con `tipo_referencia = 'puesto'` (mismo patrón que Dosimetría/Vibración/Humos Metálicos — se evalúan por colaborador), usando los nombres oficiales:

| Pantalla CV | Nombre oficial creado |
|---|---|
| `arsenico` | `Arsénico` (ya coincidía, solo faltaba la fila) |
| `plomo` | `Plomo` (ya coincidía, solo faltaba la fila) |
| `metales-pesados` | `Metales Pesados` (ya coincidía, solo faltaba la fila) |
| `polvo` | `Polvo Respirable y Sílice` (antes buscaba `'Polvo'`) |
| `neblina-acida` | `Ácido Sulfúrico (Neblinas Ácidas)` (antes buscaba `'Neblina Ácida'`) |

Para `polvo` y `neblina-acida`, el nombre oficial no coincidía con lo que ya buscaba el frontend, así que además se actualizó: el `.find()` del agente y su mensaje de error, el título "Registro de Monitoreo - …", y la tarjeta de `cerro-verde-agentes.ts` (selector de "Nueva ficha"). Los campos internos (`codigoPolvo`, la etiqueta corta "Código Polvo/Neblina Ácida", el catálogo "Colectores de Polvo") **no se tocaron** — son solo folios/etiquetas internas, no la identidad del agente que hay que hacer coincidir.

**Segundo hallazgo, en la misma revisión:** `neblina-acida/page.tsx` guardaba contra `POST /monitoreo/fichas/neblina-acida`, que **nunca existió** en el controller (era un pendiente ya anotado en handoffs previos, punto 5 de §9). Al comparar su payload contra el de arsénico/plomo/metales-pesados resultó ser exactamente el mismo shape (`GuardarFichaPolvoDto` es genérico: no asume nada específico de "polvo", solo `agenteId` + `datosAgente` libre) — así que en vez de crear un endpoint idéntico, se cambió el frontend para apuntar a `/monitoreo/fichas/polvo`, igual que las otras 3.

**Verificado contra el backend real** (con el servidor corriendo en `localhost:3001`, no un stub): tras aplicar la migración, `GET /monitoreo/agentes` devuelve los 5 agentes con exactamente esos nombres, y los 5 `.find()` de las pantallas ya resuelven un `id` real en vez de `undefined`. `tsc --noEmit` limpio en ambos lados. **No se guardó una ficha real de prueba** (habría requerido fabricar un colaborador+proyecto completos solo para la prueba) — la verificación fue hasta el punto de confirmar que el agente resuelve y el endpoint de destino existe y acepta el mismo DTO que ya usan sus hermanas.

**Pendiente de la taxonomía completa** (fuera de alcance de este cambio — no tienen pantalla CV construida todavía, así que no había ningún "nombre de cadena" que corregir): Ácidos Inorgánicos Volátiles, Vapores Orgánicos (VOCs) — candidato natural para `gases-voc`/`gases-voc-blackline`, que siguen sin formulario—, Arsénico en Superficie, CO y CO2, Biológico, Fuentes Radioactivas, Estrés Térmico (agente ya existe pero como "Estrés Térmico por Calor/Frío", separado — no se tocó por ser compartido con SM). Cuando se construyan esas pantallas, usar los nombres oficiales de la taxonomía desde el principio.

---

### 8.6 Ajuste de campos según lo que realmente exporta la cadena: sin "Área", sin "DNI" visible, Superintendencia se precarga desde SAP

El usuario comparó el formulario en pantalla contra el bloque real "Datos del puesto y personal evaluado" del Excel exportado (imagen que compartió: SUPERINTENDENCIA / SUPERVISOR / PUESTO DE TRABAJO (Posición SAP) / NÚMERO EQUIPO / SEG / NOMBRE DEL COLABORADOR / REGISTRO) y notó que el formulario mostraba campos que no están ahí.

1. **"Área" no se exporta a ningún cell** (verificado en `dosimetria-export.service.ts` y `vibracion-cv-export.service.ts`, los dos únicos con export real construido — los otros 6 comparten el mismo bloque de formulario). Se quitó de las 8 pantallas: el campo visible (7 de ellas lo mostraban; neblina-ácida ya lo tenía oculto pero con el estado muerto igual), su autocompletado al elegir colaborador, su carga desde borrador, y su entrada en el payload de guardado.
2. **"DNI del colaborador" tampoco se exporta**, pero a diferencia de Área **no se quitó su uso interno** — el backend lo sigue necesitando para `validarTrabajadorEvaluadoParaFichaCampo` (`dniEvaluado`/`dniColaborador` sigue viajando en el payload). Solo se ocultó el campo visible en las 7 pantallas que lo mostraban (`plomo`/`metales-pesados` lo etiquetaban distinto: "Registro (DNI)" en vez de "DNI del colaborador" — otra divergencia de markup entre las 7, detectada al revisar cada una antes de editar en lote).
3. **Superintendencia ahora se precarga desde el listado SAP** al elegir colaborador (pedido explícito, con capturas comparando contra el Excel real del código 73091). `seleccionarColaborador` en las 8 pantallas llama a `buscarPersonalSap(p.codSap)` y, si hay dato, hace `setSuperintendencia(...)`. **Sigue siendo un input editable** — esto no revierte la decisión de §8 (que la superintendencia nunca se autocompletara/bloqueara): el campo se rellena como punto de partida, pero el monitorista lo puede corregir a mano si el colaborador apoyó otra área ese día, y `SuperintendenciaSap` sigue alertando en rojo si el valor final diverge de SAP. En `neblina-acida`, cuyo campo es un dropdown de opciones fijas (no un `<input>` libre — ver ⚠ de §6), la precarga funciona igual porque el botón solo renderiza el string en `superintendencia`, sin restringirlo a las 5 opciones predefinidas.

**Verificado contra el backend y datos reales** (mismo caso que mostró el usuario, código SAP `73091`): `GET /personal/sap/73091` devuelve `superintendencia: "Operaciones Mina Acarreo"`, exactamente lo que muestra el Excel de RRHH; `GET /monitoreo/personal-proyecto` confirma que ese mismo código ya es un colaborador real y buscable (`dni: '73091', nombres: 'JUAN DIEGO', apellidos: 'QUISPE CANAZA', cargo: 'Tecnico III Camion'`). `tsc --noEmit` limpio en frontend (cambio no tocó backend).

**No verificado visualmente en navegador** — mismo límite de siempre.

---

## 9. Pendiente

1. **Correr `0057_personal_sap.sql` y `0058_agentes_cerro_verde_faltantes.sql` en producción** — por ahora solo están en local (ver §0, §8 y §8.5). Sin `0058`, Arsénico/Plomo/Metales Pesados/Polvo/Neblina Ácida seguirán sin poder guardarse en producción aunque el código ya esté desplegado.
2. **Resuelto en §8.1 y §8.3**: el buscador es por código SAP y el import ya crea colaboradores reales usables sin asignación a proyecto. Queda pendiente:
   - **Duplicados**: si alguien ya registrado a mano (con DNI real) también está en el Excel de RRHH pero sin su código SAP guardado, el import le crea un segundo registro (ver ⚠ de §8.3). Antes de producción, conviene revisar/cargar el código SAP de quienes ya estén registrados a mano para que el import los actualice en vez de duplicarlos.
   - **Resuelto en §8.4**: `/inicioCV/proyectos` se eliminó por completo, confirmado por el cliente.
   - **DNI = código SAP**: aceptado como decisión consciente, pero vale la pena que RRHH sepa que el "DNI" mostrado en las cadenas para personal importado por Excel es en realidad su código SAP hasta que alguien lo corrija a mano.
3. **Los 4 agentes CV sin pantalla** (`gases-voc`, `gases-voc-blackline`, `iluminacion`, `sonometria`): si se construyen, replicar el patrón `numeroEquipo` siempre visible + `operaEquipo` derivado (§6), y el recuadro `SuperintendenciaSap` (§8).
4. **L mín dB(A)** (Dosimetría): no está en el PDF Larson Davis pero sí en los Excel reales. Aclarar origen con el cliente — sigue pendiente de handoffs anteriores.
5. **Resuelto en §8.5**: `POST /monitoreo/fichas/neblina-acida` nunca existió; se cambió el frontend para que reuse `/monitoreo/fichas/polvo` (mismo DTO genérico que ya usan arsénico/plomo/metales pesados), en vez de crear un endpoint idéntico.
6. **Hidratación**: recarga dura (F5) de `/inicioCV/nueva-ficha` deja la página colgada; navegando client-side funciona. Afecta al testeo manual.
7. **Limpieza de terceros**: los 3 archivos `__tmp-gen-*.ts` que commiteó el compañero (§1).
8. **Catálogos que arrancan vacíos**: `dosimetria_supervisor` (§3) y `cv_control_implementado` ya tiene 8 valores sembrados, pero `dosimetria_supervisor` no tiene semilla — cargar nombres reales desde `/inicioCV/catalogos` antes de usarlo en producción.
9. **Vista previa en navegador**: casi nada de esta sesión se verificó visualmente en un navegador real (requiere login, y no se ingresan contraseñas en formularios desde el asistente). Toda la verificación fue por código, compilación, comparación celda-a-celda contra archivos reales, y llamadas HTTP directas a los endpoints.

---

## 10. Archivos tocados (sin commitear)

**Backend — nuevos**
- `src/modules/monitoreo/hoja-excel-pdf.service.ts` (**motor común** de render Excel→PDF)
- `src/modules/monitoreo/dosimetria-pdf-export.service.ts` (export PDF Dosimetría)
- `src/modules/monitoreo/vibracion-cv-pdf.service.ts` (autocompletado PDF Vibración)
- `src/modules/monitoreo/vibracion-cv-export.service.ts` (export Excel Vibración)
- `src/modules/monitoreo/vibracion-cv-pdf-export.service.ts` (export PDF Vibración)
- `src/modules/personal/personal-sap-excel.parser.ts` (parser del listado SAP)
- `src/modules/personal/personal-sap.service.ts` (import/consulta/listado/edición/borrado del listado SAP)
- `src/modules/personal/dto/actualizar-personal-sap.dto.ts`
- `drizzle/0056_catalogo_controles_implementados.sql`
- `drizzle/0057_personal_sap.sql`
- `drizzle/0058_agentes_cerro_verde_faltantes.sql` (agentes Arsénico/Plomo/Metales Pesados/Polvo Respirable y Sílice/Ácido Sulfúrico)
- `templates/cadena-vibracion-cv.xlsx`
- `components/cerro-verde/BloqueEstadoEquipo.tsx` (frontend, compartido por Dosimetría)
- `components/cerro-verde/SuperintendenciaSap.tsx` (frontend, compartido por las 8 pantallas)
- `modules/catalogos/useControlesImplementados.ts` (frontend)
- `modules/personal/personal-sap.api.ts` (frontend)
- `app/(cerro-verde)/inicioCV/informes/page.tsx` pasó de redirect a página real (frontend)

**Backend — modificados**
- `scripts/run-migrations.ts` (registro de `0056`, `0057` y `0058`)
- `src/modules/monitoreo/dosimetria-export.service.ts` (`construirWorkbook` extraído, encabezado `AK56` derivado de `numeroEquipo`, campo Supervisor)
- `src/modules/monitoreo/monitoreo.controller.ts`, `monitoreo.module.ts` (registro de los servicios nuevos + endpoints)
- `src/modules/monitoreo/monitoreo.service.ts` (`listarPersonalProyecto` selecciona `codSap` y, para proyectos CV, ya no filtra por asignación a proyecto)
- `src/modules/monitoreo/monitoreo-validacion-trabajador.util.ts` (`validarTrabajadorEvaluadoParaFichaCampo` no exige asignación a proyecto cuando el proyecto es CV)
- `src/modules/personal/personal.controller.ts`, `personal.module.ts` (endpoints `/personal/sap/*`: import, buscar, listar, actualizar, eliminar)
- `src/db/schema/personal.ts` (tabla `personalSap`)
- `src/modules/usuarios/usuarios.constants.ts` (rol `gabinete`)

**Frontend — modificados**
- `app/(cerro-verde)/inicioCV/dosimetria/page.tsx` (Supervisor, `operaEquipo` derivado, `BloqueEstadoEquipo`, `SuperintendenciaSap`)
- `app/(cerro-verde)/inicioCV/{polvo,arsenico,humos-metalicos,plomo,neblina-acida,metales-pesados}/page.tsx` (`operaEquipo` derivado + combo de controles + `SuperintendenciaSap`)
- `app/(cerro-verde)/inicioCV/vibracion/page.tsx` (selector tipo, estado de asiento, PDF real, `fotoNombre`, `SuperintendenciaSap`)
- `app/(cerro-verde)/inicioCV/catalogos/page.tsx` (`cv_control_implementado`)
- `app/(cerro-verde)/inicioCV/personal/page.tsx` (import + tabla buscable/paginable del listado SAP con editar/eliminar; edición también en el roster CV, con DNI bloqueado; paginación/búsqueda del lado del cliente en "Personal registrado" porque el import ahora puede volcar miles de filas ahí)
- `components/cerro-verde/CerroVerdeSidebar.tsx` (sin Equipos, "Cadenas", Informes por rol)
- `components/cerro-verde/FichasCampoTabs.tsx` (sin pestaña Informes)
- `components/cerro-verde/InformesTabContent.tsx` (reescrito sobre `aprobadas-por-mi`)
- `components/cerro-verde/CadenasAprobadasTabContent.tsx`, `CadenasRevisadasTabContent.tsx` (gating de export por agente, botón PDF también para Vibración)
- `components/espacios/panel/UsuarioFormModal.tsx`, `panel/tabs/UsuariosTab.tsx` (rol gabinete)
- `modules/espacios/constants.ts`, `modules/espacios/types.ts` (rol gabinete)
- `modules/monitoreo/export.api.ts` (4 funciones de descarga nuevas)
- `app/(cerro-verde)/inicioCV/polvo/page.tsx` (lookup de agente → `Polvo Respirable y Sílice`)
- `app/(cerro-verde)/inicioCV/neblina-acida/page.tsx` (lookup de agente → `Ácido Sulfúrico (Neblinas Ácidas)`; guardado apunta a `/monitoreo/fichas/polvo` en vez del endpoint inexistente)
- `app/(cerro-verde)/inicioCV/cerro-verde-agentes.ts` (nombres oficiales en las tarjetas de Polvo y Neblina Ácida)
- Las 8 pantallas CV (§8.6): sin campo "Área"; sin campo visible de DNI (sigue viajando en el payload); `seleccionarColaborador` precarga "Superintendencia" desde `buscarPersonalSap`.
- `components/cerro-verde/SuperintendenciaSap.tsx`, `modules/personal/personal-sap.api.ts` (comentarios actualizados: el componente valida, la precarga vive en cada pantalla)
- `app/(cerro-verde)/inicioCV/nueva-ficha/page.tsx` (§8.4: sin paso de elegir proyecto, se resuelve solo)
- `app/(cerro-verde)/inicioCV/layout.tsx`, `page.tsx` (§8.4: sin título/tarjeta de "Proyectos")
- `app/(cerro-verde)/inicioCV/personal/page.tsx` (§8.4: sin columna/selector de proyecto, además de lo ya listado arriba)

**Backend — eliminado:** nada.
**Frontend — eliminado:** `app/(cerro-verde)/inicioCV/equipos/page.tsx`; `app/(cerro-verde)/inicioCV/proyectos/page.tsx` (§8.4).

---

## 11. Cómo verificar rápido

```bash
# Migraciones (idempotentes)
cd backend && npm run db:migrate

# Compilación
cd backend && npx tsc --noEmit
cd frontend && npx tsc --noEmit
```

Todos los scripts de verificación usados en esta sesión (comparación celda-a-celda contra los Excel/PDF reales, extracción de imágenes, análisis de content stream de PDF) fueron temporales y se descartaron. Si hay que repetir alguna verificación, el patrón general es:

1. Instanciar el servicio de export/extracción directamente (sin levantar Nest), con un stub de Drizzle que devuelve datos fijos vía `Proxy`.
2. Comparar el resultado celda por celda (Excel) o campo por campo (JSON de extracción) contra el archivo real del cliente.
3. Para PDFs generados: usar `pdf-lib` para inspeccionar el content stream (nunca asumir — los colores, anchos de línea y anclas de imagen tienen convenciones no obvias de PDFKit/ExcelJS, ver los ⚠ de §2 y §7.4).
4. Para el import SAP (§8): se verificó con el driver real de Drizzle contra Postgres local (no un stub) — es la única verificación de esta sesión que corrió contra una BD real en vez de un `Proxy`, porque `onConflictDoUpdate` no es fácil de simular fielmente con un stub.

---

## 12. Decisiones del cliente registradas en esta sesión

- "Opera equipo" (línea amarilla / verificación de controles): **condición automática sobre si `numeroEquipo` tiene contenido**, no un check manual. Confirmado dos veces.
- La capacidad de "número de equipo → bloque condicional" debe existir **en todos los agentes** eventualmente, incluidos los que aún no tienen pantalla CV.
- Vibración Cuerpo Completo y Mano-Brazo: **mismos campos, mismo Excel** — solo cambian los valores (coeficientes de frecuencia, posición del colaborador).
- **Posición del colaborador (Vibración): lo rellena el monitorista, campo 100% libre.** El cliente aclaró en llamada de seguimiento (2026-08-03) que aunque en la práctica lo usual es Sentado para línea amarilla (Cuerpo Completo) y Parado/inclinado para Mano-Brazo, **no debe auto-derivarse ni bloquearse según el tipo de vibración** — "lo podemos dejar para que él lo pueda escogerlo". La implementación ya cumple esto sin cambios: es un radio manual (`vibracion/page.tsx`, sección "Información técnica") sin ninguna lógica que lo ate a `tipoVibracion`. Si alguien propone auto-seleccionarlo en el futuro, esta es la razón para no hacerlo.
- Gráfico "Historia del tiempo" de Vibración: **aceptable dejarlo manual** si no se puede extraer con garantías (el cliente lo ofreció antes de que se confirmara la imposibilidad técnica).
- **Listado SAP: es para VALIDAR la superintendencia, nunca para autocompletarla, y el resultado de esa validación vive solo en la ficha de campo, no en el producto final (PDF/Excel exportado).** Ejemplo del cliente: un colaborador puede estar apoyando otra área el día de la evaluación (p. ej. de Concentrado de Ventas apoyando en Logística); si el sistema sobrescribiera la superintendencia con el dato de SAP, la cadena mostraría el área equivocada. La superintendencia real de la cadena la escribe el monitorista; el dato SAP solo se muestra al lado, en rojo si no coincide, para que investigue el porqué. Ver §8.
- Orden de trabajo: **una funcionalidad por tanda** (regla ya establecida en handoffs anteriores, se mantuvo).

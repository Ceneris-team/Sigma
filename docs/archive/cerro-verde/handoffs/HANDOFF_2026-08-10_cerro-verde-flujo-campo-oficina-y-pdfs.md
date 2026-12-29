# Handoff — Cerro Verde: flujo campo→oficina, extracción de PDFs con imagen, y bug crítico de estado (2026-08-10, sesión de tarde)

Continúa de `HANDOFF_2026-08-10_cerro-verde-metales-pesados.md` (sesión de la mañana). Este documento resume **todo** lo hecho en la sesión de la tarde/noche del mismo día, para que otra IA (o el mismo Claude en un chat nuevo) pueda seguir sin releer el chat.

> **Regla de oro de este proyecto, reconfirmada varias veces hoy:** ante cualquier duda sobre un formato del cliente (PDF, Excel), ábrelo y verifícalo de verdad antes de asumir nada. Hoy se resolvió un "eso no se puede hacer" de una sesión anterior (gráfico de Vibración) simplemente instalando la herramienta correcta y verificando con los PDFs reales que el cliente mandó.

---

## 0. Estado del repositorio

- **Rama:** `develop`.
- **Ya commiteado**, commit `56aa8c4 "feat: flujo de monitorista"` (2026-08-10 12:38): todo el bloque grande de esta sesión — visibilidad de pestañas por rol, el flujo campo→oficina completo (migraciones, backend, frontend), los campos de texto libre de Humos Metálicos, y la reestructuración de Ponderación/Coeficiente de frecuencia de Vibración (ver §2, §3 y §5 más abajo). Detalle en `git show 56aa8c4 --stat`.
- **Sin commitear** (working tree al cierre de esta sesión):
  - `backend/src/modules/monitoreo/dosimetria-pdf.service.ts` — reescrito (§6).
  - `backend/src/modules/monitoreo/dosimetria-pdf-export.service.ts` — comentario del tamaño de página actualizado (§7).
  - `backend/src/modules/monitoreo/vibracion-cv-pdf.service.ts` — refactor para usar el util compartido (§6).
  - `backend/src/modules/monitoreo/monitoreo.service.ts` — **fix crítico** de `recalcularEstadoFicha` (§8, léelo primero si algo se rompe).
  - `backend/src/modules/monitoreo/pdftoppm.util.ts` — **nuevo**, util compartido (§6).
  - `backend/templates/cadena-dosimetria-cv.xlsx` — **plantilla oficial modificada** (filas más altas, §7). Revisar visualmente antes de commitear.
  - `frontend/app/(cerro-verde)/inicioCV/dosimetria/page.tsx` — se quitaron los chips `CandidatosPdf` (§4).
- Backend y frontend compilan limpio (`npx tsc --noEmit`) en ambos lados al cierre de la sesión. Excepción preexistente de siempre: `equipos.service.hu04.spec.ts`.
- **poppler-utils (`pdftoppm`) instalado en esta PC de desarrollo** (winget, paquete `oschwartz10612.Poppler`) — **NO está instalado en el servidor de producción (AWS)**. Ver §6 y §9, es el pendiente más importante de esta sesión.

---

## 1. Cómo empezó esta sesión

El usuario llegó pidiendo arreglar un error de conexión a Postgres local en esta PC del trabajo (contraseña distinta a la de su PC de casa — era `123`, se cambió a `saynomore` con `ALTER USER postgres WITH PASSWORD 'saynomore'` para que coincida con `.env`). Eso ya quedó resuelto, no es relevante para el código, solo un dato por si se repite en otra PC nueva.

A partir de ahí, en orden, el usuario pidió:

1. Ocultar pestañas por rol en Cadenas de Cerro Verde (Firmas/Revisión/Aprobadas/Revisadas).
2. El flujo completo "monitorista de campo llena 70%, monitorista de oficina completa y genera" (esta fue la pieza más grande de la sesión).
3. Corregir un bug de guardado + varios ajustes de ese mismo flujo tras probarlo en vivo (botones, modal de confirmación, privacidad de Borradores).
4. Campos de texto libre en Humos Metálicos.
5. Quitar los chips de "Del PDF" en Dosimetría (la lógica automática ya existía).
6. Cambiar la imagen que se extrae del PDF de Dosimetría para que sea tablas+gráfico, como el Excel del cliente.
7. Reestructurar los campos "Coeficiente de frecuencia" de Vibración en dos bloques con significado distinto, y extraer también el gráfico de la página 2 del PDF de Vibración (antes se creía imposible).
8. **Bug crítico reportado en vivo:** una cadena de Dosimetría generada por un monitorista de oficina nunca le llegaba a ningún gabinetista.

---

## 2. Visibilidad de pestañas por rol (Cerro Verde → Cadenas)

Antes todas las pestañas (Fichas, Borradores, Firmas, Revisión, Aprobadas, Revisadas) se mostraban a todos los roles, aunque el backend ya bloqueaba el contenido para quien no tenía permiso (mensaje "No tienes permiso..."). El cliente pidió ocultar directamente el botón de la pestaña, no solo bloquear el contenido.

- Nueva función `tabsVisiblesParaRol(rolNombre)` en `frontend/components/cerro-verde/FichasCampoTabs.tsx`:
  - **monitorista** → `['fichas', 'borradores', 'por-completar']` (ver §3).
  - **gabinete** → `['fichas', 'borradores', 'revision', 'aprobadas', 'revisadas']` (sin Firmas).
  - cualquier otro rol (administrador, líder, administrador de contrato) → todas.
- `frontend/app/(cerro-verde)/inicioCV/nueva-ficha/page.tsx`: si alguien llega por URL directa a una pestaña que su rol no tiene permitida, se le redirige de vuelta a Fichas (no solo se oculta el botón).

---

## 3. Flujo campo→oficina (la pieza más grande de la sesión)

### 3.1 El pedido del cliente (vía la ingeniera Jenny, relatado por el usuario)

> El monitorista de campo llena ~70% de la cadena y la pasa a revisión. El monitorista de oficina la completa (~30% restante) y recién ahí genera el reporte, que pasa a gabinete.

Decisiones de diseño confirmadas explícitamente por el usuario antes de construir (ver el `AskUserQuestion` de esa parte de la sesión):

- **Campo vs. oficina se decide por orden de acción, no por un rol fijo del usuario.** Quien crea la ficha es "campo" para ella; quien la pasa a revisión y luego quien la genera pueden ser cualquier monitorista — no hay un campo `tipo_monitorista` en `usuarios`.
- **No se bloquea la autogeneración**: el mismo monitorista que inició la cadena puede completarla y generarla él mismo si quiere. "Por completar" es organizativo, no un candado.
- **"Por completar" es una pestaña nueva**, separada de Borradores (que sigue existiendo, pero ahora privada — ver §3.4).
- **Se guarda un snapshot completo** de la versión de campo y de la versión de oficina (no solo quién/cuándo).

### 3.2 Nuevo estado `pendiente_oficina`

- Migración `backend/drizzle/0064_estado_pendiente_oficina.sql`: `ALTER TYPE "public"."estado_ficha" ADD VALUE IF NOT EXISTS 'pendiente_oficina';`
- `backend/src/db/schema/enums.ts`: agregado a la lista del pgEnum `estadoFicha`.
- Flujo de estados de una cadena CV ahora: `borrador` (privado) → `pendiente_oficina` (cola compartida) → `completa` (bandeja de gabinete) → `aprobada`/`observado`/`anulado`.

### 3.3 Snapshots campo/oficina

- Migración `backend/drizzle/0063_fichas_completado_campo_oficina.sql`: agrega a `fichas_monitoreo` las columnas `datos_agente_campo` (jsonb), `datos_agente_oficina` (jsonb), `completado_por` (uuid), `fecha_completado` (timestamptz).
- `backend/src/db/schema/monitoreo.ts`: columnas agregadas al schema Drizzle.
- Lógica en los 3 servicios de guardado (`monitoreo-dosimetria.service.ts`, `monitoreo-polvo.service.ts` —familia de 6 agentes—, `monitoreo-vibracion-cv.service.ts`), todos con el mismo patrón:
  ```ts
  const pasandoARevision = dto.accion === 'pasar_revision';
  const estado = estricto ? 'completa' : pasandoARevision ? 'pendiente_oficina' : 'borrador';
  // Se congela la PRIMERA vez que la ficha sale de 'borrador' (al pasar a
  // revisión, o si alguien la genera de un tirón sin pasar por ahí). Una vez
  // fijado, nunca se vuelve a tocar — es "lo que dejó campo".
  const primeraSalidaDeBorrador = (pasandoARevision || estricto) && !datosAgenteCampoExistente;
  ```
  `datosAgenteOficina`/`completadoPor`/`fechaCompletado` se fijan cada vez que `estricto` (accion `generar`), sin importar si ediciones de revisión posteriores del gabinete cambian `datosAgente` después.
- **Ojo:** el diseño de "cuándo se congela `datosAgenteCampo`" cambió respecto a como se planteó al principio de esta sesión (se dijo "al crear la ficha") — se corrigió a "en la primera salida de `borrador`", porque es más fiel a lo que de verdad dejó el monitorista de campo (puede guardar borrador varias veces antes de pasar a revisión).

### 3.4 Borradores ahora privados otra vez (revierte una decisión de la sesión del 05-08)

`MonitoreoService.listarBorradores` (en `monitoreo.service.ts`) tenía desde el 05-08 una condición que compartía los borradores de Cerro Verde entre todos los monitoristas. El cliente pidió revertir eso explícitamente hoy: **cada quien ve solo sus propios borradores**, igual que San Martín siempre hizo. Se quitó la cláusula `or(eq(programas.codigo,'CV'), ...)` y quedó el filtro simple `eq(fichasMonitoreo.creadoPor, usuarioId)` para cualquier rol que no sea admin/líder.

### 3.5 Nuevo endpoint y pestaña "Por completar"

- `MonitoreoService.listarPendientesOficina(proyectoId?, agenteId?)` (nuevo método): lista fichas `estado = 'pendiente_oficina'` de Cerro Verde, **sin filtrar por creador** — es la cola compartida.
- `GET /monitoreo/fichas/pendientes-oficina` (nuevo endpoint en `monitoreo.controller.ts`), cubierto automáticamente por el guard de monitorista (`/^\/monitoreo(\/|$)/` ya es whitelist total).
- `frontend/components/cerro-verde/PorCompletarTabContent.tsx` (nuevo) consume ese endpoint, muestra código de cadena, agente, evaluado, fecha e **"Iniciada por"** (el creador), con botón "Completar" que navega a la ficha.
- `frontend/components/cerro-verde/PorCompletarWidget.tsx` (el widget del home de CV que ya existía) se cambió para usar el mismo endpoint nuevo en vez de `/borradores`.

### 3.6 Botones nuevos y modal de confirmación (las 8 pantallas de agente CV)

Aplicado idénticamente en `dosimetria`, `vibracion`, `polvo`, `arsenico`, `humos-metalicos`, `plomo`, `neblina-acida`, `metales-pesados` (todas bajo `frontend/app/(cerro-verde)/inicioCV/`):

- Ficha nueva o en `borrador`: botones **GUARDAR BORRADOR** + **PASAR A REVISIÓN** (antes era "GUARDAR Y GENERAR REPORTE").
- Ficha en `pendiente_oficina` (abierta desde "Por completar"): **solo GENERAR REPORTE**.
- Nuevo accion `'pasar_revision'` agregado a los 3 DTOs (`guardar-ficha-dosimetria.dto.ts`, `guardar-ficha-polvo.dto.ts`, `guardar-ficha-vibracion-cv.dto.ts`), validación laxa (igual que `borrador`, no la estricta de `generar`).
- **Bug encontrado y corregido en la misma sesión, antes de que el usuario lo reportara en vivo:** al terminar "Pasar a revisión" o "Generar reporte", el formulario se quedaba en la misma pantalla mostrando el botón del *siguiente* paso (confuso: "Generar reporte" parecía seguir pendiente después de haber generado). Se reemplazó por un modal (`frontend/components/cerro-verde/CadenaResultadoModal.tsx`, nuevo, compartido por las 8 pantallas): mensaje "Cadena pasada a revisión" o "Reporte generado", botón ACEPTAR que navega de vuelta a la lista de Cadenas. Así nunca hace falta decidir qué botón mostrar después — se corta el flujo.
- También se agregó `window.scrollTo({top:0})` en el `finally` de cada `guardar()`, porque el mensaje de error/éxito se renderiza debajo del header *sticky* y si el monitorista estaba scrolleado en medio de un formulario largo, no veía que había pasado algo.

---

## 4. Dosimetría: se quitaron los chips "Del PDF"

El usuario pidió que desaparecieran los chips clicables "Del PDF: X (Slow)/(Fast)" y "X% (12h)/(8h)" debajo de L Máx, LMP, Dosis y TWA. Al revisar el código se descubrió que **la lógica de auto-selección ya existía y ya funcionaba** (`useEffect`s en `dosimetria/page.tsx` ~línea 546-592): elige automáticamente el valor más alto entre Slow/Fast para L Máx, y el valor de la columna 12h/8h según la Jornada Laboral para LMP/Dosis/TWA. Los chips eran un selector manual redundante de una decisión de diseño anterior (sesión del 27-07). Se quitaron los 4 usos de `<CandidatosPdf>` y el componente entero (ya sin uso). **La lógica automática no se tocó.**

---

## 5. Vibración: "Ponderación" vs "Coeficiente de frecuencia"

Antes había dos bloques mal nombrados: "Coeficiente de frecuencia (Serie 1)" (con los valores reales de Factores k del PDF, autocompletados) y "Coeficiente de frecuencia (Serie 2)" (vacío, sin sentido — el reporte nunca trae una segunda serie).

Ahora:
- **Bloque "Ponderación"** (posición donde antes estaba "Serie 1"): eje X = `Wd`, eje Y = `Wd`, eje Z = `Wk` — valor fijo de la norma ISO 2631-1, **no viene del PDF**, arranca con esos defaults, editable por si acaso.
- **Bloque "Coeficiente de frecuencia"** (sin "serie", posición donde antes estaba "Serie 2"): ahí van los Factores k reales, autocompletados desde el PDF (sombreado verde).

Cambios de datos (`frontend/app/(cerro-verde)/inicioCV/vibracion/page.tsx`):
- Nuevo shape en `datosAgente`: `ponderacion: {ejeX, ejeY, ejeZ}` + `coeficienteFrecuencia: {ejeX, ejeY, ejeZ}` (plano, **ya no** envuelto en `.serie1`/`.serie2`).
- `backend/src/modules/monitoreo/vibracion-cv-export.service.ts`: `Y23/Y24/Y25` (Ponderación) lee `da.ponderacion` con fallback a la constante `PONDERACION_EJE` de siempre; `AT23/AT24/AT25` (Factores k) lee `da.coeficienteFrecuencia` con fallback a `.serie1` **para no romper fichas ya guardadas antes de este cambio**.
- `backend/src/modules/monitoreo/vibracion-cv-pdf.service.ts`: el DTO de extracción pasó de `coefEjeX1/Y1/Z1` a `coefEjeX/Y/Z` (nombres más simples, ya no hay "1"/"2").

---

## 6. Extracción de PDF con imagen — Dosimetría y Vibración (la parte técnicamente más interesante)

### 6.1 El hallazgo: no había ninguna imagen embebida, había que rasterizar

Para Vibración, un handoff anterior (03-08) había concluido "el gráfico de la página 2 no se puede extraer, es vectorial, no hay poppler ni navegador headless en el proyecto, el cliente aceptó dejarlo manual". El usuario volvió a pedirlo hoy, esta vez adjuntando PDFs reales. Se **verificó de nuevo, exhaustivamente** (recorriendo TODOS los objetos indirectos del PDF con `pdf-lib`, no solo por página): confirmado, 0 imágenes en todo el archivo, ~830 operadores de trazo vectorial en la página del gráfico. La conclusión técnica de antes seguía siendo correcta.

La diferencia esta vez: **se instaló poppler-utils** (`winget install oschwartz10612.Poppler` en esta PC de desarrollo Windows). Con `pdftoppm` disponible, no importa que el contenido sea vectorial — se rasteriza la página completa tal como se ve, igual que abrir el PDF y hacer una captura de pantalla. Se verificó contra los 2 PDFs de Vibración y los 2 de Dosimetría que el usuario adjuntó: el resultado es pixel-perfecto, coincide con las capturas de referencia que mandó.

### 6.2 Util compartido `pdftoppm.util.ts`

`backend/src/modules/monitoreo/pdftoppm.util.ts` (nuevo): `rasterizarPaginaPdf(buffer, pagina, dpi=150): Promise<Buffer | null>`.

- En producción (Linux, `poppler-utils` vía apt) basta el comando `pdftoppm` en el PATH.
- **En este dev Windows, `winget` deja el paquete en `%LOCALAPPDATA%\Microsoft\WinGet\Packages\oschwartz10612.Poppler_Microsoft.Winget.Source_8wekyb3d8bbwe\poppler-XX.XX.X\Library\bin\pdftoppm.exe`, pero el PATH de usuario que winget actualiza NO llega a procesos ya abiertos** (no hay forma de "recargar" el PATH de un proceso vivo en Windows). Por eso la función primero intenta `pdftoppm` a secas y, si falla, busca esa ruta de instalación conocida directamente — así funciona sin tener que reiniciar el servidor de desarrollo cada vez.
- Nunca lanza: si `pdftoppm` no está disponible por ningún medio, devuelve `null` y quien llama decide el fallback (que ya existía: campo/foto manual).

`vibracion-cv-pdf.service.ts` se refactorizó para usar este util compartido en vez de tener su propia copia de la lógica de resolución de ruta + spawn (que se había escrito primero ahí, luego se extrajo).

### 6.3 Vibración: gráfico de página 2

`VibracionCvPdfService.extraerGraficoPagina2()`: rasteriza la página 2 completa (150 DPI), recorta márgenes en blanco con `sharp().trim()`, devuelve `data:image/png;base64,...` en el nuevo campo `graficoBase64` de `ExtraccionPdfVibracionCv`. El frontend (`vibracion/page.tsx`) lo convierte a `File` con el helper `dataUrlAFile` (mismo patrón que ya usaba Dosimetría) y lo mete en `fotoGraficoHistorico`.

Curiosidad resuelta: la sección de la página 2 encima del gráfico se llama literalmente **"Parcelas"** en el reporte HVM — es el nombre real de esa sección del PDF, no un error.

### 6.4 Dosimetría: imagen compuesta tablas + gráfico (reemplaza la extracción de imagen aislada)

El usuario pidió que la imagen extraída ya no sea solo el gráfico "Historia de Tiempo" (que SÍ viene embebido como imagen real en el PDF de Dosimetría, a diferencia de Vibración) sino que se vea como en su Excel de referencia: las tablas del reporte (Información General del Medidor / Dosímetros Virtuales / Medición General / Pre-Post Calibración, y si aplica "Resultados Modificados") **arriba**, y el gráfico **abajo**, todo en una sola imagen.

Se verificó con los 2 PDF reales que el usuario adjuntó (incluido el caso "data cortada" con sección "Resultados Modificados") que **la página 1 tiene exactamente esas tablas y la última página tiene exactamente el gráfico** — coincide con la referencia del cliente.

`dosimetria-pdf.service.ts` se **reescribió por completo**: se eliminó todo el código viejo de reconstrucción manual de PNG desde el XObject crudo (~100 líneas de manejo de streams FlateDecode/SMask/CRC32 a mano). El nuevo método `extraerImagenResumen(buffer, numPaginas)`:
1. Rasteriza página 1 y la última página con `rasterizarPaginaPdf` (en paralelo).
2. Recorta márgenes en blanco de cada una con `sharp().trim()`.
3. Si alguna quedó más angosta que la otra, la agranda al ancho de la más ancha (`sharp().resize({width})`) para que el apilado no quede descentrado.
4. Las apila verticalmente con `sharp({create:...}).composite([...])`.
5. Devuelve el PNG combinado en base64, en el mismo campo `graficoBase64` de siempre (el frontend no necesitó cambios — sigue siendo `fotoGraficoHistorico` con `fotoNombre: 'Gráfico histórico de ruido'`).

---

## 7. Se agrandó el espacio del gráfico en la plantilla Excel oficial (con confirmación del usuario)

La imagen compuesta es mucho más alta que el hueco que tenía reservado el Excel `cadena-dosimetria-cv.xlsx` en la celda "Gráfico Histórico de Ruido en Minutos" (ancla `C48:AD52`, ~389pt de alto). Sin ajustar nada, Excel la habría **aplastado/estirado** dentro de ese espacio chico (el código de este proyecto siempre estira imágenes a `{width,height}` exacto, nunca usa `fit`), volviendo ilegibles las tablas.

Se le preguntó al usuario explícitamente si quería (a) que la imagen compuesta solo se viera en el formulario como referencia, dejando el Excel oficial con el gráfico solo de siempre, o (b) que el Excel/PDF oficial también mostrara la imagen completa agrandando el espacio. **Eligió (b).**

Cómo se hizo (sin insertar filas, para no correr el riesgo de desplazar TODAS las demás referencias de celda del archivo, que ya estaban verificadas celda por celda en sesiones anteriores):
- Se **agrandó la altura** de las filas 48 y 52 (1-indexado, ExcelJS) del rango del ancla existente — el ancla en sí (`ANCLAS_IMAGEN['Gráfico histórico de ruido']` en `dosimetria-export.service.ts`) **no cambió**, sigue apuntando a las mismas filas/columnas; solo esas filas ahora son más altas.
- Cálculo: ancho real del ancla en columnas C:AD ≈ 743pt; se midió la proporción real de la imagen compuesta generada (altura/ancho ≈ 1.2544); alto objetivo ≈ 894pt; factor de crecimiento ≈ 2.457 aplicado a las filas 48 (141.4→347.4pt) y 52 (204.95→503.5pt), dejando las filas espaciadoras (49/50/51) igual.
- Efecto colateral esperado y aceptado: la hoja completa creció de ~2045pt a ~2573pt de alto total, así que el PDF (que ya escala dinámicamente para caber en una página A3, ver `HojaExcelPdfService.renderizar`) ahora usa una escala menor (~0.39 en vez de ~0.49 — fuentes de ~4.3pt en vez de ~5.4pt). **Se verificó visualmente exportando una ficha real a Excel y a PDF: todo el resto del documento sigue intacto y legible, cabe en 1 sola página.** Comentario de `dosimetria-pdf-export.service.ts` actualizado con las cifras nuevas.
- **Se hizo un backup (`cadena-dosimetria-cv.xlsx.bak`) antes de tocar la plantilla y se borró al confirmar que el resultado se veía bien** — igual, el original sigue en el historial de git (`git show HEAD:backend/templates/cadena-dosimetria-cv.xlsx` si hiciera falta revertir).

**Pendiente:** el usuario todavía no vio esta plantilla modificada con sus propios ojos (solo yo la verifiqué por captura). Vale la pena que la abra en Excel antes de commitear, dado que es el documento oficial auditado.

---

## 8. 🔴 Bug crítico encontrado y corregido: Dosimetría CV nunca llegaba a gabinete

### Síntoma reportado por el usuario

Un monitorista de oficina generó el reporte de una cadena de Dosimetría real y **no le llegó a ningún gabinetista**. Probó lo mismo con Vibración y sí funcionó. Lo que se veía en la pestaña Revisión era una ficha vieja (05-08), no la que acababa de generar.

### Causa raíz

`POST /monitoreo/fichas/dosimetria` (en `monitoreo.controller.ts`) envuelve el guardado con una función legacy, `conEstadoRecalculado`, que pertenece **exclusivamente al flujo de San Martín**: después de guardar, llama a `MonitoreoService.recalcularEstadoFicha(fichaId, false)`, que revisa si la ficha tiene "todos los campos + firma del monitorista completos" (concepto 100% de San Martín) y, si no, la regresa a `borrador`. Como las cadenas de Cerro Verde **nunca tienen firmas al estilo San Martín**, esa función consideraba "incompleta" a *cualquier* ficha CV recién generada y la revertía a `borrador` milisegundos después de que `MonitoreoDosimetriaService.guardar()` la hubiera dejado en `completa` — por eso nunca aparecía en la bandeja de gabinete.

Se reprodujo el bug de punta a punta contra el backend real (crear como campo → pasar a revisión → generar como oficina → verificar en BD): antes del fix, la respuesta de la API mostraba dos campos contradictorios, `"estado":"completa"` (el correcto, de `guardar()`) y `"estadoFicha":"borrador"` (el de `conEstadoRecalculado`, que pisaba al primero en la BD un instante después).

**Por qué Vibración sí funcionó:** su endpoint (`POST /monitoreo/fichas/vibracion-cv`) llama a `vibracionCvService.guardar()` **directo, sin el wrapper**. Lo mismo Polvo y su familia de 6 agentes (`polvoService.guardar()`, sin wrapper). Dosimetría es el único endpoint CV que todavía tiene este wrapper, porque es el más antiguo (compartido originalmente con San Martín).

### El fix

En `MonitoreoService.recalcularEstadoFicha` (`monitoreo.service.ts`), justo después de calcular `resumen`:

```ts
// Cerro Verde tiene su propia máquina de estados, independiente de esta.
// Sin este corte, revertía a 'borrador' cualquier cadena de CV recién
// generada por "Generar reporte", porque `firmasCompletas` nunca es `true`
// para CV.
if (resumen.programaCodigo === 'CV') return resumen.estado;
```

Para esto, `evaluarCompletitudFicha` (la función que arma `resumen`) se amplió con un `leftJoin` a `programas` y ahora también devuelve `programaCodigo`.

**Verificado:** se repitió la reproducción exacta después del fix — la ficha quedó correctamente en `completa`, apareció en la pestaña Revisión de una cuenta de gabinete real (probado en navegador, login real), y el botón "Ver ficha completa" cargó la ficha sin problema.

### El segundo síntoma reportado ("Ver ficha completa" no funcionaba)

No se pudo reproducir — se probó tanto con una ficha nueva como con la ficha vieja específica que el usuario mencionó (PAREDES CARDENAS, 05-08) y ambas cargaron bien en modo revisión. Hipótesis: efecto colateral pasajero de que el backend se estaba reiniciando (hot-reload) por las propias ediciones de esta sesión, justo mientras el usuario probaba en paralelo. **Si vuelve a pasar, hace falta el error exacto de consola/red para investigar más.**

### ⚠️ Algo a vigilar si se toca otro agente de San Martín/CV compartido en el futuro

`conEstadoRecalculado` todavía envuelve a varios agentes de **San Martín** (sílice, gases, biológicos, estrés térmico, disergonómicos, psicosocial, iluminación, radiación UV, sonometría, vibración mano-brazo/cuerpo-completo — ver la lista completa buscando `conEstadoRecalculado` en `monitoreo.controller.ts`). Si alguno de esos servicios llegara a reutilizarse para Cerro Verde en el futuro (o si se crea un agente nuevo que comparta código con uno de San Martín), **repetir esta misma verificación** antes de asumir que el estado se guarda bien.

---

## 9. Pendiente / próximos pasos

1. **Instalar `poppler-utils` en el servidor de producción (AWS, Linux)** — `apt-get install poppler-utils` o el equivalente de la distro. Sin esto, `graficoBase64` sale `null` en producción tanto para Dosimetría como para Vibración (no rompe nada, cae al fallback manual de siempre, pero se pierde la extracción automática). Es el pendiente más importante de esta sesión.
2. **Revisar visualmente `backend/templates/cadena-dosimetria-cv.xlsx`** antes de commitear — el usuario no la vio con sus propios ojos todavía, solo yo la verifiqué por captura de pantalla del PDF exportado.
3. **Commitear el trabajo pendiente** (§0): el fix crítico de `recalcularEstadoFicha` en particular no debería quedar mucho tiempo sin subir, dado que es un bug de producción real.
4. Confirmar con el usuario si el "Ver ficha completa" vuelve a fallar — no se pudo reproducir, ver §8.
5. No se probó el flujo de subida de PDF (Dosimetría/Vibración) por la UI real del navegador con un archivo del sistema — el sandbox del navegador de pruebas no lo permite. Se verificó exhaustivamente contra el backend real vía API directa, que es donde estuvo todo el cambio; sería bueno que el usuario haga una prueba real de subir un PDF desde su navegador cuando pueda.

---

## 10. Archivos de referencia del cliente usados hoy (fuera del repo)

- `C:\Users\Josmer\Videos\Nuevo Modulo\20.07_VIBCC-01_Operaciones Mina Acarreo_Op. Camión_73065.pdf` / `.xlsx`
- `C:\Users\Josmer\Videos\Contenido de correo\Contenido de correo\Data exportada del G4_06.07_VIBCC-02_Operaciones Mina Carguio_Op. Retroexcavadora_72525.pdf`
- `C:\Users\Josmer\Videos\Nuevo Modulo\20.07_DOS-05_Operaciones Mina Acarreo_Técnico de Señalización_73798.pdf` (Dosimetría, caso normal)
- `C:\Users\Josmer\Videos\Nuevo Modulo\30.01_DOS.MC-09_Mantenimiento Mina Carguio_Técnico Soldador_72177.pdf` (Dosimetría, caso "data cortada" / Resultados Modificados)

---

## 11. Decisiones del cliente registradas en esta sesión

- Campo vs. oficina: por orden de acción sobre la cadena, no por un rol fijo de usuario.
- No bloquear que el mismo monitorista inicie y genere una cadena.
- "Por completar" es pestaña nueva, separada de Borradores.
- Borradores vuelve a ser privado por cuenta (revierte la decisión del 05-08 de compartirlos en CV).
- Se guarda snapshot completo de campo y de oficina, no solo metadatos de quién/cuándo.
- La imagen compuesta (tablas + gráfico) del PDF de Dosimetría **sí debe reemplazar** también la imagen del Excel/PDF oficial de la cadena, no solo mostrarse en el formulario — aceptando que el resto de la hoja quede a una escala de fuente levemente menor en el PDF exportado.

# Handoff — Dosimetría Cerro Verde: catálogos, PDF, código de cadena, revisión y export (2026-07-27)

Continuación de `HANDOFF_2026-07-22_cerro-verde-borradores.md`. Este documento resume **todo** lo hecho en la sesión del 2026-07-27 para que otra IA (o el mismo Claude en sesión nueva) pueda seguir sin releer el chat.

> **Regla de oro de esta sesión:** varias suposiciones "obvias" resultaron falsas y se descubrieron solo al contrastar contra los archivos reales del cliente. Antes de dar por bueno cualquier mapeo de datos, **verifícalo contra un Excel/PDF emitido real**.

---

## 0. Estado del repositorio

- **Rama:** `develop`. Último commit: `2fb3b94 feat: requerimientos`.
- **TODO EL TRABAJO DE ESTA SESIÓN ESTÁ SIN COMMITEAR.** Ver §8 para la lista de archivos.
- Backend y frontend compilan limpio (`npx tsc --noEmit`).
  - Excepción preexistente y ajena a esta sesión: `equipos.service.hu04.spec.ts` tiene 3 errores de tipos previos.
- Migraciones nuevas **ya aplicadas** en la BD local: `0052`, `0053`, `0054`, `0055`.

### Usuarios de prueba locales (creados en esta sesión)

| Email | Contraseña | Rol | Programa |
|---|---|---|---|
| `monitorista.cv.prueba@sigma.pe` | `M0n1t0r1staCV@2026!Prueba` | monitorista | CV |
| `gabinete.cv.prueba@sigma.pe` | `GabineteCV@2026!Prueba` | gabinete | CV |

Los de `backend/scripts/seed-monitoristas-prueba-local.ts` (monitorista1/2/3, liliana) **son de San Martín** y no pueden entrar a `/inicioCV/*`.

**Proyecto CV de pruebas:** `fcaf771c-995e-44f9-9af0-df76adf86641` ("Monitoreo").
**Agente Dosimetría:** `e775ec7e-9c52-4821-bbf4-b466b63eb5e0`.

---

## 1. Archivos de referencia del cliente (fuera del repo)

En `C:\Users\Josmer\Downloads\Cadenas\Nuevo Modulo\` hay 3 pares PDF+XLSX que son **la fuente de verdad** para el parser y el export:

| Archivo | Tipo | Particularidad |
|---|---|---|
| `20.07_DOS-01_..._Op. Camión_73091` | normal | Trabajador **con** equipo (tiene "NÚMERO EQUIPO") |
| `20.07_DOS-05_..._Técnico de Señalización_73798` | normal | Trabajador **sin** equipo |
| `30.01_DOS.MC-09_..._Técnico Soldador_72177` | **data cortada** | Trae sección "Resultados Modificados" |

Los PDF son reportes **Larson Davis "Resumen de Spartan 730"**. Los XLSX son el formato oficial **CEN.DS-01.1 versión 2** de Cerro Verde.

---

## 2. Módulo de Catálogos (opciones editables de los `<select>`)

**Qué resuelve:** los desplegables de Dosimetría estaban hardcodeados como arrays en el `.tsx`. Ahora viven en BD y son administrables desde la UI.

- **Tabla nueva:** `catalogo_opciones` (`campo`, `valor`, `orden`, `activo`, `creado_por`), migración `0052_catalogo_opciones.sql`, sembrada con los 14 catálogos existentes (~140 valores).
- **Backend:** `backend/src/modules/catalogos/` (controller + service + DTOs). Lectura para cualquier autenticado; alta/edición/baja gated con el `@Roles()` + `RolesGuard` que **ya existían pero nadie usaba** (esta es su primera consumidora).
  - Roles con permiso de gestión: `administrador`, `lider_proyecto`, `monitorista`, `gabinete`.
- **Frontend:** página `/inicioCV/catalogos` + `frontend/modules/catalogos/api.ts`. Link en el sidebar CV, filtrado por rol.
- **Guard:** se agregó `/catalogos` a la whitelist de `MonitoristaScopeGuard`.

**Los 14 campos:** jornada laboral, régimen, orejeras marca/modelo, tapones marca/modelo, obs. EPP, modelo calibrador, n.º serie calibrador, periodo de evaluación, estatus operación, estrategia muestreo, fuentes de ruido, estado del equipo, supervisor responsable, **responsable de la revisión** (este último es nuevo, ver §3).

**Alcance:** solo conectado a **Dosimetría** (decisión explícita del usuario). Los otros 7 agentes CV siguen con arrays fijos duplicados; extenderlo es crear filas de catálogo con su prefijo y repetir el cableado por pantalla.

---

## 3. Cambios en el formulario de Dosimetría

Archivo: `frontend/app/(cerro-verde)/inicioCV/dosimetria/page.tsx` (~1570 líneas).

- Se **quitó** el campo "Observaciones (opcional)" de **Precalibración** (el de Post calibración se mantiene).
- Se **agregó** "Responsable de la revisión" (select con catálogo propio), junto a Supervisor responsable.
- Se agregó check **"¿El colaborador opera equipo?"**: si está desmarcado, oculta "Número de equipo" y limpia su valor. Se persiste como `datosAgente.operaEquipo`. Borradores viejos infieren el valor de si ya traían número.
- Los campos autocompletados desde PDF ahora se marcan con **sombreado verde** (fondo `#e8f5e9`, borde `#34a853`) en lugar del texto "Autocompletado desde PDF ✅" (componente `Autocompletado` eliminado).
- `ImagePasteInput` ahora acepta prop `value?: File | null` y muestra **miniatura de vista previa** (aplica a fotos subidas, pegadas y a la extraída del PDF).
- Los dos botones de subida de PDF se unificaron en **uno solo**: "Subir PDF de dosímetro para autocompletar".

---

## 4. Autocompletado desde PDF (Larson Davis Spartan 730)

**Hallazgo clave:** el "autocompletado desde PDF" que existía era **100 % falso** — una función `mockExtractPdfData()` con valores hardcodeados (`SN-2026-001`, `94.0`, `85.0`…) que ignoraba por completo el archivo subido. Por eso los valores salían mal.

### Backend: `backend/src/modules/monitoreo/dosimetria-pdf.service.ts` (nuevo)

- Endpoint: `POST /monitoreo/dosimetria/extraer-pdf` (multipart, campo `pdf`).
- Dependencia nueva: **`pdf-parse@1.1.1`** (agregada a `backend/package.json`).
- Extrae **por etiqueta de texto**, no por posición. Cada campo usa la **última aparición** en el documento: en un PDF con "Resultados Modificados" (data cortada) esa última aparición es justamente la del bloque recalculado.
  - **Por eso basta UN botón.** El sistema anterior del cliente usaba dos botones porque extraía por posición. Verificado con el PDF cortado: devuelve `07:44→16:14` (modificado) y no `07:43→17:00` (original); Dosis `529.7%` y no `530.1%`.

### Mapeo de campos (VERIFICADO contra los 3 Excel reales)

| Campo del formulario | Origen en el PDF |
|---|---|
| Modelo del dosímetro | `Modelo` |
| N.º de serie (dosímetro) | `Numero de Serie` |
| Tasa de cambio | `Ratio de Cambio` |
| Hora inicio / fin | `Fecha y hora de inicio` / `Stop Fecha & Hora` (de "Medición general") |
| L pico dB(C) | `LCpk` |
| LpAeqT dB(A) | `LAeq` |
| **TWA(12) dB(A)** | **`TWA proyectado (8)` columna SMCV 12h** |
| L máx dB(A) | `LASmax` (Slow) **o** `LAFmax` (Fast) → el monitorista elige |
| DOSIS (%) | columna 12h **o** 8h → el monitorista elige |
| TWA dB(A) | `TWA(8)` col 12h **o** 8h → el monitorista elige |
| LMP dB(A) | `Nivel Criterio` 12h (83.0) **o** 8h (85.0) → el monitorista elige |
| Gráfico "Historia de Tiempo" | imagen embebida de la última página |

**Valores duplicados → el usuario elige.** Los que el PDF trae por partida doble se muestran como *chips* clicables (componente `CandidatosPdf`) en vez de adivinar. Nada se autocompleta a ciegas en datos de seguridad ocupacional.

### ⚠ Dos errores de mapeo corregidos (importantes)

1. **TWA(12)**: al principio se mapeó a `TWA(8)` col 12h (decisión tomada en el chat). Los Excel reales lo desmienten: los 3 archivos dan 84.6 / 75.7 / 91.7, que corresponden a **`TWA proyectado (8)`**, no a `TWA(8)` (83.1 / 74.2 / 90.2). **Corregido.**
2. **Pre/Post calibración dB(A)**: se autocompletaban con `Nivel calibrador` del PDF. Está **mal**: ese es el valor *nominal* del calibrador (**114.00 idéntico en los 3 reportes**), mientras que los Excel reales traen 113.55/114.02, 113.97/114.49, 113.62/114.12. **Ya no se autocompletan así.**

   > **Investigado a fondo el 2026-07-30 — no volver a intentarlo.**
   >
   > **PRE no está en el PDF, punto.** Se buscaron los literales `113.55`/`113.97`/`113.62`
   > en el texto completo de los 3 PDF: **0 apariciones**; el único `11x.xx` del documento
   > es `114.00`. Tampoco se deriva de la sensibilidad (no hay constante que sirva para los 3).
   >
   > **POST sí sería derivable:** `Nivel calibrador` + `Sensibilidad Delta` reproduce los
   > 3 Excel emitidos al segundo decimal (delta `0.02`→`114.02`, `0.49`→`114.49`,
   > `0.12`→`114.12`). Se implementó y luego **el cliente pidió quitarlo**: los monitoristas
   > deben fotografiar la pantalla del calibrador en pre y post y transcribir esa lectura,
   > porque la foto es lo que audita Cerro Verde. **Ambos campos quedan manuales a propósito.**
   >
   > Los inputs de pre/post pasaron de `step="0.1"` a `step="0.01"`: con `0.1` el navegador
   > marca como inválido un valor de 2 decimales como `113.55`.

### Extracción de la imagen del gráfico

El gráfico viaja como XObject rasterizado (`FlateDecode`, `DeviceRGB`, con `SMask` de transparencia) en la última página. Se reconstruye un PNG válido envolviendo el stream en cabeceras PNG (el stream ya es un IDAT con predictor) y se delega el des-filtrado a **libpng vía `sharp`** — no se reimplementan los predictores a mano. Se toma la imagen de mayor área de la página.

### Campos que el PDF NO trae

- **L mín dB(A)**: no existe en el reporte Larson Davis (solo LASmax/LAFmax/LCpk). Los Excel reales sí lo traen (47.9 / 44.9 / 46.1) → viene de otra fuente o es manual. **Pendiente de aclarar con el cliente.**
- Modelo/serie del calibrador, Respuesta, Ponderación, Periodo, Estatus operación, Estrategia muestreo: no están en el PDF. Se les quitó el badge de autocompletado (era mentira) y son manuales.

---

## 5. Código de cadena de Cerro Verde

**Formato:** `{DD.MM}_DOS-{NN}_{superintendencia}_{puesto de trabajo}_{código SAP}`
Ejemplo real: `12.07_DOS-01_C2 Produccion Segura Area Seca_Supervisor Mto Mecánico Procesos_67306`

- Implementado en `MonitoreoDosimetriaService.generarCodigoCadenaCerroVerde()`. **Se ramifica por programa**: si `programas.codigo === 'CV'` usa este formato; cualquier otro programa conserva el `GLO.SM.xx-xx-xx-xxx` de San Martín intacto.
- El correlativo `NN` **cuenta las fichas ya guardadas ese mismo día** para ese proyecto+agente y reinicia cada día (no es un contador persistente).
- Si falta el código SAP del trabajador, sale `SINSAP`.

### Campo "Código SAP" en Personal

La columna `personal.cod_sap` **ya existía**; solo faltaba conectarla al flujo CV. Se agregó al DTO, al service (`crearParaCerroVerde`), a los selects (`_detallePersonalCV`, `listarCerroVerde`), al form de `/inicioCV/personal` y a la tabla del listado.

### ⚠ Dos columnas de BD que eran demasiado cortas

El formato CV es mucho más largo que el de SM y reventaba dos `varchar(30)`:
- `0053_codigo_cadena_cerro_verde.sql` → `fichas_monitoreo.codigo_cadena` a `varchar(300)`
- `0054_cadenas_custodia_codigo_largo.sql` → `cadenas_custodia.codigo` a `varchar(300)`

También se subió `@MaxLength(30)` → `300` en `guardar-ficha-dosimetria.dto.ts`.

---

## 6. Flujo de revisión

### 6.1 Vista completa + edición para el gabinetista

**Decisión de diseño:** en vez de duplicar las ~1500 líneas del formulario, el revisor abre **la misma pantalla del monitorista** con `?modo=revision`. El formato es idéntico *por construcción*; si mañana cambia un campo del formulario, la vista de revisión se actualiza sola.

- URL: `/inicioCV/dosimetria?proyectoId=X&ficha_id=Y&modo=revision`
- Arranca en **solo lectura** usando `<fieldset disabled>`, que deshabilita de forma nativa los ~101 controles sin tocarlos uno por uno.
  - **Ojo al testear:** `input.disabled` devuelve `false` para campos deshabilitados por el `fieldset` padre (la propiedad refleja solo el atributo propio). Hay que usar `element.matches(':disabled')`.
- Botón **EDITAR** desbloquea → **GUARDAR CAMBIOS** / **CANCELAR**.
- Botón "Ver ficha completa" agregado en las pestañas *Revisión* y *Aprobadas*. Solo aparece para fichas de **Dosimetría** (único agente con esta pantalla).

**Backend:** nueva acción `editar_revision` en `GuardarFichaDosimetriaDto`:
- **No toca el `estado`** de la ficha (si estaba `observado` sigue `observado`).
- Inserta en `historial_ficha` con `accion: 'editada'` + el usuario → trazabilidad de quién modificó datos del monitorista.
- Requirió `0055_historial_ficha_editada.sql` (el CHECK constraint solo admitía `aprobada|observada|anulada|enviada`).
- Campo opcional `comentarioEdicion` en el DTO.

### 6.2 Pestaña "Aprobadas" (gabinetista)

`GET /monitoreo/fichas/aprobadas-por-mi` → fichas `estado='aprobada'` cuya **última** acción `aprobada` en el historial es del usuario logueado. Componente `CadenasAprobadasTabContent.tsx`.

### 6.3 Pestaña "Revisadas" (monitorista)

`GET /monitoreo/fichas/revisadas-mias` → fichas propias con `estado IN ('aprobada','observado')`, con el **motivo de la observación**, quién revisó y cuándo. Filtra por `creadoPor`; admin/líder ven las de su programa. **No exige `fichas_revisar`** (lo consulta el monitorista).

Componente `CadenasRevisadasTabContent.tsx`, dos bloques:
- **Devueltas para corregir** (arriba, requieren acción) con el comentario del revisor y botón "Corregir" (abre editable).
- **Autorizadas**, tabla con botón "Ver" (solo lectura) y "Excel".

### 6.4 Notificación

**La notificación push YA EXISTÍA** en `MonitoreoService.observarFicha()` — envía el comentario al `creadoPor` vía `pushNotificationService.enviarAUsuario()`. (Un grep inicial no la encontró por el nombre de la variable; no la re-implementes.)

**Pero hoy no le llega a nadie:**
- El frontend **nunca registra un token de dispositivo** (0 filas en `push_tokens`).
- No hay credenciales FCM → `_enviarFcmReal` no corre, solo loguea `[PUSH-DEV]`.
- Verificado: sin token → `{enviados: 0}` + warning; con token de prueba → `{enviados: 1}`.

Para push real hacen falta **proyecto Firebase + credenciales FCM + service worker** que pida permiso y registre el token. Fuera del alcance del código.

**Solución implementada que sí funciona hoy:** **badge rojo in-app** con el número de cadenas devueltas, sobre la pestaña "Revisadas" (`FichasCampoTabs.tsx` consulta `revisadas-mias` y cuenta las `observado`).

---

## 7. Export Excel CEN.DS-01.1

**Enfoque:** se usa **un Excel real emitido como plantilla** (`backend/templates/cadena-dosimetria-cv.xlsx`), no se redibuja. El servicio la carga, escribe en las celdas y devuelve el buffer → formato, 185 combinaciones, anchos, alturas, logo y page setup **exactos**.

- **Servicio:** `backend/src/modules/monitoreo/dosimetria-export.service.ts`
- **Endpoint:** `GET /monitoreo/fichas/:id/export/dosimetria-excel`
- **Frontend:** `frontend/modules/monitoreo/export.api.ts` (descarga blob con cookie) + botón "Excel" por fila en *Aprobadas* y *Autorizadas*.
- **Verificación:** ficha con datos completos → **47/47 celdas coinciden** con el Excel de referencia; 185 merges preservados; HTTP 200 con MIME y `Content-Disposition` correctos.

### Las fotos se colocan solas

Cada foto va a su ancla según su `fotoNombre` (`ANCLAS_IMAGEN` en el servicio): Fotografía 1/2, pre/post calibración, gráfico, y las 3 del ambiente de trabajo. **Esto solo funciona gracias al `fotoNombre` de §9.2** — sin esa etiqueta las fotos son indistinguibles.

> **⚠ `br` del ancla es un límite EXCLUSIVO** (corregido el 2026-07-30). Para que una
> imagen ocupe hasta la fila 73 hay que poner `br.row = 74`. Los tres bloques del
> registro fotográfico del ambiente tenían `tl.row = br.row = 73` → ancla de **altura
> cero**, y la foto no aparecía en el Excel. Las otras anclas estaban una fila/columna
> cortas. Todas se realinearon contra el Excel emitido: **8/8 exactas**.
>
> El Excel de referencia expresa `br` a veces entero (`27`) y a veces fraccional
> (`31.9999`); la última celda ocupada es `ceil(v) - 1` en ambos casos. Si comparas
> anclas, normaliza así o darás falsos negativos.
>
> La consulta de fotos **no tenía `ORDER BY`**: como los 3 bloques del ambiente se
> llenan por posición, la misma ficha podía exportar las fotos en distinto bloque cada
> vez. Ahora ordena por `orden, createdAt`. Si hay más de 3 fotos de ambiente, las
> sobrantes no caben en el formato y se registra un `warn`.

### ⚠ Cómo se generó la plantilla (repetir si hay que regenerarla)

La plantilla se construyó desde `20.07_DOS-01_...xlsx` vaciando 89 celdas de dato y purgando imágenes. **Cuidado crítico de privacidad:** filtrar solo `ws._media` **no basta** — el binario de las fotos sigue embebido en `wb.media` y se commitearía al repo. Hay que reasignar `wb.media = [logo]` y remapear `imageId = 0`. La primera versión pesaba 1.5 MB con 7 fotos del trabajador dentro; la corregida pesa **25 KB** con solo el logo.

### Mapeo de celdas principal

`N3` código · `AX3` empresa · `B6` superintendencia · `J6` supervisor · `B12` puesto · `E12` n.º equipo · `J12` SEG · `B16` colaborador · `J16` registro(SAP) · `B21` fecha · `B25` jornada · `J27` régimen · `AU22/BD22` orejeras+NRR · `AU24/BD24` tapones+NRR · `AU26` obs EPP · fila 35 equipo/criterios · fila 38 horas/calibración/LMP · fila 42 resultados · filas 9-17 actividades · filas 57-70 fuentes ruido · filas 57-63 estado equipo · `H78/AB78/BA78` responsables.

---

## 8. Archivos tocados (sin commitear)

**Backend — modificados**
- `scripts/run-migrations.ts` (registro de 0052–0055)
- `src/db/schema/monitoreo.ts` (`codigo_cadena` y `cadenas_custodia.codigo` a 300; `historial_ficha` admite `editada`)
- `src/db/schema/index.ts` (export de catálogos)
- `src/app.module.ts` (+`CatalogosModule`)
- `src/modules/auth/guards/monitorista-scope.guard.ts` (+`/catalogos`)
- `src/modules/monitoreo/monitoreo.controller.ts`, `monitoreo.service.ts`, `monitoreo.module.ts`
- `src/modules/monitoreo/monitoreo-dosimetria.service.ts`, `dto/guardar-ficha-dosimetria.dto.ts`
- `src/modules/personal/personal.service.ts`, `dto/crear-personal-cerro-verde.dto.ts`
- `package.json` (+`pdf-parse`)

**Backend — nuevos**
- `drizzle/0052_catalogo_opciones.sql`, `0053_codigo_cadena_cerro_verde.sql`, `0054_cadenas_custodia_codigo_largo.sql`, `0055_historial_ficha_editada.sql`
- `src/db/schema/catalogos.ts`
- `src/modules/catalogos/` (module, controller, service, 2 DTOs)
- `src/modules/monitoreo/dosimetria-pdf.service.ts` (extracción)
- `src/modules/monitoreo/dosimetria-export.service.ts` (export Excel)
- `templates/cadena-dosimetria-cv.xlsx`

**Frontend — modificados**
- `app/(cerro-verde)/inicioCV/dosimetria/page.tsx`
- `app/(cerro-verde)/inicioCV/nueva-ficha/page.tsx`, `layout.tsx`, `personal/page.tsx`
- `components/cerro-verde/CerroVerdeSidebar.tsx`, `FichasCampoTabs.tsx`, `ImagePasteInput.tsx`, `RevisionTabContent.tsx`, `CadenasAprobadasTabContent.tsx`
- `modules/proyectos/personal-cerro-verde.api.ts`

**Frontend — nuevos**
- `app/(cerro-verde)/inicioCV/catalogos/page.tsx`
- `components/cerro-verde/CadenasAprobadasTabContent.tsx`, `CadenasRevisadasTabContent.tsx`
- `modules/catalogos/api.ts`, `modules/monitoreo/export.api.ts`

---

## 9. Bugs encontrados y corregidos (además de los ya citados)

1. **Mock de PDF**: `mockExtractPdfData()` fingía el autocompletado. Eliminado, ver §4.
2. **Fotos duplicadas hasta reventar el límite**: `subirFotos()` no limpiaba el `File` del estado tras subirlo, así que cada "Guardar" re-subía las mismas fotos como nuevas. Tras varios reintentos saltaba *"Máximo 10 fotografías por ficha"*. Ahora cada campo se limpia justo después de subirse.
3. **`fotoNombre` nunca se enviaba**: el backend lo soportaba (`ficha_fotos.foto_nombre`) pero el frontend no lo mandaba → se perdían las descripciones y no se sabía qué foto era cuál. Ahora cada foto viaja etiquetada. **Base imprescindible del export.**
4. **`observacionesPostcalibracion` se perdía**: el campo existía en el formulario y se podía escribir, pero **nunca se enviaba al guardar**. Corregido (se guarda y se recupera).
5. **`DOSIS (%)` tenía `max="100"`**: el PDF cortado trae **529.7 %**; el input lo habría rechazado. Quitado el tope.
6. **Mensajes de validación con nombres inexistentes**: al generar la cadena, faltar `estrategiaMuestreo` decía *"Tiempo de evaluación es obligatorio"* y `periodoEvaluacion` decía *"Horas de exposición"* — nombres que no existen en el formulario, imposible saber qué llenar. Ahora dicen el nombre real del campo.

### Auditoría "todos los campos se guardan"

Se compararon los 83 estados del formulario contra el payload y contra la recuperación de borrador. Tras corregir (4) y (3), **los 50 campos de `datosAgente` sobreviven el ciclo guardar→releer** (verificado contra BD). Los estados que no se guardan son UI/efímeros (`cargando`, `error`, candidatos del PDF, etc.) o se suben como fotos aparte.

> Nota: `jsonb` de Postgres **reordena las claves**, así que comparar con `JSON.stringify` da falsos positivos. Compara clave por clave.

---

## 10. Pendiente

### 10.1 Export PDF — ✅ HECHO (2026-07-30)

Confirmado que sigue sin haber LibreOffice ni navegador headless (Excel sí está instalado en la máquina del dev, pero eso no sirve en el servidor y la automatización COM es frágil).

**No se redibujó el formato a mano.** `DosimetriaPdfExportService` (`dosimetria-pdf-export.service.ts`) **renderiza con PDFKit la misma hoja Excel ya rellenada**: `DosimetriaExportService.construirWorkbook()` se extrajo de `generarExcel()` y ahora la usan los dos exports. Consecuencia importante: **el PDF no duplica el mapeo de datos ni el layout**, y sigue automáticamente a `templates/cadena-dosimetria-cv.xlsx` si la plantilla cambia.

El renderizador recorre la hoja y dibuja rellenos → bordes → imágenes → textos, respetando merges, colores `argb`, fuentes, alineación y anclas de imagen.

- **Endpoint:** `GET /monitoreo/fichas/:id/export/dosimetria-pdf` (mismo guard que el de Excel).
- **Frontend:** `descargarCadenaDosimetriaPdf()` en `export.api.ts`; botón PDF activo en *Aprobadas* (gabinete) y *Autorizadas* (monitorista). El estado `exportando` ahora guarda `{fichaId, formato}` para que solo el botón pulsado muestre "…".
- **Formato: A3 vertical, una página.** La hoja mide 1614×2045 pt; en A3 entra completa a escala ~0.49 (fuentes de 11pt → 5.4pt, legibles). En A4 haría falta 0.33 → 3.7pt, ilegible. Para cambiarlo: constante `PAGINA` del servicio; la escala se recalcula sola.

> **⚠ Trampa de PDFKit, no reintroducir:** el primer intento usaba `doc.translate().scale()` y salían **23 páginas**. PDFKit **ignora la matriz de transformación** al decidir si un texto desborda la página: recibía coordenadas de hoja (hasta 2045 pt), las comparaba con el alto de página y paginaba solo. La solución es escalar las coordenadas **en JS** y pasarle todo ya en espacio de página. Además hay que pasar `height` en las opciones de `doc.text()`, no basta con `clip()`.
>
> Otra: PDFKit emite los colores como `/DeviceRGB cs … scn`, **no** como `rg`. Si verificas colores en el content stream, busca `scn`.
>
> **⚠ Bordes y celdas combinadas.** La primera versión dibujaba el borde de **cada celda**, incluidas las que están dentro de un rango combinado, razonando que "todos son thin, da igual". Es falso: Excel muestra el rango combinado como **una sola caja sin rejilla interna**, así que cada campo salía troceado en cuadritos y la ficha era ilegible. `dibujarBordes` ahora salta las celdas cubiertas y dibuja el **perímetro** del rango, tomando el estilo de las celdas de cada lado (no el de la maestra, que puede no tenerlo). Efecto: 4550 → 962 segmentos.
>
> Verificación específica de esto: reconstruir la geometría y comprobar que **ningún segmento cae estrictamente dentro** de alguno de los 185 rangos combinados (0/962 tras el arreglo).
>
> **⚠ Anclas de imagen: el índice es 0-indexado.** `interpolar()` usaba `ejes[entero + 1]` cuando `ejes[i]` ya es el borde de la celda 0-indexada `i` (ojo: `rect()` usa `xs[c-1]` porque ahí `c` es 1-indexada). Con el `+1` cada foto salía corrida una celda **y tomaba el alto de la fila siguiente**: la fila 74 mide 203.45 pt pero la 75 solo 5.1 pt, así que las fotos del ambiente se dibujaban de **2.5 pt** — un puntito. Si tocas las anclas, verifica los tamaños dibujados extrayendo la matriz `cm` que precede a cada `Do`.
>
> Las imágenes se **estiran al rectángulo del ancla** (`{width, height}`, no `fit`), que es lo que hace Excel con un `twoCellAnchor` y por tanto el export a Excel. Con `fit` quedaban centradas y pequeñas en las casillas cuya proporción no coincide con la foto. Si alguna vez molesta la deformación, `fit: [w, h]` lo revierte, a costa de dejar márgenes.
>
> Nota de pruebas: `pdf-parse` lanza `bad XRef entry` de forma intermitente al leer el PDF **desde un Buffer**, pero lo lee bien **desde disco**; `pdf-lib` y Chrome lo abren sin problema en ambos casos. No es un PDF corrupto: escribe el archivo y parsea desde la ruta.

**Verificado:** 1 página, A3 exacto (841.89×1190.55), 0 puntos de dibujo fuera de página, 7 imágenes (6 fotos + logo), colores `#203764` y `#D3D3D3` presentes, 19/19 valores de la ficha recuperables con `pdf-parse`, ~85 ms y ~36 KB. **No se verificó visualmente**: no hay poppler ni pdfjs en el entorno y el panel del navegador no estaba disponible para capturar.

### 10.2 Campo SUPERVISOR — ✅ HECHO (2026-07-30)

El Excel CEN.DS trae un campo **SUPERVISOR** en la sección A (ej. "Juan Calizaya"), **distinto** de "Supervisor Responsable" del pie. Se agregó al formulario justo después de Superintendencia (su orden en el Excel: `B6` / `J6`), como **select con catálogo propio `dosimetria_supervisor`**, administrable desde `/inicioCV/catalogos`.

No hizo falta migración: `CatalogosService.crear()` acepta cualquier `campo`, y la página de catálogos lista los campos desde el array `CATEGORIAS_DOSIMETRIA`. El catálogo **arranca vacío**: hay que cargarle los nombres desde `/inicioCV/catalogos` antes de que el select ofrezca opciones.

### 10.3 Otros

- **L mín dB(A)**: no está en el PDF pero sí en los Excel reales. Aclarar origen con el cliente.
- **Otros 7 agentes CV**: catálogos, modo revisión, export y código de cadena están conectados **solo a Dosimetría**.
- **`POST /monitoreo/fichas/neblina-acida` sigue sin existir** (404) — pendiente desde el handoff anterior.
- **Hidratación**: recarga dura (F5) de `/inicioCV/nueva-ficha` deja la página colgada; navegando client-side funciona. Preexistente, no corregido. **Afecta al testeo**: para probar pestañas hay que entrar por `/inicioCV` y hacer clic.

---

## 10.4 Navegación de Cerro Verde reorganizada (2026-07-30)

- **Equipos**: se quitó del sidebar y se **borró** `app/(cerro-verde)/inicioCV/equipos/page.tsx` (era solo un wrapper del contenido de San Martín dentro del shell CV). `/equipos` de San Martín queda intacto.
- **"Fichas de campo" → "Cadenas"** (sidebar y título de la topbar). La ruta sigue siendo `/inicioCV/nueva-ficha`.
- **Informes dejó de ser pestaña** y pasó a ser **módulo propio del sidebar**, debajo de Catálogos, en `/inicioCV/informes` (esa ruta existía como *redirect* a `?tab=informes`; ahora es la página real). Se quitó `'informes'` de `FichasCampoTab`.
- `NavItem` ahora acepta `roles?: string[]`; antes el filtrado por rol estaba hardcodeado solo para Catálogos. **Informes está limitado a `['gabinete']`** — ojo: eso deja fuera también a `administrador` y `lider_proyecto`.

### ⚠ Informes no era lo que parecía

`InformesTabContent` **no listaba cadenas aprobadas**: leía `fichas/firmas-pendientes` y filtraba `estadoFicha === 'completa'`. Como al aprobar una ficha su estado pasa a `aprobada`, **nunca podía mostrar una cadena autorizada** — de ahí el "0 informes" en todos los agentes. Además sus tres botones (Ver ficha / PDF / Excel) estaban `disabled` con "Disponible próximamente": era una maqueta.

Se reescribió sobre `GET /monitoreo/fichas/aprobadas-por-mi` (el mismo endpoint de la pestaña *Aprobadas*, que exige `campo:fichas_revisar`), conservando la rejilla de agentes. Los botones Excel y PDF ahora son los reales de §7 y §10.1. Para agentes distintos de Dosimetría se indica que el export aún no existe.

Verificado en BD: hay 2 cadenas CV en estado `aprobada`, ambas aprobadas por `gabinete.cv.prueba@sigma.pe`, así que ese usuario ve 2 informes bajo Dosimetría.

---

## 10.5 Bloque "Estado del equipo" vs "Verificación de controles" (2026-07-30)

**Hallazgo:** el bloque inferior derecho de la cadena **cambia de encabezado según si el colaborador opera equipo**, y correlaciona exactamente con la presencia de "NÚMERO EQUIPO":

| Excel emitido | ¿Número equipo? | `AK56` | Filas |
|---|---|---|---|
| DOS-01 | Sí | `ESTADO DEL EQUIPO LINEA AMARILLA O PESADO` | sello de puerta, gomas, ventilación, láminas |
| DOS-05 | No | `VERIFICACIÓN DE CONTROLES IMPLEMENTADOS` | `-` |
| DOS.MC-09 | No | `VERIFICACIÓN DE CONTROLES IMPLEMENTADOS` | `-` |

La estructura del bloque es **idéntica** en ambos casos (filas 57/59/61/63 + Otros 65 + Zonas 67 + Comentarios 69), así que **basta una plantilla**: el export escribe `AK56` según `datosAgente.operaEquipo`. Verificado en las dos ramas.

- Cuando **no** opera equipo, cada fila es un control de ingeniería del área, elegido del catálogo **`cv_control_implementado`** (migración `0056`, 8 valores sembrados) pero **de texto libre**: si el control no está en la lista se escribe a mano. Administrable desde `/inicioCV/catalogos` → "Controles implementados (todos los agentes)".
- Ese catálogo **no lleva prefijo de agente** a propósito: la misma lista sirve para los 7 agentes.

### Alcance: los 7 agentes con este bloque

`operaEquipo` existía **solo en Dosimetría**; se agregó a los otros 6 (polvo, arsénico, humos metálicos, plomo, neblina ácida, metales pesados) junto con el check, la persistencia y el ocultamiento de "Número equipo". Vibración mano brazo / cuerpo completo **no tienen este bloque** y quedan fuera, como pidió el cliente.

> **⚠ Las 7 pantallas NO son iguales.** Al parchearlas aparecieron tres formatos distintos: la etiqueta es "Número equipo" / "Número de equipo" / "Número Equipo"; el título del bloque es `<h3>` en cinco y `<span>` en neblina-ácida; `<Field label={etiqueta}>` lleva `className` en arsénico; y neblina-ácida arma el `datosAgente` en una sola línea en vez de un campo por línea. Además los archivos están en **CRLF**. Si vuelves a parchear en lote, **haz siempre una pasada de verificación en seco** que exija exactamente 1 coincidencia por patrón antes de escribir: así se detectaron todas estas divergencias sin romper nada.
>
> Dosimetría usa el componente compartido `components/cerro-verde/BloqueEstadoEquipo.tsx`; los otros 6 conservan su markup propio (colores de acento, `detalles` como select) y solo se les cambió lo imprescindible, para no alterarles la UI.

---

## 10.6 Vibración: selector mano-brazo / cuerpo completo (2026-07-30)

### ⚠ Bug: la ficha de Vibración CV no se podía guardar

`tipoVibracion` (`'Cuerpo Completo' | 'Mano - Brazo'`) existía en el estado, se recuperaba del borrador, viajaba en `datosAgente` y **era obligatorio para guardar** (`if (!tipoVibracion) → error`)… pero **no tenía ningún control en el JSX** ni llegaba por la URL. En una ficha nueva siempre valía `''`, así que **guardar fallaba siempre** con "Seleccione el tipo de vibración". De ahí que solo se viera cuerpo completo y no hubiera forma de cambiar a mano-brazo.

Se agregó el selector (radio Cuerpo Completo / Mano - Brazo) en "Información técnica", junto a vibrómetro y n.º de serie, que es su posición en el Excel.

**Los campos del formulario son los mismos para ambos tipos** — confirmado por el cliente en la reunión: *"Los valores son los que varían, no los campos"* (cambian los coeficientes de frecuencia y la posición del colaborador, no la estructura). Por eso el selector solo decide **contra qué agente se guarda la ficha**: `Vibración Cuerpo Completo` o `Vibración Mano Brazo`.

> Ambos agentes existen en `agentes_monitoreo` con exactamente esos nombres y `activo = true` (verificado). El lookup es por nombre exacto, así que si alguien los renombra, el guardado rompe.
>
> En el selector de agentes hay **una sola tarjeta "Vibración"**; el tipo se elige dentro del formulario, no antes.

### Estado del asiento

El bloque de la derecha (que estaba sin título, con un `<h3>&nbsp;</h3>`) es **"Estado de asiento del equipo línea amarilla o pesado"**: sistema de amortiguación, estado del asiento, otros y estado de vías. Solo aplica a quien opera equipo de línea amarilla o pesado, así que se agregó un check `operaEquipo` propio:

- **opera** → se muestran los campos como hasta ahora.
- **no opera** → se ocultan y el payload manda `'-'` en los cuatro campos (y `false` en los checks), que es como el cliente rellena el formato oficial cuando no aplica. Constante `NO_APLICA` en el archivo.

Vibración **no tiene** el bloque de "controles implementados" de §10.5 ni export a Excel/PDF: sigue fuera de ese alcance.

---

## 10.7 Corrección: "opera equipo" ya no es un check manual (2026-08-03)

**Reemplaza el mecanismo de §10.5 y §10.6.** En una reunión posterior el cliente aclaró la condición exacta, confirmada dos veces ("Correcto"):

> "Si el monitorista llena el número de equipo, aparece la línea amarilla o pesada. Si no lo rellena, aparece verificación de controles implementados." — *"Porque naturalmente todos los equipos de línea amarilla tienen un número. Así que lo puedes condicionar de esa manera."*

Es decir: la condición es **"¿tiene contenido el campo Número de equipo?"**, no un checkbox aparte que el monitorista deba recordar marcar. El checkbox `¿El colaborador opera equipo?` que se agregó en §10.5/§10.6 quedó **eliminado** de las 8 pantallas CV con este patrón (dosimetría, polvo, arsénico, humos metálicos, plomo, neblina ácida, metales pesados, vibración):

- `numeroEquipo` es ahora un campo **siempre visible**, ya no se oculta ni se limpia.
- `operaEquipo` pasó de `useState` a **valor derivado**: `const operaEquipo = numeroEquipo.trim() !== '';`. Ya no es un estado que haya que recuperar del borrador ni sincronizar a mano.
- El payload sigue mandando `operaEquipo` (por compatibilidad con lecturas existentes), pero es el mismo derivado — no una decisión manual aparte.
- **Backend robustecido de la misma forma:** `DosimetriaExportService` ya no lee `da.operaEquipo` para decidir el encabezado `AK56`; deriva `!!String(da.numeroEquipo ?? '').trim()` directamente. Así el export no depende de que el frontend haya calculado bien ese flag — protege contra datos viejos donde ambos campos quedaron inconsistentes. Verificado con 4 casos (con número, sin número pero flag viejo en `true`, número solo con espacios, `numeroEquipo` ausente): los 4 caen del lado correcto.

En Vibración, el bloque "Estado de asiento" usa el mismo derivado; el texto de "no aplica" ahora indica *"falta el número de equipo"* en vez de referirse a un check.

### Pendiente: los otros 4 agentes CV

El cliente pidió explícitamente que la capacidad "número de equipo → línea amarilla / controles" esté disponible **en los 12 agentes** (por si más adelante piden vigilar equipo en otros), pero **solo existen páginas CV para 8**: dosimetría, polvo, arsénico, humos metálicos, plomo, neblina ácida, metales pesados y vibración. Los 4 restantes del mapeo de `InformesTabContent` (`gases-voc`, `gases-voc-blackline`, `iluminacion`, `sonometria`) **no tienen pantalla de Cerro Verde todavía** — no hay nada que parchear ahí. Cuando se construyan esas pantallas, replicar el mismo patrón: `numeroEquipo` siempre visible + `operaEquipo` derivado, sin checkbox.

---

## 10.8 Vibración: autocompletado real desde PDF (2026-08-03)

**El "autocompletado" de Vibración era el mismo tipo de mock que tenía Dosimetría antes de la sesión del 27/07** (ver §4): `mockExtractPdfDataVibracion()` devolvía 4 valores hardcodeados (`SV 106`, `SN-2026-014`, `08:00`, `16:00`) sin leer el archivo subido. Se reemplazó por extracción real.

### El reporte: "HVM Informe Sumario" (Larson Davis HVM200)

Reporte de **Vibración Cuerpo Completo**, distinto del Spartan 730 de Dosimetría. Mapeo verificado contra `20.07_VIBCC-01_..._73065.pdf` — 10/10 valores exactos, incluida la hora final que el cliente confirmó de palabra ("las 11:30"):

| Campo del formulario | Origen en el PDF |
|---|---|
| Modelo del vibrómetro | `Modelo` |
| N.º de serie | `Número de Serie` |
| Hora inicio | `Tiempo de inicio` (fecha + hora) |
| Hora fin | `Tiempo de inicio` + `Tiempo de ejecución (hh:mm:ss)`, sumados — **no viene directo**, se calcula |
| AEQ eje X/Y/Z | fila `aRMS` (aceleración durante toda la medición) |
| Nivel de acción | `Accion Exposicion` (valor único, no por eje) |
| AEQ(8) eje X/Y/Z | fila `A(8)` (normalizado a jornada de 8h) |
| LMP | `Limite de exposicion` (valor único, no por eje) |
| Coeficiente de frecuencia, Serie 1 (eje X/Y/Z) | `Factores k` |

### Lo que el PDF NO trae

- **Coeficiente de frecuencia, Serie 2**: el reporte solo trae **un** set de factores k (uno por eje), no dos. La Serie 2 del formulario queda manual — no hay de dónde sacarla.
- **Posición del colaborador** (Sentado/Parado/Recostado): no es un dato del reporte (`Modo Funcionamiento: WholeBody` es el tipo de exposición, no la postura física). Sigue manual.

### ⚠ El gráfico de la página 2 NO se pudo extraer, y no es un descuido

El cliente ofreció explícitamente la salida de no extraerlo ("lo podemos dejar así... no hay ningún problema"), y **se confirmó que hace falta usarla**: a diferencia del Spartan 730 (Dosimetría), donde el gráfico viaja como imagen rasterizada embebida, **este reporte dibuja "Historia del tiempo" con operadores de trazo vectorial** (`m`/`l`/`c`/`re`/`S`) directamente en el content stream — 861 operadores de trazo en la página 2 de la muestra. Verificado exhaustivamente con `pdf-lib`: **cero XObjects de imagen en todo el documento**, ni por página ni recorriendo todos los objetos indirectos.

Reconstruir esa gráfica exigiría un rasterizador de PDF (mismo límite ya documentado en §10.1: no hay poppler ni navegador headless en el proyecto). El campo de imagen del gráfico queda manual, como el propio cliente autorizó.

### Archivos

- `backend/src/modules/monitoreo/vibracion-cv-pdf.service.ts` (nuevo) — `POST /monitoreo/vibracion-cv/extraer-pdf`
- `frontend/app/(cerro-verde)/inicioCV/vibracion/page.tsx` — se quitó `mockExtractPdfDataVibracion`, se llama al endpoint real, y los 14 campos autocompletados se sombrean en verde (mismo patrón `autocompletado`/`estiloAuto` de Dosimetría).

Verificado end-to-end contra el endpoint real corriendo (no solo el parser aislado): los 10 valores numéricos/de texto salen exactos.

---

## 10.9 Vibración: export a Excel CEN.VB-01 (2026-08-03)

Mismo patrón que Dosimetría (§7): plantilla real vaciada + servicio que la rellena. Construida desde `20.07_VIBCC-01_Operaciones Mina Acarreo_Op. Camión_73065.xlsx` (Cuerpo Completo). El cliente confirmó que Cuerpo Completo y Mano-Brazo comparten el mismo formato (§10.6: "los valores son los que varían, no los campos"), así que un solo servicio exporta ambos.

- **Plantilla:** `backend/templates/cadena-vibracion-cv.xlsx` — ~42 celdas de dato vaciadas, fotos purgadas (solo el logo, 21 KB; mismo cuidado de privacidad que dosimetría: filtrar `ws._media` no basta, hay que reasignar `wb.media` y remapear el `imageId`).
- **Servicio:** `backend/src/modules/monitoreo/vibracion-cv-export.service.ts`
- **Endpoint:** `GET /monitoreo/fichas/:id/export/vibracion-cv-excel`
- **Frontend:** `descargarCadenaVibracionCvExcel()` en `export.api.ts`; botón Excel en Informes, Aprobadas y Revisadas.

### ⚠ Bug bloqueante encontrado y corregido: `fotoNombre` nunca se enviaba

Idéntico al bug ya documentado para Dosimetría en su momento (§9.2), pero en Vibración **nunca se había corregido**: `subirFotos()` en `vibracion/page.tsx` no mandaba `fotoNombre` en ningún upload, así que `ficha_fotos.foto_nombre` quedaba `NULL` para todas las fotos — sin esa etiqueta el export no tiene forma de saber cuál foto es cuál. Tampoco limpiaba el `File` del estado tras subir, así que un segundo "Guardar" re-subía las mismas fotos como duplicadas (el mismo bug de fondo). Se corrigió con el mismo patrón `subirYLimpiar` de Dosimetría.

### ⚠ Hallazgo importante: AEQ(8) NO es la fila "A(8)" del PDF del vibrómetro

Al cruzar `vibracion-cv-pdf.service.ts` contra el Excel realmente emitido se encontró que las celdas "AEQ(8)" (fila 42 del Excel) **no coinciden con la fila "A(8)" del reporte HVM200** (esa fila da 0.1657/0.1230/0.1889). La relación real, verificada exacta en los 3 ejes:

**AEQ(8) = AEQ (aRMS) × Factor k**, por eje → 0.2368×1.4=0.33152, 0.1757×1.4=0.24598, 0.3778×1.0=0.3778.

Se corrigió `VibracionCvPdfService` para calcular AEQ(8) así en vez de leer la fila "A(8)" del PDF (que es otra métrica del propio equipo, normalizada por su duración configurada — no la que usa este formato). El campo `nivelAccion`/`lmp` sí vienen directos del PDF (`Accion Exposicion` / `Limite de exposicion`, valores únicos no por eje).

### Otras decisiones de mapeo

- **Ponderación por eje (Wd/Wd/Wk)**: se hardcodea como constante (ISO 2631-1: X/Y horizontales usan Wd, Z vertical usa Wk). No es un dato variable — el Excel de referencia y el propio PDF del vibrómetro lo traen exactamente así en los 3 ejes verificados.
- **N.º de serie del vibrómetro**: en el Excel emitido es una celda NUMÉRICA (`5203`, sin ceros a la izquierda), no texto. El export usa `Number()`, igual que "Número de equipo" (`130`) y "Registro/SAP" (`73065`).
- **Ciclo de trabajo (filas 29/30, "Data"/"Observaciones")**: el número de ciclo ("1"/"2") **solo se escribe si esa fila tiene dato** — verificado que el Excel de referencia deja la fila 30 completamente en blanco (ni siquiera el "2") cuando solo hubo un ciclo de trabajo.
- **Ancla de imagen del gráfico histórico**: `ws.getImages()` devuelve `br.col = -Infinity` para esta imagen puntual (algo en el ancho de la columna 43 rompe el cálculo interno de ExcelJS). Se leyó el XML crudo (`xl/drawings/drawing1.xml`) para sacar las coordenadas EMU exactas y calcular la fracción de fila a mano (mismo tipo de cuidado que la ancla de imagen de dosimetría, pero esta vez el bug está en ExcelJS, no en el archivo).
- **Export gating por agente, corregido en 3 componentes:** `CadenasAprobadasTabContent.tsx` **no filtraba por agente en absoluto** — el botón Excel llamaba siempre a `descargarCadenaDosimetriaExcel`, sin importar qué agente fuera la ficha (bug preexistente, no introducido hoy). Se generalizó a un helper `formatosExportables(agenteNombre)` en los 3 componentes (Informes, Aprobadas, Revisadas): Dosimetría tiene Excel+PDF, Vibración tiene solo Excel (no se construyó export a PDF para Vibración), el resto de agentes no tiene ninguno.

### Verificación

Comparación celda por celda contra el Excel real emitido, con datos idénticos: **54/55 exactas** (la única diferencia es cosmética: una celda vacía vs. un espacio en blanco de la plantilla original, mismo resultado visual). 7 imágenes insertadas (6 fotos + logo), ninguna con ancla degenerada. `tsc --noEmit` limpio en backend y frontend; endpoint verificado vivo y protegido (401 sin sesión, igual que Dosimetría).

---

## 11. Cómo verificar rápido

```bash
# Migraciones (idempotentes)
cd backend && npm run db:migrate

# Compilación
cd backend && npx tsc --noEmit
cd frontend && npx tsc --noEmit
```

Extracción de PDF contra los 3 archivos de referencia, y export Excel contra el XLSX de referencia: los scripts de prueba fueron temporales y **se eliminaron**. Si hay que repetirlo, lo esencial es:
- instanciar `DosimetriaPdfService` y comparar contra la tabla de §4;
- generar una ficha con datos completos, exportar con `DosimetriaExportService.generarExcel()` y contrastar las celdas de §7 contra `20.07_DOS-01_...xlsx`.

Todos los datos de prueba creados durante la sesión (fichas sintéticas, tokens push, ediciones de prueba) **fueron limpiados**. Los dos usuarios de prueba de §0 **se dejaron a propósito**.

---

## 12. Decisiones del cliente registradas en esta sesión

- Catálogos administrables por **monitorista + gabinete + líder de proyecto** (+ administrador).
- Alcance de catálogos: **solo Dosimetría** por ahora.
- LMP, L máx, Dosis y TWA: **mostrar ambos valores y que el monitorista elija** (no adivinar).
- TWA(12): dijo "de `TWA(8)` col 12h", pero **los Excel reales lo contradicen** → se implementó `TWA proyectado (8)`. **Conviene confirmarlo con él.**
- "Opera equipo": **check en la propia ficha** (no dato del trabajador ni por puesto).
- Numeración del código de cadena: **correlativo que reinicia cada día**.
- Código de cadena: **solo en el reporte**, no como campo editable en pantalla.
- "Cadenas revisadas": **para el monitorista**.
- Edición del gabinetista: **puede cambiar todo, y queda registrado quién editó**.
- Orden de trabajo pedido: **una funcionalidad por tanda**, no todas a la vez.

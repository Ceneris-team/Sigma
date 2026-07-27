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
2. **Pre/Post calibración dB(A)**: se autocompletaban con `Nivel calibrador` del PDF. Está **mal**: ese es el valor *nominal* del calibrador (**114.00 idéntico en los 3 reportes**), mientras que los Excel reales traen 113.55/114.02, 113.97/114.49, 113.62/114.12 — la **lectura real de la pantalla del calibrador**, que el monitorista toma de las fotos de pre/post calibración. **Ya no se autocompletan**; quedan manuales.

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

### 10.1 Export PDF (lo único del pedido original que quedó sin hacer)

**No existe vía para convertir el Excel a PDF dentro del proyecto**: no hay LibreOffice ni navegador headless, y no hay librería JS que haga xlsx→pdf con fidelidad. La única opción real es **redibujar el formato CEN.DS-01.1 en PDFKit**, trabajo comparable a toda esta sesión.

Base aprovechable: `backend/src/modules/cadenas-custodia/cadenas-custodia-pdf.service.ts` ya tiene helpers PDFKit (`_drawHeader`, `_metaRow`, `_drawBanner2`, `_drawTareasTable`, `_drawEvidenciaVisual`).

El botón **PDF** está visible pero **deshabilitado** con título "Próximamente" en `CadenasAprobadasTabContent.tsx`.

### 10.2 Campo SUPERVISOR

El Excel CEN.DS trae un campo **SUPERVISOR** en la sección A (ej. "Juan Calizaya"), **distinto** de "Supervisor Responsable" del pie. **No existe en el formulario.** El mapeo del export ya está listo (`J6` ← `datosAgente.supervisor`): en cuanto se agregue el campo al formulario, se llena solo.

### 10.3 Otros

- **L mín dB(A)**: no está en el PDF pero sí en los Excel reales. Aclarar origen con el cliente.
- **Otros 7 agentes CV**: catálogos, modo revisión, export y código de cadena están conectados **solo a Dosimetría**.
- **`POST /monitoreo/fichas/neblina-acida` sigue sin existir** (404) — pendiente desde el handoff anterior.
- **Hidratación**: recarga dura (F5) de `/inicioCV/nueva-ficha` deja la página colgada; navegando client-side funciona. Preexistente, no corregido. **Afecta al testeo**: para probar pestañas hay que entrar por `/inicioCV` y hacer clic.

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

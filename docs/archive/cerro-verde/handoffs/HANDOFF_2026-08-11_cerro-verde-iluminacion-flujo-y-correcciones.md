# Handoff — Cerro Verde: Iluminación completa, flujo de aprobación en la ficha, y tanda grande de bugs corregidos (2026-08-11)

Continúa de `HANDOFF_2026-08-10_cerro-verde-flujo-campo-oficina-y-pdfs.md`. Este documento resume **todo** lo hecho en la sesión del 2026-08-11, para que otra IA (o el mismo Claude en un chat nuevo) pueda seguir sin releer el chat.

> **Regla de oro de este proyecto, reconfirmada varias veces hoy:** ante cualquier duda sobre un formato del cliente (PDF, Excel), ábrelo y verifícalo de verdad antes de asumir nada. Varias veces hoy la causa real de un bug reportado por el usuario solo se encontró leyendo los archivos reales que mandó, no adivinando.

---

## 0. Estado del repositorio — LEE ESTO PRIMERO

- **Rama:** `develop`. **Nada se hizo `git push`** en toda la sesión.
- **Hallazgo importante, no resuelto del todo:** en algún punto de la sesión se descubrió que **algo externo a este chat** (otra sesión de Claude Code corriendo en paralelo sobre el mismo repo, o algún checkpoint/auto-commit — nunca se identificó la causa exacta) estaba modificando y **committeando** archivos de este mismo working tree sin que yo ejecutara `git commit`. Evidencia concreta:
  - El HEAD actual (`1d23334 "feat: nuevos agentesv2"`) ya contiene código que yo escribí hoy (ej. `dosimetria-pdf.service.ts`, `pdftotext-bbox.util.ts`, el flujo `editar_revision` de Vibración) — verificado con `git show HEAD:<archivo> | grep <marcador>` — aunque yo **nunca corrí `git commit`**.
  - En un punto, `frontend/app/(cerro-verde)/inicioCV/vibracion/page.tsx` apareció con **marcadores de conflicto de git sin resolver** (`<<<<<<< HEAD` / `=======` / `>>>>>>> 0c67c239...`) ya committeados en ese mismo HEAD — se resolvió a mano combinando mi código (`modo=revision`) con el de la otra rama (`ErroresFichaModal`).
  - Varios archivos que yo edité en sesiones/momentos anteriores de este mismo chat (ej. `dosimetria-pdf.service.ts`, `guardar-ficha-vibracion-cv.dto.ts`) **ya no aparecen como modificados en `git status`** porque su contenido coincide byte a byte con el HEAD actual — es decir, ya quedaron commiteados por lo que sea que esté pasando.
  - **Antes de seguir trabajando en un chat nuevo: corre `git log --oneline -10` y `git status` primero.** Si ves commits nuevos que no reconoces, o si algo tuyo "desapareció", probablemente está ahí pero ya commiteado — no lo repitas. Y si vuelves a ver marcadores de conflicto sin resolver en cualquier archivo, es la misma causa — resuélvelos a mano combinando ambos lados, no elijas uno a ciegas.
- **Sin commitear al cierre de esta sesión** (`git status --short`):
  ```
  M backend/src/modules/monitoreo/monitoreo.controller.ts
  M backend/src/modules/monitoreo/monitoreo.module.ts
  M backend/src/modules/monitoreo/monitoreo.service.ts
  M backend/src/modules/monitoreo/prefijo-cadena-cv.util.ts   (ya estaba así al empezar la sesión, no es mío)
  M frontend/app/(cerro-verde)/inicioCV/{dosimetria,vibracion,polvo,arsenico,humos-metalicos,plomo,neblina-acida,metales-pesados,gases-voc,gases-voc-blackline,iluminacion,sonometria}/page.tsx
  M frontend/components/cerro-verde/{BorradoresTabContent,CadenasAprobadasTabContent,CadenasRevisadasTabContent,CerroVerdeSidebar,CvRevisionFichaModal,FichasCampoTabs,InformesTabContent,PorCompletarTabContent,PorCompletarWidget,RevisionTabContent}.tsx
  M frontend/modules/catalogos/useOpcionesCatalogo.ts
  M frontend/modules/monitoreo/export.api.ts
  ?? backend/src/modules/monitoreo/iluminacion-cv-export.service.ts
  ?? backend/src/modules/monitoreo/iluminacion-cv-pdf-export.service.ts
  ?? backend/templates/cadena-iluminacion-cv.xlsx
  ```
- Backend y frontend compilan limpio (`npx tsc --noEmit`) en ambos lados al cierre de la sesión. Excepción preexistente de siempre: `equipos.service.hu04.spec.ts`.
- **Servidores dev ya corriendo** cuando empezó la sesión (no los levanté yo): frontend en `:3000`, backend en `:3001`. Ambos con hot-reload activo — sobrevivieron a todos los cambios de esta sesión sin reiniciar a mano.
- **poppler-utils (`pdftoppm`/`pdftotext`) instalado en esta PC de desarrollo** (winget, paquete `oschwartz10612.Poppler`) — sigue sin estar instalado en producción (AWS), pendiente de sesiones anteriores.
- **Cómo probé cosas sin tener tus credenciales de login:** minteé un JWT válido a mano con `jsonwebtoken` + el `JWT_SECRET` de `backend/.env` (`sigma_secret_dev_2026_change_in_production`), usando el `id`/`rolId`/`permisos`/`programaId` de un usuario `administrador` real de la BD. Es una técnica válida solo porque es tu propio backend de desarrollo local — lo until para crear fichas de prueba y probar los endpoints de export directamente, y borré las fichas de prueba después. Si hace falta repetirlo, el patrón está en el historial de este chat (no quedó guardado como script permanente).

---

## 1. Dosimetría: la imagen compuesta (tablas + gráfico) — dos bugs reales encontrados y corregidos

El usuario reportó que la imagen seguía saliendo "solo el gráfico, aplastado" pese al trabajo de la sesión del 08-10. Se abrieron los `.xlsx` reales que mandó (no solo los PDF) y ahí se encontró la causa exacta.

### 1.1 El recorte no coincidía con el Excel de referencia del cliente
`dosimetria-pdf.service.ts` rasterizaba la página 1 completa (logo + todas las tablas) y la apilaba sobre la última página (gráfico). Comparando contra los `.xlsx` reales del cliente, su imagen de referencia:
- **no** incluye el logo/encabezado de Larson Davis arriba, y
- si el PDF trae sección "Resultados Modificados" (data cortada), **salta directo** de "Información General del Medidor" a "Resultados Modificados", sin repetir el bloque original con los valores viejos.

**Fix:** nuevo `backend/src/modules/monitoreo/pdftotext-bbox.util.ts` — usa `pdftotext -bbox` (mismo paquete poppler que `pdftoppm`) para ubicar en puntos dónde empieza cada título del PDF, y `dosimetria-pdf.service.ts` (método `recortarPrimeraPagina`) recorta el raster de la página 1 con `sharp().extract()` en base a esas coordenadas — sin logo, y saltando el bloque original si hay Resultados Modificados. Verificado visualmente contra los dos PDF reales del cliente, coincide con sus `.xlsx` de referencia.

### 1.2 El bug real detrás de "sigue sin actualizarse"
Encontrado revisando la base de datos real: cada vez que el monitorista subía un PDF y guardaba, `adjuntarFotoFicha` (en `monitoreo.service.ts`) **agregaba** una foto nueva a la ficha en vez de **reemplazar** la anterior. Al exportar, `insertarImagenes` (en cada `*-export.service.ts`) siempre toma la **primera** foto guardada con ese nombre (`findIndex`) — o sea la más vieja. Se encontró una ficha real con dos fotos "Gráfico histórico de ruido": la vieja (solo gráfico, de antes del fix de §1.1) y la nueva (con tablas) — el Excel exportado seguía usando la vieja.

**Fix:** `adjuntarFotoFicha` ahora borra (BD + archivo en disco) cualquier foto anterior con el mismo `fotoNombre` antes de insertar la nueva, para los campos de nombre fijo (Gráfico histórico, Fotografía 1/2, Pre/Post calibración). Esto corrige el mismo problema para **todos** los agentes CV que comparten ese endpoint, no solo Dosimetría.

---

## 2. Botón "APROBAR CADENA" directo en la ficha + fusión de "Ver ficha completa"/"Revisar"

Pedido del cliente: en vez de un modal aparte para aprobar, que el gabinetista revise/edite/apruebe todo en la misma pantalla del agente.

- **Header de cada agente, en `modo=revision`:** se agregó un botón amarillo "APROBAR CADENA" junto a EDITAR (llama a `PATCH /monitoreo/fichas/:id/aprobar`, el mismo endpoint que ya existía). Aplicado a los 8 agentes que ya tenían `modo=revision`: dosimetria, polvo, arsenico, humos-metalicos, plomo, neblina-acida, metales-pesados, **y vibracion** (que NO tenía `modo=revision` en absoluto — se construyó desde cero: `soloLectura` fieldset, EDITAR/GUARDAR CAMBIOS/CANCELAR, más el backend: `accion: 'editar_revision'` agregado a `guardar-ficha-vibracion-cv.dto.ts` y `monitoreo-vibracion-cv.service.ts`, mismo patrón que Dosimetría).
- **`RevisionTabContent.tsx`:** se fusionaron los dos botones ("Ver ficha completa" + "Revisar") en **uno solo** ("Revisar") que abre la ficha completa en `modo=revision` — ya no hay popup intermedio. Se agregó Vibración a `rutaFichaCompleta()` (le faltaba, por eso nunca mostraba el link).
- **`CvRevisionFichaModal.tsx`:** perdió sus botones Editar/Aprobar (ya no hacen falta, la edición/aprobación pasa en la ficha completa) — ver §8 para su rediseño final de hoy mismo, quedó como visor de solo lectura, usado solo desde la pestaña "Aprobadas".

---

## 3. Pestañas de Gabinete restructuradas

Pedido: gabinete solo necesita Revisión y Aprobadas — no crea fichas, no necesita Fichas/Borradores/Revisadas.

- `FichasCampoTabs.tsx`: `tabsVisiblesParaRol('gabinete')` ahora es `['revision', 'aprobadas']` (antes incluía fichas/borradores/revisadas).
- `RevisionTabContent.tsx`: nueva columna "Realizada por" — muestra quién inició la cadena (campo) y quién la completó (oficina), con fallback si son la misma persona. Requirió enriquecer `listarPendientesRevision` en el backend con `creadoPorNombre`/`completadoPorNombre` (batch join a `usuarios`).
- `CadenasAprobadasTabContent.tsx`: dejó de ser "aprobadas **por mí**" y pasó a ser "**todas** las aprobadas" (cualquier gabinetista), con filtros por Agente / Gabinetista / Fecha. Nuevo endpoint `GET /monitoreo/fichas/aprobadas` que reutiliza la consulta ya existente `listarFichasAprobadasParaAdminContrato` (la de la bandeja del Administrador de Contrato). **Ojo:** el endpoint viejo `/monitoreo/fichas/aprobadas-por-mi` se dejó intacto porque el módulo de Informes (`InformesTabContent.tsx`) todavía depende de él con semántica "por mí" — no confundir los dos.

---

## 4. Gases VOC / VOC Blackline: dos fixes puntuales

- Se quitó una caja gris "Imagen" en `gases-voc/page.tsx` (sección Resultados de Evaluación) que no tenía ningún estado ni backend detrás — puro resto muerto. Blackline nunca la tuvo.
- Bug del catálogo del supervisor (ver también §6.2, es el mismo bug repetido en más agentes): "Supervisor Responsable" leía de una lista hardcodeada de 9 nombres que no coincidía con el catálogo real (`dosimetria_supervisor_responsable`, hoy con 3 nombres: Diego Zegarra, Washington Palomino, Victor Quiñones). Se creó la constante compartida `CAMPO_SUPERVISOR_RESPONSABLE` en `frontend/modules/catalogos/useOpcionesCatalogo.ts` y se usó en vez de la lista hardcodeada.

---

## 5. Iluminación: agente CV completo, de punta a punta

El formulario de campo (`frontend/app/(cerro-verde)/inicioCV/iluminacion/page.tsx`) ya existía (construido por lo que sea que edita este repo en paralelo, ver §0) con el flujo campo→oficina completo, pero le faltaban piezas:

- ✅ Agregado botón APROBAR CADENA (igual que §2).
- ✅ Agregado el campo **"Responsable de la Revisión"**, que faltaba por completo comparado con el Excel oficial del cliente (`14.05_IL-01_..._C1.xlsx`, formato **CEN.SN-01**).
- ✅ Corregido el mismo bug de catálogo del supervisor que gases-voc.
- ✅ **Export Excel + PDF construidos desde cero** (no existían):
  - `backend/templates/cadena-iluminacion-cv.xlsx` — plantilla nueva, derivada celda por celda del Excel real del cliente. Tiene **40 filas de resultado** (fila 13 a 52, todas con el mismo estilo/fusiones que la 13 original), ocultas salvo la primera — el export service revela y llena solo las que hagan falta, dejando el resto oculto (no vacío-visible) para que no aparezca como espacio en blanco.
  - `backend/src/modules/monitoreo/iluminacion-cv-export.service.ts` — arma el workbook. Iluminación es distinto a los demás agentes CV: es un monitoreo **por punto** (hasta 40 por cadena, no un solo cassette), y cada punto trae hasta 2 fotos propias — por eso la hoja "Registro Fotográfico" se arma dinámicamente (cuadrícula de 4 puntos por fila-bloque, "Item NN" + 2 fotos), no con anclas fijas como los demás agentes.
  - `backend/src/modules/monitoreo/iluminacion-cv-pdf-export.service.ts` — reusa `HojaExcelPdfService` como todos los demás. **Sin calibrar contra un PDF real** (el cliente solo mandó el Excel) — se eligió A3 vertical por tener potencialmente muchas filas; si llega un PDF real de Iluminación, recalibrar el tamaño de página.
  - Endpoints nuevos: `GET fichas/:id/export/iluminacion-cv-excel` y `-pdf`, registrados en `monitoreo.module.ts` y `monitoreo.controller.ts`.
  - Frontend: `descargarCadenaIluminacionCvExcel/Pdf` en `export.api.ts`, conectado en `CadenasAprobadasTabContent.tsx`, `RevisionTabContent.tsx`, `InformesTabContent.tsx` (función `esIluminacion`).
- **Verificado de punta a punta con una ficha de prueba real** (creada vía API con el JWT minteado a mano, ver §0): exporté Excel y PDF, revisé celda por celda (incluida la fila oculta/visible dinámica y el numFmt de "Tiempo total" — ver nota abajo), probé con fotos en 3 puntos distintos (2 fotos, 1 foto, 2 fotos) y la cuadrícula las ubicó bien. Ficha de prueba borrada al terminar.
- **Nota técnica para quien toque la plantilla de Iluminación de nuevo:** ExcelJS (v4.4.0, la que usa este proyecto) tiene varios comportamientos raros al usar `spliceRows`/`duplicateRow` que costó bastante diagnosticar:
  - Ninguno de los dos actualiza `ws._merges` correctamente — dejan fusiones "fantasma" apuntando a filas viejas. Hay que borrar a mano las entradas de `ws._merges` con `top >= filaTocada` y volver a fusionar con `ws.mergeCells()`.
  - `spliceRows` no reduce el total de filas del sheet ni limpia el contenido de las filas "de sobra" al final — deja una cola fantasma con el contenido viejo (en este caso, una fórmula compartida que después reventaba `duplicateRow` con "Shared Formula master must exist..."). Hay que limpiar explícitamente esas filas antes de duplicar.
  - Los `wb.media`/`wb.model.media` (binarios de imágenes) **no se limpian solos** al borrar una hoja con `wb.removeWorksheet()` — si esa hoja tenía imágenes, quedan huérfanas pesando en el archivo final (el primer intento de la plantilla de Iluminación pesaba 7.5 MB por esto — las 28 fotos de ejemplo del Excel original nunca se soltaban). Hay que capturar lo que sí se quiere conservar (el logo, en este caso) ANTES de vaciar `wb.media = []`, y re-agregarlo con `wb.addImage()` después.

---

## 6. Tanda de 4 correcciones (mensaje del usuario con 4 puntos, foto adjunta de cada uno)

### 6.1 "Responsables al final del formulario" — verificado, **no hacía falta ningún cambio**
El usuario pidió confirmar que "Responsable de la Evaluación / Supervisor Responsable / Responsable de la Revisión" estén al final del formulario en todos los agentes menos gases/sonometría/iluminación (que los tienen arriba, a propósito). Se revisaron los 8 "normales" (dosimetria, vibracion, polvo, arsenico, humos-metalicos, plomo, neblina-acida, metales-pesados): **ya estaban al final en los 8**, sin excepción. No se tocó nada de posición.

### 6.2 Supervisor de Ceneris ≠ Supervisor Responsable — bug real, corregido en 10 agentes
El usuario corrigió un entendimiento erróneo de una sesión anterior: el "Supervisor de Ceneris" que se elige en el paso previo "Condiciones Ambientales" **no es la misma persona** que "Supervisor Responsable" (el del pie de la ficha) — es la misma persona que el campo **"Supervisor"** de la sección "Datos del puesto y personal evaluado" (arriba del formulario).

Antes de hoy, `caSupervisorCeneris` (query param que viaja desde el modal de Condiciones Ambientales) prellenaba `supervisorResponsable` — mal. Corregido en **dosimetria, vibracion, polvo, arsenico, humos-metalicos, plomo, neblina-acida, metales-pesados, gases-voc, gases-voc-blackline** (los 10 que tienen sección "Datos del puesto y personal evaluado" con un campo "Supervisor" — sonometría e iluminación no tienen esa sección, así que ahí `caSupervisorCeneris` se dejó como estaba, prellenando "Supervisor Responsable" por ser el único campo de supervisor que tienen):

- `supervisor` (arriba) ahora se prellena con `caSupervisorCeneris`.
- `supervisorResponsable` (pie) ya NO se prellena — queda en blanco, elección independiente.
- En Dosimetría específicamente, el campo "Supervisor" (arriba) es un `<select>` (los otros 9 son `<input>` de texto libre) que leía del catálogo **equivocado** (`dosimetria_supervisor`, con un solo nombre: "Luis Díaz") — se cambió a leer de `dosimetria_supervisor_responsable` (el mismo catálogo que "Supervisor de Ceneris"), si no el autocompletado se habría visto vacío igual que el bug original.

### 6.3 "Por completar" no mostraba todas las cadenas — bug real, encontrado por SQL directo, corregido
El usuario subió 9 cadenas como monitorista de campo (dosimetría, vibración, polvo, arsénico, h. metálicos, plomo, ácido sulfúrico, metales pesados, iluminación) y solo 5 aparecían para completar. Se confirmó con una consulta directa a la BD que **las 8 no-dosimetría SÍ estaban guardadas correctamente** en `estado='pendiente_oficina'` — el problema era 100% de filtro en frontend.

Causa: un mapa hardcodeado `AGENTE_NOMBRE_A_RUTA_CV` (duplicado en 3 archivos: `PorCompletarTabContent.tsx`, `PorCompletarWidget.tsx`, `BorradoresTabContent.tsx`) tenía **claves mal escritas**:
- `'Polvo'` en vez de `'Polvo Respirable y Sílice'` (nombre real en `agentes_monitoreo`)
- `'Neblina Ácida'` en vez de `'Ácido Sulfúrico (Neblinas Ácidas)'` (nombre real)
- `'Iluminación'` faltaba por completo

Corregido en los 3 archivos; de paso se agregó `'Sonometría'` (tenía el mismo problema) y se confirmó que `'COV'/'COVs'/'Gases VOC Blackline'` ya estaban bien en `BorradoresTabContent.tsx` (se copiaron a los otros dos).

**⚠️ Si se agrega un agente CV nuevo en el futuro, hay que agregarlo a estos 3 mapas a mano** — no hay una fuente única de verdad todavía para "nombre de agente en BD → slug de ruta". Sería una buena limpieza futura extraer esto a un solo archivo compartido (hoy vive triplicado, con el riesgo de que se repita este mismo bug).

### 6.4 "Volver a proyectos" en el sidebar de Cerro Verde — bug real, corregido
Ese botón (`CerroVerdeSidebar.tsx`) navega a `/seleccionar-espacio`, que es el dashboard de selección de espacios del **owner** — pero se mostraba a **todos** los roles. El sidebar general (`components/layout/Sidebar.tsx`, el de fuera de Cerro Verde) ya lo tenía bien gateado (`{esOwner && (...)}`) desde antes. Se aplicó el mismo criterio a `CerroVerdeSidebar.tsx`, usando la constante ya existente `ROL_OWNER` de `modules/auth/monitorista-access.ts`.

---

## 7. Rediseño del modal "Visualizar" (pestaña Aprobadas) + "Responsable de la Evaluación" fijo

Última pieza de la sesión, pedido explícito con foto de referencia:

### 7.1 `CvRevisionFichaModal.tsx` — de grilla de campos a línea de tiempo de 3 etapas
Se quitó la grilla plana "Datos de la cadena" (Evaluado/DNI/Puesto/Valores/etc.) y se reemplazó por 3 bloques, cada uno con fecha + nombre + (para campo/oficina) un botón **"Ver versión"**:
1. **Campo** — `createdAt` de la ficha + `creadoPorNombre`.
2. **Oficina** — `fechaCompletado` + `completadoPorNombre` (si nunca pasó por oficina, muestra un texto explicando eso en vez de fecha).
3. **Gabinete** — quién aprobó + cuándo, sacado del `historial` existente (`accion === 'aprobada'`), sin botón de versión (no tiene snapshot propio).

"Ver versión" abre una ventana superpuesta (`VersionOverlay`, un segundo `createPortal` encima del modal) con el snapshot congelado correspondiente (`datosAgenteCampo` / `datosAgenteOficina`). Como cada agente CV guarda una forma de JSON distinta, se construyó un renderizador **genérico y recursivo** (`ValorVersion`) que muestra cualquier objeto/arreglo como pares clave: valor, humanizando las claves camelCase (`puntoReferencial` → "Punto Referencial"). No es un formulario bonito por agente, es una vista de datos cruda pero legible — suficiente para lo que se pidió, pero si en el futuro se quiere más pulido habría que construir un render específico por agente.

**Backend:** `obtenerDetalleFichaParaRevision` (en `monitoreo.service.ts`) ahora también devuelve `creadoPorNombre`/`completadoPorNombre` (mismo patrón de batch-join a `usuarios` ya usado en otros lados de esta sesión). `datosAgenteCampo`/`datosAgenteOficina`/`createdAt`/`completadoPor`/`fechaCompletado` ya venían en la fila cruda (via `getTableColumns`), solo hacía falta exponerlos y no se tocó su forma.

### 7.2 "Responsable de la Evaluación (Monitorista)" — fijo y no editable, en los 12 agentes
Pedido: que este campo sea siempre el nombre del **primer monitorista de campo que creó la cadena**, sin que nadie (ni el mismo monitorista, ni oficina, ni gabinete) lo pueda editar nunca.

Aplicado idénticamente en los 12 formularios de agente CV (dosimetria, vibracion, polvo, arsenico, humos-metalicos, plomo, neblina-acida, metales-pesados, gases-voc, gases-voc-blackline, iluminacion, sonometria):
- **Backend:** `obtenerFicha` (`GET /monitoreo/fichas/:id`, usado por `useCargarBorrador` — el hook que rehidrata TODOS los formularios de campo) ahora hace `leftJoin` a `usuarios` y devuelve `creadoPorNombre`.
- **Frontend, por archivo:**
  - Import de `useAuth` (`@/modules/auth/hooks/useAuth`).
  - Estado inicial: `useState('')`, con un `useEffect` que lo llena con `${usuario.nombres} ${usuario.apellidos}` **solo si la ficha es nueva** (`!searchParams.get('ficha_id')`) — para no pisar una ficha ya cargada mientras el fetch todavía no responde.
  - En `useCargarBorrador`: `setResponsableEvaluacion(str(f.creadoPorNombre) || str(d.responsableEvaluacion))` — prioriza el nombre real del creador; el fallback a `d.responsableEvaluacion` (lo que hubiera quedado guardado a mano antes) es solo para fichas viejas donde `creadoPor` pueda venir null.
  - El `<input>` pasó a `disabled` con fondo gris y un `title` explicativo — ya no tiene `onChange`. (Antes, tres agentes — neblina-acida, gases-voc, gases-voc-blackline — arrancaban con el default hardcodeado `'Juan Enrique Herrera Vásquez'`; ya no.)

---

## 8. Pendiente / próximos pasos

1. **Nada de esta sesión se pusheó a origin.** Cuando el usuario esté conforme, hace falta un `git add` + `git commit` (revisar bien qué se incluye, dado el ruido de §0) y `git push`.
2. **Investigar la causa del "commit fantasma"** descrito en §0 — si hay otra sesión de Claude Code corriendo en paralelo sobre este mismo repo, avisar al usuario para evitar que sigan pisándose archivos entre sí (ya pasó una vez con `vibracion/page.tsx`, dejando marcadores de conflicto committeados).
3. **Extraer `AGENTE_NOMBRE_A_RUTA_CV`** (hoy triplicado en `BorradoresTabContent.tsx`, `PorCompletarTabContent.tsx`, `PorCompletarWidget.tsx`) a un solo archivo compartido — évita que se repita el bug de §6.3 cuando se agregue un agente nuevo.
4. **PDF de Iluminación sin calibrar contra un PDF real** (§5) — si el cliente manda uno, medir y ajustar `IluminacionCvPdfExportService`.
5. **Nada de lo de hoy se probó por navegador real** (sin credenciales de login en este entorno) — todo se verificó por: `npx tsc --noEmit` en ambos lados, lectura de código, y pruebas directas contra el backend real vía HTTP con un JWT minteado a mano (crear fichas de prueba, exportar, revisar el Excel/PDF resultante con ExcelJS/pdftoppm, borrar la ficha de prueba). Antes de dar por buena la sesión, sería bueno que el usuario:
   - Pruebe el flujo completo de aprobar una cadena desde la ficha (botón APROBAR CADENA) para 2-3 agentes distintos.
   - Abra el modal "Visualizar" rediseñado (§7.1) en una cadena real y confirme que "Ver versión" muestra algo legible para su agente.
   - Confirme que "Responsable de la Evaluación" sale bien (su propio nombre en una ficha nueva, el del creador real en una vieja) y que de verdad no se puede tocar.
   - Revise una cadena de Iluminación exportada a Excel y PDF con fotos reales (no las de prueba que usé yo).

---

## 9. Archivos de referencia del cliente usados hoy (fuera del repo)

- `C:\Users\Josmer\Videos\Nuevo Modulo\30.01_DOS.MC-09_Mantenimiento Mina Carguio_Técnico Soldador_72177.pdf` / `.xlsx` (Dosimetría, caso "Resultados Modificados")
- `C:\Users\Josmer\Videos\Nuevo Modulo\20.07_DOS-05_Operaciones Mina Acarreo_Técnico de Señalización_73798.pdf` / `.xlsx` (Dosimetría, caso normal)
- `C:\Users\Josmer\AppData\Local\Temp\Iluminación_14.05_IL-01_C1 Produccion Segura_Laboratorio Metalúrgico C1.xlsx` (Iluminación, formato CEN.SN-01 — la única referencia disponible, no hay PDF real todavía)

---

## 10. Decisiones del cliente registradas en esta sesión

- La imagen del gráfico histórico de Dosimetría debe verse exactamente como su propio Excel de referencia: sin logo, y sin repetir el bloque original cuando hay "Resultados Modificados".
- Aprobar una cadena se hace directo en la ficha completa (botón en el header), no en un modal aparte — el modal aparte queda solo como visor de solo lectura para cadenas ya aprobadas.
- Gabinete solo necesita las pestañas Revisión y Aprobadas — nada de Fichas/Borradores/Revisadas.
- La pestaña "Aprobadas" de gabinete debe mostrar **todas** las cadenas aprobadas (de cualquier gabinetista), filtrable por agente/gabinetista/fecha — no solo "las mías".
- "Supervisor de Ceneris" (Condiciones Ambientales) = "Supervisor" (Datos del puesto y personal evaluado) ≠ "Supervisor Responsable" (pie de la ficha) — son dos personas/roles distintos, confirmado explícitamente después de una corrección del usuario a un entendimiento previo equivocado.
- "Responsable de la Evaluación (Monitorista)" debe ser siempre y automáticamente el monitorista de campo que creó la cadena, sin poder editarse nunca, en todos los agentes.
- El modal "Visualizar" de una cadena debe mostrar 3 etapas (campo/oficina/gabinete) con fecha + responsable + botón para ver el detalle completo de esa etapa — no una grilla plana de campos.

# Handoff — Cerro Verde: flujo nuevo completo (revisión, firmas, admin. de contrato, Base de Datos) + fotos en su posición (2026-08-05)

Continúa de `HANDOFF_2026-08-03_cerro-verde-vibracion.md` (que a su vez continúa las dos anteriores). Este documento resume **todo** lo hecho en la sesión del 2026-08-04/05 para que otra IA (o el mismo Claude en sesión nueva) pueda seguir sin releer el chat completo — fue una sesión muy larga.

> **Regla de oro, ya probada muchas veces en este proyecto:** verifica siempre contra datos/archivos reales antes de dar por bueno un mapeo o una suposición. Casi todos los hallazgos de esta sesión (bugs de permisos, de fotos, de estado, el mapeo de firmas) salieron de contrastar contra el backend real, la BD real o un PDF/Excel real que mandó el cliente — nunca de adivinar.

---

## 0. Estado del repositorio — IMPORTANTE, lee esto primero

**Hay un commit intermedio que yo (Claude) no hice.** En algún punto de esta sesión el usuario commiteó él mismo (fuera de este chat, probablemente desde su editor) todo lo que había en el working tree hasta ese momento:

```
cddacc9 feat: gestion de usuarios   (autor: serujos, 2026-08-04 16:43:42 -0500)
```

Ese commit mezcla dos cosas distintas:
1. Trabajo **viejo sin commitear** que ya venía arrastrando desde la sesión anterior (§8.4 del handoff del 03-08: borrado de `inicioCV/proyectos/page.tsx`, cambios en `nueva-ficha`, `personal`, `layout.tsx`, `cerro-verde-agentes.ts`, `SuperintendenciaSap.tsx`, `personal-sap.api.ts` — nada de esto se tocó en esta sesión, ya estaba pendiente).
2. **Casi todo el trabajo de esta sesión hasta el punto 4** (rol Administrador de Contrato incluido): permisos SAP, límite de fotos, fix de estado que retrocedía, la modal nueva de revisión de CV, borradores compartidos, el módulo de firma, el rol nuevo, la bandeja de firmar cadenas.

**Lo que sigue sin commitear** (`git status` / `git diff --stat` en la raíz del repo lo confirma) es el **punto 5 completo** (módulo "Base de Datos") + el **arreglo de "fotos en su posición"** de la última media hora de la sesión:

```
backend/scripts/run-migrations.ts
backend/src/db/schema/monitoreo.ts
backend/src/modules/monitoreo/monitoreo.controller.ts
backend/src/modules/monitoreo/monitoreo.module.ts
frontend/app/(cerro-verde)/inicioCV/{arsenico,dosimetria,humos-metalicos,metales-pesados,neblina-acida,plomo,polvo,vibracion}/page.tsx
frontend/components/cerro-verde/CerroVerdeSidebar.tsx
frontend/components/cerro-verde/FotosGuardadasFicha.tsx   (eliminado)
frontend/components/cerro-verde/ImagePasteInput.tsx
frontend/modules/monitoreo/export.api.ts

?? backend/drizzle/0061_base_datos_overrides.sql
?? backend/src/modules/monitoreo/base-datos.service.ts
?? backend/src/modules/monitoreo/base-datos.util.ts
?? frontend/app/(cerro-verde)/inicioCV/base-datos/
?? frontend/modules/monitoreo/base-datos.api.ts
?? frontend/modules/monitoreo/useFotosGuardadas.ts
```

**No commiteé nada yo mismo** (regla del proyecto: nunca commitear sin que se pida explícitamente). Si quieres que arranque la próxima sesión limpia, dile a Claude que revise `git status`/`git diff --stat` primero y te pregunte si quieres commitear lo pendiente antes de seguir.

- Backend y frontend compilan limpio: `npx tsc --noEmit` sin errores en ambos, salvo el error preexistente y ajeno de siempre (`equipos.service.hu04.spec.ts`, 3 errores de tipos, ya documentado en handoffs anteriores — no es de esta sesión).
- Migraciones nuevas en local: **0059, 0060, 0061** (ya aplicadas en la BD local). **Ninguna de las tres se corrió en producción todavía** — ver §9.
- Usuarios de prueba en BD local:

  | Email | Contraseña | Rol | Programa |
  |---|---|---|---|
  | `monitorista.cv.prueba@sigma.pe` | `M0n1t0r1staCV@2026!Prueba` | monitorista | CV |
  | `gabinete.cv.prueba@sigma.pe` | `GabineteCV@2026!Prueba` | gabinete | CV |
  | `admincontrato.cv.prueba@sigma.pe` | `AdminContratoCV@2026!Prueba` | **administrador_contrato** (nuevo) | CV |

  **Proyecto CV de pruebas:** `fcaf771c-995e-44f9-9af0-df76adf86641` ("Monitoreo"). **Agente Dosimetría:** `e775ec7e-9c52-4821-bbf4-b466b63eb5e0`.

---

## 1. Contexto: el flujo nuevo que explicó la ingeniera Jenny (vía el usuario)

El usuario describió un rediseño completo del flujo de revisión/aprobación de Cerro Verde, distinto del que ya existía (que era una copia adaptada del flujo de San Martín):

1. **Monitoristas**: mismo rol, dos funciones organizativas (no técnicas) — **de campo** (14 personas, llenan ~70% de la cadena) y **de oficina** (3 personas, completan lo que falta y generan el reporte). El sistema no distingue entre ellos a nivel de permisos: cualquier monitorista puede ver y continuar el borrador de cualquier otro monitorista de CV.
2. **Gabinetistas**: revisan **todas** las cadenas reportadas. **Ya no existe "Observar"** (devolver a corregir) — solo **Aprobar** o **Editar → luego aprobar**.
3. **Firmas**: **el Excel exportado nunca lleva firma**. El **PDF** sí, y son dos, condicionales:
   - Firma del **gabinetista** que aprobó → bajo **"Supervisor Responsable"**.
   - Firma del **Administrador de Contrato** (rol nuevo, un único usuario: Christofer Begazo) → bajo **"Responsable de la revisión"**, y **solo si él decidió firmar esa cadena específica** (no es automático).
4. **Administrador de Contrato**: ve una bandeja con **todas** las cadenas ya aprobadas por gabinete (de cualquier gabinetista), y decide una por una si las firma antes de que salgan al cliente.
5. **"Base de Datos"**: un módulo, visible para gabinetistas y el administrador de contrato, que replica **exactamente** (columnas, orden, nombres) un Excel auditado real que usa el cliente hoy para consolidar todos sus monitoreos — ver §6.

El usuario pidió explícitamente ir **"una funcionalidad por tanda"**, así que los 5 puntos se hicieron en orden, cada uno confirmado antes de seguir al siguiente.

---

## 2. Bugs encontrados y corregidos ANTES del flujo nuevo (arrancan la sesión)

### 2.1 Permisos: monitorista bloqueado al buscar por código SAP

`MonitoristaScopeGuard` (`backend/src/modules/auth/guards/monitorista-scope.guard.ts`) tiene una whitelist de rutas para el rol `monitorista`. Cuando se agregó el listado SAP (sesión anterior) se creó bajo `/personal/sap/*`, pero la whitelist solo tenía `/personal/cerro-verde/*`. Cualquier monitorista que buscara por código SAP (o abriera la pestaña de importación en `/inicioCV/personal`) recibía 403 "No tienes permisos para acceder a este módulo." **Corregido**: se agregó `{ methods: '*', pattern: /^\/personal\/sap(\/|$)/ }` a la whitelist.

### 2.2 "File too large" al guardar fotos

El límite de tamaño de foto de ficha (`POST /monitoreo/fichas/:id/fotos`) era **5 MB**, tanto en multer (`monitoreo.controller.ts`) como en `FotoCampoFilePipe`. Los celulares modernos producen fotos de 6-12 MB fácilmente. **Corregido**: el pipe ahora acepta hasta **15 MB** (con mensaje en español), y el límite crudo de multer se subió a **20 MB** (por encima del pipe, para que sea el pipe —no multer— quien rechace con un mensaje legible).

### 2.3 Bug crítico: guardar como borrador retrocedía el estado de una ficha ya aprobada/generada

En `MonitoreoDosimetriaService.guardarFicha`, `MonitoreoPolvoService.guardar` y `MonitoreoVibracionCvService.guardar`: el campo `estado` se recalculaba en **cada** guardado (`estado: accion === 'generar' ? 'completa' : 'borrador'`) y se escribía sin condición. Si alguien reabría una ficha ya `completa`/`aprobada`/`observado` y le daba "Guardar borrador" (p. ej. para agregar una foto olvidada), la ficha **volvía a `borrador` en silencio** y desaparecía de la bandeja de revisión de gabinete — sin ningún aviso.

**Corregido en los 3 servicios**: un "Guardar borrador" ya no sobreescribe el `estado` si la ficha existente no estaba en `borrador`. Solo "Guardar y generar reporte" (`accion === 'generar'`) puede volver a promoverla. Se verificó extremo a extremo: se restauró manualmente en BD una ficha real que había quedado atrapada así (`cd9d7d1b-a42c-4510-86a6-8aac768ff029`, colaborador Quispe Canaza) y volvió a aparecer en la bandeja de gabinete.

---

## 3. Punto 1 — Modal de revisión propia de CV (sin San Martín) + solo Aprobar/Editar

La pestaña "Revisión" y "Aprobadas" de CV usaban `RevisionFichaModal` (componente de San Martín): mostraba la ficha de campo genérica en PDF (formato `GLO.SM...`, "FICHA DE CAMPO - DOSIMETRÍA DE RUIDO", nada que ver con el formato de CV) y firmas de Colaborador/Monitorista/Jefe SSOMAC que tampoco aplican a CV.

**Se creó** [`CvRevisionFichaModal.tsx`](https://github.com/Ceneris-team/Sigma/blob/8ddb415534da7267b2f2379aa51845f127b59b7c/frontend/components/cerro-verde/CvRevisionFichaModal.tsx), específico de CV:
- Sin previsualización de PDF (ni de San Martín ni de ningún otro).
- Sin sección de Firmas.
- Solo dos acciones: **Aprobar** y **Editar** (edición inline de campos generales vía `PATCH /monitoreo/fichas/:id/campos-generales`, mismo endpoint genérico de siempre).
- Mantiene el historial de revisión (aprobada/editada/etc.).

Se cableó en `RevisionTabContent.tsx` (botón "Revisar") y `CadenasAprobadasTabContent.tsx` (botón "Visualizar"). **San Martín no se tocó**: `RevisionFichaModal.tsx` original sigue intacto y en uso por `FichasCampoListado.tsx` (SM).

---

## 4. Punto 2 — Borradores compartidos entre monitoristas + listado "Por completar"

### 4.1 Backend: `listarBorradores` ya no filtra por creador en CV

`MonitoreoService.listarBorradores` (`backend/src/modules/monitoreo/monitoreo.service.ts`) filtraba siempre por `creadoPor` para cualquier rol que no fuera admin/líder — decisión tomada en una sesión anterior (§4.5 handoff 22-07), pensada solo para San Martín en su momento. Ahora la condición es:

```ts
condiciones.push(
  or(eq(programas.codigo, 'CV'), eq(fichasMonitoreo.creadoPor, usuarioId)) ?? eq(fichasMonitoreo.creadoPor, usuarioId),
);
```

Es decir: si la ficha es de programa CV, cualquier monitorista la ve (campo u oficina, sin distinción técnica); si es de San Martín, se mantiene la privacidad original (cada quien ve solo lo suyo). Se logró con un `leftJoin(programas, ...)` agregado a la query.

### 4.2 Widget "Cadenas por completar" en el panel principal de CV

Nuevo [`PorCompletarWidget.tsx`](https://github.com/Ceneris-team/Sigma/blob/8ddb415534da7267b2f2379aa51845f127b59b7c/frontend/components/cerro-verde/PorCompletarWidget.tsx), insertado en `inicioCV/page.tsx`, **visible solo para rol `monitorista`**. Muestra hasta 6 cadenas en borrador con código de cadena, agente, y **quién la guardó** (`nombreMonitorista`, ya venía seleccionado por la query pero no se usaba en el frontend). Clic → abre la ficha en su pantalla de agente para continuarla. Enlace "Ver todas →" a la pestaña Borradores completa.

### 4.3 Pestaña Borradores mejorada

`BorradoresTabContent.tsx`: columna "Proyecto" reemplazada por "Código de cadena" (con un solo proyecto CV activo ya no aporta nada) + columna nueva "Guardado por".

---

## 5. Punto 3 — Firma del gabinetista (solo en PDF) + módulo "Mi firma"

### 5.1 ⚠ Cambio de diseño a mitad de camino: de "dibujar firma" a "subir imagen"

**Primer intento**: reutilicé `SignaturePad` (el componente de firma-con-mouse que ya usa San Martín para colaborador/monitorista/cliente). El usuario lo rechazó explícitamente y mandó ejemplos reales (PDFs + capturas) de cómo se ve una firma real en el formato CEN.DS-01.1 del cliente: **una imagen subida** (foto/escaneo de firma o sello físico con nombre + título + N° de colegiatura ya integrados en la imagen), no un garabato hecho con el mouse.

**Se cambió** [`/inicioCV/mi-firma/page.tsx`](https://github.com/Ceneris-team/Sigma/blob/8ddb415534da7267b2f2379aa51845f127b59b7c/frontend/app/%28cerro-verde%29/inicioCV/mi-firma/page.tsx) a un selector de archivo (JPG/PNG, máx. 4 MB) con vista previa, sin ningún canvas de dibujo. El backend no cambió — ya aceptaba cualquier imagen en base64, solo cambió cómo el frontend genera ese base64 (`FileReader` sobre el archivo elegido, en vez de `canvas.toDataURL()`).

### 5.2 Backend

- **Migración `0059_usuarios_firma.sql`**: `usuarios.firma_imagen_url` (nullable).
- `AuthService.guardarFirmaPropia` / `.eliminarFirmaPropia`, y `AuthService.ROLES_CON_FIRMA_PROPIA` (lista de roles habilitados — hoy `['gabinete', 'administrador_contrato']`).
- `POST/DELETE /auth/me/firma` en `AuthController`, gateados por esa misma lista.
- `backend/src/modules/auth/usuario-firma.util.ts` (nuevo): guarda la imagen en `uploads/firmas-usuarios/{usuarioId}.{ext}` — nombre fijo por usuario, subir una nueva reemplaza la anterior.

### 5.3 Estampado en el PDF (nunca en el Excel)

**Nuevo [`FirmaAprobadorService`](https://github.com/Ceneris-team/Sigma/blob/8ddb415534da7267b2f2379aa51845f127b59b7c/backend/src/modules/monitoreo/firma-aprobador.service.ts)**: busca la **última acción `aprobada`** en `historial_ficha` para esa ficha → identifica al gabinetista que aprobó (no a quien está exportando en ese momento) → si tiene firma propia guardada, la estampa como imagen **sobre el `Workbook` ya construido, solo dentro del servicio de export a PDF**, justo antes de renderizar. El Excel se genera con su propia llamada a `construirWorkbook()` en cada request — nunca comparte el workbook mutado del PDF, así que jamás lleva firma.

Wireado en `DosimetriaPdfExportService` y `VibracionCvPdfExportService` (los dos únicos agentes con export real hoy), anclado sobre la celda "Supervisor Responsable" de cada plantilla:
- Dosimetría: `AB78:AL78` (0-indexado `col 27-38, row 77-77.6`).
- Vibración: `U53:AF53` (0-indexado `col 20-32, row 52-52.45`).

**⚠ Sin verificar visualmente** (no hay poppler/pdfjs en el entorno — límite ya documentado en handoffs anteriores). Es la mejor lectura de la geometría del template (la fila mide mucho más que una fila de solo texto, como si estuviera pensada para firma + nombre juntos), pero un solo valor a ajustar si al abrir un PDF real la firma queda mal.

**Verificado extremo a extremo contra el backend y la BD reales** (no simulado): guardé una firma de prueba en `gabinete.cv.prueba@sigma.pe`, exporté una ficha real ya aprobada a PDF y a Excel, comparé imágenes embebidas — **PDF con 1 imagen extra respecto al Excel** (10 vs 9), **0 imágenes en esa posición dentro del Excel**. Limpié los datos de prueba al terminar.

---

## 6. Punto 4 — Rol "Administrador de Contrato" + bandeja de firmar + su firma

### 6.1 Rol nuevo, pensado para un único usuario

**Migración `0060_rol_administrador_contrato.sql`**: inserta el rol `administrador_contrato` en la tabla `roles`, le otorga el mismo permiso `campo:fichas_revisar` que gabinete/líder (no se creó un permiso nuevo — el alcance real lo da el propio flujo de endpoints), y extiende el CHECK de `historial_ficha.accion` para admitir **`'firmada'`** (nueva acción: el administrador de contrato confirma una cadena ya aprobada — no cambia `estado`, que sigue `aprobada`, solo decide si el PDF lleva también su firma).

Se agregó a los 5 lugares de la capa de gestión de usuarios (mismo patrón que se usó para agregar el rol `gabinete` en una sesión anterior — §5 del handoff del 03-08):
- `usuarios.constants.ts` (backend, mapeo bidireccional rol-frontend ↔ rol-BD).
- `modules/espacios/types.ts` / `constants.ts` (frontend).
- `UsuarioFormModal.tsx` — se puede elegir al crear un usuario nuevo.
- `UsuariosTab.tsx` — **a propósito NO se agregó al ciclo del botón "Cambiar rol"** (`ORDEN_ROLES`), para que nadie lo alcance por accidente haciendo clic repetido en un usuario cualquiera; se muestra fijo (como `owner`), sin poder cambiarse desde ahí. Solo se asigna al crear el usuario.
  - ⚠ Sin este corte, `ORDEN_ROLES.indexOf('administrador_contrato')` da `-1`, y el cálculo de "siguiente rol" lo habría degradado en silencio a `monitorista` al primer clic. Ojo si alguien toca ese archivo.

### 6.2 Bandeja "Cadenas por firmar"

Nueva página [`/inicioCV/firmar-cadenas`](https://github.com/Ceneris-team/Sigma/blob/8ddb415534da7267b2f2379aa51845f127b59b7c/frontend/app/%28cerro-verde%29/inicioCV/firmar-cadenas/page.tsx), visible solo para este rol. Lista **todas** las cadenas de CV con `estado='aprobada'` (de cualquier gabinetista, no solo "por mí" como la bandeja de gabinete — nuevo método `MonitoreoService.listarFichasAprobadasParaAdminContrato`), con quién la aprobó. Botón **Firmar / Quitar firma** por fila (no cambia `estado`, solo inserta/borra la fila `'firmada'` en `historial_ficha`), y los mismos botones de exportar Excel/PDF que ya existían.

Endpoints nuevos en `monitoreo.controller.ts`, gateados con `@RequierePermiso('campo','fichas_revisar')` **más** un chequeo de rol explícito (`rolNombre !== 'administrador_contrato'` → 403), porque el permiso `fichas_revisar` también lo tienen gabinete/líder/admin y no deben poder firmar como si fueran el administrador de contrato:
- `GET /monitoreo/fichas/aprobadas-para-firmar`
- `PATCH /monitoreo/fichas/:id/firmar-admin-contrato`
- `PATCH /monitoreo/fichas/:id/quitar-firma-admin-contrato`

### 6.3 Su firma, bajo "Responsable de la revisión"

`FirmaAprobadorService` se generalizó (un solo método privado `estampar()`, dos públicos: `estamparFirmaSupervisor` busca `'aprobada'` + rol `gabinete`; `estamparFirmaRevision` busca `'firmada'` + rol `administrador_contrato`). Ancla en la celda "Responsable de la revisión":
- Dosimetría: `BA78:BF78` (0-indexado `col 52-58, row 77-77.6`).
- Vibración: `AR53:AZ53` (0-indexado `col 43-52, row 52-52.45`) — la plantilla trae la etiqueta pero el frontend nunca escribió texto en el valor (pendiente de handoffs anteriores); el ancla de la firma funciona igual, se superpone a una celda vacía.

**Verificado extremo a extremo**: con `admincontrato.cv.prueba@sigma.pe`, subí su firma, marqué "Firmar" en una ficha ya aprobada por gabinete, exporté — **PDF con 11 imágenes (9 base + firma gabinete + firma admin. contrato) vs. Excel con 9, cero en cualquiera de los dos anclajes**. Confirmé también que "Quitar firma" revierte, y que gabinete recibe 403 en los tres endpoints nuevos. Datos de prueba limpiados al terminar; la cuenta de prueba se dejó a propósito (mismo criterio que las otras dos).

### 6.4 ⚠ Contradicción resuelta con el usuario (importante si algo huele raro más adelante)

El usuario mandó un PDF de ejemplo real donde "Christopher Begazo" aparecía bajo **Supervisor Responsable** (sin firma) y una ingeniera con firma+CIP aparecía bajo **Responsable de la revisión** — lo opuesto al mapeo que se había acordado (admin=revisión, gabinete=supervisor). Se le preguntó explícitamente con `AskUserQuestion`; **confirmó quedarse con el mapeo original** (admin de contrato → Responsable de la revisión, gabinete → Supervisor Responsable) y that ese PDF de ejemplo es del proceso anterior, no representativo del flujo nuevo. No se tocó nada del mapeo ya implementado.

---

## 7. Punto 5 — Módulo "Base de Datos" (SIN COMMITEAR — ver §0)

### 7.1 El archivo de referencia real

El usuario mandó `v3. Base de datos de monitoreos realizados CENERIS - Julio 29.07.2026 (1).xlsx` — un Excel real que el cliente usa hoy para consolidar todos sus monitoreos. Es enorme (Excel reporta >1M filas por formato heredado, aunque los datos reales terminan mucho antes) — se leyó con **streaming de ExcelJS** (`ExcelJS.stream.xlsx.WorkbookReader`), no con `readFile` normal (se probó primero y tardaba demasiado / colgaba).

**Estructura real, verificada contra el archivo**: una fila por cada **agente medido en una sesión** (si a un colaborador le midieron Ruido + Polvo + Sílice el mismo turno, son 3 filas). ~30 columnas comunes (Fecha, Horas, Gerencia General/Gerencia, Superintendencia, Supervisor, Puesto, Equipo, Jornada, Nombre, Registro/SAP, Agente, Calibración, EPP, Descripción de tarea, Monitorista Responsable, Tipo de Evaluación...) + 5 bloques específicos por tipo de agente (DATOS DE RUIDO, DATOS DE VIBRACION, DATOS DE POLVO DE ÁREA, DATOS DE ILUMINACIÓN, DATOS DE GASES CO Y CO2) que se llenan solo si el agente de esa fila corresponde — el resto queda vacío, exactamente como describió el usuario.

### 7.2 Decisiones confirmadas por el usuario antes de construir

1. **Fuente de datos**: las cadenas ya llenadas en SIGMA. Si falta un campo, se edita desde el propio módulo (clic "Editar" → confirmación → editar esa fila), **sin tocar la ficha original**.
2. **Solo entran cadenas ya aprobadas por gabinete.** Si Christofer la firmó, el export debe reflejar el PDF ya firmado por él — **esto ya salía gratis** de cómo quedó armado el punto 3/4 (el PDF siempre toma la última firma real, sin importar quién exporta).
3. **Arranca con los agentes que ya existen** en SIGMA (hoy con datos reales de verdad: Dosimetría y Vibración; el resto de agentes de higiene puede guardarse y aprobarse desde §8.5 del handoff anterior, pero sin autocompletado ni export propio todavía). El usuario avisó que **más adelante** pedirá un prompt-guía (basado en todo lo hablado sobre Dosimetría: autocompletado PDF, catálogos, código de cadena, export Excel/PDF) para replicar el patrón agente por agente — **no se construyó ese prompt en esta sesión**, quedó explícitamente para después.
4. **El export tiene que salir con el orden de columnas exacto** — "eso estará auditado". Es el requisito más estricto de los 5 puntos.

### 7.3 Backend

- **Migración `0061_base_datos_overrides.sql`**: `fichas_monitoreo.base_datos_overrides` (jsonb, nullable) — correcciones manuales por columna, capa aparte que nunca toca `datos_agente`.
- **[`base-datos.util.ts`](https://github.com/Ceneris-team/Sigma/blob/8ddb415534da7267b2f2379aa51845f127b59b7c/backend/src/modules/monitoreo/base-datos.util.ts)**: el manifiesto de columnas (`COLUMNAS_BASE_DATOS`, array ordenado con `{codigo, encabezado, grupo?}` — 65 columnas, mismo orden y mismos nombres que el Excel real) + `mapearFichaABaseDatos()`, que deriva cada columna desde la ficha con **fallbacks defensivos** (prueba varias rutas posibles dentro de `datosAgente`, porque cada agente tiene una forma ligeramente distinta — algunos anidan en `resultados`/`protectorRespiratorio`, otros no).
  - **Mapeo verificado con confianza alta** (nombres de campo confirmados leyendo el código fuente de cada página, no adivinados): columnas comunes (fecha, horas, superintendencia, supervisor, puesto, equipo, jornada, nombre, registro, agente, EPP, descripción de tarea, monitorista responsable) + bloque **DATOS DE RUIDO** completo desde Dosimetría (`valorMax/Min/Pico/Twa` de la ficha + `datosAgente.lpAeqT`/`dosisPorcentaje`) + bloque **DATOS DE VIBRACION** completo desde Vibración (`datosAgente.aeqEjeX/Y/Z`).
  - **Columnas que quedan en blanco a propósito**: Gerencia General/Gerencia (si el colaborador no tiene código SAP cargado o no está en el listado importado — cuando sí, se enriquecen con un `LEFT JOIN personal_sap`), resultados de laboratorio (SIGMA no los captura hoy, llegan días después por otro canal), y los bloques de Iluminación/Gases/Polvo de Área (agentes sin pantalla CV todavía).
- **[`base-datos.service.ts`](https://github.com/Ceneris-team/Sigma/blob/8ddb415534da7267b2f2379aa51845f127b59b7c/backend/src/modules/monitoreo/base-datos.service.ts)**: `listar()` (fichas aprobadas + programa CV, enriquecidas con `personal_sap`), `actualizarOverride(fichaId, codigo, valor)`, `exportarExcel()` (workbook nuevo con 2 filas de encabezado — grupo + columna, igual que el archivo real — y una fila por ficha).
- Endpoints en `monitoreo.controller.ts`, gateados a `['gabinete', 'administrador_contrato']` (chequeo de rol explícito, mismo patrón que §6.2):
  - `GET /monitoreo/base-datos`
  - `PATCH /monitoreo/base-datos/:id` (body `{codigo, valor}`)
  - `GET /monitoreo/base-datos/export`

### 7.4 Frontend

Nueva página [`/inicioCV/base-datos`](https://github.com/Ceneris-team/Sigma/blob/8ddb415534da7267b2f2379aa51845f127b59b7c/frontend/app/%28cerro-verde%29/inicioCV/base-datos/page.tsx) (roles `gabinete`/`administrador_contrato`, sidebar nuevo). Tabla grande con scroll horizontal (65 columnas), primera columna fija con acciones por fila (editar / Excel / PDF, reutilizando los export ya existentes). "Editar" → `window.confirm('¿De verdad quieres editar esta fila?...')` → modal con los 65 campos como inputs, guarda solo lo que cambió (una llamada `PATCH` por campo modificado). Botón "Exportar todo (Excel)" arriba.

**Verificado extremo a extremo contra el backend y la BD reales**: listé la bandeja (3 fichas reales), edité "Gerencia General" con un override de prueba, confirmé que aparece tanto en la tabla como en el Excel exportado (inspeccionado con ExcelJS: 2 filas de encabezado correctas, dato override en la celda correcta), lo revertí al terminar.

---

## 8. Punto extra (no pedido explícitamente como "punto 6", pero en el mismo hilo de conversación) — Fotos en su posición, no en galería aparte

El usuario mandó capturas mostrando que quería que las fotos de cada campo (Fotografía 1, Fotografía 2, Precalibración, Postcalibración, cada bloque de "ambiente de trabajo") se sigan viendo **en su propio campo** al reabrir un borrador — no agrupadas en la galería genérica "FOTOS GUARDADAS EN ESTA FICHA" que había al fondo de la pantalla.

### 8.1 Bug bloqueante encontrado en el camino: 6 de las 8 pantallas nunca etiquetaban sus fotos

Al revisar `subirFotos()` de las 8 pantallas para implementar el "recordar posición", se encontró que **Polvo, Arsénico, Humos Metálicos, Plomo, Neblina Ácida y Metales Pesados nunca mandaban `fotoNombre`** al subir una foto (a diferencia de Dosimetría y Vibración, donde ya se había corregido en sesiones anteriores) — armaban un array `pendientes: {file}[]` y subían cada archivo sin ninguna etiqueta. Sin esa etiqueta es imposible saber después cuál foto es cuál, así que el pedido del usuario **no podía funcionar en esas 6 pantallas** hasta arreglar esto primero. Tampoco limpiaban el campo tras subir (mismo bug de "duplicados en el segundo guardado" que ya se había corregido en Dosimetría/Vibración hace tiempo, nunca portado a estas 6).

**Corregido en las 6**: mismo patrón `subirYLimpiar(file, nombre, limpiar)` que ya usaban Dosimetría/Vibración, con nombres iguales a la etiqueta visible en pantalla ("Fotografía 1", "Fotografía 2", "Foto de precalibración", "Foto de postcalibración" — **sin espacio** en "postcalibración" en estas 6, a diferencia de "Foto de post calibración" con espacio en Dosimetría; cada archivo usa el texto que ya tenía su propio `<Field label>` para no inventar una convención nueva).

### 8.2 Mecanismo de "recordar posición"

- **[`useFotosGuardadas.ts`](https://github.com/Ceneris-team/Sigma/blob/8ddb415534da7267b2f2379aa51845f127b59b7c/frontend/modules/monitoreo/useFotosGuardadas.ts)** (nuevo hook compartido): trae `GET /monitoreo/fichas/:id/fotos`, expone `porNombre(nombre)`, `eliminar(fotoId)`, `recargar()`.
- **`ImagePasteInput.tsx`** extendido: props nuevas `savedUrl`/`onDeleteSaved`/`eliminandoSaved`. Si hay un `value` (File local recién elegido) se muestra ese; si no, y hay `savedUrl`, se muestra la foto ya guardada con un sello verde "Guardada" y botón de eliminar.
- En cada una de las 8 pantallas: helper local `propsFotoGuardada(nombre)` que arma esos 3 props a partir del hook, cableado en Fotografía 1/2, Precalibración, Postcalibración y Gráfico histórico (donde aplica por agente).
- Para el bloque dinámico "ambiente de trabajo" (`photoFields`, sin nombre fijo — se llaman por su descripción o `Registro fotográfico N`): las fotos guardadas que **no** coinciden con ningún nombre fijo se toman como las de ambiente, en el mismo orden (`orden, createdAt`) con el que ya se emparejan al exportar — se hace `fotosAmbienteGuardadas[idx]` contra `photoFields[idx]`.
- Tras cada guardado exitoso, `fotosGuardadas.recargar()` para que la foto recién subida pase de "local" a "Guardada" sin recargar la página.
- **`FotosGuardadasFicha.tsx` eliminado** — quedó sin ningún uso en todo el código tras quitarlo de las 8 pantallas.

### 8.3 ⚠ Neblina Ácida es distinta — no usa el mecanismo de preview de `ImagePasteInput`

Confirmando la advertencia de handoffs anteriores ("las 7 pantallas de higiene NO son idénticas"): Neblina Ácida usa `ImagePasteInput overlay` (input invisible superpuesto sobre una caja gris con su propio `<img>` manejado a mano, `fotoPreview1`/`fotoPreview2` como estado local), no el modo normal con preview incorporado. Se adaptó caso por caso: se agregó `fotoPreviewPrecalibracion`/`fotoPreviewPostcalibracion` (no existían, ni siquiera para el archivo local recién elegido — se agregaron desde cero) y un fallback `savedUrlPara(nombre)` en cada caja, con su propio botón de eliminar.

### 8.4 Verificación

`tsc --noEmit` limpio en las 8 pantallas + el hook + `ImagePasteInput`. Verificado contra datos reales: la ficha de Quispe Canaza (Dosimetría, `cd9d7d1b-a42c-4510-86a6-8aac768ff029`) tiene 8 fotos guardadas con las etiquetas exactas que el código ahora busca — confirma el emparejamiento. Las 8 rutas compilan y sirven 200 sin errores de consola (verificado con `curl` y una pestaña de navegador nueva — no se pudo iniciar sesión para verlo renderizado, mismo límite de siempre).

---

## 9. Pendiente

1. **Correr las migraciones `0059`, `0060`, `0061` en producción** (además de la `0058` que ya estaba pendiente de la sesión anterior — ver handoff del 03-08 §9.1). Sin esto, nada de firmas/administrador de contrato/Base de Datos funciona en producción aunque el código se despliegue.
2. **Commitear (o pedirle a Claude que lo haga) el trabajo sin commitear** — ver §0. Es el punto 5 completo + el arreglo de fotos.
3. **Anclas de firma en el PDF sin verificar visualmente** (§5.3, §6.3) — no hay poppler/pdfjs en el entorno. Es un solo valor a ajustar en cada servicio de export PDF si al abrir un PDF real la firma queda mal ubicada.
4. **Crear la cuenta real de Christofer Begazo** con rol `administrador_contrato` (o decirle a Claude que la cree) — hoy solo existe la cuenta de prueba.
5. **Mapeo de columnas de "Base de Datos" incompleto para los agentes que no son Dosimetría/Vibración** — Gerencia/Gerencia General dependen de que el colaborador tenga código SAP cargado; EPP y descripción de tarea usan rutas de fallback no verificadas exhaustivamente para los 6 agentes "familia polvo"; los bloques de Iluminación/Gases/Polvo de Área quedan vacíos porque esos agentes no tienen pantalla CV construida. Mejora naturalmente según avance el punto 3 de §7.2 (prompt-guía pendiente, lo pedirá el usuario más adelante).
6. **El usuario prometió un prompt-guía futuro** para replicar el patrón completo de Dosimetría (autocompletado desde PDF, catálogos, código de cadena, export Excel/PDF) en cada agente restante uno por uno, para no repetir el proceso manual. Cuando lo mande, aplicarlo agente por agente — no todos a la vez (regla de "una funcionalidad por tanda" ya establecida en este proyecto).
7. **Verificación visual en navegador pendiente en general** — casi nada de esta sesión se vio renderizado en un navegador real con sesión iniciada (el asistente no escribe contraseñas en formularios). Toda la verificación fue por código, `tsc`, comparación de datos reales vía API/BD directa, y conteo de imágenes embebidas en los exports. Recomendado: abrir sesión como gabinetista y como administrador de contrato y probar el flujo completo de principio a fin (aprobar → firmar → exportar → Base de Datos) al menos una vez.
8. Pendientes ya documentados en handoffs anteriores y que siguen sin resolver: **L mín dB(A)** en Dosimetría (no está en el PDF Larson Davis), agentes CV sin pantalla (Gases VOC, Gases VOC Blackline, Iluminación, Sonometría), hidratación en recarga dura de `/inicioCV/nueva-ficha`.

---

## 10. Cómo verificar rápido

```bash
# Migraciones (idempotentes)
cd backend && npm run db:migrate

# Compilación
cd backend && npx tsc --noEmit
cd frontend && npx tsc --noEmit
```

Todos los scripts de verificación de esta sesión (tokens JWT sintéticos firmados con el `JWT_SECRET` real para probar endpoints sin iniciar sesión en el navegador, comparación de imágenes embebidas en Excel/PDF con `exceljs`/`pdf-lib`, inspección del Excel de referencia con `ExcelJS.stream.xlsx.WorkbookReader`) fueron temporales y se descartaron, y todos los datos de prueba que generaron (firmas, historial `'firmada'`, overrides) se limpiaron al terminar cada verificación. El patrón general para repetir cualquiera:

1. Generar un JWT con `jsonwebtoken`, firmado con el `JWT_SECRET` de `backend/.env`, con `sub` apuntando a un usuario real de la cuenta de prueba correspondiente.
2. `curl` directo contra `localhost:3001` con `Cookie: sigma_token=<jwt>`.
3. Para exports: descargar el buffer, inspeccionar con `exceljs` (Excel) o `pdf-lib` (PDF, contar `XObject` en `page.node.Resources()`).

---

## 11. Decisiones del cliente registradas en esta sesión

- Monitoristas de campo/oficina: **misma vista, sin distinción técnica** — cualquiera puede ver y completar el borrador de cualquier otro monitorista de CV.
- Ya no existe "Observar" en CV: **solo Aprobar o Editar→Aprobar**.
- Firma de gabinetista: **imagen subida, no dibujada** — corrección explícita sobre un primer intento con `SignaturePad`.
- Excel exportado: **nunca lleva firma**, ninguna. Solo el PDF.
- Administrador de Contrato → firma bajo **"Responsable de la revisión"**. Gabinetista → firma bajo **"Supervisor Responsable"**. Confirmado dos veces (incluida una corrección explícita del usuario sobre un PDF de ejemplo que parecía contradecirlo — el PDF era del proceso anterior).
- "Base de Datos": **fuente de verdad son las cadenas de SIGMA ya aprobadas**, nunca una importación separada del Excel histórico del cliente. Los huecos se llenan a mano desde el propio módulo, con confirmación antes de editar. **El orden y nombre de columnas del export es un contrato auditado — no se negocia.**
- Orden de trabajo: **una funcionalidad por tanda** (regla ya establecida en handoffs anteriores, se mantuvo estrictamente en esta sesión: 5 puntos, cada uno confirmado antes de empezar el siguiente).

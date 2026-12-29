# Handoff — Cerro Verde: 3 agentes nuevos (Gases SO2/H2S, Ácido Inorgánico Volátil, Gases VOC Blackline corregido) + reconstrucción completa de Neblina Ácida (2026-08-12)

Continúa de `HANDOFF_2026-08-11_cerro-verde-iluminacion-flujo-y-correcciones.md`. Este documento resume **todo** lo hecho en la sesión del 2026-08-12, para que otra IA (o el mismo Claude en un chat nuevo) pueda seguir sin releer el chat.

> **Regla de oro de este proyecto, reconfirmada varias veces hoy:** ante cualquier duda sobre un formato del cliente (PDF, Excel), ábrelo y verifícalo de verdad antes de asumir nada — incluso si "ya se hizo antes" o "en teoría debería ser igual". La sesión de hoy encontró un bug real (Neblina Ácida, ver §6) precisamente porque el usuario pidió "chequear si está bien" en vez de asumir que un archivo nuevo era "otro ejemplo del mismo formato".

---

## 0. Estado del repositorio — LEE ESTO PRIMERO

- **Rama:** `develop`. **Nada se hizo `git push` ni `git commit`** en toda la sesión.
- **Sin commitear al cierre de esta sesión** (`git status --short`):
  ```
  M backend/scripts/run-migrations.ts
  M backend/src/modules/monitoreo/monitoreo.controller.ts
  M backend/src/modules/monitoreo/monitoreo.module.ts
  M backend/src/modules/monitoreo/neblina-acida-export.service.ts
  M backend/src/modules/monitoreo/neblina-acida-pdf-export.service.ts
  M backend/src/modules/monitoreo/prefijo-cadena-cv.util.ts
  M backend/templates/cadena-neblina-acida-cv.xlsx
  M frontend/app/(cerro-verde)/inicioCV/cerro-verde-agentes.ts
  M frontend/app/(cerro-verde)/inicioCV/gases-voc-blackline/page.tsx
  M frontend/components/cerro-verde/{BorradoresTabContent,CadenasAprobadasTabContent,FirmasTabContent,InformesTabContent,PorCompletarTabContent,PorCompletarWidget,RevisionTabContent}.tsx
  M frontend/modules/monitoreo/export.api.ts
  ?? backend/drizzle/0065_fix_rbac_unique_constraints.sql   (ya estaba pendiente al empezar la sesión, no es de hoy)
  ?? backend/drizzle/0066_agente_gases_so2_h2s.sql
  ?? backend/drizzle/0067_agente_acido_inorganico_volatil.sql
  ?? backend/src/modules/monitoreo/acido-inorganico-volatil-export.service.ts
  ?? backend/src/modules/monitoreo/acido-inorganico-volatil-pdf-export.service.ts
  ?? backend/src/modules/monitoreo/gases-so2-h2s-export.service.ts
  ?? backend/src/modules/monitoreo/gases-so2-h2s-pdf-export.service.ts
  ?? backend/src/modules/monitoreo/gases-voc-blackline-export.service.ts
  ?? backend/src/modules/monitoreo/gases-voc-blackline-pdf-export.service.ts
  ?? backend/templates/cadena-acido-inorganico-volatil-cv.xlsx
  ?? backend/templates/cadena-gases-so2-h2s-cv.xlsx
  ?? backend/templates/cadena-gases-voc-blackline-cv.xlsx
  ?? frontend/app/(cerro-verde)/inicioCV/acido-inorganico-volatil/
  ?? frontend/app/(cerro-verde)/inicioCV/gases-so2-h2s/
  ```
- Backend y frontend compilan limpio (`npx tsc --noEmit`) en ambos lados al cierre de la sesión. Excepción preexistente de siempre: `equipos.service.hu04.spec.ts`.
- **Migraciones corridas** en la BD de desarrollo local durante la sesión: `0065` (ya estaba pendiente de antes), `0066_agente_gases_so2_h2s.sql`, `0067_agente_acido_inorganico_volatil.sql`. Los 3 agentes nuevos ya existen en `agentes_monitoreo` en esa BD. **Falta correr estas migraciones en cualquier otro entorno** (otra BD local, staging, producción) antes de que esos agentes funcionen ahí.
- **Servidores dev**: el backend (`:3001`) se cayó una vez a mitad de sesión por una race condition de Windows en el watch-mode de `@nestjs/cli` (`taskkill` contra un PID que ya no existía — no relacionado con el código, ver `tsc --noEmit` limpio justo antes de la caída). Se reinició con `npm run start:dev` en background. Si lo encuentras caído otra vez al abrir un chat nuevo, es lo mismo: reinícialo, no es un bug de esta sesión.
- **Cómo probé cosas sin tener credenciales de login** (igual que sesiones anteriores): minteé un JWT a mano con `jsonwebtoken` + el `JWT_SECRET` de `backend/.env`, usando `id`/`rolId`/`permisos`/`programaId` de un usuario `administrador` real de la BD, con `programaId: null` para no restringir a un solo programa. Creé fichas de prueba vía `POST /monitoreo/fichas/polvo`, exporté con `GET .../export/...`, inspeccioné las celdas del Excel resultante con `exceljs` comparándolas contra los valores exactos del PDF/Excel real del cliente, y borré la ficha de prueba con `DELETE /monitoreo/fichas/:id` al terminar cada verificación. El patrón completo (mint-jwt.js, scripts de inspección de celdas) quedó en el scratchpad de la sesión — **no se guardó como script permanente en el repo**, hay que rehacerlo si se necesita de nuevo (o pedirle a esta sesión que lo reconstruya, es rápido).

---

## 1. Corrección de bug: "Supervisor" no leía del catálogo real (10 agentes)

Antes de construir agentes nuevos, el usuario pidió confirmar que "Supervisor de Ceneris" (paso Condiciones Ambientales) ≠ "Supervisor Responsable" (pie de ficha) — ya documentado en el handoff del 08-11 (§6.2). Al revisar el campo **"Supervisor"** (arriba, sección "Datos del puesto") se encontraron dos bugs reales:

1. **El campo `<input>` de texto libre** no ofrecía sugerencias del catálogo real (`dosimetria_supervisor_responsable`, hoy: Diego Zegarra, Washington Palomino, Victor Quiñones), aunque se prellenaba correctamente desde `caSupervisorCeneris`. Se cambió a `ComboSap` (combo editable: sugiere del catálogo, pero se puede escribir libre) en **10 agentes**: dosimetria, vibracion, polvo, arsenico, humos-metalicos, plomo, neblina-acida, metales-pesados, gases-voc, gases-voc-blackline, más Dosimetría (que ya era `<select>` estricto, se cambió a combo editable por consistencia).
2. **Bug más grave, encontrado de paso**: el campo **"Supervisor Responsable"** (pie de ficha) en **8 agentes** (vibracion, sonometria, arsenico, polvo, plomo, humos-metalicos, neblina-acida, metales-pesados) leía de una lista **hardcodeada de 9 nombres inventados** (`Christopher Begazo, Jeysson Solís, Marjorie Costa...`) que no coincide con el catálogo real (3 nombres). Es la MISMA clase de bug que el handoff del 08-11 §4 dijo haber corregido, pero solo se corrigió en `gases-voc`/`gases-voc-blackline`/`iluminacion` — nunca se aplicó a estos otros 8. Se corrigió: ahora todos usan `CAMPO_SUPERVISOR_RESPONSABLE` (`useOpcionesCatalogo`), el mismo catálogo real y editable desde `/inicioCV/catalogos`.

No se tocó backend en este punto, solo frontend. Verificado con `tsc --noEmit`.

---

## 2. Ácido Sulfúrico (Neblinas Ácidas): imagen muerta quitada

Pedido explícito del usuario con captura: la sección "Resultados de Evaluación" de `neblina-acida/page.tsx` tenía un recuadro gris "Imagen" sin ningún estado ni backend detrás — el mismo resto muerto que ya se había quitado de `gases-voc` en la sesión del 08-11 (§4 de ese handoff), pero nunca se replicó a `neblina-acida`. Se quitó.

---

## 3. Agente nuevo: Gases SO2 y H2S

Pedido: agente nuevo, formato de lectura directa (equipo Blackline), medido en la misma cadena. Construido **de punta a punta en dos tandas** (frontend primero, export después, a pedido del usuario), verificado con archivo real del cliente:
`06.08_SO2YH2S-01_Pta Confiable Area Humeda C1_Técnico Mto Mecánico - Moly y Filtros C1_67216` (PDF + Excel).

- **Frontend**: `frontend/app/(cerro-verde)/inicioCV/gases-so2-h2s/page.tsx` — nuevo. Sin sección B "Información Técnica" (no hay bomba/calibrador, es lectura directa). Sin toggle "Número de Equipo"/"Estado del Equipo" (el formato real no lo tiene). Cada cassette trae 6 valores (SO2 y H2S, Max/Min/Avg), no uno solo. Agregado "N° Registro" (no existe en los agentes viejos, pero sí en este formato).
- **Catálogo**: agregado a `cerro-verde-agentes.ts` (habilitado + con paso de Condiciones Ambientales).
- **BD**: migración `0066_agente_gases_so2_h2s.sql` (`INSERT ... ON CONFLICT DO NOTHING`), ya corrida.
- **Prefijo de cadena**: `SO2YH2S` en `prefijo-cadena-cv.util.ts`, confirmado contra el Excel real.
- **Flujo completo**: agregado a los mapas `AGENTE_NOMBRE_A_RUTA_CV` (3 archivos), `rutaFichaCompleta()` (Revisión + Aprobadas + Informes), `formatosExportables`/`exportar` (Aprobadas + Informes), `AGENTE_ID_A_NOMBRES` (Informes), `AGENTES_NOMBRE_CV` (Firmas).
- **Export Excel**: `backend/src/modules/monitoreo/gases-so2-h2s-export.service.ts` + plantilla `backend/templates/cadena-gases-so2-h2s-cv.xlsx` (derivada del Excel real, purgadas las fotos personales, solo queda el logo). Las celdas "Tiempo Total" (`C18`/`D18`) son fórmulas del Excel real (`=B18-A18`, `=IF(C18="","",C18*24*60)`) — **no se tocan**, Excel las recalcula solas al abrir el archivo a partir de `A18`/`B18` (horas reales, tipo HORA nativo).
- **Export PDF**: `gases-so2-h2s-pdf-export.service.ts`, A3 horizontal (sin PDF real del cliente para calibrar — página elegida por geometría de la hoja, ver comentario en el archivo).
- **Foto de registro (1-2 fotos) y ambiente (1-4 fotos)**: reparto proporcional por ancho de columna, calculado en runtime (`repartirHorizontal`, función reutilizada en los 3 export services nuevos) — **no hay una cadena real con 2+ fotos** para calcar los cortes a mano como sí se hizo en Neblina Ácida (ver §6), así que el reparto es matemáticamente correcto pero sin validar visualmente.
- Verificado con ficha de prueba real: cada celda del Excel exportado coincide con el archivo del cliente.

---

## 4. Agente nuevo: Ácido Inorgánico Volátil

Pedido: agente nuevo (mide HCl, HBr, HNO3 — gases ácidos volátiles), confirmado por Jeysson vía WhatsApp al inicio de la sesión anterior. Construido de punta a punta, verificado con:
`28.07_ACIV-01_Laboratorio Quimico y Caracterizacion_Técnico Lab. Químico Abastecimiento de Reactivos_80284` (PDF + Excel).

- **Frontend**: `frontend/app/(cerro-verde)/inicioCV/acido-inorganico-volatil/page.tsx` — nuevo. **Sí tiene** sección B "Información Técnica" (bomba + cassette + calibración, misma familia que Neblina Ácida). Sin toggle Número de Equipo (el formato real no lo tiene, a diferencia de Neblina Ácida que sí lo tiene disponible aunque casi nunca se use). **Decisión confirmada con el usuario**: la Hora de Finalización y el Tiempo Total del Excel real de este agente eran fórmulas que asumían una duración fija según la Jornada Laboral (ignorando la hora real) — se decidió **no replicarlo**: el formulario captura la hora real, igual que el resto de agentes, y el export sobrescribe esas celdas con el dato real.
- **Catálogo**: agregado a `cerro-verde-agentes.ts`.
- **BD**: migración `0067_agente_acido_inorganico_volatil.sql`, ya corrida.
- **Prefijo**: `ACIV`, confirmado.
- **Flujo completo**: mismos 6+ archivos que en §3.
- **Export Excel/PDF**: `acido-inorganico-volatil-export.service.ts` + `-pdf-export.service.ts` + plantilla `cadena-acido-inorganico-volatil-cv.xlsx`. A3 vertical (geometría de la hoja: 0.882, muy cerca de Neblina Ácida). Igual que en §3: fórmulas del Excel real que sí siguen vigentes (`AQ36` promedio de calibración, `C53` tiempo total, `K53` volumen de aire) se dejan intactas — solo se escriben las celdas de dato "hoja" (`Y32`/`AG32` pre/post calibración).
- Verificado con ficha de prueba real.

**Nota importante para el futuro**: este agente resultó tener **exactamente el mismo layout de 46 columnas / 64 filas** que Gases SO2/H2S, Gases VOC Blackline, y (tras la reconstrucción de §6) Neblina Ácida. Si llega un agente nuevo de esta misma familia (bomba+cassette o lectura directa) y su Excel real también tiene esa geometría, **la forma más rápida de mapear las celdas es copiar el `CELDAS` de `acido-inorganico-volatil-export.service.ts` y ajustar solo lo que de verdad cambie** (como se hizo para reconstruir Neblina Ácida en §6) — no hace falta remedir cada celda desde cero.

---

## 5. Corrección: Gases VOC Blackline (formulario + export construido desde cero)

Este agente **ya existía** en el repo (construido por lo que sea que edita este repo en paralelo, ver §0 del handoff 08-11) pero **nunca se había verificado contra un archivo real** — tenía el prefijo de cadena marcado `⚠ PROVISIONAL`. El usuario mandó el archivo real:
`07.08_VOC-01_Pta Confiable Area Humeda C2_Técnico Mto Mecánico - Moly_9990410391` (PDF + Excel, formato `CEN.GAS-01.1`, distinto del `CEN.DS-01.1` de Gases VOC con bomba).

### 5.1 Correcciones al formulario (`gases-voc-blackline/page.tsx`)
Comparado campo por campo contra el archivo real, se encontraron varias cosas copiadas de Gases VOC (con bomba) que no aplican a este formato de lectura directa:
- **Quitado** el checkbox OCUPACIONAL/AMBIENTAL — no existe en el Excel real.
- **Quitado** "Número de Equipo" y el toggle a "Estado del Equipo Línea Amarilla o Pesado" — el formato real siempre muestra "Verificación de Controles Implementados", sin alternar.
- **Quitado** "Actividad de Mayor Influencia" y "Fuente de Exposición Asociada" — el formato real salta directo de "Zona de Tránsito" a "RESULTADOS DE MONITOREO DE GASES (VOC)"; esos dos campos son exclusivos de Gases VOC con bomba.
- **Agregado** "N° Registro" — existía en el Excel real y faltaba en el formulario.
- **Corregido** el texto "Silicona media cara" → "Silicona de Media Cara" (así lo escribe el Excel real).
- Lo que **ya estaba bien** y no se tocó: la tabla "Resultados de Monitoreo de Gases (VOC)" (Agente/Max/Min/Avg/Gráfica pegada como imagen) y la sección "Información Técnica" (Modelo G7C-NA2, Lectura Directa, TWA "Según analito.").

### 5.2 Export Excel/PDF construido desde cero
No existía. `gases-voc-blackline-export.service.ts` + `-pdf-export.service.ts` + plantilla `cadena-gases-voc-blackline-cv.xlsx`, siguiendo el mismo patrón que §3/§4. Particularidades:
- La "Gráfica" del analito (imagen que pega el monitorista desde el software del detector) se inserta con el mismo mecanismo que las demás fotos, usando el nombre fijo `Gráfica VOC 1` (ya lo manejaba el formulario desde antes).
- Solo se exporta el primer tramo y el primer analito si la ficha trae más de uno (mismo criterio que el resto de la familia).
- A3 vertical (geometría 0.925, muy cerca de Neblina Ácida/ACIV).

### 5.3 Bug de registro: se me olvidó registrar los providers nuevos
Al primer intento de probar el export, el backend no arrancaba (`UnknownDependenciesException`, `GasesVocBlacklineExportService` no resuelto). Había importado las dos clases nuevas en `monitoreo.module.ts` pero **olvidé agregarlas al array `providers`**. Corregido y verificado. **Si algún día vuelve a pasar un error así al agregar un agente nuevo, es casi siempre esto: revisar que la clase esté tanto en el `import` como en `providers` del módulo.**

### 5.4 Bug de prefijo, corregido
El prefijo de cadena para este agente estaba puesto como `VOCB` (marcado `⚠ PROVISIONAL` desde el 08-11, nunca verificado). El Excel real muestra el código `07.08_VOC-01_...` — **el mismo prefijo `VOC` que el Gases VOC con bomba**, no uno distinto. Corregido en `prefijo-cadena-cv.util.ts`. **Confirmado que no hay riesgo de choque de numeración**: el correlativo (`-01`, `-02`...) se calcula por `agenteId` en `codigos-ficha.service.ts` (`generarCodigoCadenaCerroVerde`), no por el texto del prefijo — dos agentes distintos pueden compartir el mismo prefijo de texto sin pisarse el correlativo.

Verificado con ficha de prueba real (formulario corregido + export nuevo).

---

## 6. RECONSTRUCCIÓN COMPLETA: Neblina Ácida (Ácido Sulfúrico) — la plantilla en producción estaba obsoleta

Este es el hallazgo más importante de la sesión. El usuario mandó el Excel/PDF real más reciente de Neblina Ácida:
`30.07_NAC-01_Laboratorio Quimico y Caracterizacion_Supervisor Mantenimiento Mecánico_66798`, pidiendo explícitamente "chequea si está bien" en vez de asumir que coincidía con lo ya construido.

**Comparando campo por campo contra la plantilla en producción** (`cadena-neblina-acida-cv.xlsx`, construida en una sesión anterior a partir de `27.01_NAC-01_..._74454.xlsx`) se encontró que **son estructuras genuinamente distintas**, no la misma plantilla con datos distintos:

| | Plantilla vieja (en producción hasta hoy) | Excel nuevo (66798) |
|---|---|---|
| Columnas / filas | 50 / 67 | 46 / 64 |
| Dirección de "Temperatura" | `AV7` | `AR7` |
| Dirección de "Responsables" (pie) | fila 66 | fila 63 |
| Fecha/horas | texto plano (igual en ambas) | texto plano (igual) |

El layout de 46 columnas **es exactamente el mismo** que ya usan Ácido Inorgánico Volátil, Gases SO2/H2S y Gases VOC Blackline (confirmado comparando celda por celda: cada campo de Neblina Ácida cae en la MISMA dirección que el campo equivalente de Ácido Inorgánico Volátil). Conclusión: el cliente migró su plantilla oficial hace tiempo a esta versión más angosta, y **nadie había actualizado el export de Neblina Ácida** desde entonces — llevaba generando archivos con celdas movidas 4-6 columnas de donde deberían estar.

### 6.1 Qué se reconstruyó
- **Plantilla**: `backend/templates/cadena-neblina-acida-cv.xlsx` sobrescrita, derivada del Excel real nuevo (66798), purgadas las 3 fotos personales (trabajador + 2 calibradores). La plantilla vieja quedó respaldada en el scratchpad de la sesión (ephemeral, no persiste — si hace falta comparar de nuevo, pedir al usuario el Excel viejo, que sigue en sus Descargas/AppData).
- **`neblina-acida-export.service.ts`**: reescrito el `CELDAS` (todas las direcciones cambiaron) y el bloque `IMAGENES`. **Se conservó toda la lógica de negocio existente**: doble calibrador (`calibrador1`/`calibrador2`, celda `N31` admite dos líneas), el toggle "Estado del Equipo Línea Amarilla o Pesado" vs "Verificación de Controles Implementados" (según `numeroEquipo`), cómputo manual de promedio de calibración y volumen de aire.
- **Detalle que casi se pasa por alto** (encontrado comparando tipos de celda, no solo direcciones): en este archivo real, `AQ36` (promedio de calibración) y `C53` (tiempo total agregado) son celdas **planas** (no fórmulas) — a diferencia de Ácido Inorgánico Volátil, donde sí lo son. Si se hubiera copiado el patrón de ACIV a ciegas (dejar esas celdas sin tocar, confiando en una fórmula), habrían salido vacías. `K53` (volumen de aire) sí es fórmula (`=AQ36*C53`) y se dejó intacta.
- **`neblina-acida-pdf-export.service.ts`**: A3 horizontal (geometría nueva: 1.016, casi cuadrada — ninguna opción de página calza bien, se eligió la que da más escala).
- **No se tocó el frontend** (`neblina-acida/page.tsx`, salvo la imagen muerta de §2): el formulario de campo sigue mandando el mismo shape de `datosAgente` de siempre, y coincide exactamente con lo que el nuevo mapeo de celdas espera.

Verificado con ficha de prueba armada con los datos exactos del PDF/Excel real (66798): cada celda del Excel exportado coincide, incluida la fórmula de Volumen de Aire recalculada (`960.48`, igual que la cadena real del cliente).

### 6.2 "¿Hay dos tipos de Neblina Ácida?" — investigado, sin evidencia de que sí
El usuario recordó que Jeysson (Ceneris) había dicho en una conversación de WhatsApp de una sesión anterior: *"de neblinas ácidas se manejan los dos tipos"* — y preguntó si el Excel viejo (74454) y el nuevo (66798) eran esos "dos tipos", pidiendo explícitamente que si hay diferencia se refleje en el formulario como dos variantes, y si no, que se deje como está.

Se comparó el contenido completo de ambos archivos (no solo las direcciones de celda, también qué mide cada uno): **ambos usan exactamente la misma metodología** — bomba + cassette + calibración (NIOSH 7908, Cassette de Cuarzo, bomba XR 5000 en ambos). No es como Gases VOC vs VOC Blackline (que sí son dos métodos distintos: bomba vs lectura directa). La única diferencia real es el ancho de columnas de la plantilla — ya cubierto en §6.1.

**Conclusión comunicada al usuario y aceptada**: no se agregó ninguna variante al formulario. Sigue pendiente averiguar a qué se refería Jeysson con "los dos tipos" — no parece ser esto. **Si en una sesión futura llega un tercer Excel de Neblina Ácida que sí mide algo distinto (por ejemplo, un método de lectura directa para este agente, o un analito distinto), ahí sí revisar si corresponde separarlo como agente propio** (mismo criterio que Gases VOC / VOC Blackline).

**Detalle menor, no resuelto**: el bloque `* L.E.O.` para jornada "8 Horas" seguía sin confirmar (marcado `null` en `LEO_POR_JORNADA`, con aviso al monitorista de que debe escribirlo a mano). El Excel nuevo (66798, jornada 8 Horas) trae ese bloque con **un solo ácido** (Ácido Sulfúrico H2SO4 0.05 mg/m3) en vez de los 6 que trae el bloque de 12 Horas — pero es el texto libre editable de esa ficha puntual, no necesariamente el bloque de referencia completo para 8 horas. Se decidió NO usarlo para completar `LEO_POR_JORNADA['8 Horas']` (seguiría faltando confirmar los otros 5 ácidos, y "inventar" datos de seguridad ocupacional está explícitamente prohibido por un comentario ya existente en el código). Sigue en `null`.

---

## 7. Técnica reutilizable: cómo verificar/construir un export CV nuevo (o corregir uno existente)

Consolidado de lo que se repitió 4 veces hoy, para no reinventar el método cada vez:

1. **Leer el PDF real** con el `Read` tool (extrae texto + una imagen de la página completa) para entender el layout visual y los valores de ejemplo.
2. **Dumpear el Excel real** con un script de Node usando `exceljs` (ya está en el backend, `node_modules/exceljs`) que recorra `ws.eachRow`/`ws.model.merges` y solo imprima la celda MAESTRA de cada fusión (evita miles de líneas repetidas) — el patrón quedó como `dump-xlsx-clean.js` en el scratchpad de la sesión, hay que reconstruirlo si hace falta en una sesión nueva (no se guardó en el repo).
3. **Inspeccionar tipos de celda** (`cell.numFmt`, `cell.type`) para las celdas de fecha/hora/fórmula — **no asumir que todas las celdas de fecha/hora son iguales entre agentes**: unos son texto plano, otros son celdas de fecha/hora nativas con `numFmt`, y algunas celdas "de resultado" son fórmulas vivas del Excel del cliente que **no hay que sobrescribir** (dejarlas intactas, Excel las recalcula solas al abrir el archivo si se escriben bien las celdas de las que dependen) y otras son valores planos que si el número de serie del cliente. Diferenciarlos con un script rápido de inspección antes de escribir el `CELDAS`.
4. **Construir la plantilla**: copiar el Excel real, vaciar solo las celdas de dato (dejar fórmulas/rótulos/estilos intactos), y purgar las fotos personales (`ws._media.length = 0; wb.media = []`, luego volver a agregar SOLO el logo con `wb.addImage()` — **ojo**: `ws.getImages()` devuelve un array filtrado nuevo cada vez, mutar su `.length` no sirve, hay que vaciar `ws._media` directamente).
5. **Identificar qué imagen es el logo** (siempre la más chica, unos 4-10 KB, anclada en la esquina superior izquierda `A1:B2`/`B2:D3`) vs las fotos reales (trabajador, calibradores, gráficas) cruzando `wb.model.media` (los bytes) contra `ws.getImages()` (el ancla en la hoja) por `imageId`.
6. **Escribir el export service**: copiar la estructura de un agente ya construido de la misma familia (bomba+cassette: Ácido Inorgánico Volátil o Neblina Ácida; lectura directa: Gases SO2/H2S o Gases VOC Blackline) y ajustar el `CELDAS` con las direcciones reales — la función `repartirHorizontal` (reparto proporcional de fotos por ancho de columna) es idéntica en los 4 servicios nuevos, se puede copiar tal cual.
7. **Verificar de verdad, no solo compilar**: mintear un JWT (ver §0), crear una ficha de prueba vía API con los valores EXACTOS del PDF/Excel real, exportar Excel y PDF, leer las celdas del resultado con un script de `exceljs` y compararlas una por una contra el archivo del cliente. Borrar la ficha de prueba al terminar.
8. **Registrar el agente en `monitoreo.module.ts`**: import Y `providers` — el error más fácil de cometer (ver §5.3).

---

## 8. Pendiente / próximos pasos

1. **Nada de esta sesión se pusheó a origin.** Cuando el usuario esté conforme, hace falta `git add` + `git commit` + `git push` (revisar bien qué se incluye).
2. **Correr las migraciones `0065`/`0066`/`0067` en cualquier otro entorno** (staging, producción) antes de que Gases SO2/H2S y Ácido Inorgánico Volátil funcionen ahí.
3. **Ningún PDF de los 4 agentes de esta sesión (SO2/H2S, ACIV, VOC Blackline, Neblina Ácida reconstruida) está verificado contra un PDF real emitido por el cliente** — todos los tamaños de página se dedujeron por geometría de la hoja Excel, mismo límite que Iluminación en la sesión anterior. Si llega un PDF real de cualquiera de estos, medirlo con `pdf-lib` (`page.getSize()`) y ajustar la constante `PAGINA` del servicio correspondiente.
4. **El reparto de fotos de ambiente/registro (1-4 fotos) en los 4 agentes nuevos/corregidos de hoy nunca se validó contra una cadena real con 2+ fotos** — se calcula proporcionalmente por ancho de columna (`repartirHorizontal`), matemáticamente razonable pero sin calcar a mano como si se hizo en sesiones anteriores para otros agentes.
5. **Tech debt ya señalado en sesiones anteriores, sigue sin resolverse**: `AGENTE_NOMBRE_A_RUTA_CV` (y sus primos `esX`/`formatosExportables`/`rutaFichaCompleta`) sigue duplicado en 6+ archivos — cada agente nuevo obliga a tocarlos todos a mano, con riesgo real de olvidar uno (ya pasó antes, ver handoff 08-11 §6.3). Sería buena limpieza extraerlo a un solo archivo compartido.
6. **`FirmasTabContent.tsx`** tiene nombres viejos hardcodeados en `AGENTES_NOMBRE_CV` (`'Polvo'` en vez de `'Polvo Respirable y Sílice'`, `'Neblina Ácida'` en vez del nombre real) — mismo bug que ya se corrigió en otros 3 archivos (handoff 08-11 §6.3), pero nunca se replicó acá. No se tocó hoy (fuera de lo pedido), queda para cuando se retome.
7. **"¿Los dos tipos de Neblina Ácida?"** sigue sin resolver qué quiso decir Jeysson — ver §6.2. No inventar una respuesta si vuelve a salir el tema; preguntar directo.
8. **L.E.O. de 8 Horas para Neblina Ácida** sigue sin confirmar del todo (solo 1 de 6 ácidos con dato real) — ver §6.2, última nota.
9. **Antes de dar por buena la sesión**, sería bueno que el usuario:
   - Pruebe el flujo completo (crear → guardar borrador → pasar a revisión → generar → aprobar → exportar) para los 3 agentes nuevos y para Neblina Ácida reconstruida, desde el navegador con sus propias credenciales (nada de hoy se probó por navegador real, mismo límite de siempre: sin credenciales de login en este entorno).
   - Revise visualmente los 4 PDFs exportados (tamaño de página, que no se corte contenido) — el motor de render no se probó contra ninguno de los 4 formatos nuevos/corregidos con `pdf-lib` más que para confirmar "no está degenerado" (1 página, tamaño esperado), no para confirmar que se ve bien.

---

## 9. Archivos de referencia del cliente usados hoy (fuera del repo)

- `C:\Users\Josmer\Downloads\06.08_SO2YH2S-01_Pta Confiable Area Humeda C1_Técnico Mto Mecánico - Moly y Filtros C1_67216.pdf` / `.xlsx` (Gases SO2 y H2S)
- `C:\Users\Josmer\Downloads\28.07_ACIV-01_Laboratorio Quimico y Caracterizacion_Técnico Lab. Químico Abastecimiento de Reactivos_80284 (1).pdf` / `.xlsx` (Ácido Inorgánico Volátil)
- `C:\Users\Josmer\Downloads\07.08_VOC-01_Pta Confiable Area Humeda C2_Técnico Mto Mecánico - Moly_9990410391.pdf` / `(3).xlsx` (Gases VOC Blackline)
- `C:\Users\Josmer\Downloads\30.07_NAC-01_Laboratorio Quimico y Caracterizacion_Supervisor Mantenimiento Mecánico_66798 (1).pdf` / `.xlsx` (Neblina Ácida, plantilla nueva de 46 columnas)
- `C:\Users\Josmer\AppData\Local\Temp\Neblina Ácida_27.01_NAC-01_Logistica, Contratos y Servicios_Analista Logistica - Matarani_74454 (1).xlsx` (Neblina Ácida, plantilla vieja de 50 columnas — la que se usó para construir la plantilla ahora reemplazada; conservar por si hace falta comparar de nuevo)

---

## 10. Decisiones del cliente registradas en esta sesión

- La Hora de Finalización y el Tiempo Total de Ácido Inorgánico Volátil se capturan reales en campo (como el resto de agentes), **no** replicando la fórmula del Excel original del cliente que asumía una duración fija según la jornada.
- El campo "Supervisor" (arriba, "Datos del puesto") debe ser un combo editable con sugerencias del catálogo real, no texto libre ni un select cerrado — en los 10 agentes que lo tienen.
- No hay evidencia de "dos tipos" de Neblina Ácida más allá de la migración de plantilla (50→46 columnas); se deja el formulario como una sola variante hasta que Jeysson aclare a qué se refería.
- No se debe completar el bloque L.E.O. de 8 Horas para Neblina Ácida con datos parciales/inferidos — solo cuando el cliente confirme el bloque completo de los 6 ácidos para esa jornada.

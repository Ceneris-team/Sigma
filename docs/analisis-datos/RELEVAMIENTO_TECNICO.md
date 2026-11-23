# Relevamiento técnico — Módulo "Análisis de datos" (detectores de gases)

> Discovery de **solo lectura**. No se modificó código, migraciones ni datos.
> Base analizada: rama `feat/analisis-datos-blackline-5-archivos` @ `eac22e1` (23-09-2026), que es la rama con los cambios más recientes del módulo: 2 commits por delante de `develop` (`28031ac`) y **todavía no integrada en `main`**.
> Fecha del relevamiento: 23-09-2026.
> Convención de evidencia: `ruta:línea`. Rutas relativas a la raíz del repo. `BE` = `backend/src/modules/monitoreo/`, `FE` = `frontend/app/(cerro-verde)/inicioCV/analisis-datos/`.

---

## Resumen ejecutivo

1. El prototipo **no vive solo en el navegador**: tiene backend NestJS propio (4 servicios, 1 controlador, 4 DTO), 9 tablas `gas_*` en PostgreSQL (migraciones 0074–0082) y frontend Next.js de 20 archivos bajo `/inicioCV/analisis-datos`.
2. Importa los exports de **Blackline** (formato largo, formato ancho DeviceLog/Device Report, tabla dinámica PROMEDIO y export de TWA) y el **CSV de Crowcon**. **Hanwei no está soportado** (NO ENCONTRADO).
3. Los cálculos (malla de 5 min, hora a hora, pico/mínimo, STEL, TWA, media móvil de 15 min, acumulado, ráfagas) se hacen **en SQL**. El navegador solo dibuja (ECharts).
4. Los límites del equipo (Low/High/STEL/TWA/Over Limit) se guardan aparte y **nunca se aplican solos**. Los límites vigentes se siembran con SSOst0026 §6.1.5.A y se pueden editar **por programa**, no por equipo.
5. Ya existen el registro de jornada (SSOst0026), las justificaciones por hora, un reporte técnico en PDF y un asistente de IA (Claude, con caché en BD y motor de reglas de respaldo).
6. **Riesgo multi-tenant crítico**: el backend fija el programa con `codigoProgramaEfectivo('CV')`. Un usuario de San Martín, o de un demo con plantilla SM, que tenga `campo:fichas_revisar` leería y escribiría los datos reales de Cerro Verde.
7. En el menú el módulo solo se ve en entornos demo (`soloDemo`). Aun así, la ruta y la API responden en el CV real si se entra por la URL.
8. Hay inconsistencias funcionales: dos definiciones distintas de STEL/TWA (KPI vs. gráfico), el asistente ignora la jornada de 12 h y la IA podría no contar las alarmas de Blackline (filtra por `/alarm/`).
9. Calidad: 12 tests unitarios del parser (pasan). No hay tests de cálculo, API ni frontend. Lint del backend: 292 errores (283 son de formato Prettier). Lint del frontend: sin errores.
10. De F01–F19: **12 implementadas (4 con salvedades), 4 parciales y 3 pendientes** (módulo independiente, vista de muchos equipos y "¿qué pasaría si?"). Para independizar el módulo hacen falta: rutas y menú propios, permisos nuevos, resolver el tenant por programa activo y un catálogo de equipos.

---

## 1. Ubicación y estructura

### 1.1 Backend (`backend/src/modules/monitoreo/`)

| Archivo | Propósito |
|---|---|
| `analisis-datos.controller.ts` | 10 endpoints REST bajo `/monitoreo/analisis-datos` (`BE/analisis-datos.controller.ts:40-174`). |
| `analisis-datos.service.ts` | Parseo de Excel/CSV, importación, umbrales, justificaciones, registro de jornada, cálculo de la serie (2 106 líneas). |
| `analisis-datos-asistente.service.ts` | Asistente de decisiones: arma los "hechos", aplica el motor de reglas, llama a Anthropic y cachea en BD. |
| `analisis-datos-reporte.service.ts` | PDF "Reporte técnico ejecutivo" con pdfkit (portada, bloque por equipo, minuto a minuto de cada alarma). |
| `analisis-datos.parser.spec.ts` | 12 tests del parseo de exports de Blackline. |
| `dto/consultar-asistente-gas.dto.ts` | DTO de `POST asistente`. |
| `dto/guardar-umbral-gas.dto.ts` | DTO de `PUT umbrales/:gas`. |
| `dto/guardar-justificacion-gas.dto.ts` | DTO de `PUT justificaciones`. |
| `dto/guardar-registro-seguridad-gas.dto.ts` | DTO de `PUT seguridad` (registro de jornada). |
| `monitoreo.module.ts` | Registra el controlador y los 3 servicios **dentro del módulo `Monitoreo` compartido** (`BE/monitoreo.module.ts:3,36-38,71,97-99`). |
| `backend/src/db/schema/monitoreo.ts:426-612` | Esquema Drizzle de las 7 tablas `gas_*` (en el mismo archivo de esquema de Monitoreo). |
| `backend/drizzle/0074…0082_gas_*.sql` | 9 migraciones del módulo (ver §5). |
| `backend/scripts/run-migrations.ts:94-102` | Registro manual de las migraciones 0074–0082. |

> `equipo-data.parser.ts` **no** pertenece a este módulo: es el parser de dosimetría (SIGMA 703+) de las fichas.

### 1.2 Frontend

| Archivo (`FE/` salvo que se indique) | Propósito |
|---|---|
| `page.tsx` | Página principal: estado, carga de resumen/serie, importación, zoom y composición de secciones (720 líneas). |
| `EstadoVacio.tsx` | Pantalla inicial sin importaciones: zona para soltar archivos y "Formatos aceptados". |
| `ListaImportaciones.tsx` | Lista plegable de archivos importados, con subir y limpiar. |
| `Glosario.tsx` | Términos de KPI y de la tabla (ⓘ `Ayuda`) y glosario de orígenes "¿Qué trae cada archivo del export?". |
| `BarraFiltros.tsx` | Selector de equipo, gas, desde/hasta y escala del eje. |
| `BannerPeligro.tsx` | Banner de horas fuera de límite. |
| `KpiGrid.tsx` | KPIs (Pico, Mínimo, STEL, TWA, Cobertura, Horas marcadas, Límites) y editor de umbrales. |
| `grafico.ts` | Arma la opción de ECharts del gráfico principal (vistas intervalo/hora, escalas, límites, huecos). |
| `marcadores.ts` | Etiquetas de Pico/Mínimo/PELIGRO del gráfico principal. |
| `ClaveGrafico.tsx` | Texto fijo de la vista y "¿Cómo leer este gráfico?". |
| `ComparacionOrigenes.tsx` + `comparar-origenes.ts` | Modo "Comparar orígenes": una curva por archivo y tabla de lo que aporta cada uno. |
| `GraficoExposicion.tsx` + `grafico-exposicion.ts` | "Exposición de la jornada": 3 trazos (lectura, media 15 min, acumulado), eventos, calibraciones y ráfagas. |
| `TablaHoras.tsx` | "Detalle hora a hora" con estado y justificación editable. |
| `SeguridadJornadas.tsx` | "Registro de la jornada" (SSOst0026). |
| `AsistenteIA.tsx` | Panel del asistente (Analizar con IA / Volver a analizar). |
| `ModalAlertaImportacion.tsx` | Ventana emergente al importar lecturas fuera de límite. |
| `formato.ts` | Formato de números y fechas, etiquetas de gases y metadatos de origen (Blackline/Crowcon). |
| `ui.tsx` | Primitivas visuales propias (Tarjeta, Kpi, Aviso, Chip, Colapsable, clases de botón). |
| `frontend/modules/monitoreo/analisis-datos.api.ts` | Cliente HTTP y tipos que replican los del backend (448 líneas). |

### 1.3 Dependencias con Cerro Verde

| Dependencia | Evidencia |
|---|---|
| Ruta bajo el grupo `(cerro-verde)` y el prefijo `/inicioCV` | `frontend/app/(cerro-verde)/inicioCV/analisis-datos/page.tsx` |
| Layout CV (`AuthGuard` + `CerroVerdeWrapper` + tema Lumina) | `frontend/app/(cerro-verde)/layout.tsx:1-22` |
| Shell CV (sidebar, topbar con el título "Análisis de datos" y la pastilla "Proyecto Cerro Verde") | `frontend/app/(cerro-verde)/inicioCV/layout.tsx:10-18,41,60-70` |
| Entrada de menú solo en demo (`soloDemo: true`) | `frontend/components/cerro-verde/CerroVerdeSidebar.tsx:86-92,108-111` |
| Tarjeta en el inicio CV, solo en demo | `frontend/app/(cerro-verde)/inicioCV/page.tsx:33-39,48` |
| Componentes compartidos de CV | `CvPanelHero`, `CvError`, `CvVacio`, `CvEsqueleto` (`frontend/components/cerro-verde/CvPanelUi.tsx`), `EChart` (`frontend/components/cerro-verde/EChart.tsx`), importados en `FE/page.tsx:26-32` |
| Tema | `useTheme` (`frontend/modules/theme/ThemeContext.tsx`), `FE/page.tsx:25,86` |
| Contexto de programa fijo en "CV" (backend) | `BE/analisis-datos.service.ts:878-883` (`codigoProgramaEfectivo('CV')`) |
| Guard/permiso del módulo Campo (fichas) | `BE/analisis-datos.controller.ts:40-41` (`campo:fichas_revisar`) |
| Semilla de umbrales solo para programas CV | `backend/drizzle/0079_gas_umbrales_setpoints.sql:64-68` |
| Textos con "Cerro Verde" y SSOst0026 en el prompt de la IA | `BE/analisis-datos-asistente.service.ts:649` |
| Guard de página por rol | NO ENCONTRADO: la página no comprueba el rol; solo protege el `AuthGuard` del layout. |

---

## 2. Flujo de datos

1. **Subida**: `<input type="file" accept=".xlsx,.csv">` (`FE/page.tsx:464-473`) → `importarExcel()` hace `POST /monitoreo/analisis-datos/importar` con multipart en el campo `archivo` (`frontend/modules/monitoreo/analisis-datos.api.ts:273-281`).
2. **Validación de entrada**: tamaño máximo de 25 MB (`BE/analisis-datos.controller.ts:33,149`) y extensión `.xlsx|.csv` (`:152-154`).
3. **Parseo en el servidor** (`BE/analisis-datos.service.ts:945-958`). El tipo se detecta **por extensión**: `.csv` → Crowcon (`parsearCsvCrowcon`); cualquier otra → Excel (`parsearExcel`).
4. **Detección del formato Excel** (primera hoja; busca el encabezado en las primeras 20 filas):
   - **Largo** (STEL.xlsx, PROMEDIO.xlsx): requiere `Sensor Type` y una columna de lectura de `NOMBRES_LECTURA` (`:456`, `:1162-1171`). Columnas reconocidas: `:1190-1208`. `Device ID` o, si falta, `User` como equipo (tabla dinámica, `:1198-1199`). `Peak Reading` se toma como evento (`:1229-1231`).
   - **Solo TWA** (TWA.xlsx): `Sensor Type` + `TWA Reading` sin lectura instantánea. Solo se importan los límites; si no trae límites, se rechaza con un mensaje explicativo (`:1172-1186`).
   - **Ancho** (DeviceLog / Device Report `DATA <id>.xlsx`): `Date/Time` o `User_DateTime` más `Sensor N Type|Gas` y `Sensor N Reading`, hasta 12 sensores (`:459`, `:1272-1373`). Unifica `Sensor_1_Gas` y `Sensor 1 Type` (`:686-692`) y acepta fechas `M/D/YY H:MM` (`:698-711`).
   - **CSV Crowcon**: columna `Time` + columnas `GAS (unidad)`; separador `,` o `;`; fecha `20/feb./2026 14:45:06` o `dd/mm/yyyy` (`:1380-1448`, `:619-633`, `:636-656`). **El equipo es el nombre del archivo**: `Crowcon · <nombre>` (`:1405`).
5. **Normalización**: unidad `vol` → `%vol` (`:512-516`); el "Gas bump" y las calibraciones se marcan `es_prueba` (`:467`, `:1250`, `:1326`); se deduplican filas del mismo instante y se conserva el evento más informativo (`:474-489`, `:524-532`).
6. **Persistencia (sí se persiste)**: dentro de una transacción (`:962-1095`):
   - `gas_importaciones` (metadatos del archivo),
   - `gas_lecturas` con `upsert` por `(programa_id, hash)`; el hash es SHA-1 de gas|equipo|instante|valor|unidad (`:499-501`). Si la fila ya existe se completa lo que le falte (evento, STEL/TWA del equipo, coordenadas…) (`:1008-1025`),
   - `gas_lectura_fuentes` (qué archivo trajo cada lectura) (`:1031-1036`),
   - `gas_umbrales`: se siembran los gases nuevos y se guardan los límites del equipo (`:1045-1092`).
7. **Respuesta**: importación, series disponibles, alertas de lecturas fuera de límite y límites del equipo (`:1097-1103`). El frontend muestra un mensaje y, si hay alertas, el modal (`FE/page.tsx:254-291`).
8. **¿Se guarda el archivo original?** **No.** Se procesa `archivo.buffer` en memoria (`BE/analisis-datos.controller.ts:155`) y solo queda `nombre_archivo` (`backend/drizzle/0074_gas_lecturas.sql:14`). No existe almacenamiento del binario (NO ENCONTRADO).
9. **Consulta**: `GET resumen` y `GET serie` (`frontend/modules/monitoreo/analisis-datos.api.ts:228-238`). En el navegador no se recalcula ninguna métrica.

---

## 3. Cálculos (explicados en lenguaje simple)

Todos se calculan en `BE/analisis-datos.service.ts`, método `serie()` (`:1687-2105`), salvo que se indique otra cosa. Las lecturas de prueba (`es_prueba`) se excluyen de todos (`:1731`).

| Cálculo | Cómo se obtiene | Evidencia |
|---|---|---|
| **Malla de 5 min** | Cada lectura cae en un bloque de 5 min alineado al reloj (:00, :05…). El bloque vale el promedio de sus lecturas y guarda también su mínimo y su máximo. | `:395-396`, `:1724-1740` (`date_bin`) |
| **Pico** | La lectura cruda más alta del rango (la más temprana si hay empate). | `:1853` |
| **Mínimo** | La lectura cruda más baja. | `:1854` |
| **STEL (KPI)** | Se agrupan los bloques en cuartos de hora **fijos** (:00–:15…) y se elige el de mayor promedio, prefiriendo los que tengan ≥10 min con dato. Es "confiable" si tiene ≥10 min. | `:1836-1844`, `:1878-1886` |
| **TWA (KPI)** | Promedio de los bloques de cada **día**; se elige el día de mayor promedio, prefiriendo los que tengan ≥6 h (360 min). **No se normaliza a 8/12 h.** | `:1845-1852`, `:1887-1895` |
| **Cobertura** | Bloques con dato × 5 min, dividido por los minutos entre la primera y la última lectura. En pantalla se muestra en %; con menos de 50 % aparece el aviso "Muestreo irregular". | `:1855-1860`, `:1899-1900`; `FE/page.tsx:400-403,554-564` |
| **Horas marcadas** | Dos contadores: horas "fuera de límite" y horas con "inflexión". | `FE/page.tsx:404-406` |
| **Fuera de límite (hora)** | Mínimo de la hora ≤ límite inferior **o** máximo ≥ límite superior. Tocar el límite ya cuenta. | `:1795` |
| **Resumen hora a hora** | Por hora: número de lecturas, bloques con dato (x/12), cobertura, primera y última lectura, mín/prom/máx. Se rellena la grilla de horas y las horas sin dato aparecen como "hueco". | `:1742-1813` |
| **Intervalos x/12** | Cuántos de los 12 bloques de 5 min de la hora tienen dato. | `:1758`; `FE/TablaHoras.tsx:228-230` |
| **Δ (cambio)** | Promedio de la hora menos el de la **hora previa con datos** (`LAG`); la primera hora muestra "Inicio". | `:1767-1771`; `FE/TablaHoras.tsx:245-247` |
| **Inflexión** | Δ en valor absoluto ≥ `umbral_cambio` del gas (editable). | `:1810` |
| **Estado de la hora** | "Bajo mínimo" / "Sobre máximo" si está fuera de límite; "Inflexión"; "Baja cobertura" si tiene menos de 15 min medidos; "Normal" si no aplica nada de lo anterior. | `FE/TablaHoras.tsx:196-197,262-294` |
| **Media móvil 15 min** | Promedio de las lecturas crudas de los 15 min anteriores a cada lectura (ventana `RANGE`). En gases tóxicos equivale al STEL continuo; en O₂/LEL es solo un suavizado. | `:401`, `:1952-1956` |
| **Acumulado de jornada (dosis/TWA)** | Para gases de exposición: Σ(lectura × segundos vigentes) ÷ (jornada × 3600). Cada lectura "dura" hasta la siguiente, con tope de 5 min, y la última no suma. | `:1937-1938`, `:1944-1950` |
| **Peor valor acumulado** | O₂: mínimo visto hasta ese instante; LEL: máximo visto hasta ese instante. | `:1939-1941`, `:2089` |
| **Ráfagas** | Tramos con lecturas separadas ≤15 s y al menos 3 lecturas (el detector baja a una lectura cada 10 s por alarma o GPS). | `:1974-1989` |
| **Eventos del detector** | Filas con `evento` distinto de `Location` (máx. 500). | `:1964-1972` |
| **Alarmas (cruces por umbral)** | Lecturas que tocan la alarma baja o la alta. Por día se agrupan por gas/nivel/sentido con primera y última hora y peor valor. | `:1594-1622` |
| **Alarmas en el PDF** | Igual que la anterior, pero separadas en "episodios" cuando pasan >10 min entre dos cruces. Incluye una tabla minuto a minuto de ±10 min. | `BE/analisis-datos-reporte.service.ts:28-30,188-231,249-284` |
| **Alerta al importar** | Lecturas del archivo ≤ límite inferior o ≥ límite superior, agrupadas por serie. | `:1107-1143` |
| **Alarma marcada en el gráfico** | Evento `High/Low threshold detected`, `…alarm…` o `Peak reading`, que no sea prueba y cuyo valor toque el límite del gas. | `FE/grafico-exposicion.ts:251-289` |
| **Regla "O₂ se evalúa por valor instantáneo"** | `GASES_SIN_EXPOSICION = {O2, LEL}`: `aplicaExposicion=false`. El acumulado pasa a ser el peor valor, STEL/TWA no se envían a la IA y la pantalla avisa que "TWA y STEL no aplican". | `:405-406`, `:1782`; `BE/analisis-datos-asistente.service.ts:320-337`; `FE/page.tsx:565-570` |

**Observaciones de cálculo** (para revisar con negocio):
- Hay **dos STEL distintos**: el KPI usa cuartos de hora fijos y el trazo usa ventana móvil. Pueden dar números diferentes.
- Hay **dos TWA distintos**: el KPI "TWA · 8 h" es el promedio del día sobre el tiempo medido, sin normalizar; el trazo acumulado sí normaliza a 8 o 12 h. La etiqueta "8 h" del KPI es fija (`FE/KpiGrid.tsx:112`).
- La cadencia de 5 min está fija para todos los orígenes (`:395`), también para Crowcon, que graba cada minuto (`FE/formato.ts:31-36`).

---

## 4. Límites

| Aspecto | Hallazgo | Evidencia |
|---|---|---|
| Límites del **equipo** | Se leen del export (Low/High/STEL/TWA/Over Limit) y se guardan en las columnas `*_equipo` de `gas_umbrales`, con archivo de origen y fecha. | `BE/analisis-datos.service.ts:726-769`; `backend/drizzle/0078_gas_umbrales_equipo.sql` |
| ¿Solo lectura? | **Sí.** Ningún endpoint los edita (el DTO no tiene campos `*_equipo`, `BE/dto/guardar-umbral-gas.dto.ts`). Al importar nunca se tocan los vigentes (`:1075-1091`). La UI los muestra en "Lo que trae el export" y ofrece "usar" campo por campo para **copiarlos** al formulario de vigentes. | `FE/KpiGrid.tsx:214-270,351-364` |
| Límites **configurados en SIGMA** | En `gas_umbrales` (una fila por `programa_id` + gas): alarma baja inf/sup, `evacuacion` (alarma alta), `holgura` (aviso), `stel`, `twa`, `umbral_cambio`, `fuente_norma`. | `backend/src/db/schema/monitoreo.ts:550-581` |
| Origen de los valores por defecto | SSOst0026 §6.1.5.A (LEL: "Config. detectores C1"). Están duplicados en código (`UMBRALES_REFERENCIA`) y en la migración 0079. | `BE/analisis-datos.service.ts:427-438`; `backend/drizzle/0079_gas_umbrales_setpoints.sql:50-69` |
| Edición | `PUT umbrales/:gas`. `fuente_norma` se anula si los valores dejan de coincidir con la norma. | `BE/analisis-datos.service.ts:1492-1520,789-794` |
| Alcance | **Por programa y gas**, no por equipo ni por zona. | `unique(programa_id, gas)` en `backend/src/db/schema/monitoreo.ts:579` |
| Auditoría de cambios | NO ENCONTRADO: `gas_umbrales` no tiene `updated_by` ni historial, y no se escribe en `auditoria_acciones`. | `backend/src/db/schema/monitoreo.ts:550-581` |
| Validación | Solo se valida que sean números y `umbralCambio ≥ 0`. **No** se valida inferior < superior ni acción < evacuación. | `BE/dto/guardar-umbral-gas.dto.ts`; `FE/KpiGrid.tsx:371-386` |

---

## 5. Modelo de datos

### 5.1 Tablas del módulo (todas con `programa_id → programas ON DELETE CASCADE`)

| Tabla | Clave / únicos | Propósito | Migración |
|---|---|---|---|
| `gas_importaciones` | PK uuid; índice `(programa_id, created_at)` | Un registro por archivo subido: nombre, origen, contadores de filas, desde/hasta, `jornada_horas`, `creado_por`. | 0074, 0075 (`origen`), 0077 (`jornada_horas`) |
| `gas_lecturas` | PK bigserial; UNIQUE `(programa_id, hash)`; índices por serie, importación y evento parcial | Cada lectura: gas, equipo (texto), usuario, organización, grupo, zona, `fecha_local` (hora del detector, sin UTC), modo, bomba, valor, unidad, lon/lat, evento, `es_prueba`, `stel_equipo`, `twa_equipo`, origen. | 0074, 0075, 0077 |
| `gas_lectura_fuentes` | PK `(lectura_id, importacion_id)` | Tabla puente de procedencia: qué archivos contienen cada lectura. **No tiene `programa_id`.** | 0080 |
| `gas_umbrales` | UNIQUE `(programa_id, gas)` | Límites vigentes, límites del equipo y procedencia. | 0074, 0078, 0079 |
| `gas_justificaciones` | UNIQUE `(programa_id, equipo, gas, hora)` | Nota por hora de una serie. | 0076 |
| `gas_registro_seguridad` | UNIQUE `(programa_id, equipo, fecha)` | Registro de jornada SSOst0026. | 0081 |
| `gas_analisis_ia` | UNIQUE `(programa_id, equipo, gas, desde, hasta, jornada_horas)` | Caché del análisis de la IA con huella SHA-256 de los hechos. | 0082 |

Esquema Drizzle: `backend/src/db/schema/monitoreo.ts:426-612`.

- **Enums** de PostgreSQL: NO ENCONTRADO. `origen`, `evento` y `gas` son `varchar` libres. En TypeScript `OrigenLecturas = 'blackline' | 'crowcon'` (`BE/analisis-datos.service.ts:85`).
- **Catálogo de equipos/detectores** (serie, marca, modelo, calibración): NO ENCONTRADO. `equipo` es texto libre en cada tabla.
- **Journal de Drizzle**: las migraciones 0074–0082 **no** están en `backend/drizzle/meta/_journal.json` (termina en `0008`). Se aplican con el runner manual `backend/scripts/run-migrations.ts:94-102`.
- La migración `0063_agente_gases_voc_blackline.sql` pertenece al agente de fichas "Gases VOC Blackline" (cadenas de custodia), no a este módulo.

### 5.2 Tablas existentes reutilizables

| Tabla | Uso posible | Evidencia |
|---|---|---|
| `programas` (`codigo`, `es_demo`, `plantilla_codigo`) | Tenant del módulo independiente. | `backend/src/db/schema/proyectos.ts:98-118` |
| `usuarios` (`programa_id`) | Autoría (`creado_por`) y tenant del usuario. | `backend/src/db/schema/auth.ts:108` |
| `roles`, `permisos` (+ catálogo RBAC) | Permisos propios del módulo. | `backend/src/db/schema/auth.ts:6,17`; `backend/src/db/rbac-catalogo.ts:115-127` |
| `auditoria_acciones` | Auditar cambios de umbrales, eliminaciones y registros de jornada. | `backend/src/db/schema/auth.ts:186-195` |
| `catalogo_opciones` | Catálogos simples (gases, orígenes, destinatarios). | `backend/src/db/schema/catalogos.ts:4` |
| `proyectos`, `agentes_monitoreo` | Solo si se decide asociar análisis a un proyecto o agente. | `backend/src/db/schema/proyectos.ts:70,120` |

---

## 6. APIs

Controlador: `BE/analisis-datos.controller.ts`. **Todos** los endpoints exigen `JwtAuthGuard` + `PermisosGuard` con `campo:fichas_revisar` (`:40-41`). Ninguno recibe `programa_id`: se resuelve en el servidor con `programaId()` (`BE/analisis-datos.service.ts:878-883`).

| Método | Ruta (`/monitoreo/analisis-datos/…`) | Entrada | Servicio | Evidencia |
|---|---|---|---|---|
| GET | `resumen` | — | importaciones, series disponibles, umbrales | `:51-54` |
| GET | `serie` | query `equipo`*, `gas`*, `desde`, `hasta`, `jornadaHoras` (8/12), `comparar` (1/true) | serie completa | `:61-79` |
| GET | `reporte` | query `equipo`, `desde`, `hasta` | PDF adjunto (`application/pdf`) | `:87-102` |
| GET | `seguridad` | query `equipo`*, `desde`, `hasta` | jornadas + cruces + registro | `:108-116` |
| PUT | `seguridad` | `GuardarRegistroSeguridadGasDto` | upsert del registro de jornada | `:119-136` |
| POST | `asistente` | `ConsultarAsistenteGasDto` (`equipo`, `gas`, `desde`, `hasta`, `refrescar`) | análisis IA o por reglas | `:139-145` |
| POST | `importar` | multipart `archivo` (.xlsx/.csv, ≤25 MB) | importación | `:147-156` |
| DELETE | `importaciones/:id` | `ParseUUIDPipe` | elimina un archivo y reasigna las lecturas compartidas | `:158-162` |
| PUT | `umbrales/:gas` | `GuardarUmbralGasDto` | actualiza los límites vigentes | `:164-167` |
| PUT | `justificaciones` | `GuardarJustificacionGasDto` (texto vacío = borrar) | upsert/borrado | `:170-173` |

\* obligatorio.

- Los endpoints de lectura y los de escritura/borrado **usan el mismo permiso**: no hay separación entre ver, importar, configurar y eliminar.
- `GET serie` y `GET seguridad` no tienen DTO: validan a mano (`:70`, `:114`).

---

## 7. Seguridad y multi-tenant

**Quién accede**: los roles con `campo:fichas_revisar` son `gabinete`, `lider_proyecto`, `administrador` y `supervisor` (`backend/src/db/rbac-catalogo.ts:124,126`). `owner` accede siempre (`backend/src/common/guards/permisos.guard.ts:42`). El `monitorista` no accede.

**Cómo se aísla**: todas las consultas filtran por `programa_id = programaId()` (p. ej. `BE/analisis-datos.service.ts:926,1565,1709`; reporte `BE/analisis-datos-reporte.service.ts:142`). `programaId()` resuelve `codigoProgramaEfectivo('CV')` (`BE/analisis-datos.service.ts:878-883`). Esa función devuelve el código del demo **solo si** el contexto es un demo con plantilla CV. En cualquier otro caso devuelve `'CV'` (`backend/src/common/programa-contexto.ts:92-99`). El contexto sale del `programaId` del JWT, o del header `X-Programa` si el usuario es owner (`backend/src/modules/programas/programa-contexto.middleware.ts:56-79`).

**Riesgos identificados**

| # | Riesgo | Severidad | Evidencia |
|---|---|---|---|
| R1 | **Fuga SM → CV**: un usuario de San Martín con `campo:fichas_revisar` resuelve el programa `'CV'` y **lee, importa, borra y edita umbrales** de Cerro Verde. | Crítica | `programa-contexto.ts:96-98` + `analisis-datos.service.ts:879` |
| R2 | **Fuga demo SM → CV real**: en un demo con plantilla SM, `codigoProgramaEfectivo('CV')` devuelve `'CV'` y apunta al CV real. Es relevante porque existe un script de cuentas invitadas en demos (`backend/scripts/crear-usuario-demo.ts`, commit `6d4c805` en `main`). | Crítica (si esas cuentas tienen el permiso) | ídem |
| R3 | Módulo visible solo en demo desde el menú, pero **la ruta y la API están activas en el CV real**: el filtro `soloDemo` es solo visual. | Alta | `CerroVerdeSidebar.tsx:89-92,108-111` |
| R4 | Un solo permiso para leer, importar, eliminar y editar límites que afectan a todo el programa. | Alta | `analisis-datos.controller.ts:41` |
| R5 | Eliminación física de lecturas sin auditoría (solo `window.confirm`). | Media | `analisis-datos.service.ts:1457-1488`; `FE/page.tsx:293-310` |
| R6 | Cambios de umbral sin rastro de quién ni cuándo (más allá de `updated_at`). | Media | `schema/monitoreo.ts:550-581` |
| R7 | `gas_lectura_fuentes` no tiene `programa_id`. Hoy siempre se une a `gas_lecturas` filtrada o se borra tras validar la propiedad, así que no hay fuga, pero depende de la disciplina de cada consulta. | Baja | `analisis-datos.service.ts:1467,2006-2011` |
| R8 | El nombre de archivo del PDF concatena `equipo` sin escapar en `Content-Disposition`. | Baja | `analisis-datos-reporte.service.ts:131-132`; `analisis-datos.controller.ts:100` |
| R9 | Se envían datos personales a un tercero (Anthropic): acompañante, destinatario de la comunicación y justificaciones libres (§8). | Media (privacidad/contrato) | `analisis-datos-asistente.service.ts:285-298,364-367` |
| R10 | Consultas SQL parametrizadas (plantilla `sql`); `sql.raw` solo con alias constantes: **sin riesgo de inyección detectado**. | — | `analisis-datos-reporte.service.ts:141-145` |

---

## 8. Asistente de decisiones / IA

| Aspecto | Hallazgo | Evidencia |
|---|---|---|
| Disparo | Bajo demanda: "Analizar con IA" / "Volver a analizar" (`refrescar=true`). | `FE/AsistenteIA.tsx:85,136,160` |
| Entrada | Serie calculada + jornadas de seguridad → **paquete de "hechos"** (nunca lecturas crudas): límites, pico/mín, STEL/TWA con % del límite, horas fuera, rachas, huecos, promedios diarios, tendencia (±10 %), hasta 12 justificaciones, hasta 20 alarmas, ráfagas y comunicación por jornada. | `BE/analisis-datos-asistente.service.ts:87-148,191-372` |
| Datos personales enviados | `acompanante`, `comunicadoA` y `destinatariosUsados`, más el texto libre de justificaciones y el `equipo`. | `:285-298`, `:364-367` |
| Motor de reglas local | `riesgoDe` (crítico/alto/moderado/bajo), hallazgos, recomendaciones **solo de comunicación** (máx. 6) y una decisión. Se usa si no hay clave o si la IA falla. | `:374-645`, `:751-752`, `:768-771` |
| Uso de `ANTHROPIC_API_KEY` | Se lee con `ConfigService`; el modelo sale de `ANTHROPIC_MODEL` o por defecto `claude-sonnet-5`. Llamada con `fetch` nativo a `https://api.anthropic.com/v1/messages`, `max_tokens 1500`, `temperature 0.2`, timeout de 60 s. | `:159-160`, `:730-731`, `:869-891` |
| Prompt | Rol de "higienista industrial senior" de una mina. Reglas: no inventar, O₂/LEL instantáneo, recomendaciones solo de comunicación (sin medidas de control), destinatarios solo de la lista registrada. Respuesta en JSON estricto. | `:649-672` |
| Salvaguardas | Se parsea el JSON recortado. El riesgo de la IA **no puede quedar por debajo** del piso de reglas. Hay topes de longitud. | `:824-866` |
| Caché | `gas_analisis_ia`, con clave (programa, equipo, gas, desde, hasta, jornada) y huella SHA-256 de los hechos. | `:674-823`; `backend/drizzle/0082_gas_analisis_ia.sql` |
| Defecto: jornada | El DTO, el controlador y la página **no envían `jornadaHoras`**: el asistente siempre analiza y cachea con 8 h aunque el usuario elija 12 h. | `BE/dto/consultar-asistente-gas.dto.ts`; `BE/analisis-datos.controller.ts:142`; `FE/page.tsx:706-711`; `asistente.service.ts:706` |
| Posible defecto: alarmas | Los hechos cuentan como alarma solo los eventos que cumplen `/alarm/i`. Los de Blackline se llaman "High threshold detected"/"Peak reading", así que el total podría ser 0. El frontend sí los reconoce (`FE/grafico-exposicion.ts:259`). **Verificar con un export real.** | `asistente.service.ts:257` |
| Comentario desactualizado | `AsistenteIA.tsx` menciona un "chat de seguimiento" que ya no existe (no hay endpoint). | `FE/AsistenteIA.tsx:30-37` |

---

## 9. Registro de jornada (SSOst0026)

| Aspecto | Hallazgo | Evidencia |
|---|---|---|
| Granularidad | Una fila por **equipo + día** (no por gas). | `backend/drizzle/0081_gas_registro_seguridad.sql:12-14,32` |
| Campos | `hora_inicio`, `hora_fin` (§6.1.4.C.e), `acompanante` (§6.1.4.D), `evacuacion` (bool, false por defecto), `evacuacion_hora`, `comunicado_a`, `comunicacion_hora`, `observaciones`, `creado_por`, `updated_at`. | `backend/src/db/schema/monitoreo.ts:527-548` |
| Validaciones (DTO) | `equipo` 1–60; `fecha` `YYYY-MM-DD`; horas `HH:MM` 00:00–23:59; textos ≤200; observaciones ≤2000. Todos opcionales salvo equipo y fecha. | `BE/dto/guardar-registro-seguridad-gas.dto.ts:9-61` |
| Validaciones (servicio) | Recorta los textos y normaliza las horas. **No** valida inicio < fin, ni evacuación/comunicación sin hora, ni que la fecha tenga lecturas. | `BE/analisis-datos.service.ts:1659-1683` |
| Guardado | Upsert sobre `(programa_id, equipo, fecha)`. | `:1674-1681` |
| Lectura | Por equipo: días con lecturas (sin pruebas), cruces de alarma alta/baja con ventana `hora–horaFin` y registro existente. | `:1555-1656` |
| "Pendientes" en la UI | Falta hora de inicio/fin, acompañante o evacuación si hubo alarma alta. | `FE/SeguridadJornadas.tsx:87-95` |
| Uso posterior | Alimenta al asistente (comunicación) y al PDF. | `asistente.service.ts:744-749`; `reporte.service.ts:236` |

---

## 10. Pantallas y textos para el manual

### 10.1 Orden de aparición (`FE/page.tsx`)

1. **Modal "alerta de importación"** (solo tras importar con excedencias): lista de series fuera de límite → "Ver serie" / "Cerrar" (`:411-424`; `FE/ModalAlertaImportacion.tsx`).
2. **Encabezado** "Análisis de datos" — "Lecturas de detectores Blackline y Crowcon, hora a hora." Acciones: **Actualizar** y **Reporte técnico** (PDF; solo si hay series) (`:425-459`).
3. **Estado vacío** (sin importaciones): subir o arrastrar un archivo, más el desplegable "Formatos aceptados" (`:477-484`; `FE/EstadoVacio.tsx:28,50`).
4. **Lista de importaciones** (plegable): subir otro archivo y **Limpiar** cada importación (con confirmación) (`:486-494`; `FE/ListaImportaciones.tsx`).
5. **Glosario de orígenes** "¿Qué trae cada archivo del export?" (plegable, a dos columnas) (`:495`; `FE/Glosario.tsx:562-634`).
6. **Barra de filtros**: Equipo, Gas, Desde, Hasta y escala del eje (Límites / Datos / Variación) (`:507-521`; `FE/BarraFiltros.tsx:10-22`).
7. **Banner de peligro** (si hay horas fuera de límite) (`:528-536`).
8. **Avisos de calidad del dato**: lecturas negativas (deriva de cero), muestreo irregular (<50 %) y "TWA y STEL no aplican" para O₂/LEL (`:539-572`).
9. **KPIs**: Pico · Mínimo · STEL · 15 min · TWA · 8 h · Cobertura · Horas marcadas · Límites, cada uno con su ⓘ. Acción **Configurar límites** abre el editor: Alarma baja (mín./máx.), Alarma alta · evacuación, Margen de aviso, STEL, TWA, Umbral de cambio, más "Lo que trae el export" con "usar"; botones **Guardar límites** / **Cancelar** (`:574-583`; `FE/KpiGrid.tsx:60-181,274-466`).
10. **Gráfico principal** "<gas> · <equipo>": pestañas **Cada 5 min / Por hora**, **Comparar orígenes**, **Restablecer zoom** (con zoom activo), párrafo fijo de la vista y desplegable **"¿Cómo leer este gráfico?"** (`:586-669`; `FE/ClaveGrafico.tsx:26-30,89`).
11. **Comparar orígenes** (si está activo): curva por archivo y tabla Archivo / Lecturas / "Solo aquí" / Muestreo / Rango medido (`:672-674`; `FE/ComparacionOrigenes.tsx:41,83-89,137`).
12. **Exposición de la jornada**: frase de resultado, selector **Jornada legal 8 h / 12 h** (solo gases de exposición), aviso de alarma del detector, aviso de calibración, texto de ráfagas, tres gráficos por separado y "Los tres juntos" (`:677-684`; `FE/GraficoExposicion.tsx:57-209`).
13. **Detalle hora a hora**: Hora, Lect., Interv. (x/12), Mín·Prom·Máx, Δ, Estado y Justificación (**Justificar** / "Justificar · pendiente") (`:686-694`; `FE/TablaHoras.tsx:90,196-368`).
14. **Registro de la jornada**: una tarjeta por día con "Completa" o sus pendientes; formulario de inicio/fin, acompañante, evacuación, comunicado a y hora, observaciones; enlace para copiar las horas medidas (`:697-701`; `FE/SeguridadJornadas.tsx`).
15. **Asistente IA**: riesgo, resumen, hallazgos, recomendaciones y decisión, etiqueta "Redactado por IA" / "Reglas locales" e indicador de caché; **Analizar con IA** / **Volver a analizar** (`:703-713`; `FE/AsistenteIA.tsx:111-160`).

### 10.2 Textos de glosario (fuente para el manual)

- **"¿Qué significa cada indicador?"**: como lista plegable **NO ENCONTRADO**; se quitó en el commit `992fd45`. Hoy los textos salen en el ⓘ de cada KPI (`FE/Glosario.tsx:32-133`) y de cada columna de la tabla (`FE/Glosario.tsx:136-212`). Cada término tiene tres partes: *qué es*, "Aquí ·" (cómo se calcula) y "Para decidir ·".
  - KPI: Pico, Mínimo, STEL · 15 min, TWA · 8 h, Cobertura, Horas marcadas, Límites (`:37-131`).
  - Tabla: Hora, Lect., Interv., Mín·Prom·Máx, Δ, Estado (Normal / Bajo mínimo / Sobre máximo / Inflexión / Baja cobertura) y Justificación (`:140-210`).
- **"¿Cómo leer este gráfico?"**: `FE/ClaveGrafico.tsx:89` (clave de colores y trazos según vista, escala y umbral). El texto fijo sobre el gráfico está en `textoVista` (`FE/ClaveGrafico.tsx:26-30`).
- **"¿Qué trae cada archivo del export?"**: 9 términos (Device Log, PROMEDIO, STEL, TWA, Device Report, cadencia de 5 min, Low/High Limit del export, límites que usa la pantalla, reporte de alarmas C1) (`FE/Glosario.tsx:404-548`).
- **Inconsistencia de norma**: el ⓘ del TWA cita el D.S. 015-2005-SA (`FE/Glosario.tsx:82`), pero el backend atribuye el STEL/TWA de H₂S/SO₂ al D.S. 024-2016-EM (`BE/analisis-datos.service.ts:418`).
- **Nota para el manual**: el glosario de orígenes y un comentario del reporte muestran el **nombre de una persona del cliente** y cifras de una jornada real (`FE/Glosario.tsx:383-389,410,483,550`; `BE/analisis-datos-reporte.service.ts:14`). No conviene llevarlos al manual.

---

## 11. Configuración

| Tipo | Elemento | Evidencia |
|---|---|---|
| Variables de entorno | `ANTHROPIC_API_KEY` (opcional; sin ella → reglas), `ANTHROPIC_MODEL` (opcional). Ambas están comentadas en el ejemplo. Además usa las globales `DATABASE_URL` y `JWT_SECRET`. | `backend/.env.example:1,9,18-19`; `asistente.service.ts:730-731` |
| Parseo Excel | `exceljs ^4.4.0` | `backend/package.json:59` |
| Parseo CSV | Propio (`partirCsv`); **no se usa librería**. | `BE/analisis-datos.service.ts:636-656` |
| PDF | `pdfkit ^0.18.0` | `backend/package.json:66` |
| ORM / validación | `drizzle-orm ^0.45.2`, `class-validator ^0.15.1`, NestJS `^11.0.1` | `backend/package.json:45,55,58` |
| Gráficos | `echarts ^5.6.0` (import modular en `EChart.tsx`, `grafico.ts`, `marcadores.ts`) | `frontend/package.json:15` |
| Framework FE | `next 16.2.4`, `react 19.2.4`, `@tabler/icons-react ^3.43.0` | `frontend/package.json:14,16,18` |
| `xlsx ^0.18.5` | Está en `frontend/package.json:21`, pero **el módulo no la usa**. | — |
| Constantes relevantes | 25 MB por archivo; malla de 5 min; 5 000 puntos crudos; 2 000 por curva de origen; 26 000 intervalos; lotes de 500; jornadas 8/12 h | `controller.ts:33`; `service.ts:390-403` |

---

## 12. Calidad

| Aspecto | Resultado |
|---|---|
| Tests | `BE/analisis-datos.parser.spec.ts`: **12 tests, 12 OK** (ejecutados el 23-09-2026). Cubren el formato ancho, deduplicación, Gas bump, unidades, formato largo, export solo-TWA, límites del equipo y tabla dinámica. **Sin tests** de `serie()` y sus cálculos SQL, de importación en BD, del parser de Crowcon, del asistente, del reporte ni del frontend (NO ENCONTRADO). |
| TODO / FIXME | NO ENCONTRADO en los archivos del módulo. |
| Lint backend | 292 errores en los archivos del módulo: 283 de Prettier (se corrigen con `--fix`) y 9 de reglas: `no-require-imports` (`reporte.service.ts:4`), `no-base-to-string` (`service.ts:870`), `no-unsafe-*` (`service.ts:880,882,2084`), `no-unused-vars` (`service.ts:1102`). |
| Lint frontend | Sin errores en `FE/` ni en `analisis-datos.api.ts`. |
| Tipos | `tsc` del backend: sin errores en el módulo. `tsc` del frontend: 9 errores `TS2307 Cannot find module 'echarts/…'`, **por entorno** (`echarts` está declarado pero no instalado en el `node_modules` local); no son errores del código. |
| Código duplicado | (a) Tipos BE↔FE copiados a mano ("Espejo de…", `frontend/modules/monitoreo/analisis-datos.api.ts:4,409`). (b) Umbrales de referencia en código y en la migración 0079 (`service.ts:423-425`). (c) SQL de "cruces" repetido en `seguridad()` y en el reporte (`service.ts:1594-1611` ≈ `reporte.service.ts:189-205`). (d) `JORNADAS_HORAS` repetido (`service.ts:403`; `asistente.service.ts:677`). (e) Parseo de hora AM/PM repetido 3 veces (`service.ts:602-605,626-629,705-708`). |
| Deuda técnica | Servicio de 2 106 líneas con parseo, persistencia y analítica mezclados. Módulo acoplado a `MonitoreoModule`. Migraciones fuera del journal de Drizzle. Cadencia fija de 5 min para todos los orígenes. Equipo Crowcon derivado del nombre de archivo. Comentario de "chat" desactualizado. Dos definiciones de STEL/TWA (§3). Asistente sin jornada 12 h (§8). |

---

## 13. Historial (git)

35 commits sobre los archivos del módulo, **todos del mismo autor ("Elliot")**, entre el 18-09-2026 y el 23-09-2026.

| Fecha | Commits | Hitos |
|---|---|---|
| 18-09-2026 | 6 | Nace el módulo para los demos (`8b87e0a`), importador Blackline (`9369ef9`), malla de 5 min / 12 puntos por hora (`9a68631`, `62cee33`), CSV de Crowcon (`19c0685`), alerta de PELIGRO y justificación por hora (`38ac7a2`). |
| 21-09-2026 | 8 | Rediseño y extracción de componentes (`efc41d8`), modal de alerta al importar (`0148ea3`), escalas del eje y ventanas STEL/TWA (`bbf84db`), marcadores (`6900630`), tabla hora a hora con estados (`8e3d181`), legibilidad en series largas (`45520c2`), asistente IA (`6e09480`), glosario ⓘ (`15753bb`). |
| 22-09-2026 | 4 | Los 5 exports de Blackline, con eventos, ráfagas y calibración (`bebe514`), fusión de exports y tres trazos (`8e8b0b4`, `4a61aed`), límites del equipo junto a los configurados (`7601cd4`). |
| 23-09-2026 | 17 | Límites oficiales SSOst0026 (`295469b`), glosario de dos columnas (`7d1627f`), procedencia y "comparar orígenes" (`3752efa`), registro de jornada (`db3a0ed`), reporte PDF (`5784126`, `6c0f4be`), copiar horas a la jornada (`e759810`), asistente con alarmas y jornada más caché en BD (`6da87d5`), correcciones de UI y del criterio "tocar el límite ya es excedencia" (`4d66b25`…`28031ac`), ventana hora–horaFin de los cruces (`111c087`, `eac22e1`, solo en la rama feature). |

Comando: `git log -- <archivos del módulo>` sobre la rama indicada en la cabecera.

---

## 14. Estado por funcionalidad

| ID | Funcionalidad | Estado | Evidencia / comentario |
|---|---|---|---|
| F01 | Módulo independiente | **Pendiente** | Vive en `(cerro-verde)/inicioCV`, dentro de `MonitoreoModule` y con el programa fijo en CV (`service.ts:878-883`; `monitoreo.module.ts:71,97-99`). |
| F02 | Carga de archivos del export | **Implementado** | `controller.ts:147-156`; `service.ts:945-1104`; UI `FE/page.tsx:254-291`. |
| F03 | Sensor Reading como base | **Implementado** | `NOMBRES_LECTURA` (`service.ts:456`); la serie usa `gas_lecturas.valor` (`:1727`). PROMEDIO (media por minuto) se acepta, pero en la fusión conserva su propio valor (`FE/Glosario.tsx:436-437`). |
| F04 | Umbrales del equipo de solo lectura | **Implementado** | Columnas `*_equipo` sin endpoint de edición y nunca aplicadas (`service.ts:1075-1091`); UI "Lo que trae el export" (`FE/KpiGrid.tsx:214-270`). |
| F05 | Límites propios de SIGMA | **Implementado** (con salvedades) | `gas_umbrales` + `PUT umbrales/:gas` (`service.ts:1492-1520`). Alcance por programa (no por equipo), sin auditoría y sin validar coherencia (§4). |
| F06 | Indicadores de jornada | **Implementado** | `FE/KpiGrid.tsx:60-143`; cálculo en `service.ts:1815-1901`. |
| F07 | Gráfica temporal con límites | **Implementado** | `FE/grafico.ts:326-393,486`; `FE/page.tsx:586-669`. |
| F08 | Comparar orígenes (DeviceLog/PROMEDIO/DATA) | **Implementado** | `service.ts:1991-2068`; `FE/ComparacionOrigenes.tsx`. |
| F09 | Eventos dentro del intervalo | **Parcial** | Eventos, calibraciones y ráfagas se marcan en los gráficos de exposición (`FE/grafico-exposicion.ts:237-320`), **no** en el gráfico principal ni en la tabla hora a hora (`FE/grafico.ts` y `FE/TablaHoras.tsx` no usan `serie.eventos`). |
| F10 | Resumen hora a hora | **Implementado** | `service.ts:1742-1813`; `FE/TablaHoras.tsx`. |
| F11 | Validación de intervalo mínimo | **Parcial** | Hay avisos de cobertura (<50 %), "Baja cobertura" (<15 min/hora), confiabilidad de STEL (≥10 min) y TWA (≥6 h) y mediana de muestreo por archivo (`service.ts:1885,1894,2019`; `FE/TablaHoras.tsx:196`). **No** se valida ni rechaza un export por cadencia insuficiente al importar. |
| F12 | Gráficas TWA/STEL para tóxicos (H₂S, SO₂) | **Implementado** | Trazos "media 15 min" y "acumulado" normalizado a 8/12 h (`service.ts:1937-1956`; `FE/GraficoExposicion.tsx:171-209`). Ojo con la doble definición de STEL/TWA (§3). |
| F13 | Glosario contextual | **Implementado** | ⓘ por KPI y columna, glosario de orígenes y "¿Cómo leer este gráfico?" (`FE/Glosario.tsx`, `FE/ClaveGrafico.tsx`). La lista "¿Qué significa cada indicador?" se retiró. |
| F14 | Recomendación de comunicación | **Implementado** | Reglas + IA, solo de comunicación (`asistente.service.ts:440-519,649-672`). Defectos conocidos: jornada 12 h y conteo de alarmas (§8). |
| F15 | Registro de jornada | **Implementado** | `service.ts:1555-1683`; `FE/SeguridadJornadas.tsx`; tabla 0081. Validaciones de coherencia pendientes (§9). |
| F16 | Metadatos del equipo (calibración, bump test) | **Parcial** | El Gas bump se detecta como `es_prueba` y se dibuja como línea de calibración (`service.ts:467`; `FE/grafico-exposicion.ts:305-320`). **No hay** registro de fecha de calibración, certificado, serie ni modelo (NO ENCONTRADO). |
| F17 | Soporte Crowcon y Hanwei | **Parcial** | Crowcon CSV implementado (`service.ts:1380-1448`). Hanwei: NO ENCONTRADO. MSA ALTAIR 4X tampoco (mencionado en `FE/Glosario.tsx:540`). |
| F18 | Vista de muchos equipos (solo excepciones) | **Pendiente** | La UI trabaja con una serie a la vez (`FE/page.tsx:92-93`). Solo el PDF sin `equipo` agrupa hasta 20 equipos (`reporte.service.ts:147-155`); no es una vista de excepciones. |
| F19 | Escenario "¿qué pasaría si?" | **Pendiente** | NO ENCONTRADO. Cambiar límites es persistente y afecta a todo el programa (`service.ts:1492-1520`). |

**Totales: 12 implementadas** (F02–F08, F10, F12–F15; de ellas F05, F12, F14 y F15 tienen salvedades abiertas), **4 parciales** (F09, F11, F16, F17) y **3 pendientes** (F01, F18, F19).

---

## 15. Plan de separación (propuesta, **no ejecutada**)

### 15.1 Qué mover, renombrar o crear

| Capa | Propuesta |
|---|---|
| Rutas FE | Nuevo grupo `frontend/app/(analisis-gases)/analisis-gases/…` con layout propio (AuthGuard + tema). Mover los 20 archivos de `FE/` y `analisis-datos.api.ts` a `frontend/modules/analisis-gases/`. Dejar en `/inicioCV/analisis-datos` una redirección temporal. |
| Componentes compartidos | Pasar `EChart`, `CvPanelUi` y el tema a `frontend/components/shared/` (o duplicarlos bajo el nuevo módulo) para quitar la dependencia de `components/cerro-verde`. |
| Menú | Entrada propia en el selector de espacios o en el sidebar del nuevo módulo. Quitar las entradas `soloDemo` de `CerroVerdeSidebar.tsx:86-92` e `inicioCV/page.tsx:33-39`. |
| Backend | Nuevo `AnalisisGasesModule` (`backend/src/modules/analisis-gases/`) con controlador, servicios y DTO propios; ruta `/analisis-gases/…`. Partir `analisis-datos.service.ts` en *parsers* (uno por origen: blackline, crowcon, hanwei), *importación*, *serie/analítica*, *umbrales* y *jornada*. |
| Permisos | Nuevos permisos `analisis_gases:ver`, `:importar`, `:configurar_limites`, `:eliminar`, `:registrar_jornada`, `:usar_ia`, en el catálogo RBAC (`backend/src/db/rbac-catalogo.ts`) y una migración de semilla. |
| Tenant | Sustituir `codigoProgramaEfectivo('CV')` por el **programa del contexto** (`programaActual()`), rechazando con 403 si no hay contexto o si el programa no tiene el módulo habilitado. |
| Tablas nuevas | `programa_modulos` (qué programas tienen el módulo activo). `gas_equipos` (catálogo: serie, marca, modelo, origen, programa, fecha de calibración, último bump, estado). `gas_umbrales_historial` (auditoría) o uso de `auditoria_acciones`. `gas_archivos` o almacenamiento del binario original (si negocio lo exige). Opcional: `gas_umbrales` por equipo o zona. |
| Tablas existentes | Mantener los nombres `gas_*` (evita migrar datos). Añadir `programa_id` a `gas_lectura_fuentes` si se quiere aislamiento defensivo. Pasar `origen`/`evento` a catálogo o enum. Incorporar 0074–0082 al proceso de migraciones oficial. |
| Configuración | Umbrales de referencia **por programa** (plantilla), no fijos en código ni con "CV" cableado en la migración 0079. Prompt de IA sin "Cerro Verde" fijo (usar el nombre del programa). |

### 15.2 Impacto

- **Cerro Verde**: pierde la entrada (hoy solo visible en demos) y la ruta `/inicioCV/analisis-datos` pasa a redirigir. Sus datos (`programa_id` = CV o su demo) **no se mueven**: basta con habilitar el módulo para esos programas. Los usuarios CV con `fichas_revisar` pierden el acceso implícito y necesitan los nuevos permisos.
- **San Martín**: sin cambios funcionales. **Se cierra** la fuga R1/R2, porque hoy un usuario SM con `fichas_revisar` accede a los datos de CV.
- **Demos**: cada demo pasaría a ver solo lo suyo, de verdad aislado (incluidos los demos con plantilla SM).

### 15.3 Riesgos de la separación

1. Romper los demos existentes si los datos quedaron bajo el `programa_id` de CV y no del demo (comprobar antes con una consulta de conteo por programa).
2. Duplicar componentes UI y que diverjan de los de CV.
3. Migraciones fuera del journal: al moverlas hay que conservar su orden e idempotencia (`IF NOT EXISTS`).
4. Caché IA (`gas_analisis_ia`) invalidada si cambia la forma de los hechos (la huella cambia sola; costo de volver a llamar a la IA).
5. Reasignación de permisos: roles que hoy acceden por `fichas_revisar` pueden quedarse sin acceso el día del corte.
6. Tener el módulo mezclado en `monitoreo.module.ts` obliga a coordinar con quienes trabajan en fichas CV.

---

## Preguntas abiertas (para negocio / cliente)

1. ¿Qué programas/clientes usarán el módulo independiente? ¿SM también? ¿Se vende como producto aparte con su propio tenant?
2. ¿Qué roles deben ver, importar, borrar, configurar límites, registrar jornada y usar la IA? ¿Un monitorista debe poder importar?
3. ¿Los límites deben ser por programa, por equipo, por zona o por puesto? ¿Quién los aprueba y hace falta historial firmado?
4. ¿Qué definición oficial usar para **STEL** (cuarto de hora fijo o ventana móvil) y **TWA** (promedio del tiempo medido o normalizado a 8/12 h)? ¿Qué norma se cita: D.S. 015-2005-SA o D.S. 024-2016-EM?
5. ¿Cuál es la cadencia mínima aceptable del export (F11)? ¿Se rechaza el archivo o solo se advierte?
6. ¿Hay que conservar el **archivo original** (evidencia de auditoría)? ¿Por cuánto tiempo?
7. Hanwei (y MSA ALTAIR 4X): ¿hay exports de ejemplo? ¿Qué columnas y qué formato de fecha traen?
8. ¿Qué metadatos del equipo son obligatorios (serie, fecha de calibración, certificado, bump test) y de dónde salen?
9. ¿La vista de muchos equipos (F18) qué excepción debe mostrar: cruces de alarma, horas fuera, falta de registro de jornada o calibración vencida?
10. ¿Qué se espera del escenario "¿qué pasaría si?" (F19): simular otros límites sin guardarlos, otra jornada u otra cadencia?
11. ¿Está autorizado enviar a Anthropic nombres de acompañantes, destinatarios y justificaciones libres? ¿Se deben anonimizar?
12. ¿Dónde está el protocolo de actuación (GCpr004, citado en `FE/Glosario.tsx:545`) y debe influir en las recomendaciones más allá de la comunicación?
13. Crowcon no trae el identificador del equipo: ¿cómo se identifica el detector (nombre de archivo, formulario al subir)?
14. ¿El reporte técnico PDF debe llevar firma o aprobación y quedar versionado como los PDF de fichas?
15. ¿Los datos importados hoy en los demos o en CV deben migrarse al módulo nuevo, o se parte de cero?

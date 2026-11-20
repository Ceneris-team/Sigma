# Relevamiento técnico INCREMENTAL — Módulo "Análisis de datos" (detectores de gases)

> Relevamiento de **solo lectura**. No se modificó código, migraciones ni datos. Este es el único archivo creado.
> **Base anterior:** `feat/analisis-datos-blackline-5-archivos` @ `eac22e1` (23-09-2026), documentada en `docs/analisis-datos/RELEVAMIENTO_TECNICO.md`.
> **Nueva base:** `main` / `origin/main` @ `34a5370` (28-09-2026 10:09). Fecha de este relevamiento: 28-09-2026.
> Convención: `BE` = `backend/src/modules/monitoreo/`, `FE` = `frontend/app/(cerro-verde)/inicioCV/analisis-datos/`. Las líneas citadas son las de `34a5370`.
> Contexto leído: `RELEVAMIENTO_TECNICO.md` y `frontend/AGENTS.md` (solo advierte que Next.js 16 tiene cambios incompatibles). **`AGENTS.md` en la raíz: NO ENCONTRADO. `MASTER_CONTEXT.md`: NO ENCONTRADO** en todo el repositorio (`git ls-files`).

### Elección de la nueva base

`git fetch --all` trajo una sola rama nueva: `origin/fix/analisis-datos-cruce-en-el-limite` (`7bba185`, 25-09).

| Rama | Cabeza | ¿Está en `origin/main`? |
|---|---|---|
| `origin/main` | `34a5370` (28-09) | — |
| `origin/feat/analisis-datos-blackline-5-archivos` | `eac22e1` (23-09) | Sí. Se integró con el merge `7af665c` (25-09). |
| `origin/fix/analisis-datos-cruce-en-el-limite` | `7bba185` (25-09) | Sí. Se integró con el merge `1274bf8` (25-09). |
| `origin/develop` | `28031ac` (23-09) | Sí, pero **`develop` está atrasada**: ni siquiera contiene `eac22e1`. |
| `origin/jorge`, `origin/dev/fabio`, `origin/wip/3-agentes-nuevos` | agosto y mayo | No, pero no tocan el módulo (solo son un merge antiguo, fichas y agentes). |

**Justificación:** `main` @ `34a5370` contiene las dos ramas del módulo, además de 21 commits hechos directamente en `main` después de los merges. No hay ninguna rama con trabajo del módulo que no esté en `main`. `develop` no sirve como base porque va por detrás. Queda como observación de proceso: el trabajo se integra a `main` **sin pasar por `develop`**.

Alcance del delta: `git log eac22e1..origin/main` = **44 commits** (42 más 2 merges) y `git diff --stat` = **46 archivos, +8 857 / −1 694**. Todo lo que cambió fuera del módulo es `backend/scripts/crear-usuario-demo.ts` (+88), `backend/package.json` (+1, script `db:usuario:demo`) y `frontend/components/cerro-verde/EChart.tsx` (±44), que es compartido con el resto de Cerro Verde. **Sin cambios** en RBAC (`backend/src/db/rbac-catalogo.ts`), `backend/src/common/programa-contexto.ts`, `backend/src/modules/programas/`, los layouts `(cerro-verde)` ni `CerroVerdeSidebar.tsx` (el `git diff` de esas rutas sale vacío).

---

## 1. Resumen ejecutivo

1. **Avance fuerte en la calidad del análisis**: se importan varios archivos a la vez (lote) y los 3 exports obligatorios de Blackline se validan por equipo. Se guardan todos los eventos del detector. El residuo del bump deja de contar como exposición. **STEL y TWA quedan con una sola definición** (STEL móvil de 15 min ponderado por tiempo; el TWA del KPI coincide con la curva).
2. **La jornada ya no se elige**: sale del tiempo medido por el detector (8–16 h) y el límite de TWA se ajusta con Brief & Scala. Con eso se cierra el defecto del asistente, que siempre usaba 8 h.
3. **Alarmas como hechos**: cada alarma es un tramo con inicio, fin, forma de cierre, duración, pico y eventos (consulta única `sqlAlarmas`, que usan la pantalla y el PDF), y se puede justificar una por una (tabla nueva `gas_alarma_justificaciones`).
4. Rediseño visual amplio: "Lectura instantánea", huecos, PELIGRO, límites del estándar y del equipo en pestañas, preguntas frecuentes, "Trabajador" en el registro de la jornada, una campana con los gases que saltaron y selector de marca (Hanwei aparece como "Próximamente").
5. **Sigue pendiente todo EP-05** (módulo independiente, permisos propios, tenant por programa activo), además de Hanwei, el archivo original, la auditoría, las validaciones de límites y de jornada, el "¿qué pasaría si?", el catálogo de detectores y la vista de flota.
6. **Riesgos nuevos o que empeoraron**: nuevo `DELETE /importaciones` que **vacía el módulo entero** con el mismo permiso de lectura y sin auditoría. Script de cuentas invitadas en demos con rol `supervisor` por defecto (agrava R1/R2). Se envía a la IA un dato personal más (`monitorista`). Un proceso al arrancar modifica lecturas de **todos** los programas. En rangos de varios días la jornada derivada se topa en 16 h.
7. Calidad: 22 tests (antes 12), todos pasan. Lint del backend del módulo: 374 errores (antes 292), 17 de ellos de reglas (antes 9). Frontend: 0 errores de lint.

---

## 2. Línea de tiempo (`git log eac22e1..origin/main`)

Todos los commits son del autor git **Elliot**.

### 23-09-2026 (después de `eac22e1`)
| Hora | Hash | Mensaje |
|---|---|---|
| 15:44 | `6d4c805` | chore(demo): script para dar de alta una cuenta invitada dentro de un programa demo |

### 24-09-2026
| Hora | Hash | Mensaje |
|---|---|---|
| 08:41 | `1aa9582` | fix: la prueba con gas patrón deja de contar como excedencia y los cinco exports de Blackline se suben juntos |
| 09:07 | `702cac2` | fix: el gas cuyo límite no cabe en el gráfico deja de parecer un gas sin límite |
| 09:21 | `53e7641` | fix: la clave del gráfico deja de nombrar rayas que no están y cada tarjeta se compara con su propia curva |
| 09:57 | `0258aae` | fix: cada raya del gráfico dice qué es y la deriva de cero se comunica con cifras |
| 10:24 | `32b45d9` | feat: limpiar el módulo entero y volver a la pantalla de subida |
| 10:24 | `d4aba86` | fix: el tooltip deja de repetir las curvas cuando el instante trae dos lecturas |
| 22:55 | `343a7e6` | fix: la lectura que toca el límite vuelve a contar como cruce de alarma |
| 23:27 | `f10786e` | fix: el bloque de 5 min deja de esconder la alarma y la jornada registra quién llevó el detector |

### 25-09-2026
| Hora | Hash | Mensaje |
|---|---|---|
| 00:00 | `ef02d8e` | feat: cada alarma queda con sus horas exactas y su propia justificación |
| 00:25 | `e9081d4` | feat(cerroverde-demo): autocompletado de hora de inicio y de fin |
| 06:57 | `d421d10` | feat: la jornada sale del detector y el límite de TWA se ajusta a ese turno |
| 08:24 | `7af665c` | Merge de `feat/analisis-datos-blackline-5-archivos` |
| 08:42 | `1274bf8` | Merge de `origin/fix/analisis-datos-cruce-en-el-limite` |
| 09:11 | `cc6a296` | feat(demo-cv): gráfico con etiquetas de tipo de gas |
| 09:54 | `ed60d08` | feat: alertas pulsantes en los gráficos de exposición, se oculta el aviso de la IA y nota técnica en la tabla |
| 10:51 | `e6d73ea` | fix: alertas de peligro legibles sin marcas duplicadas ni solapes (incluye el arreglo de `EChart` con `replaceMerge`) |
| 11:20 | `f0028a0` | Preguntas frecuentes, "Trabajador · portador del detector", el glosario de archivos pasa a una columna |
| 11:42 | `11aae38` | feat: huecos y cobertura entre archivos, preguntas frecuentes, "Trabajador" en lugar de "Monitorista" |
| 11:50 | `45d5d34` | feat: línea punteada en los huecos y rótulo "Detector apagado" |
| 12:16 | `1564203` | feat: selector de marca (Blackline, Crowcon, Hanwei) antes de importar |
| 12:37 | `5a0af49` | feat: filtro Desde/Hasta con fecha y hora al segundo |
| 12:54 | `bd1afd9` | feat: el selector de gas marca con ⚠ los gases con horas fuera de límite |
| 14:54 | `4d2fcf4` | feat: H₂S sin residuo del bump, STEL móvil de 15 min, eje Y «Auto» y flechas hacia el máx./mín. |
| 15:13 | `7bba185` | fix: horas del eje X con zoom, TWA igual en rótulo y curva, pines de pico |

### 26-09-2026
| Hora | Hash | Mensaje |
|---|---|---|
| 20:18 | `e9f00af` | feat: límites del estándar y del equipo en pestañas; las preguntas frecuentes llevan al gráfico |
| 21:34 | `6ea6fa1` | fix: límites del equipo como dos techos, un solo PELIGRO parpadeante y huecos rotulados |
| 21:42 | `74c11f1` | docs: la pregunta frecuente de los límites del equipo explica los dos techos |
| 22:44 | `23f6318` | feat: límites del equipo en el gráfico, con franja del export invertido |
| 22:58 | `598e5bf` | fix: la curva vuelve a verse; regla aparte para comparar límites |
| 23:40 | `5f49861` | revert: quita la regla de límites y la franja del export invertido |

### 27-09-2026
| Hora | Hash | Mensaje |
|---|---|---|
| 11:43 | `830d109` | fix: línea gris punteada en los huecos en «Cada 5 min» y «Por hora» |
| 12:39 | `3ec4db7` | refactor: «Lectura instantánea» reemplaza a «Cada 5 min»; se quitan la malla de bloques y las franjas de ráfaga |
| 12:59 | `450b6a1` | refactor: menos texto bajo los gráficos; la alarma del detector va arriba |
| 13:06 | `51f5294` | refactor: lo medido y la alarma del detector van al aviso de arriba |
| 13:26 | `f285ad5` | feat: descripciones de O₂ |
| 13:44 | `a7318b5` | refactor: leyenda más corta; por qué el detector graba cada 10 s |
| 14:45 | `1670973` | fix: bump test en vez de calibración, pines de O₂, leyenda |
| 16:10 | `3cf8b7a` | fix: la leyenda oculta las marcas de cada curva; PELIGRO y pines se abren hacia dentro del zoom |
| 16:26 | `95a3f0d` | refactor: media móvil y peor valor del mismo tamaño y con zoom |
| 16:47 | `628cd9a` | fix: la regla de 10 min entre alarmas pasa a preguntas frecuentes |
| 17:23 | `9c407df` | fix: la alarma termina cuando el gas vuelve (14 s, no 10) y la importación guarda todos los eventos |
| 18:16 | `6cc9931` | fix: nombres de límites coherentes (O₂ mínimo/máximo), nota de los límites del export, lecturas negativas como 0 en STEL/TWA/promedios |

### 28-09-2026
| Hora | Hash | Mensaje |
|---|---|---|
| 10:09 | `34a5370` | feat: el registro de la jornada lista las alarmas del gas elegido, dice cuándo está todo en orden y una campana lleva a los gases que sí saltaron |

---

## 3. Estado actualizado por ítem

> El "estado anterior" se obtuvo del relevamiento del 23-09 (tabla F01–F19 y hallazgos §3–§9), aplicando el criterio de cada HU/HT. Si una HU incluye un criterio que antes ya faltaba (p. ej. validaciones o auditoría), el estado anterior figura como Parcial aunque la F equivalente decía "Implementado con salvedades".

| ID | Ítem | Anterior | Actual | Evidencia | Qué falta (si es Parcial o Pendiente) |
|---|---|---|---|---|---|
| HU-01 | Importar Blackline | Implementado | **Implementado** (mejorado) | Lote `POST importar-lote` (`BE/analisis-datos.controller.ts:166-180`; `BE/analisis-datos.service.ts:1865-1932`). Exige STEL + Device Log + Device Report por equipo (`service.ts:148`, `:161-175`). Tipo de export guardado (0083). Todos los eventos (0086). Cola del bump (`service.ts:952`, `:1793`). | — |
| HU-02 | Importar Crowcon | Implementado | **Implementado** | CSV sin cambios de fondo; queda exento de los obligatorios (`service.ts:163`); casilla propia en el selector de marca (`FE/SelectorMarca.tsx`). | — |
| HU-03 | Identificar detector al importar | Parcial | **Parcial** | Blackline: por Device ID; el lote comprueba los 3 exports por equipo (`service.ts:161-175`). La ventana de subida detecta el tipo de archivo por sus columnas (`FE/detectar-export.ts:38`). | Crowcon sigue tomando el equipo del **nombre de archivo** (`service.ts:2381`). No hay formulario ni catálogo para confirmar el detector. |
| HU-04 | Importar Hanwei | Pendiente | **Pendiente** | Solo en la UI, deshabilitado: "Próximamente: aún no se leen sus exports." (`FE/SelectorMarca.tsx:24,28`). Parser en el backend: NO ENCONTRADO. | Parser, formato de ejemplo y tests. |
| HU-05 | Conservar archivo original | Pendiente | **Pendiente** | Se sigue procesando `buffer` en memoria (`controller.ts:158,176`); no se guarda el binario (NO ENCONTRADO). | Almacenamiento del archivo y su retención. |
| HU-06 | Comparar orígenes | Implementado | **Implementado** | `FE/ComparacionOrigenes.tsx`. Nuevo: `huecosCubiertos` indica qué archivo cubre el hueco de otro (`service.ts:376`, `:3108-3139`; `FE/CoberturaExports.tsx`). | — |
| HU-07 | Eliminar importación (con auditoría) | Parcial | **Parcial** (el riesgo aumenta) | Se mantiene `DELETE importaciones/:id` (`controller.ts:208`) y se suma `DELETE importaciones`, que **borra todo** (`controller.ts:203-206`; `service.ts:2476-2483`). La UI solo pide `window.confirm` (`FE/page.tsx:375-380`). | Auditoría (quién, cuándo, qué) en `auditoria_acciones`: NO ENCONTRADO. Permiso separado para borrar. |
| HU-08 | Indicadores de jornada | Implementado | **Implementado** | KPI "TWA · <jornada medida>" (`FE/KpiGrid.tsx:125,133`). La deriva de cero se explica en el KPI Mínimo (`FE/KpiGrid.tsx:87-89`). Nuevo estado por gas (`GET estado-gases`, `controller.ts:182`; `FE/ResumenGases.tsx`). | — |
| HU-09 | Gráfico temporal con límites | Implementado | **Implementado** (rediseñado) | "Lectura instantánea" en lugar de la malla de 5 min (`3ec4db7`). Huecos con línea punteada y "Detector apagado" (`45d5d34`, `830d109`; `FE/AvisoHuecos.tsx`). Pestañas de límites estándar/equipo (`FE/limites.ts:13`; `FE/page.tsx:135`). PELIGRO único (`6ea6fa1`). | — |
| HU-10 | Resumen hora a hora | Implementado | **Implementado** | Solo se agregó una nota técnica (`FE/TablaHoras.tsx:98-103`). | — |
| HU-11 | Eventos y alarmas dentro del intervalo (gráfico principal y tabla) | Parcial | **Parcial** (avanzó) | Las alarmas pasan a ser tramos exactos (`service.ts:781-871`), listados y justificables en el registro de la jornada (`FE/SeguridadJornadas.tsx:342`) y en el PDF. En el gráfico principal el PELIGRO sale de los cruces de límite (`FE/grafico.ts:171`), no de `serie.eventos`. | `FE/grafico.ts` y `FE/TablaHoras.tsx` siguen sin usar `serie.eventos` (grep sin resultados): los eventos del detector (Peak, High threshold…) no aparecen en el gráfico principal ni en la tabla. |
| HU-12 | Exposición de la jornada | Implementado (con salvedades) | **Implementado** | STEL móvil ponderado por tiempo, el mismo en KPI y curva (`service.ts:2771-2784`, `:2884-2888`). TWA por dosis repartida sobre la jornada medida (`service.ts:2890-2893`, `:2921`, `:2936-2938`). Jornada entre 8 y 16 h (`service.ts:677-685`). Brief & Scala (`service.ts:697-700`, `:2954-2956`). Negativos como 0 (`6cc9931`). | Ver el riesgo RN5: en rangos de varios días la jornada se topa en 16 h. |
| HU-13 | Glosario contextual | Implementado | **Implementado** (ampliado) | "Preguntas frecuentes" que llevan al gráfico (`FE/Glosario.tsx:557`, `:755`; `FE/page.tsx:637`). Glosario de orígenes a una columna, sin la comparación con la reunión (`f0028a0`). | La inconsistencia de norma sigue: `FE/Glosario.tsx:83` (D.S. 015-2005-SA) frente a `service.ts:883` (D.S. 024-2016-EM). |
| HU-14 | Advertir cobertura/cadencia insuficiente | Parcial | **Parcial** (avanzó) | Se rechaza el lote si faltan exports obligatorios (`service.ts:1886-1893`). Checklist de lo que falta por subir (`GET cobertura`, `controller.ts:197`; `service.ts:1939-1958`; `FE/CoberturaExports.tsx`). Huecos de 10 min o más (`service.ts:664`, `:3080-3100`; `FE/AvisoHuecos.tsx`). | No se valida la **cadencia** del archivo al importar; `CADENCIA_MIN = 5` sigue fija para todos los orígenes (`service.ts:651`). |
| HU-15 | Límites del equipo en solo lectura | Implementado | **Implementado** | Pestaña "equipo" solo para mirar, interpretada como "dos techos" cuando Low > High (`FE/limites.ts:8-50`). El DTO sigue sin campos `*_equipo` (`BE/dto/guardar-umbral-gas.dto.ts`). | — |
| HU-16 | Configurar límites de SIGMA (validar inferior < superior) | Parcial | **Parcial** | Nuevo botón para copiar la tabla del estándar (`FE/KpiGrid.tsx:623-636`). | Sin validar inferior < superior ni acción < evacuación: DTO (`BE/dto/guardar-umbral-gas.dto.ts`), servicio (`service.ts:2487-2517`) y UI (`FE/KpiGrid.tsx:638-652`, que solo comprueba que sean números). |
| HU-17 | Auditar cambios de límites | Pendiente | **Pendiente** | `guardarUmbral` solo toca `updated_at` (`service.ts:2512`). NO ENCONTRADO: historial, `updated_by`, `auditoria_acciones`. | Todo. |
| HU-18 | Escenario "¿qué pasaría si?" | Pendiente | **Pendiente** | NO ENCONTRADO. La pestaña de límites del equipo (`FE/limites.ts`) muestra la serie con otro juego de límites **sin guardarlo**, pero no es editable. | Simular límites o jornada a voluntad sin persistir. |
| HU-19 | Registro de jornada (validar inicio < fin y horas de evacuación/comunicación) | Parcial | **Parcial** (avanzó) | Campo `monitorista` ("Trabajador · portador del detector") (0084; `FE/SeguridadJornadas.tsx:52-55,936-939`). Horas autocompletadas desde el detector (`FE/SeguridadJornadas.tsx:97-98`). Lista de alarmas del gas con justificación (`FE/SeguridadJornadas.tsx:342`) y "todo en orden" (`:870`). | `guardarRegistroSeguridad` sigue sin validar inicio < fin, evacuación sin hora ni comunicación sin hora (`service.ts:2675-2702`); el DTO solo valida el formato (`BE/dto/guardar-registro-seguridad-gas.dto.ts`). |
| HU-20 | Recomendación de comunicación (jornada 12 h y alarmas de Blackline) | Parcial | **Parcial** (avanzó) | 12 h: resuelto, porque la jornada sale del detector y la caché ya no la usa como clave (`BE/analisis-datos-asistente.service.ts:725-761`). La comunicación cuenta las alarmas de `sqlAlarmas` (`asistente.service.ts:290-307`). Nuevas recomendaciones: deriva de cero con cifras y alarmas sin justificar (`:515-565`). | `hechos.alarmas.total` sigue filtrando con `/alarm/i` (`asistente.service.ts:267`), así que para Blackline puede dar 0 aunque la comunicación sí las cuente. |
| HU-21 | Reporte PDF | Implementado | **Implementado** (mejorado) | Usa `sqlAlarmas` (igual que la pantalla), cierre, duración, eventos y justificación por alarma (`BE/analisis-datos-reporte.service.ts`, diff); columna "Trabajador"; promedios con los negativos en 0. | — |
| HU-22 | Catálogo de detectores | Pendiente | **Pendiente** | NO ENCONTRADO (`equipo` sigue siendo texto libre). | Todo. |
| HU-23 | Vista de flota con excepciones | Pendiente | **Pendiente** | `ResumenGases` resume los gases de **un** equipo (`FE/page.tsx:673`), no la flota. | Todo. |
| HT-01 | Separar el módulo de Cerro Verde | Pendiente | **Pendiente** | Sigue bajo `(cerro-verde)/inicioCV` y `MonitoreoModule`; menú `soloDemo` sin cambios (`CerroVerdeSidebar.tsx:89-91,111`). Ahora comparte además `EChart.tsx`, modificado para este módulo (`e6d73ea`). | Todo. |
| HT-02 | Aislamiento por programa activo | Pendiente | **Pendiente** | `programaId()` → `codigoProgramaEfectivo('CV')` (`service.ts:1516-1521`). | Todo. |
| HT-03 | Permisos propios del módulo | Pendiente | **Pendiente** | Clase entera con `campo:fichas_revisar` (`controller.ts:44-45`), también para los 5 endpoints nuevos. | Todo. |
| HT-04 | Unificar STEL/TWA y corregir el asistente | Pendiente | **Parcial** | STEL/TWA unificados (`service.ts:2771-2784`, `:2860-2893`; `4d2fcf4`, `7bba185`). Asistente sin jornada fija (`asistente.service.ts:725-761`). | `/alarm/i` en `asistente.service.ts:267`. Comentario del "chat" desactualizado (`FE/AsistenteIA.tsx:33`). |
| HT-05 | Refactor en parsers por origen y migraciones en el proceso oficial | Pendiente | **Pendiente** (empeoró) | El servicio pasó de 2 106 a **3 278 líneas** (`wc -l`). Las migraciones 0083–0086 siguen en el runner manual (`backend/scripts/run-migrations.ts:103-106`); el journal de Drizzle sigue terminando en `0008` (9 entradas). | Todo. |
| HT-06 | Pruebas automatizadas | Parcial | **Parcial** (avanzó) | 22 tests: 15 del parser + 7 nuevos de obligatorios y rangos de fecha (`BE/analisis-datos.obligatorios.spec.ts:6-62`). | Sin tests de `serie()`/SQL, `sqlAlarmas`, importación en BD, Crowcon, asistente, PDF ni frontend. |
| HT-07 | Privacidad en el asistente IA | Pendiente | **Pendiente** (empeoró) | Ahora también se envía `monitorista` (`asistente.service.ts:306`) junto con `acompanante` y `comunicadoA` dentro de `hechos` (`:817`). | Anonimizar o recibir autorización del cliente. |

---

## 4. Trabajo nuevo no listado

| Cambio | Evidencia | Épica propuesta | Nombre corto de HU |
|---|---|---|---|
| Subida por lote con casillas por tipo de export, obligatorios y opcionales | `FE/ModalSubirArchivos.tsx`; `controller.ts:166`; `service.ts:1865` | EP-01 | HU-24 Subir el juego de exports en un lote |
| Detección del tipo de export por columnas (en el navegador y en el servidor) | `FE/detectar-export.ts`; `service.ts:119`, 0083 | EP-01 | HU-25 Reconocer el tipo de export |
| Checklist "qué falta por subir" | `GET cobertura`; `FE/CoberturaExports.tsx` | EP-01 | HU-26 Cobertura de exports importados |
| Selector de marca antes de importar | `FE/SelectorMarca.tsx` | EP-01 | HU-27 Elegir marca del detector |
| Excluir el residuo del bump (cola de 5 min) y marcar el histórico al arrancar | `service.ts:952`, `:1506-1513`, `:1793-1858` | EP-01 | HU-28 Excluir residuo de la prueba con gas |
| Guardar todos los Event Type por lectura | 0086; `service.ts:960-1003` | EP-01 | HU-29 Conservar todos los eventos del detector |
| Limpiar el módulo entero | `DELETE importaciones`; `FE/ListaImportaciones.tsx:64` | EP-01 | HU-30 Vaciar importaciones (requiere auditoría y permiso) |
| Alarma como tramo con cierre medido/aproximado/sin lectura y duración en segundos | `service.ts:712-871` | EP-02 | HU-31 Alarmas con inicio y fin exactos |
| Justificar cada alarma | 0085; `PUT alarmas/justificaciones`; `FE/SeguridadJornadas.tsx:342` | EP-04 | HU-32 Justificar alarma |
| Jornada derivada del detector y Brief & Scala | `service.ts:667-700` | EP-02 | HU-33 Jornada medida y ajuste del límite TWA |
| Huecos y "Detector apagado", cobertura entre archivos | `FE/AvisoHuecos.tsx`; `service.ts:3080-3139` | EP-02 | HU-34 Mostrar huecos de medición |
| Estado por gas del equipo y ⚠ en el selector | `GET estado-gases`; `FE/ResumenGases.tsx`; `FE/BarraFiltros.tsx` | EP-02 | HU-35 Semáforo por gas del detector |
| Filtro Desde/Hasta al segundo | `5a0af49`; `service.ts:1130` (`rangoFechas`) | EP-02 | HU-36 Filtro de rango con hora |
| Preguntas frecuentes enlazadas al gráfico | `FE/Glosario.tsx:557-760` | EP-04 | HU-37 Preguntas frecuentes |
| Campana con los gases que alarmaron en el registro de la jornada | `FE/SeguridadJornadas.tsx:350-440` | EP-04 | HU-38 Aviso de alarmas en otros gases |
| Recomendación sobre deriva de cero con cifras | `asistente.service.ts:515-539` | EP-04 | HU-39 Comunicar deriva de cero |
| Script de cuenta invitada en un demo | `backend/scripts/crear-usuario-demo.ts`; `package.json` | EP-05 | HT-08 Alta de invitados en demos (revisar el rol por defecto) |
| Arreglo de `EChart` compartido (`replaceMerge` sin tooltip) | `frontend/components/cerro-verde/EChart.tsx`; `e6d73ea` | EP-05 | HT-09 Componente de gráfico compartido |

---

## 5. Cambios de modelo de datos y API

### 5.1 Migraciones nuevas

Las cuatro son **idempotentes** (`IF NOT EXISTS`), están registradas en el **runner manual** (`backend/scripts/run-migrations.ts:103-106`) y **no** están en el journal de Drizzle (`backend/drizzle/meta/_journal.json` sigue con 9 entradas, la última `0008`).

| N.º | Tabla | Cambio | Propósito |
|---|---|---|---|
| 0083 | `gas_importaciones` | `+ tipo_export varchar(30)` (nulo = desconocido) | Saber qué export era cada archivo, para la cobertura y los obligatorios. |
| 0084 | `gas_registro_seguridad` | `+ monitorista varchar(200)` + `UPDATE` que **mueve** `acompanante` → `monitorista` en las filas existentes | Separar a quien lleva el detector de quien acompaña. **Migra datos**. |
| 0085 | `gas_alarma_justificaciones` (**nueva**) | PK uuid; `programa_id` FK cascade; `equipo`, `gas`, `nivel` (`alta`/`baja`), `sentido` (`sobre`/`bajo`), `inicio timestamp`, `texto`, `creado_por`, `updated_at`; UNIQUE `(programa_id, equipo, gas, nivel, sentido, inicio)`; índice `(programa_id, equipo, inicio)` | Justificar una alarma concreta. |
| 0086 | `gas_lecturas` | `+ eventos text[] NOT NULL DEFAULT '{}'` + `UPDATE` que copia `evento` | Guardar todos los Event Type de la lectura. |

Esquema Drizzle actualizado: `backend/src/db/schema/monitoreo.ts` (`tipoExport`, `eventos`, `gasAlarmaJustificaciones`, `monitorista`).

Cambio de datos **fuera de migraciones**: `onApplicationBootstrap` ejecuta `marcarColaDeBump(null, null)` en cada arranque y pone `es_prueba = true` en lecturas de **todos los programas** (`service.ts:1506-1513`, `:1843`).

### 5.2 Endpoints

Todos siguen bajo `/monitoreo/analisis-datos` con `JwtAuthGuard` + `PermisosGuard` y el permiso **`campo:fichas_revisar`** (`controller.ts:44-45`).

| Método | Ruta | Estado | Detalle | Evidencia |
|---|---|---|---|---|
| POST | `importar-lote` | **Nuevo** | multipart `archivos`, hasta 12 archivos de 25 MB cada uno; rechaza el lote si faltan obligatorios | `controller.ts:166-180` |
| GET | `estado-gases` | **Nuevo** | query `equipo`*, `desde`, `hasta`; horas con datos y horas fuera por gas | `controller.ts:182-195` |
| GET | `cobertura` | **Nuevo** | aportes cubiertos y faltantes de lo ya importado | `controller.ts:197-200` |
| DELETE | `importaciones` | **Nuevo** | borra **todas** las importaciones y lecturas del programa; conserva umbrales y notas | `controller.ts:203-206` |
| PUT | `alarmas/justificaciones` | **Nuevo** | `GuardarJustificacionAlarmaGasDto` (texto vacío = borrar) | `controller.ts:230-233`; `BE/dto/guardar-justificacion-alarma-gas.dto.ts` |
| GET | `serie` | **Modificado** | se elimina el query `jornadaHoras`; la respuesta incluye `jornadaHoras` derivada, `huecos`, `huecosCubiertos` y el TWA ajustado | `controller.ts:65-80` |
| GET | `seguridad` | **Modificado (incompatible)** | `JornadaSeguridad.cruces` pasa a ser `alarmas: EpisodioAlarma[]` | `service.ts:519-537` |
| PUT | `seguridad` | **Modificado** | nuevo campo `monitorista` | `controller.ts:129`; DTO |
| POST | `importar` | **Modificado** | ahora rechaza un archivo suelto de Blackline si le faltan los otros obligatorios | `service.ts:1588-1593` |
| GET | `reporte` | **Modificado** | rango con hora (`rangoFechas`); alarmas de `sqlAlarmas` con justificación | `reporte.service.ts` |

---

## 6. Riesgos del relevamiento anterior y nuevos

| # | Riesgo | Estado | Evidencia |
|---|---|---|---|
| R1 | Fuga SM → CV | **Abierto** | Sin cambios en `programaId()` (`service.ts:1516-1521`) ni en `programa-contexto.ts`. Ahora alcanza también a los 5 endpoints nuevos, incluido el borrado total. |
| R2 | Fuga demo SM → CV real | **Empeoró** | `crear-usuario-demo.ts` crea cuentas en demos con rol `supervisor` por defecto (`backend/scripts/crear-usuario-demo.ts:40`), un rol que tiene `campo:fichas_revisar`. En un demo con plantilla SM, esa cuenta resuelve `'CV'`. |
| R3 | Ruta y API activas en CV real pese a `soloDemo` | **Abierto** | `CerroVerdeSidebar.tsx:89-91,111`; `inicioCV/page.tsx:34-46`. |
| R4 | Un solo permiso para todo | **Empeoró** | Ese mismo permiso ahora sirve también para vaciar el módulo (`controller.ts:203`). |
| R5 | Borrado físico sin auditoría | **Empeoró** | Nuevo borrado masivo (`service.ts:2476-2483`) protegido solo por `window.confirm` (`FE/page.tsx:375-380`). |
| R6 | Cambios de umbral sin rastro | **Abierto** | `service.ts:2487-2517`. |
| R7 | `gas_lectura_fuentes` sin `programa_id` | **Abierto** (sin cambios) | La nueva `gas_alarma_justificaciones` sí tiene `programa_id` (0085). |
| R8 | `Content-Disposition` con `equipo` sin escapar | **Abierto** | `reporte.service.ts:137-138` + `controller.ts:102`. |
| R9 | Datos personales enviados a Anthropic | **Empeoró** | Se suma `monitorista` (`asistente.service.ts:88,306`), que sale en `JSON.stringify(hechos)` (`:817`). |
| R10 | Inyección SQL | **Sin riesgo detectado** | `sqlAlarmas` recibe un `SQL` ya parametrizado (`service.ts:781`); `sql.raw` sigue limitado a alias constantes. |

**Riesgos nuevos**

| # | Riesgo | Severidad | Evidencia |
|---|---|---|---|
| RN1 | **Vaciar el módulo** con un clic, con el permiso de lectura y sin auditoría; combinado con R1, un usuario de SM podría vaciar los datos de CV. | Alta | `controller.ts:203-206`; `service.ts:2476-2483` |
| RN2 | Al arrancar, el backend **modifica lecturas de todos los programas** (`programa_id` nulo en `marcarColaDeBump`), sin registro de lo que cambió. | Media | `service.ts:1506-1513`, `:1793-1858` |
| RN3 | La migración 0084 **mueve datos** (`acompanante` → `monitorista`) de forma irreversible, sin copia previa. | Media | `backend/drizzle/0084_gas_registro_seguridad_monitorista.sql` |
| RN4 | Cambio incompatible en `GET seguridad` (`cruces` → `alarmas`): cualquier consumidor externo o caché del frontend antiguo se rompe. | Baja | `service.ts:519-537` |
| RN5 | **Jornada derivada del rango completo**: con un rango de varios días `periodo_min` se topa en 16 h, el TWA se divide entre 16 h y el límite se multiplica por 0,25 (Brief & Scala). El resultado no representa ningún turno real. | Media (cálculo) | `service.ts:2915-2921`, `:677-700`, `:2954-2956` |
| RN6 | La identidad de la alarma depende de los umbrales vigentes: si se cambian los límites, los tramos se recalculan y las justificaciones pueden quedar **huérfanas** sin aviso (el servicio no valida que la alarma exista). | Media | `service.ts:2630-2636`; 0085 |
| RN7 | El frontend ahora usa `xlsx ^0.18.5` para leer los archivos del usuario (`FE/detectar-export.ts:1`). Esa versión del registro npm tiene vulnerabilidades públicas conocidas (prototype pollution / ReDoS). **Verificar** con `npm audit`. | Baja/Media | `frontend/package.json` |
| RN8 | Regla de negocio fija: exigir los 3 exports de Blackline **bloquea** importar un export parcial real (p. ej. si la consola no generó el Device Report). | Media (operación) | `service.ts:148`, `:1591` |
| RN9 | Datos de personas en el repositorio: el script de demo trae de ejemplo un correo y un nombre (`crear-usuario-demo.ts:7-8`), y el comentario del reporte sigue con el nombre de una persona del cliente (`reporte.service.ts:14`). | Baja (privacidad) | ídem |
| RN10 | `EChart.tsx` (compartido por todo CV) cambió por necesidades de este módulo: puede afectar otras pantallas de CV. | Baja | `e6d73ea` |
| RN11 | El trabajo se integra a `main` sin pasar por `develop` (que quedó en `28031ac`). | Media (proceso) | §Elección de la nueva base |

---

## 7. Calidad

| Aspecto | 23-09 (`eac22e1`) | 28-09 (`34a5370`) |
|---|---|---|
| Tests del módulo (`npx jest src/modules/monitoreo/analisis-datos`) | 1 suite, 12 tests, 12 OK | **2 suites, 22 tests, 22 OK** (parser 15 + obligatorios/rangos 7) |
| Lint backend, archivos del módulo (`analisis-datos*.ts` + DTO de gas) | 292 errores (283 Prettier + 9 de reglas) | **374 errores (357 Prettier + 17 de reglas)** |
| Reglas (no Prettier) | `no-require-imports`, `no-base-to-string`, `no-unsafe-*`, `no-unused-vars` | Las mismas: `no-require-imports` (`reporte.service.ts:4`), `no-base-to-string` (`service.ts:1492`), `no-unsafe-*` (`service.ts:1518-1520`, `:3244-3250`), `no-unused-vars` (`service.ts:1783`) |
| Lint de otros archivos tocados | — | `schema/monitoreo.ts`: 618 (584 Prettier + 34 `no-unsafe-*`; compartido con fichas, no todo viene del delta). `crear-usuario-demo.ts`: 20. `run-migrations.ts`: 5. |
| Lint frontend (`FE/`, `analisis-datos.api.ts`, `EChart.tsx`) | 0 | **0** (exit 0) |
| `tsc` backend (módulo) | 0 | **0** |
| `tsc` frontend (módulo) | 9 × TS2307 (echarts no instalado) | 10: 9 × TS2307 `echarts/*` + 1 × TS7006 derivado (`EChart.tsx:120`). Todos se deben al **entorno** (echarts sin instalar en `node_modules`). |
| Tamaño | Servicio de 2 106 líneas; FE de 20 archivos | Servicio de **3 278**; FE de **30 archivos, 11 756 líneas** |
| TODO/FIXME | NO ENCONTRADO | NO ENCONTRADO |

Duplicación: se **resolvió** la del SQL de cruces entre la pantalla y el PDF (`sqlAlarmas`, `service.ts:781`). Aparece una **nueva**: la detección de exports está copiada del backend al frontend (`FE/detectar-export.ts:5-10` lo reconoce).

---

## 8. Pantallas nuevas o modificadas (para capturas y manual)

1. **Selector de marca** antes de subir: Blackline / Crowcon / Hanwei ("Próximamente") (`FE/SelectorMarca.tsx`). **Nueva.**
2. **Ventana "Subir archivos"**: una casilla por export, con la etiqueta Obligatorio/Opcional, detección automática y aviso de lo que falta por equipo (`FE/ModalSubirArchivos.tsx`; `FE/page.tsx:590`). **Nueva.**
3. **Resumen del lote** en el mensaje de importación (`FE/ResumenLote.tsx`; `FE/page.tsx:319`). **Nuevo.**
4. **Estado vacío** rediseñado (`FE/EstadoVacio.tsx`).
5. **Lista de importaciones** con **"Limpiar todo"** y su confirmación (`FE/ListaImportaciones.tsx:64`; `FE/page.tsx:375`).
6. **Checklist de cobertura de exports** (`FE/CoberturaExports.tsx`). **Nuevo.**
7. **Preguntas frecuentes** (enlazan al gráfico) y **glosario de archivos a una sola columna** (`FE/Glosario.tsx:557-760`; `FE/page.tsx:637-643`).
8. **Barra de filtros**: Desde/Hasta con fecha y hora al segundo, ⚠ en los gases con horas fuera y eje «Auto» (`FE/BarraFiltros.tsx`).
9. **Resumen por gas del equipo** (`FE/ResumenGases.tsx`; `FE/page.tsx:673`). **Nuevo.**
10. **Banner de peligro / "sin peligro"** y frase de alarma (`FE/BannerPeligro.tsx`; `FE/page.tsx:681-705`).
11. **KPIs**: TWA con la jornada medida, mínimo con "deriva del cero, no gas"; editor de límites con "copiar estándar" y nombres coherentes (O₂ mínimo/máximo) (`FE/KpiGrid.tsx`).
12. **Gráfico principal**: vista **"Lectura instantánea"** (reemplaza "Cada 5 min"), pestañas de límites **estándar / equipo**, huecos con línea gris punteada y "Detector apagado", un solo PELIGRO parpadeante, flechas hacia el máx./mín. fuera del zoom y clave del gráfico rehecha (`FE/grafico.ts`, `FE/marcadores.ts`, `FE/ClaveGrafico.tsx`, `FE/AvisoHuecos.tsx`; `FE/page.tsx:753-845`).
13. **Comparar orígenes**: aclaración por archivo y huecos cubiertos por otro archivo (`FE/ComparacionOrigenes.tsx`).
14. **Exposición de la jornada**: **ya no tiene el selector 8 h / 12 h**; alertas pulsantes, pines de pico, media móvil y peor valor con zoom, leyenda que oculta las marcas y "bump test" en lugar de "calibración" (`FE/GraficoExposicion.tsx`, `FE/grafico-exposicion.ts`).
15. **Detalle hora a hora**: nota técnica arriba (`FE/TablaHoras.tsx:98-103`).
16. **Registro de la jornada** (el mayor cambio): "Trabajador · portador del detector", horas autocompletadas, lista de alarmas del gas con **"Justificar esta alarma"**, "todo en orden este día", **campana** con los gases que saltaron (`FE/SeguridadJornadas.tsx`).
17. **Asistente IA**: el aviso solo aparece con el motor IA (`FE/AsistenteIA.tsx`, diff).
18. **PDF**: columna "Trabajador"; cada alarma con inicio, fin, forma de cierre, duración, eventos y justificación (`reporte.service.ts`).

---

## 9. Preguntas abiertas

### 9.1 Estado de las 15 anteriores

| # | Pregunta | Estado |
|---|---|---|
| 1 | ¿Qué programas usarán el módulo? | Abierta |
| 2 | Roles por acción | Abierta (y más urgente por RN1) |
| 3 | ¿Límites por programa, equipo o zona? ¿Historial? | Abierta |
| 4 | Definición de STEL/TWA y norma citada | **Resuelta en el código** (STEL móvil de 15 min; TWA normalizado a la jornada medida + Brief & Scala), **falta validarla con negocio**. La norma citada sigue inconsistente (`FE/Glosario.tsx:83` frente a `service.ts:883`). |
| 5 | Cadencia mínima: ¿rechazar o advertir? | Abierta (se exige el juego de exports, pero no una cadencia) |
| 6 | ¿Conservar el archivo original? | Abierta |
| 7 | Exports de Hanwei / MSA | Abierta (la UI ya anuncia Hanwei) |
| 8 | Metadatos obligatorios del equipo | Abierta |
| 9 | Excepción de la vista de flota | Abierta |
| 10 | Alcance del "¿qué pasaría si?" | Abierta |
| 11 | ¿Autorización para enviar nombres a Anthropic? | Abierta (y se envía un nombre más) |
| 12 | Protocolo GCpr004 | Abierta |
| 13 | ¿Cómo se identifica el detector Crowcon? | Abierta |
| 14 | ¿PDF firmado y versionado? | Abierta |
| 15 | ¿Migrar los datos actuales o partir de cero? | Abierta (la 0084 ya migró datos existentes) |

Ninguna se cerró del todo. La 4 quedó resuelta técnicamente y pendiente de aprobación.

### 9.2 Preguntas nuevas

16. ¿Es aceptable el ajuste **Brief & Scala** al límite de TWA? ¿Lo exige o lo admite la norma del cliente?
17. Con un rango de **varios días**, ¿cómo se define la jornada? ¿Por día o por turno? (RN5)
18. ¿Siempre hay que exigir los **3 exports** de Blackline, o debe haber una forma de importar un juego incompleto con aviso? (RN8)
19. ¿Debe existir **"Limpiar todo"** en producción? ¿Quién puede usarlo y cómo se audita? (RN1)
20. La interpretación de los límites del export como **"dos techos"** cuando Low > High, ¿está confirmada con Blackline o con el cliente?
21. ¿La **cola de 5 min tras el bump** es un criterio aprobado por higiene industrial?
22. ¿La **justificación de alarma** necesita autor visible, fecha o aprobación? ¿Qué pasa con las justificaciones cuando cambian los límites y la alarma desaparece? (RN6)
23. ¿El **corte de 10 min** entre alarmas y el cierre "medido" a ≤60 s están validados?
24. ¿Quién debe recibir las cuentas invitadas de los demos y con qué rol? (R2)
25. ¿Cuándo se sincroniza `develop` con `main` y qué rama es la oficial para las entregas? (RN11)

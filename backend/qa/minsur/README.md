# QA · Minsur

Tablero **MIN** (MINSUR - SIGMA). Módulo **Análisis de Datos de Gases**. Las reglas
están en [`../_marco/README.md`](../_marco/README.md). El relevo detallado está en
[`_trabajo/SIGUIENTE_SESION.txt`](_trabajo/SIGUIENTE_SESION.txt) y
[`_trabajo/CONTEXTO_ENTREGABLES.md`](_trabajo/CONTEXTO_ENTREGABLES.md).

## Estado al 09/10/2026 · cierre del MIN Sprint 2

Los **seis defectos están corregidos** y tienen el **visto bueno de QA** (Jorge Luis
Sacayco Rojas, 09/10/2026). Las seis historias del sprint que no tenían caso ya lo
tienen y están aprobadas. Evidencias:
[`03_Evidencias/Evidencia_correccion_defectos_2026-10-09.html`](03_Evidencias/Evidencia_correccion_defectos_2026-10-09.html) y
[`03_Evidencias/Evidencia_MIN_Sprint2_2026-10-09.html`](03_Evidencias/Evidencia_MIN_Sprint2_2026-10-09.html).

- Casos: **52 aprobados, 0 fallidos y 0 pendientes** (CP-048 a CP-052 son nuevos).
- Los cuatro críticos (CP-015, CP-020, CP-027 y CP-051) están aprobados.
- RTM: **34 requisitos aprobados** (RQ-30 a RQ-34 son de las historias del sprint).
- Jest del módulo: 145/145 en verde, sin ningún `it.failing`.
- **Criterios de salida: se cumplen 4 de 5.** Falta el ciclo de estrés, que necesita
  que el Product Owner acuerde las metas (Plan §9).

| Defecto | Qué se cambió |
|---|---|
| DEF-01 | SIG-29: permiso `campo:gases_configurar` (migración `0109`) en umbrales, justificaciones y sus controles de edición; reemplaza `campo:umbrales_editar` de `0106`. |
| DEF-02 | `b2faa92`: el TWA de cada día se reparte sobre su propia jornada. |
| DEF-03 | La API y el formulario exigen el trabajador portador. |
| DEF-04 | La API y el formulario exigen «comunicado a» cuando hubo evacuación. |
| DEF-06 | Botón «Exportar a Excel» en «Detalle hora a hora» (`exportar-horas.ts`). |

## MIN Sprint 2 · cada historia con su caso

| Clave | Historia | Caso | Cómo se verificó | Estado |
|---|---|---|---|---|
| MIN-9 | HU-02 · Importar exportaciones de Crowcon | CP-006 | `qa-cp-importacion.spec.ts` | Aprobado |
| MIN-18 | HU-07 · Eliminar una importación | CP-034 | `qa-cp-importacion.spec.ts` | Aprobado |
| MIN-17 | HU-30 · Vaciar las importaciones del módulo | RQ-25 | `qa-cp-importacion.spec.ts` | Aprobado |
| MIN-32 | HU-36 · Filtrar el rango con fecha y hora | CP-033, CP-044 | Navegador | Aprobado |
| MIN-54 | HT-03 · Permisos propios del módulo | CP-035, CP-036 | Navegador y API con un usuario supervisor; `modulo-activo.guard.spec.ts` | Aprobado |
| MIN-39 | HU-17 · Auditar cambios de límites | CP-048 | `qa-cp-sprint2.spec.ts` (5) y navegador | Aprobado |
| MIN-53 | HT-02 · Aislamiento por programa activo | CP-051 | Navegador y API con un usuario de Minsur contra datos de CV | Aprobado |
| MIN-52 | HT-01 · Separar el módulo de Cerro Verde | CP-052 | Base, API y navegador | Aprobado (sin criterios en Jira: se probó el título) |
| MIN-55 | HT-08 · Revisar el alta de invitados en demos | CP-049 | `qa-cp-sprint2.spec.ts` (3) | Aprobado |
| MIN-56 | HT-11 · Procesos de arranque sin tocar otros programas | CP-050 | `qa-cp-sprint2.spec.ts` (2) | Aprobado |
| MIN-57 | HT-12 · Actualizar la librería xlsx del frontend | CP-028 | La exportación de CP-028 usa xlsx 0.20.3 | Aprobado por regresión |

**Usuario de prueba.** CP-035 y CP-051 se ejecutaron con `qa.cp035.supervisor@sigma.test`
(rol supervisor, solo Minsur), creado en la base **local** para esto.

**CP-036 se actualizó el 09/10.** Esperaba 15 endpoints y HU-17 agregó el 16.º. No
es un defecto: las aserciones de seguridad del mismo caso confirman que el
endpoint nuevo también queda cerrado sin sesión.

## Motor estadístico y asistente con Gemini (12/10/2026, sin historia en Jira)

Doce casos nuevos, **CP-053 a CP-064**, automatizados en `qa-cp-ia.spec.ts` y
`qa-cp-estadistica.spec.ts` y en verde. CP-030, CP-031 y CP-036 se ajustaron (el
módulo pasa de 16 a 18 endpoints). Detalle y requisitos propuestos (RQ-35 a RQ-39) en
[`_trabajo/CASOS_ANALISIS_ESTADISTICO_IA.md`](_trabajo/CASOS_ANALISIS_ESTADISTICO_IA.md).
Falta registrarlos en el libro y la RTM con su clave Jira.

## SIG-737 · HU-19 · Registrar la jornada (14/10/2026)

Historia del tablero SIG sobre el módulo de gases. Hasta que se decida dónde
viven los casos de EP-02 (ver `../sigma/README.md`), quedan aquí con la clave SIG
anotada. Los criterios 1 y 2 ya los cubrían CP-024 y CP-025; esto cierra el resto.

| Clave | Criterio | Qué se cambió | Caso | Estado |
|---|---|---|---|---|
| SIG-776 | 3 · Inicio posterior al fin | La API lo rechaza y el formulario deshabilita «Guardar jornada» con el motivo. Inicio igual a fin sí se acepta. | CP-065 | Pendiente: se ejecuta al cierre del sprint (`qa-cp-registro.spec.ts`, 3) |
| SIG-776 | 4 · Evacuación sin sus horas | Con evacuación marcada, la API y el formulario exigen la hora de evacuación y la de comunicación; los dos campos llevan «obligatorio» y la jornada guardada sin ellas cuenta como pendiente. | CP-066 | Pendiente: se ejecuta al cierre del sprint (`qa-cp-registro.spec.ts`, 4) |
| SIG-776 | 5 · «Copiar estas horas» | Botón con borde y las horas en el rótulo («Copiar estas horas · 05:35–18:23»), siempre visible; reemplaza al enlace «Volver a las horas del detector», que solo salía tras editar. La primera versión era un enlace gris dentro de la frase y QA no lo encontró. | CP-067 | Pendiente: se ejecuta al cierre del sprint (navegador) |
| SIG-778 | Verificación | CP-065 a CP-067 registrados en el libro y la RTM; la ejecución oficial es dos días antes de cerrar el sprint. | CP-065, CP-066, CP-067 | Pendiente |

El criterio 4 se exige siempre que se marque evacuación, no solo cuando hubo
alarma alta: una evacuación sin hora no sostiene el aviso en ningún caso. Una
jornada que cruce la medianoche no se puede declarar en un solo día: las
jornadas se agrupan por día calendario.

**Registrado el 14/10/2026, sin ejecutar.** CP-065 a CP-067 están en
`02_Casos_de_Prueba/Casos_de_Prueba.xlsx` (filas 54 a 56) en estado **Pendiente**.
En la RTM, RQ-15 pasa a CP-023, CP-024, CP-065 y CP-067, en **Parcial (2/4)**, y
RQ-16 pasa a CP-025 y CP-066, en **Parcial (1/2)**. Las dos quedan con la clave
SIG-737. La ejecución oficial es dos días antes de cerrar el sprint; al aprobarlos,
RQ-15 y RQ-16 vuelven a **Aprobado**. Del libro faltan aún CP-053 a CP-064
(asistente con IA y motor estadístico).

> **⚠ Pendiente de decidir antes de ejecutar:** es posible que se elimine uno de
> CP-065, CP-066 o CP-067. Si se elimina, hay que:
> 1. Borrar su fila en `02_Casos_de_Prueba/Casos_de_Prueba.xlsx` y ajustar el rango
>    de las fórmulas de la hoja Resumen (hoy `A2:A56`).
> 2. Quitarlo de «Casos que lo cubren» en la RTM y corregir el estado: RQ-15 pasa a
>    `Parcial (2/3)` y RQ-16, si se quita CP-066, vuelve a `Aprobado` con solo CP-025.
> 3. Quitar el caso en esta tabla y, si es CP-065 o CP-066, su `describe` en
>    `qa-cp-registro.spec.ts`.

## SS-15 · HU-08 · Operar el módulo de gases en el espacio de Minsur

Ticket vigente: **SS-15**. QA vigente: **SS-252**, retest **CP-318 / DEF-38**.
Los identificadores SIG-58 / HU-34, SIG-298..300 y CP-068..070 que se conservan
debajo corresponden a la entrega histórica del 17/11/2026; no son el ticket ni
el veredicto actuales. La correspondencia vigente está en
[la trazabilidad SS-15](../../docs/ss-15-trazabilidad.md).

Historia del tablero SIG sobre el módulo de gases; sus casos quedan aquí, con la
clave SIG anotada, igual que HU-19.

**Equivalencia de tablero.** En el tablero SS la misma historia es **SS-15 · HU-08**
(subtarea QA SS-252). La ronda 1 de SS-15 (30/11/2026, `develop` d5a41f8e) probó el
comando `habilitar-minsur-gases.mjs`, la reversión 0130, la API y la pantalla en la
carpeta de la plataforma, porque el código es compartido: `SIG:CP-307` a `SIG:CP-318`
y `SIG:RG-115` (RQ-107 a RQ-109 de `sigma/`), 11/12 aprobados, **NO APTO** por
`SIG:DEF-38` («Proyecto demo» en el menú del espacio Minsur). Aquí RQ-40 los cita sin
copiarlos; CP-068 a CP-070 siguen pendientes de ejecutar en este libro.

| Clave | Subtarea | Qué se cambió | Caso | Estado |
|---|---|---|---|---|
| SIG-298 | T01 · Espacio y gases por configuración | La norma con que nacen los límites deja de ser un `if` sobre el código `MINSUR`: es `programas.norma_gases` (migración `0129`), se elige en Detalles del panel del espacio o con `PATCH /configuracion-espacio/:codigo` y el catálogo sale de `GET /configuracion-espacio/normas-gases`. MINSUR queda con SSOst0026 6.1.5.A. | CP-068 | Pendiente |
| SIG-299 | T02 · Migrar los datos de la copia de CV | Migración `0130`: copia a MINSUR las diez tablas `gas_*` de CV, fusiona las lecturas con el mismo hash, conserva la configuración que MINSUR ya tenía, anota cada fila en `gas_migracion_espacio` y borra de CV lo trasladado. Tiene `.down.sql`. | CP-069 | Pendiente |
| SIG-300 | T03 · Trazabilidad y soloDemo | RTM: RQ-40 nuevo y la columna Origen de las filas SSOst0026 pasa a «Norma del espacio Minsur (…)»; la Portada ya no atribuye los criterios a Cerro Verde. Casos CP-068 a CP-070 en el libro (filas 57 a 59). `soloDemo` no queda en el frontend; se quitó el último comentario que lo citaba. | CP-070 | Pendiente |

Numeración: RQ-35 a RQ-39 y CP-053 a CP-064 siguen reservados para el asistente
con IA, por eso HU-34 toma RQ-40 y CP-068.

En la base local del 17/11 la migración trasladó 1 447 filas: 714 lecturas
fusionadas y 1 copiada, 5 importaciones, 715 fuentes, 7 límites copiados y 3
conservados, 1 detector y 1 registro de jornada conservados. CV quedó sin filas
de gases. La reversión se probó y devolvió los conteos iniciales.

> **⚠ Riesgo para el PO:** «su norma» hoy es SSOst0026, el estándar que traía la
> copia de Cerro Verde. Si Minsur tiene una propia, hay que cargarla en
> `NORMAS_GASES` y elegirla en el espacio; los límites ya sembrados no se tocan
> solos.

## Lo que falta

1. Acordar con el Product Owner las nueve metas de estrés, o dejar firmada la aceptación del riesgo (Plan §11).
2. Completar en la columna **Clave Jira** de la RTM las referencias marcadas `MIN-?`.
   Ojo: el **HT-12 de la RTM (RQ-18, exportar a Excel) no es el HT-12 de Jira**
   (MIN-57, la librería xlsx).

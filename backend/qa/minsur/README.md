# QA · Minsur

Tablero **MIN** (MINSUR - SIGMA). Módulo **Análisis de Datos de Gases**. Las reglas
están en [`../_marco/README.md`](../_marco/README.md). El relevo detallado está en
[`_trabajo/SIGUIENTE_SESION.txt`](_trabajo/SIGUIENTE_SESION.txt) y
[`_trabajo/CONTEXTO_ENTREGABLES.md`](_trabajo/CONTEXTO_ENTREGABLES.md).

## Estado al 09/10/2026 · corte del MIN Sprint 2

- Casos: **54 de 54 aprobados**, 0 fallidos y 0 pendientes. Los cuatro críticos
  (CP-015, CP-020, CP-027 y CP-052) están aprobados.
- RTM: **35 de 35 requisitos** cubiertos y aprobados.
- Jest: **211 de 211** en verde en 19 suites del backend, ninguna en `it.failing`. Cada historia
  se corre además por separado con `npm run test:por-hu` (un reporte HTML por historia en `03_Evidencias/MIN_Sprint2_por_historia/`).
- Estrés: **9 de 9 ejecutados contra metas acordadas**; 8 aprobados y PE-05 fallido.
- Defectos: DEF-01 a DEF-07 corregidos; **DEF-08 abierto** (severidad media, PE-05).
- Tasa de defectos: **9,3 %** (5 sobre 54 casos ejecutados).
- **Criterios de salida: se cumplen los 5.** Falta la firma de QA.

| Defecto | Qué se cambió |
|---|---|
| DEF-01 | Permiso `campo:umbrales_editar` (migración `0106`) en `PUT umbrales/:gas` y en el botón «Configurar límites». |
| DEF-02 | `b2faa92`: el TWA de cada día se reparte sobre su propia jornada. |
| DEF-03 | La API y el formulario exigen el trabajador portador. |
| DEF-04 | La API y el formulario exigen «comunicado a» cuando hubo evacuación. |
| DEF-05 | `cobertura()` vuelve a aplicar `faltantesBlackline` sobre lo guardado. |
| DEF-06 | Botón «Exportar a Excel» en «Detalle hora a hora» (`exportar-horas.ts`). |
| DEF-07 | `marcarColaDeBump()` con `WITH … AS MATERIALIZED`: importar un detector nuevo deja de tardar minutos. |
| DEF-08 | **Abierto.** Con 20 usuarios y jornadas a 10 s, el p95 de la pantalla es 4,95 s. Pide una decisión de diseño. |

## MIN Sprint 2 · qué tiene prueba

| Clave | Historia | Caso | Estado |
|---|---|---|---|
| MIN-9 | HU-02 · Importar exportaciones de Crowcon | CP-006 | Aprobado |
| MIN-18 | HU-07 · Eliminar una importación | CP-034 | Aprobado |
| MIN-17 | HU-30 · Vaciar las importaciones del módulo | **CP-054** (RQ-25) | Aprobado |
| MIN-32 | HU-36 · Filtrar el rango con fecha y hora | CP-033, CP-044 (RQ-24) | Aprobado |
| MIN-39 | HU-17 · Auditar cambios de límites | **CP-048** (RQ-30) | Aprobado |
| MIN-52 | HT-01 · Separar el módulo de Cerro Verde | **CP-051** (RQ-31) | Aprobado |
| MIN-53 | HT-02 · Aislamiento por programa activo | **CP-052** (RQ-32) | Aprobado |
| MIN-54 | HT-03 · Permisos propios del módulo | CP-035, CP-036 (RQ-27) | Aprobado |
| MIN-55 | HT-08 · Alta de invitados en demos | **CP-049** (RQ-33) | Aprobado |
| MIN-56 | HT-11 · Procesos de arranque sin tocar otros programas | **CP-050** (RQ-34) | Aprobado |
| MIN-57 | HT-12 · Actualizar la librería xlsx del frontend | **CP-053** (RQ-35) | Aprobado |

Las pruebas de CP-048, CP-049, CP-050, CP-052, CP-054 y DEF-07 están en
`src/modules/monitoreo/qa-cp-sprint2.spec.ts`. Las comprobaciones de API de CP-035, CP-051 y
CP-052 están en `scripts/qa-aislamiento-minsur.mjs`.

## Lo que queda

1. **Firma de QA** sobre la ejecución del 09/10 y sobre DEF-01 a DEF-07.
2. **DEF-08**: elegir la corrección (caché de la serie o una sola consulta) y repetir PE-05
   en el servidor con un volumen real. Si sale sin corregir, el Product Owner lo acepta en el Plan §11.
3. **Claves de Jira** en la RTM: las historias sin clave conocida siguen como `MIN-?`. No se
   inventan (marco §2): hay que copiarlas del tablero. Ojo: el **HT-12 de RQ-18** (exportar a
   Excel) **no es el HT-12 de Jira** (MIN-57, la librería xlsx, que es RQ-35).

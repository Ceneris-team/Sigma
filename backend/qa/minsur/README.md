# QA · Minsur

Tablero **MIN** (MINSUR - SIGMA). Módulo **Análisis de Datos de Gases**. Las reglas
están en [`../_marco/README.md`](../_marco/README.md). El relevo detallado está en
[`_trabajo/SIGUIENTE_SESION.txt`](_trabajo/SIGUIENTE_SESION.txt) y
[`_trabajo/CONTEXTO_ENTREGABLES.md`](_trabajo/CONTEXTO_ENTREGABLES.md).

## Estado al 09/10/2026 · defectos corregidos

Los **seis defectos están corregidos** y verificados con pruebas automáticas
(174/174 en verde, sin ningún `it.failing`). Lo ejecutó desarrollo y falta la firma
de QA. El detalle está en
[`03_Evidencias/Evidencia_correccion_defectos_2026-10-09.html`](03_Evidencias/Evidencia_correccion_defectos_2026-10-09.html).

- Casos: **46 aprobados, 0 fallidos y 1 pendiente**. CP-035 solo espera su paso en
  navegador; CP-028 lo pasó el 09/10.
- Los tres críticos (CP-015, CP-020 y CP-027) están aprobados.
- RTM: 28 aprobados, 1 parcial (RQ-27) y 0 fallidos.
- **Criterios de salida: se cumplen 4 de 5.** Falta el ciclo de estrés, que necesita
  que el Product Owner acuerde las metas (Plan §9).

| Defecto | Qué se cambió |
|---|---|
| DEF-01 | Permiso `campo:umbrales_editar` (migración `0106`) en `PUT umbrales/:gas` y en el botón «Configurar límites». |
| DEF-02 | `b2faa92`: el TWA de cada día se reparte sobre su propia jornada. |
| DEF-03 | La API y el formulario exigen el trabajador portador. |
| DEF-04 | La API y el formulario exigen «comunicado a» cuando hubo evacuación. |
| DEF-06 | Botón «Exportar a Excel» en «Detalle hora a hora» (`exportar-horas.ts`). |

Hasta el 09/10, los entregables de `01_` a `05_` eran el **corte del 30/09/2026**.

## MIN Sprint 2 · qué tiene prueba y qué no (09/10)

Corrida del 09/10: 10 suites y 162 pruebas, todas en verde, después de actualizar
CP-036 (ver la nota bajo la tabla).

| Clave | Historia | Prueba automática | Estado de QA |
|---|---|---|---|
| MIN-9 | HU-02 · Importar exportaciones de Crowcon | CP-006 en `qa-cp-importacion.spec.ts` | Aprobado en el corte del 30/09 |
| MIN-18 | HU-07 · Eliminar una importación | CP-034 en `qa-cp-importacion.spec.ts` | Aprobado en el corte del 30/09 |
| MIN-17 | HU-30 · Vaciar las importaciones del módulo | Cubierto dentro de RQ-25 | Aprobado en el corte del 30/09 |
| MIN-32 | HU-36 · Filtrar el rango con fecha y hora | RQ-24 | **Parcial (1/2)** desde el 30/09 |
| MIN-39 | HU-17 · Auditar cambios de límites | Solo CP-036: el endpoint `umbrales/:gas/historial` exige sesión | **Sin caso funcional.** Falta probar que se registra quién, cuándo y de cuánto a cuánto. |
| MIN-52 | HT-01 · Separar el módulo de Cerro Verde | — | **Sin caso** |
| MIN-53 | HT-02 · Aislamiento por programa activo | `proyecto-del-programa.guard.spec.ts`, `programa-contexto.middleware.spec.ts` | Unitario en verde; **falta el caso de aislamiento con datos de Minsur** (marco §1) |
| MIN-54 | HT-03 · Permisos propios del módulo | `modulo-activo.guard.spec.ts` | Unitario en verde. **No cierra `MIN:DEF-01`** (CP-035, permiso de configuración): son cosas distintas. |
| MIN-55 | HT-08 · Revisar el alta de invitados en demos | — | **Sin caso** |
| MIN-56 | HT-11 · Procesos de arranque sin tocar otros programas | — (se borró `calibracion-alert.service.spec.ts` junto con el cron) | **Sin caso** |
| MIN-57 | HT-12 · Actualizar la librería xlsx del frontend | — | **Sin caso.** Hace falta una regresión de exportar a Excel. |

**CP-036 se actualizó el 09/10.** Esperaba 15 endpoints y HU-17 agregó el 16.º. No
es un defecto: las aserciones de seguridad del mismo caso confirman que el
endpoint nuevo también queda cerrado sin sesión.

## Lo que falta para un corte del Sprint 2

1. Casos para HU-17, HT-01, HT-08, HT-11 y HT-12, y el caso de aislamiento con datos de Minsur.
2. Ejecutar en navegador el paso de pantalla de CP-035, y que QA firme los seis defectos.
3. Completar en la columna **Clave Jira** de la RTM las 36 referencias marcadas
   `MIN-?`. Ojo: el **HT-12 de la RTM (RQ-18, exportar a Excel) no es el HT-12 de
   Jira** (MIN-57, la librería xlsx).
4. Acordar con el Product Owner las nueve metas de estrés, o dejar firmada la aceptación del riesgo (Plan §11).

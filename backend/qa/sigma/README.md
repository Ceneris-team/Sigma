# QA · Plataforma SIGMA

Tablero **SIG** (SIGMA-SAAS). Lo que comparten todos los proyectos. Las reglas
están en [`../_marco/README.md`](../_marco/README.md).

**Estado: sin ciclo de pruebas.** El SIGMA Sprint 1 va del 12 al 23 de octubre de 2026.

## Alcance del Sprint 1

Lo que se ve en el backlog del tablero al 09/10. Falta confirmar en Jira la lista
completa de 13 actividades y la clave padre de las subtareas.

| Clave | Historia | Epic | Nota de QA |
|---|---|---|---|
| SIG-27 | HU-01 · Calcular el TWA de cada jornada | EP-02 Análisis | Ya hay código: `b2faa92` corrige `MIN:DEF-02`. Hay que decidir si el caso es de aquí o de Minsur (ver abajo). |
| SIG-31 | HU-02 · Consultar alarmas por rango horario (subtareas SIG-190 a SIG-193) | EP-02 Análisis | **Pasa** (23/10): los 8 criterios cumplen; el 8 se validó con el export real de Blackline (OBS-11 cerrada), SIG-193 Listo. `qa-hu02-alarmas-rango.spec.ts` 35/35 y 1 `todo` (CA8, validado a mano). CP-014 a CP-022, RQ-10 a RQ-17. `DEF-07` (fecha inexistente → 500) corregido y cerrado. Evidencia `03_Evidencias/SIG-193_HU-02_Sprint1_2026-10-23.md`. |
| SIG-33 | HU-04 · Registrar el destinatario de la comunicación de evacuación | EP-02 Análisis | Es el arreglo de `MIN:DEF-04` (CP-025). |
| SIG-37 | HU-09 · Exportar las alarmas por rango a Excel | EP-02 Análisis | **Pasa** (23/10): los 3 criterios cumplen, sin defectos. `qa-cp028-export-alarmas.spec.ts` 15/15, regresión del módulo 360/360 y pasada con el export real de Blackline (O₂ 06:39:14→06:39:28 en las dos hojas del Excel). CP-028 y RQ-18 aprobados en este libro (no son los de `minsur/`, que son la tabla hora a hora); SIG-214 a SIG-217 Listo. Sin probar el clic de descarga en el navegador. Evidencia `03_Evidencias/SIG-217_HU-09_Evidencia_2026-10-23.pdf` y `.md` (antes `SIG-37_HU-09-T03_Sprint1_2026-10-22.md`). |
| SIG-36 | HU-15 · Bloquear temporalmente los intentos fallidos de acceso | EP-08 Identidad | Plataforma pura. |
| SIG-30 | HT-07 · Elaborar el plan de pruebas y automatización | EP-03 Documentación | Es este entregable. |
| SIG-184 | HU-05-T03 · Auditar los cambios de umbral | subtarea de SIG-29 | Cerca de `MIN-39` (HU-17); no duplicar casos. |
| SIG-822 | HU-16 · Configurar límites de SIGMA (subtareas SIG-771 a SIG-774) | EP-02 Análisis | **No pasa** (22/10): criterio 2 sin cumplir, `DEF-02` a `DEF-05`. `qa-hu16-limites.spec.ts` 31/31 en verde, 4 por `it.failing`. CP-006 (pantalla) fallido. Evidencia `03_Evidencias/SIG-822_HU-16_Sprint1_2026-10-22.md`. |
| SIG-824 | HU-19 · Registrar la jornada (SSOst0026) (subtareas SIG-775 a SIG-778) | EP-02 Análisis | **Pasa** (22/10): los 5 criterios en API y pantalla. `qa-hu19-jornada.spec.ts` 34/34, sin `it.failing`. CP-008 a CP-013 aprobados, RQ-05 a RQ-09 aprobados. `DEF-06` (fecha inexistente → 500), `OBS-04` (día sin lecturas) y `OBS-05` (orden de la evacuación) corregidos y cerrados el mismo día. Evidencia `03_Evidencias/SIG-824_HU-19_Evidencia_2026-10-22.pdf`. |
| SIG-205 | HT-03-T04 · Probar accesos a espacios habilitados y no habilitados | subtarea de SIG-34 | Caso de aislamiento, crítico. Ejecutado el 22/10: 94/94, los 4 criterios del padre cumplen. Evidencia `03_Evidencias/SIG-34_HT-03-T04_Sprint1_2026-10-22.md`. |
| SIG-34 | HT-03 · Restringir el acceso al módulo de gases por espacio (subtareas SIG-202 a SIG-205, QA SIG-830) | EP-02 Análisis | **Pasa** (23/10): los 4 criterios cumplen, sin defectos. 106/106 (`qa-ht03` + `modulo-activo.guard`); tres mutaciones detectadas; la página comprobada por HTTP real (CV y SM 404, MINSUR 200). CP-023 a CP-026, RQ-19 a RQ-22 aprobados (RQ-18 queda para HU-09). `OBS-12` (el proxy falla abierto) y `OBS-13` (su prueba no corre en CI) abiertas, no bloquean. Evidencia `03_Evidencias/SIG-830_HT-03_Sprint1_2026-10-23.md`. |

### Decisión pendiente: Análisis de Datos en SIG

Cuatro historias del EP-02 (TWA, alarmas por rango, destinatario de evacuación
y Excel) **son el módulo de gases**, que hoy prueba `minsur/`. Por la regla del
marco, el caso va donde vive el código:

- Si el módulo pasa a ser **común a varios proyectos**, sus casos se mudan aquí
  y `minsur/` los cita como `SIG:CP-nnn`.
- Si sigue siendo **de Minsur** y solo se planifica en SIG, los casos quedan en
  `minsur/` con la clave SIG anotada.

Hasta decidirlo, no se escribe ningún caso de EP-02 en esta carpeta.

## Entregables

| Carpeta | Estado |
|---|---|
| `01_Plan_de_Pruebas/` | Versión 1.1 del 23/10 (revisión por pares: tipos de prueba y criterios de suspensión): `SIGMA_PlanDePruebas_v1.1.docx` (SIG-30); la v1.0 del 21/10 se conserva. Datos sintéticos en `backend/fixtures/qa-sigma/` (v1.1, SIG-188: 24 pruebas en `qa-ht07-datos-prueba.spec.ts`, evidencia `03_Evidencias/SIG-188_HT-07-T03_Sprint1_2026-10-23.md`). SIG-189 validó el plan el 23/10 y el Product Owner lo aprobó: 4 criterios cumplen (el 2 en el papel), OBS-09 corregida (CI ampliado), OBS-10 pendiente (fuera de los criterios); `03_Evidencias/SIG-189_HT-07_Evidencia_2026-10-23.pdf`. Playwright y facturación aún no existen en el repo |
| `02_Casos_de_Prueba/` | CP-001 a CP-007 de HU-16 (SIG-822) y CP-008 a CP-013 de HU-19 (SIG-824); falta el resto del sprint |
| `03_Evidencias/` | Prueba de estrés del 14/10 con k6: `Informe_Prueba_de_Estres_SIGMA_k6_2026-10-14.html` y sus datos en `estres_k6_2026-10-14/` (`npm run test:estres:k6`) |
| `04_Defectos/` | `DEF-02` a `DEF-05` (HU-16), `DEF-06` (HU-19, cerrado), `OBS-02` a `OBS-05`; `DEF-01` y `OBS-01` siguen reservados para estos: la prueba de estrés propone `SIG:DEF-01` (login 500 con el pool de conexiones frío) y `SIG:OBS-01` (rechazo de conexiones desde 300 usuarios sin pausa) |
| `05_Matriz_Trazabilidad_RTM/` | RQ-01 a RQ-04 de HU-16 y RQ-05 a RQ-09 de HU-19; falta el resto del sprint |

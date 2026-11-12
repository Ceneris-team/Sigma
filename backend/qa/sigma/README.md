# QA · Plataforma SIGMA

Tablero **SIG** (SIGMA-SAAS). Lo que comparten todos los proyectos. Las reglas
están en [`../_marco/README.md`](../_marco/README.md).

**Estado: ciclo de pruebas ejecutado.** El SIGMA Sprint 1 fue del 12 al 23 de octubre de 2026.

## Alcance del Sprint 1

Lo que se ve en el backlog del tablero al 09/10. Falta confirmar en Jira la lista
completa de 13 actividades y la clave padre de las subtareas.

| Clave | Historia | Epic | Nota de QA |
|---|---|---|---|
| SIG-27 | HU-01 · Calcular el TWA de cada jornada | EP-02 Análisis | Ya hay código: `b2faa92` corrige `MIN:DEF-02`. Hay que decidir si el caso es de aquí o de Minsur (ver abajo). |
| SIG-31 | HU-02 · Consultar alarmas por rango horario (subtareas SIG-190 a SIG-193) | EP-02 Análisis | **Pasa** (23/10): los 8 criterios cumplen; el 8 se validó con el export real de Blackline (OBS-11 cerrada), SIG-193 Listo. `qa-hu02-alarmas-rango.spec.ts` 35/35 y 1 `todo` (CA8, validado a mano). CP-014 a CP-022, RQ-10 a RQ-17. `DEF-07` (fecha inexistente → 500) corregido y cerrado. Evidencia `03_Evidencias/SIG-193_HU-02_Sprint1_2026-10-23.md`. |
| SIG-33 | HU-04 · Registrar el destinatario de la comunicación de evacuación (subtareas SIG-198 a SIG-200, QA SIG-201) | EP-02 Análisis | **Apto con observaciones** (12/11, reprueba tras HT-88 y HU-19): 6 de 6 casos (CP-117 a CP-122), RQ-51 a RQ-53 aprobados, 0 defectos. Es el arreglo de `MIN:DEF-04`: CP-025 de `qa-cp-registro.spec.ts` 2/2 sin `it.failing` (archivo 41/41). Regresión de monitoreo en serie 1 020/1 022 (CP-HU23-13, `OBS-49`); en paralelo 82 fallos ajenos (`OBS-43`). `OBS-51` (comentario de `pendientes()`) corregida en `qa/correcciones` (a287ca32). Decisión del PO: `OBS-50` (el borrador se guarda sin destinatario; solo el cierre lo exige). `OBS-52`: pantalla verificada por código. Evidencia `03_Evidencias/HU-04_reprueba/` e informe `06_Informes/Informe_QA_HU-04_2026-11-12.pdf`. |
| SIG-37 | HU-09 · Exportar las alarmas por rango a Excel | EP-02 Análisis | **Pasa** (23/10): los 3 criterios cumplen, sin defectos. `qa-cp028-export-alarmas.spec.ts` 15/15, regresión del módulo 360/360 y pasada con el export real de Blackline (O₂ 06:39:14→06:39:28 en las dos hojas del Excel). CP-028 y RQ-18 aprobados en este libro (no son los de `minsur/`, que son la tabla hora a hora); SIG-214 a SIG-217 Listo. Sin probar el clic de descarga en el navegador. Evidencia `03_Evidencias/SIG-217_HU-09_Evidencia_2026-10-23.pdf` y `.md` (antes `SIG-37_HU-09-T03_Sprint1_2026-10-22.md`). |
| SIG-36 | HU-15 · Bloquear temporalmente los intentos fallidos de acceso | EP-08 Identidad | Plataforma pura. |
| SIG-30 | HT-07 · Elaborar el plan de pruebas y automatización | EP-03 Documentación | Es este entregable. |
| SIG-184 | HU-05-T03 · Auditar los cambios de umbral | subtarea de SIG-29 | Cerca de `MIN-39` (HU-17); no duplicar casos. |
| SIG-822 | HU-16 · Configurar límites de SIGMA (subtareas SIG-771 a SIG-774) | EP-02 Análisis | **No pasa** (22/10): criterio 2 sin cumplir, `DEF-02` a `DEF-05`. `qa-hu16-limites.spec.ts` 31/31 en verde, 4 por `it.failing`. CP-006 (pantalla) fallido. Evidencia `03_Evidencias/SIG-822_HU-16_Sprint1_2026-10-22.md`. |
| SIG-824 | HU-19 · Registrar la jornada (SSOst0026) (subtareas SIG-775 a SIG-778) | EP-02 Análisis | **Pasa** (22/10): los 5 criterios en API y pantalla. `qa-hu19-jornada.spec.ts` 34/34, sin `it.failing`. CP-008 a CP-013 aprobados, RQ-05 a RQ-09 aprobados. `DEF-06` (fecha inexistente → 500), `OBS-04` (día sin lecturas) y `OBS-05` (orden de la evacuación) corregidos y cerrados el mismo día. Evidencia `03_Evidencias/SIG-824_HU-19_Evidencia_2026-10-22.pdf`. |
| SIG-205 | HT-03-T04 · Probar accesos a espacios habilitados y no habilitados | subtarea de SIG-34 | Caso de aislamiento, crítico. Ejecutado el 22/10: 94/94, los 4 criterios del padre cumplen. Evidencia `03_Evidencias/SIG-34_HT-03-T04_Sprint1_2026-10-22.md`. |
| SIG-34 | HT-03 · Restringir el acceso al módulo de gases por espacio (subtareas SIG-202 a SIG-205, QA SIG-830) | EP-02 Análisis | **Pasa** (23/10): los 4 criterios cumplen, sin defectos. 106/106 (`qa-ht03` + `modulo-activo.guard`); tres mutaciones detectadas; la página comprobada por HTTP real (CV y SM 404, MINSUR 200). CP-023 a CP-026, RQ-19 a RQ-22 aprobados (RQ-18 queda para HU-09). `OBS-12` (el proxy falla abierto) y `OBS-13` (su prueba no corre en CI) abiertas, no bloquean. Evidencia `03_Evidencias/SIG-830_HT-03_Sprint1_2026-10-23.md`. **Ronda 2 (12/11, `50becfd4`): pasa.** El controlador creció a 28 rutas (HU-12/22/23) y todas dan 403 en CV y SM; Jest 151/151, como el CI 143 + 8 omitidas; 4 mutaciones detectadas; `OBS-12` cerrada (503, `c07b6b42`), `OBS-13` sigue, `OBS-53` (503 en texto plano) para el PO. RG-060 a RG-065, EV-HT03-01 a 08 en `03_Evidencias/HT-03/`, informe `06_Informes/Informe_QA_HT-03_2026-11-12.pdf`. |
| SIG-744 | HU-23 · Ver vista de flota con solo excepciones (subtareas SIG-803 a SIG-806, QA SIG-815) | SIG-2 | **Apto con observaciones** (06/11): los 3 criterios cumplen, sin defectos. `qa-hu23-flota.spec.ts` 43/43 y Playwright 14/14. CP-034 a CP-046, RQ-26 a RQ-29. `OBS-15` a `OBS-20` abiertas; la regresión con base tiene 18 fallos ajenos (`OBS-19`). Evidencia `03_Evidencias/HU-23/`. |
| Por confirmar | HU-22 · Registrar catálogo de detectores (subtareas SIG-799 a SIG-802, QA SIG-816) | Por confirmar | **No apto** (06/11): 17 de 19 casos. Los criterios 1 y 3 cumplen; el 2 falla por DEF-13 y DEF-14. `qa-hu22-detectores.spec.ts` y `playwright_hu22/`. |
| Por confirmar | HU-03 · Identificar el detector al importar (subtareas SIG-783 a SIG-786, QA SIG-819) | Por confirmar | **No apto** (06/11): 18 de 21 casos. CA-03 cumple; CA-01 y CA-02 fallan con detectores del catálogo de HU-22 por `DEF-13`, y `DEF-15` afecta a los casos sin coincidencia. `qa-hu03-identificacion.spec.ts` y `playwright_hu03/`. |
| SIG-742 | HT-92 · Justificaciones de alarma sin alarma (subtareas SIG-795 a SIG-798, QA SIG-817) | SIG-2 | **Apto con observaciones** (11/11): 17 de 17 casos (CP-087 a CP-103), RQ-40 a RQ-46, 0 defectos. `qa-ht92-justificaciones.spec.ts` 30/30 y `playwright_ht92/` 3/3. La descripción de Jira trae los criterios del refactor, que también cumplen (`OBS-34`). Auditoría en producción al desplegar (`OBS-36`). La regresión destapó `DEF-16` (HU-19) y `DEF-17` (HU-15, trigger heredado; migración 0122), corregidos aquí: backend en verde (1 365/1 366 con base en serie, 778 sin base). Evidencia `03_Evidencias/HT-92/` e informe `06_Informes/Informe_QA_HT-92_2026-11-11.pdf`. |
| HT-88 (clave Jira por confirmar) | HT-88 · Refactor en parsers por origen y migraciones (subtareas SIG-791 a SIG-794, QA SIG-818) | SIG-2 | **Apto con observaciones** (11/11, ronda 2): 13 de 13 casos (CP-104 a CP-116), RQ-47 a RQ-50 aprobados. `DEF-18` (Baja: el backend no compilaba con `tsconfig.json` tras el refactor) corregido en `qa/correcciones` (0016673f y 2d06fb1a) y cerrado. Regresión contra el código previo (c3622519) idéntica; backend con base 1 401/1 402, sin base 813 + 588 omitidas, 0 fallidas (un timeout por carga en una corrida previa, `OBS-43`). Playwright 4/4 (`playwright_ht88/`). Decisiones del PO: `OBS-40`, `OBS-41`, `OBS-42`, `OBS-44`. Evidencia `03_Evidencias/HT-88/` e informe `06_Informes/Informe_QA_HT-88_2026-11-11.pdf`. |
| SIG-828 | HT-90 · Privacidad en el asistente IA (subtareas SIG-759 a SIG-762, QA SIG-828) | Por confirmar | **Apto con observaciones** (11/11, ronda 2): 5 de 5 casos (CP-029 a CP-033), RQ-23 a RQ-25 aprobados. DEF-08 a DEF-12 cerrados (arreglos a0aa38a1, 80c8e404 y 0dcaefe7, ya en develop; main no incluye 0dcaefe7). Jest 99/99 sin `it.failing`. Regresión sin base 813 + 588 omitidas, 0 fallidas; con base 1 400/1 402 y 1 timeout de volumen de HU-23 ajeno a HT-90 (`OBS-49`). Decisiones del PO: `OBS-14`, `OBS-47`, `OBS-49`. Evidencia `03_Evidencias/HT-90/` e informe `06_Informes/Informe_QA_HT-90_2026-11-11.pdf`. |

### Alcance registrado: Análisis de Datos en SIG

Los casos de Análisis de Datos ejecutados para el Sprint 1 se registran en esta
carpeta: HU-16 (CP-001 a CP-007), HU-19 (CP-008 a CP-013), HU-02
(CP-014 a CP-022), HT-03 (CP-023 a CP-026), HU-09 (CP-028) y HT-90
(CP-029 a CP-033). **CP-027 no fue emitido**; la secuencia no representa un
caso omitido. Si se decide mover definitivamente la propiedad funcional del
módulo, `minsur/` debe citar estos IDs como `SIG:CP-nnn`.

## Entregables

Desde el 06/11/2026 los libros usan las plantillas v0.2. Las hojas «Fuente casos» y «Fuente defectos» de la RTM se llenan con `05_Matriz_Trazabilidad_RTM/sincronizar_rtm.py`.

| Carpeta | Estado |
|---|---|
| `01_Plan_de_Pruebas/` | `SIGMA_PlanDePruebas_v1.6.docx` suma HT-88; la v1.5 sumó HT-92 (SIG-742); la v1.4 sumó HU-03, la v1.3 sumó HU-22 y la v1.2 sumó HU-23 y la tabla «Resumen por HU». Se conservan las versiones anteriores. `SIGMA_PlanDePruebas_v1.7.docx` suma la ronda 2 de HT-90: DEF-08 a DEF-12 cerrados, 99/99 sin `it.failing`. `SIGMA_PlanDePruebas_v1.8.docx` suma la reprueba de SIG-33 (HU-04). |
| `02_Casos_de_Prueba/` | 102 casos ejecutados: CP-001 a CP-026 y CP-028 a CP-103. CP-027 no fue emitido. Resultado: 89 aprobados y 13 fallidos (4 de HU-16, 4 de HT-90, 2 de HU-22 y 3 de HU-03). Regresión: 29 casos ejecutados el 23/10 con Jest (21 aprobados y 8 fallidos por defectos abiertos). No funcionales: 11 escenarios del estrés SaaS del 15/10 (4 cumplen, 6 no cumplen, 1 informativo) y NF-12 de HU-23 (informativo). |
| `03_Evidencias/` | 160 registros EV (EV-001 a EV-040, y los de HU-23, HU-22, HU-03 y HT-92), todos Adjuntada; cada archivo citado existe en esta carpeta. Incluye las evidencias de HU-16, HU-19, HU-02, HT-03, HU-09 y HT-90; el informe de estrés del 14/10 se conserva en la carpeta sin fila EV. |
| `04_Defectos/` | 16 DEF registrados: DEF-02 a DEF-17 (DEF-06, DEF-07, DEF-16 y DEF-17 cerrados; 12 abiertos, 5 de severidad Alta). OBS-02 a OBS-05, OBS-11 a OBS-39; OBS-06 a OBS-10 corresponden a la revisión del plan y están documentadas en la evidencia SIG-189. |
| `05_Matriz_Trazabilidad_RTM/` | 46 requisitos, RQ-01 a RQ-46, todos cubiertos y vinculados a casos existentes. HT-90 (RQ-23 a RQ-25) aprobado en la ronda 2 del 11/11; RQ-31 de HU-22 por DEF-13 y DEF-14, RQ-34 y RQ-35 de HU-03 por DEF-13, y RQ-38 por DEF-15. |

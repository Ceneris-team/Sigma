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
| SIG-31 | HU-02 · Consultar alarmas por rango horario | EP-02 Análisis | |
| SIG-33 | HU-04 · Registrar el destinatario de la comunicación de evacuación | EP-02 Análisis | Es el arreglo de `MIN:DEF-04` (CP-025). |
| SIG-37 | HU-09 · Exportar las alarmas por rango a Excel | EP-02 Análisis | SIG-214/215/216 hechas el 22/10. `qa-cp028-export-alarmas.spec.ts` 14/14 (criterios 1 y 2 y CP-028). Evidencia `03_Evidencias/SIG-37_HU-09-T03_Sprint1_2026-10-22.md`. Falta llevar CP-028 y RQ-18 al libro. |
| SIG-36 | HU-15 · Bloquear temporalmente los intentos fallidos de acceso | EP-08 Identidad | Plataforma pura. |
| SIG-30 | HT-07 · Elaborar el plan de pruebas y automatización | EP-03 Documentación | Es este entregable. |
| SIG-184 | HU-05-T03 · Auditar los cambios de umbral | subtarea de SIG-29 | Cerca de `MIN-39` (HU-17); no duplicar casos. |
| SIG-205 | HT-03-T04 · Probar accesos a espacios habilitados y no habilitados | subtarea de SIG-34 | Caso de aislamiento, crítico. Ejecutado el 22/10: 94/94, los 4 criterios del padre cumplen. Evidencia `03_Evidencias/SIG-34_HT-03-T04_Sprint1_2026-10-22.md`. |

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
| `01_Plan_de_Pruebas/` | Borrador v1.0 del 21/10: `SIGMA_PlanDePruebas_v1.0.docx` (SIG-30). Datos sintéticos en `backend/fixtures/qa-sigma/`. Playwright y facturación aún no existen en el repo |
| `02_Casos_de_Prueba/` | Por hacer |
| `03_Evidencias/` | Prueba de estrés del 14/10 con k6: `Informe_Prueba_de_Estres_SIGMA_k6_2026-10-14.html` y sus datos en `estres_k6_2026-10-14/` (`npm run test:estres:k6`) |
| `04_Defectos/` | Sin registro todavía; la prueba de estrés propone `SIG:DEF-01` (login 500 con el pool de conexiones frío) y `SIG:OBS-01` (rechazo de conexiones desde 300 usuarios sin pausa) |
| `05_Matriz_Trazabilidad_RTM/` | Por hacer |

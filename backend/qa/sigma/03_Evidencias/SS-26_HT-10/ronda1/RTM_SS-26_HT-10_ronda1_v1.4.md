# RTM · SS-26 · HT-10 · Ronda 1 · v1.4

2 de diciembre de 2026 · develop @ 73912d0e · ❌ En corrección

| ID Requisito | Requisito del cliente | Origen | Historia | ID en backlog | Prioridad | Casos que lo cubren | Estado de ejecución | Defectos | Observación | Casos de regresión |
|---|---|---|---|---|---|---|---|---|---|---|
| RQ-86 | Inventariar JWT, PostgreSQL, SMTP y el proveedor de EMOs. | SS-26 · CA-01 | HT-10 | SS-26 | Alta | CP-391 | Bloqueado | — | IMP-02 | — |
| RQ-87 | Staging y producción cargan los secretos desde el gestor. | SS-26 · CA-02 | HT-10 | SS-26 | Alta | CP-392, CP-393, CP-394 | Pendiente | — | OBS-216, OBS-217 | — |
| RQ-88 | Las credenciales existentes están rotadas y las anteriores revocadas. | SS-26 · CA-03 | HT-10 | SS-26 | Alta | CP-395, CP-396, CP-397, CP-398 | Bloqueado | — | IMP-02 | — |
| RQ-89 | El escaneo de secretos del repositorio está activo. | SS-26 · CA-04 | HT-10 | SS-26 | Alta | CP-399 | Aprobado | — | OBS-214 | — |
| RQ-90 | Regresión local del flujo de autenticación y sesiones. | SS-26 · DoD | HT-10 | SS-26 | Alta | CP-400 | Aprobado | — | — | RG-122 (CP-400) |
| RQ-91 | PR de la implementación con al menos una revisión aprobada. | SS-26 · DoD | HT-10 | SS-26 | Alta | CP-401 | Pendiente | — | OBS-218 | — |
| RQ-92 | CI en verde, documentación, evidencia adjunta y aprobación del cierre. | SS-26 · DoD | HT-10 | SS-26 | Alta | CP-402 | Pendiente | — | OBS-215 | — |

**Cobertura diseñada** · 7/7 (100 %). **Cobertura ejecutada y aprobada** · 2/7 (28,6 %). Todos los requisitos tienen al menos un caso.

CA-02 queda pendiente de validación operativa y figura como seguimiento de la ronda. OBS-216 registra el despliegue el último día del sprint y OBS-217 la habilitación de staging pendiente a cargo de DevSecOps.

La revisión del PR queda pendiente de verificación en OBS-218.

El CI general se conserva como observación de seguimiento OBS-215.

# SS-292 — propuesta de flujo de entrega a develop

Propuesta para acordar con el equipo y responsable del repositorio:

1. Actualizar develop y crear una rama por ticket, por ejemplo `fix/SS-290-menu-minsur`.
2. Incluir la clave del ticket en los commits y el título del PR.
3. Abrir un PR hacia develop con alcance, pruebas y evidencias; evitar mezclar tickets.
4. Solicitar al menos una revisión de otro integrante y esperar los dos checks:
   `Análisis de datos / pruebas` y
   `HT-22 Aislamiento entre organizaciones / HT-22 (aislamiento entre organizaciones)`.
5. Integrar por PR y verificar además ambas ejecuciones del commit de develop.
6. Adjuntar enlaces al PR, aprobación y ejecuciones en el ticket de QA.

Los dos workflows escuchan push y pull_request hacia develop, main y jorge,
sin filtros de rutas que omitan PR de documentación o cambios de shell.
`workflow_dispatch` permite repetir manualmente la comprobación.

Opcional para el responsable: proteger develop para exigir PR, una aprobación
y los dos checks. Este documento no modifica reglas de GitHub ni certifica un
acuerdo del equipo o una revisión existente.

El PR #168 ya abierto agrupa SS-12 y SS-15. Documentar ese alcance y acordar con
el revisor cómo tratar esta entrega; no se afirma que cumpla «un PR por ticket».
SS-292 CA-03 requiere la revisión y los checks reales, no solo editar el YAML.

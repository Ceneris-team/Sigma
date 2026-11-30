# Plantilla · Commit

```
{CLAVE-SUBTAREA-QA} test({módulo}): QA de {HU} ronda {N} · {VEREDICTO}; plan v{X.Y}, casos, evidencias, defectos, RTM e informe v{X.Y}

01_Plan_de_Pruebas: {PRY}_PlanDePruebas_v{X.Y}.docx (Resumen por HU, resultados, alcance)
02_Casos_de_Prueba: CP-nnn a CP-nnn; RG-nnn a RG-nnn
03_Evidencias: {HU}/ (n archivos), EV-… a EV-…
04_Defectos: DEF-nn (nuevo/cerrado), OBS-nn, ronda {N}
05_Matriz_Trazabilidad_RTM: RQ-nn a RQ-nn, {HU} en Historias
06_Informes: Informe_QA_{CLAVE}_{HU}_v{X.Y}.pdf
```

Ejemplos:
- `SIG-817 test(alarmas): QA de HT-92 ronda 1 · APTO CON OBSERVACIONES; plan v1.7, casos CP-087 a CP-103, evidencias, DEF-16 y DEF-17, RTM e informe v1.0`
- `SIG-784 test(detectores): reprueba de HU-03 ronda 2 · NO APTO; DEF-13 cerrado, sigue DEF-15; libros QA e informe v1.1`

Respeta la convención del repo (`git log --oneline -20`) y añade las líneas de atribución que exija el entorno. Sin push ni PR salvo petición.

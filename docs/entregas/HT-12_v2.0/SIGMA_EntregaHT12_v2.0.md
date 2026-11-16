# Entrega documental de requisitos SIGMA

SIG-41 / HT-12 · Versión 2.0 · 10 de noviembre de 2026 · Rama Ccasani.

## Resultado

La exportación `Jira.csv` aportada por el usuario contiene 843 actividades del proyecto SIGMA-SAAS: 24 épicas, 659 subtareas y 160 actividades principales. Estas últimas son **68 HU y 92 HT**, clasificadas por etiqueta y clave. Seis HT tienen tipo Jira Historia; no se suman indebidamente al total de HU.

Se reconciliaron **68 de 68 HU y 92 de 92 HT**, cada una con al menos un RF/RNF. La matriz conserva claves únicas, estado y prioridad Jira al exportar, criterios originales y referencias de origen. Los antecedentes MIN se mantienen separados del denominador SIG. El catálogo ampliado contiene **87 RF, 28 RNF y 39 fuentes**.

## Qué cambió respecto de la versión 1

- Se añadieron requisitos de SaaS y gases que no estaban visibles en las capturas iniciales.
- Las referencias SIG antes pendientes se resolvieron mediante la clave real; las etiquetas HU repetidas no se fusionaron.
- Los títulos HU-26, HU-29 y HU-57 ahora tienen criterios documentados. HU-56 / SIG-832 sigue sin descripción ni criterios en el export.
- El RPO de 24 horas propuesto inicialmente se sustituyó por **RPO menor o igual a 15 minutos y RTO menor o igual a 4 horas**, exigidos por SIG-53.
- La carga de 200 usuarios y la disponibilidad del 99,5 % aparecen como ejemplos del backlog, no como metas ratificadas. La evidencia histórica de 75 usuarios se mantiene separada.
- Se documentaron divergencias sin corregir silenciosamente las fuentes: SIG-742 tiene título de justificaciones pero criterios de parsers; SIG-31 y el legado difieren en la referencia de los límites.

## Subtareas y evidencia

| Clave | Subtarea | Resultado documental |
|---|---|---|
| SIG-230 | HT-12-T01 | 39 fuentes, export identificado por SHA256 y proyección documental de 160 padres más las cuatro subtareas de HT-12 |
| SIG-231 | HT-12-T02 | 115 requisitos con ID, fuente, prioridad propuesta y criterio; mapeo de las 160 HU/HT principales |
| SIG-232 | HT-12-T03 | RNF de rendimiento, disponibilidad, seguridad y multi-tenancy, con distinción entre meta del backlog, ejemplo y evidencia |
| SIG-233 | HT-12-T04 | Versión 2.0 incorporada en carpeta de entrega y ZIP con manifiesto y huellas verificadas |

## Criterios de aceptación

| Criterio | Resultado | Alcance |
|---|---|---|
| CA1 Cada HU enlaza RF/RNF | Verificado documentalmente | 68/68 HU de Jira.csv; además 92/92 HT. No se afirma cobertura de proyectos no exportados ni cumplimiento funcional de cada CA. |
| CA2 RNF requeridos | Documentado | Los cuatro grupos están incluidos. Las metas por acordar se identifican; no se atribuyen pruebas operativas inexistentes. |
| CA3 Versión en paquete | Incluida localmente | PDF, HTML, texto, matriz, catálogo, fuentes y controles dentro de HT-12_v2.0 y su ZIP. |
| CA4 Convención y plantilla | Aplicado localmente con cotejo externo pendiente | El usuario dio conformidad a la estructura y plantilla locales. Falta comparar con el catálogo original #34 y su plantilla para certificar conformidad externa. |

## Ubicación y contenido

El archivo para compartir es `docs/entregas/SIGMA_PaqueteHT12_v2.0.zip`. Su carpeta congelada es `docs/entregas/HT-12_v2.0`.

En el paquete, `02_Requerimientos` contiene el PDF de revisión y sus formatos consultable y editable; `03_Trazabilidad`, el Excel y la reconciliación por clave; `04_Fuentes`, el inventario y la proyección documental de Jira; `01_Plantillas_y_Estandares`, la plantilla y reglas locales; `05_Verificacion`, los controles documentales. La raíz incluye índice, catálogo local y manifiesto SHA256.

El CSV original no se modifica ni se incorpora íntegramente al paquete: contiene columnas de cuentas, responsables y comentarios que no son necesarias para la trazabilidad. Su huella y sus conteos se registran. La proyección conserva las descripciones de las 160 actividades principales y las cuatro subtareas HT-12 sin esas columnas personales; direcciones de correo incluidas como ejemplos se reemplazan por una etiqueta del caso.

## Decisiones pendientes y cierre

La elaboración documental y la reconciliación del export están completas. La conformidad del usuario al trabajo local no se atribuye a Producto, QA, Operación o responsables del catálogo. Permanecen documentados: cotejo externo #34, aceptación funcional, prioridades, SLA por acordar y las divergencias SIG-742/SIG-832.

No se cambiaron estados, comentarios ni adjuntos en Jira. Tampoco se ejecutaron implementaciones de otras HU/HT, pruebas de aplicación, pagos, despliegues, rotaciones ni restauraciones. El estado del export es una fotografía de origen, no un resultado nuevo de QA.

Para el cierre administrativo, usar este paquete y registrar la aceptación o excepción documental correspondiente en el flujo del equipo. La estimación de 28 horas y 8 puntos se conserva como propuesta del encargo, sin registrar tiempo trabajado.

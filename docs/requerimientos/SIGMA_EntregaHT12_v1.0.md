# Entrega documental de requisitos SIGMA

SIG-41 / HT-12 · Versión 1.0 · 10 de noviembre de 2026 · Rama Ccasani.

## Contenido y uso

El documento principal reúne 40 RF y 18 RNF para San Martín, Cerro Verde y la evolución SaaS, con el anexo de gases de Minsur. El PDF sirve para revisión; el HTML permite buscar por ID, tema o fuente; el Markdown conserva el texto editable. La matriz Excel contiene requisitos, relaciones HU/HT, equivalencias del legado MIN, fuentes y decisiones pendientes.

La versión está incluida en `docs/entregas/HT-12_v1.0` y en `docs/entregas/SIGMA_PaqueteHT12_v1.0.zip`. Dentro del paquete, comenzar por el PDF de `02_Requerimientos` y el Excel de `03_Trazabilidad`.

## Subtareas

| Subtarea | Trabajo realizado | Límite pendiente |
|---|---|---|
| T01 | Inventario de 38 fuentes con ruta, localizador y SHA256 | Fuentes originales de cliente y exportación completa del backlog |
| T02 | 58 requisitos con ID, prioridad propuesta, criterio y fuente; 78 referencias HU/HT; 34 equivalencias MIN:RQ | Reconciliar claves ambiguas y ratificar prioridades |
| T03 | RNF de rendimiento, disponibilidad, seguridad, multi-tenancy e integridad | Acordar las metas propuestas de servicio y recuperación |
| T04 | Plantilla y estándar locales, estructura propuesta, versión 1.0 y paquete con manifiesto | Cotejo con catálogo #34 y recepción/aceptación externa |

## Criterios de aceptación

1. **CA1 parcial:** las 48 referencias HU del inventario tienen enlace, incluyendo referencias históricas sin clave confirmada. No se dispone del universo completo de Jira, por lo que no se afirma cobertura global. Los RF operativos de SM y parte de CV mantienen su fuente sin inventar historias.
2. **CA2 elaborado:** se incluyen los cuatro grupos RNF requeridos. Los valores p95 de 2 s con escenario de 75 usuarios, disponibilidad mensual de 99,5 %, RPO de 24 h y RTO de 4 h son propuestas explícitas, no acuerdos aprobados.
3. **CA3 incluido localmente:** la versión 1.0 está dentro de la carpeta congelada y el ZIP con huellas. No se realizó publicación en un servicio externo ni se simuló aceptación de terceros.
4. **CA4 parcial:** nombres `SIGMA_TipoDocumento_v1.0`, plantilla en `01_Plantillas_y_Estandares` y catálogo local propuesto. Falta cotejar el CSV y plantilla externos para certificar conformidad con #34.

## Revisión necesaria

Producto y responsables de cliente revisan contenido, norma aplicable y prioridades. Desarrollo revisa relaciones HU/HT y estado observado. QA deriva casos de prueba y confirma la cobertura del backlog completo. Operación acuerda SLA, RPO, RTO y escenario de carga. El Scrum Master coordina el cierre documental y la evidencia de aceptación. Son roles sugeridos, sin asignación personal.

La planificación de 28 horas y 8 puntos sigue siendo la propuesta del encargo; este paquete no registra horas trabajadas ni ratifica esa estimación.

## Verificación y mantenimiento

Se comprobaron existencia de fuentes, integridad de IDs y enlaces, conteos del Excel, validaciones exportadas y contenido del PDF. Se rasterizaron sus páginas para revisión visual. Las pruebas de la aplicación, de carga y restauración no se ejecutaron como parte de HT-12.

Las fuentes técnicas se fijan al commit de Ccasani usado en la elaboración; F01 se conserva como transcripción de entrada del usuario y no pertenece a ese commit base. El manifiesto permite verificar el contenido de la entrega. Cambios posteriores requieren reemitir versión, matriz y paquete conservando la historia de IDs.

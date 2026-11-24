# Registro de deuda técnica

Proyecto: SIGMA. Versión: 1.0. Fecha: 2026-10-27. Historia: HT-28 / SIG-38.
Línea base: `4409cb1d542d1a27a7dc9ed3e089ff1d9c61ada8`.
Estado: primera línea base para revisión; prioridades propuestas, sin asignación personal.

El registro distingue deuda observada, trabajo de arquitectura propuesto y
pendientes de definición. No es un registro de defectos reproducidos en
producción ni una aprobación para ejecutar refactorizaciones. No asigna horas,
Story Points, fechas comprometidas ni tareas Jira nuevas.

## Resumen

P1: revisar por riesgo de aislamiento/consistencia. P2: planificar para reducir
coste de mantenimiento o fallos operativos. P3: completar definición/documentación.
Son prioridades relativas de esta revisión, pendientes del equipo.

| ID | Hallazgo o pendiente | Tipo | Prioridad | Estado | Rol de revisión propuesto |
|---|---|---|---|---|---|
| DT-001 | Tres servicios superan 4 000 líneas. | Mantenibilidad observada. | P2 | Abierta. | Desarrollo Core / Arquitecto. |
| DT-002 | Contratos/formularios específicos y JSONB sin motor declarativo universal. | Evolución y consistencia. | P2 | Relevamiento parcial; propuesta. | Campo / Backend / Frontend. |
| DT-003 | Fragmentos de dibujo y orquestación PDF repetidos. | Duplicación parcial observada. | P2 | Abierta. | Exportaciones / QA. |
| DT-004 | Aislamiento depende de aplicación; RLS no identificado en fuentes. | Endurecimiento propuesto. | P1 | Implementada en código por [ADR-006](../adr/SIGMA_ADR006RLSTenant_v1.0.md) (HT-21); se cierra al desplegar con `sigma_app` y `test:ht21` en verde en producción. | Arquitecto / BD. |
| DT-005 | Dos pools y estrategias de acceso a PostgreSQL. | Consistencia técnica observada. | P1 | En curso: los dos pools comparten el contrato de contexto RLS ([ADR-006](../adr/SIGMA_ADR006RLSTenant_v1.0.md)); consolidarlos sigue abierto. | Backend / BD. |
| DT-006 | Colas locales con ámbitos y reintentos diferentes. | Consistencia offline observada. | P1 | Requiere pruebas de aislamiento y entrega. | Campo / Frontend / Backend. |
| DT-007 | Trabajos durables del servidor sin contrato verificado. | Capacidad propuesta. | P2 | Infraestructura de cola presente; medición y cobertura pendientes (HT-93, 23/11/2026). | Backend / Operación. |
| DT-008 | Pasarela sin alcance comercial confirmado. | Definición pendiente, no defecto implementado. | P3 | Diferida. | Producto / Comercial / Arquitecto. |
| DT-009 | Estado aplicado de migraciones no verificado en entornos. | Trazabilidad operativa pendiente. | P2 | Pendiente de evidencia de despliegue. | Operación / BD. |
| DT-010 | Catálogo #69–71 y plantilla oficial no disponibles. | Conformidad documental pendiente. | P3 | Abierta; bloquea cierre de CA4 de HT-28. | Responsable documental / Arquitecto. |

## DT-001 · Servicios extensos

Medición de archivos versionados `backend/src/**/*.service.ts`: líneas físicas,
incluidos comentarios y líneas vacías; no se cuenta un segmento vacío posterior
al salto final. No equivale a complejidad ciclomática ni a líneas ejecutables.

| Servicio | Líneas | Responsabilidades observadas | Referencia |
|---|---:|---|---|
| `CadenasCustodiaPdfService` | 10 687 | Dibujo de múltiples fichas/agentes, tablas, firmas y paginación. | [Fuente](../../backend/src/modules/cadenas-custodia/cadenas-custodia-pdf.service.ts). |
| `MonitoreoService` | 4 627 | Operaciones de fichas, archivos, fotos y reglas de monitoreo. | [Fuente](../../backend/src/modules/monitoreo/monitoreo.service.ts). |
| `CadenasCustodiaService` | 4 084 | Construcción de payloads, generación, firma y regeneración de documentos. | [Fuente](../../backend/src/modules/cadenas-custodia/cadenas-custodia.service.ts). |

`AnalisisDatosService` tiene 3 960 líneas en esta línea base: es cercano al umbral,
pero **no** se cuenta como servicio de más de 4 000 líneas.

Impacto: cambios de un agente pueden afectar otros flujos y la revisión requiere
conocer un archivo muy amplio. Propuesta: extraer por responsabilidades y agente
con pruebas de caracterización antes de cambiar comportamiento; no dividir por
un límite arbitrario de líneas. Salida: responsabilidades y dependencias
documentadas, pruebas de los flujos extraídos, regresión y comparación de
documentos cuando aplique. Reducir líneas sin esas garantías no cierra la deuda.

## DT-002 · Contratos de formularios

Evidencia: [datos JSONB y snapshots](../../backend/src/db/schema/monitoreo.ts),
[presets](../../backend/src/db/schema/proyectos.ts) y
[rutas por capacidad](../../frontend/lib/modulos-rutas.ts).

La flexibilidad actual no constituye un esquema versionado universal. Impacto
potencial: divergencia entre validaciones, borradores y exportación al cambiar
un agente. No se afirma que todos esos contratos estén duplicados o sean
incorrectos. Propuesta: inventariar campos/reglas por agente y definir qué
primitivas se comparten antes de evaluar un motor declarativo.
Salida: contratos y versiones definidos para una muestra representativa, con
edición/sincronización de un borrador anterior y correspondencia de exportación.
Decisión relacionada: [ADR-002](../adr/SIGMA_ADR002Formularios_v1.0.md).

## DT-003 · Duplicación parcial en PDF

Evidencia concreta: `_drawEtFrioBloqueColaborador` y
`_drawEtCalorBloqueColaborador` en
[CadenasCustodiaPdfService](../../backend/src/modules/cadenas-custodia/cadenas-custodia-pdf.service.ts),
líneas 4 162 y 4 208 de la línea base. Repiten geometría, filas y cálculo de
retorno; difieren en alineación y tipos de payload. No son bloques intercambiables
sin comprobar el resultado. Los adaptadores
[Dosimetría](../../backend/src/modules/monitoreo/dosimetria-pdf-export.service.ts) y
[Arsénico](../../backend/src/modules/monitoreo/arsenico-pdf-export.service.ts)
repiten workbook→firma→renderizado con anclas y tamaños diferentes.

Impacto: una corrección común puede divergir y exige revisar varias ubicaciones.
No se declara que los PDFs completos estén duplicados. El motor
[HojaExcelPdfService](../../backend/src/modules/monitoreo/hoja-excel-pdf.service.ts)
ya comparte renderizado; esa reducción existente no debe registrarse como deuda
pendiente de construir desde cero.

Propuesta: extraer bloques comunes parametrizados y una orquestación compartida,
preservando formatos y reglas de firma. Salida: referencias de ambas variantes,
comparación visual/textual/páginas y pruebas de recursos privados.
Decisión: [ADR-003](../adr/SIGMA_ADR003PDF_v1.0.md).

## DT-004 · Aislamiento y RLS

La auditoría de HT-28 registró el modo compartido y la ausencia de RLS en la
línea base. HT-20 retiró ese modo. Los filtros fallan cerrado sin un espacio y
`TENANCY_ESTRICTA` dejó de controlar el aislamiento. [Auditoría de fuentes](../adr/SIGMA_EvidenciaArquitectura_v1.0.json)

HT-21 incorpora RLS para proteger también las consultas que omiten un filtro
de la aplicación. El cierre operativo depende de verificar el rol `sigma_app`
y las políticas en la base desplegada. [ADR-006](../adr/SIGMA_ADR006RLSTenant_v1.0.md)

## DT-005 · Acceso a base con dos pools

Evidencia: [DrizzleModule](../../backend/src/db/drizzle.module.ts) usa `postgres`
con máximo 10 conexiones; [db/client](../../backend/src/db/client.ts) usa `pg.Pool`
con máximo 20. Son configuraciones del código, no una medición de conexiones
abiertas ni una garantía de capacidad del servidor.

Impacto: configuración, transacciones y propagación de un futuro contexto RLS
deben cubrir dos caminos. Propuesta: contrato único de acceso/contexto y plan de
convergencia sin retirar un pool hasta migrar sus consumidores. Salida: pruebas
de transacciones y contexto equivalentes, presupuesto de conexiones validado y
decisión explícita sobre consolidar o mantener ambos.

## DT-006 · Pendientes offline e idempotencia

Evidencia: [cv-offline](../../frontend/modules/cerro-verde/cv-offline.ts) guarda
pendientes con una clave local y elimina la ficha tras su aceptación aunque una
foto falle; la foto debe readjuntarse. En
[campo-offline](../../frontend/app/(espacios)/espacios/[codigo]/(app)/campo/campo-offline.ts),
`esDelEspacioActivo` conserva una regla histórica distinta para demos y espacios
reales. No se ha probado aislamiento completo por usuario en ambas colas.

Impacto potencial: pendientes visibles bajo un ámbito distinto, reenvío de una
operación aceptada sin confirmación o pérdida de adjuntos pendientes. Son riesgos
a verificar, no incidentes de producción declarados. Salida: pruebas con dos
programas y usuarios, confirmación perdida, repetición, cuota llena y fallo de
foto; identidad e idempotencia acordadas con el API, migración de pendientes
existentes y adjuntos conservados hasta una confirmación propia.
Decisión: [ADR-004](../adr/SIGMA_ADR004Colas_v1.0.md).

## DT-007 · Trabajos durables de servidor

En la línea base original no se identificó un contrato de trabajos/outbox ni dependencias de broker en
las fuentes revisadas. [El cron existente](../../backend/src/modules/usuarios/equipo-trabajo-expiracion.cron.ts)
no demuestra esa capacidad. Propuesta: medir operaciones largas y decidir si
requieren cola; no introducir infraestructura solo por aparecer en un roadmap.
Salida: decisión de alcance; si se adopta, recuperación tras reinicio,
idempotencia, estados, reintentos acotados, aislamiento y retención probados.

## DT-008 · Alcance de pasarela

Pendiente funcional de [ADR-005](../adr/SIGMA_ADR005Pasarela_v1.0.md). No equivale
a una integración averiada ni a una deuda aceptada de un producto de cobro.
Salida: decisión de Producto de excluirla o requisitos y selección aprobados.

## DT-009 · Evidencia de migraciones desplegadas

[El runner](../../backend/scripts/run-migrations.ts) registra migraciones, y
[HU-22](../../backend/docs/hu22-detectores.md) requiere la 0116 antes del despliegue.
Este relevamiento no consultó qué migraciones se aplicaron en cada entorno.
No se afirma que estén pendientes o fallidas en un servidor concreto.
Salida: evidencia por entorno de versión de aplicación, migraciones aplicadas,
comprobación posterior y procedimiento de recuperación, sin publicar secretos.

## DT-010 · Catálogo y plantilla externos

Faltan el CSV de entregables #69–71, la plantilla oficial de
`01_Plantillas_y_Estandares` y el mapeo de sus carpetas. Se usó una
[plantilla local provisional](../01_Plantillas_y_Estandares/SIGMA_PlantillaADR_v1.0.md).
Salida: cotejo del prefijo, formato, ruta, campos, numeración y responsables con
el catálogo recibido. HT-28 CA4 permanece parcial hasta esa comprobación.

## Mantenimiento y cierre

Revisar el registro junto con el [índice de ADR](../adr/SIGMA_IndiceADR_v1.0.md)
en cambios de arquitectura. Cada cierre debe registrar commit/evidencia, fecha
y rol revisor. No borrar entradas cerradas: conservar su historial y enlazar
el ADR sustituto cuando corresponda. Recontar servicios con el script de
auditoría al actualizar la línea base; no arrastrar cifras como si fueran actuales.

## Observación de implementación HT-93 — 23/11/2026

El SAD v1.0 registra contrato de trabajos y BullMQ/Redis opcional en el código actual. DT-007 sigue pendiente de medición, cobertura de consumidores y recuperación comprobada. No se atribuye aceptación nueva al ADR-004 ni se cierra la deuda por disponer de las dependencias. Véase ../arquitectura/SIGMA_SAD_v1.0.md y su inventario de fuentes.


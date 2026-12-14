# Índice de decisiones de arquitectura

Proyecto: SIGMA. Versión: 1.0. Fecha: 2026-10-27. Historia: HT-28 / SIG-38.
Línea base técnica: `4409cb1d542d1a27a7dc9ed3e089ff1d9c61ada8`.
Estado del índice: publicado para revisión; conformidad con catálogo externo pendiente.

## Decisiones

| ID | Documento | Estado de decisión | Implementación | Sustituye / sustituida por |
|---|---|---|---|---|
| ADR-001 | [Aislamiento y RLS](SIGMA_ADR001RLS_v1.0.md) | Propuesta; sustituida por ADR-006 (2026-11-16). | La propuesta se implementó en ADR-006. | Sustituida por ADR-006. |
| ADR-002 | [Formularios y presets](SIGMA_ADR002Formularios_v1.0.md) | Implementada observada, pendiente de ratificación. | Formularios específicos y selección por capacidades. | Ninguna. |
| ADR-003 | [Servicio común de PDF](SIGMA_ADR003PDF_v1.0.md) | Propuesta, pendiente de arquitectura y QA. | Consolidación parcial de Excel→PDF; servicio integral pendiente. | Ninguna. |
| ADR-004 | [Colas offline y trabajos durables](SIGMA_ADR004Colas_v1.0.md) | Propuesta, pendiente de medición y revisión. | Sin broker en la línea base original; BullMQ/Redis opcional observado el 23/11/2026; ver SAD. | Ninguna. |
| ADR-005 | [Pasarela de pago](SIGMA_ADR005Pasarela_v1.0.md) | Diferida; alcance comercial por confirmar. | No se identificó integración de cobro. | Ninguna. |
| ADR-006 | [RLS por tenant y rol de aplicación](SIGMA_ADR006RLSTenant_v1.0.md) · HT-21, catálogo #69 (declarado) | Implementada, pendiente de aceptación del Arquitecto. | En código (0127, 0128, contexto por conexión); probada en local y CI; no desplegada. | Sustituye a ADR-001. |
| ADR-007 | [Worker independiente PDF](SIGMA_ADR007PDFWorker_v1.0.md) · HT-44 / SIG-88 | Implementado en código; aceptación pendiente. | HTML/Playwright y adaptadores en worker; p95 y escalado pendientes de verificación. | Concreta la separación de procesos propuesta en ADR-003. |
| ADR-008 | [Esquemas versionados de higiene](SIGMA_ADR008EsquemasHigiene_v1.0.md) — HT-42 / SIG-67 | Implementado; ratificación pendiente. | Contrato Draft-07, motor y tres agentes comprobados; adopción en pantallas pendiente. | Concreta la opción declarativa de ADR-002; conserva sus flujos anteriores. |
| ADR 0115 (legado) | [Borrador y cierre de jornadas](0115-jornada-gases-borrador-y-cierre.md) | «Decisión implementada; aceptación funcional del responsable pendiente», según su documento. | Implementación y migración descritas en el ADR existente. | Ninguna declarada. |
| ADR-009 | [PDF oficial unificado](SIGMA_ADR009PDFUnificado_v1.0.md) - SS-55 / HT-32 | Implementada observada; ratificación y medición operativa pendientes. | Frontera del renderizador, inventario AST, medición de una/dos réplicas y CI hacia develop/main. | Complementa ADR-007; concreta ADR-003. |

«Implementada observada» describe el repositorio, no una aprobación formal.
Ninguna propuesta de HT-28 se considera aceptada por publicarla en este índice.
La numeración nueva no renombra el ADR 0115 ni se relaciona con migraciones SQL.

## Mantenimiento

1. Partir de la [plantilla de trabajo](../01_Plantillas_y_Estandares/SIGMA_PlantillaADR_v1.0.md)
   hasta recibir la plantilla oficial. No marcar el documento como conforme al
   catálogo sin cotejarla.
2. Asignar el siguiente ID de decisión libre y registrar el commit de evidencia.
3. Revisar contexto, alternativas y consecuencias con el rol responsable.
4. Registrar aceptación/rechazo con evidencia y fecha. Una decisión aceptada
   que cambia se sustituye mediante otro ADR; enlazar ambos y actualizar el índice.
5. Actualizar la [deuda técnica](../deuda-tecnica/SIGMA_RegistroDeudaTecnica_v1.0.md)
   cuando una consecuencia se implemente o descarte. Cerrar deuda solo con
   evidencia de su criterio de salida.
6. Revisar al cambiar tenencia, preset/contrato de formulario, motor PDF,
   ejecución asíncrona o modelo de cobro. Incluir esta comprobación en el PR
   correspondiente; no se fija una recurrencia ni horas de trabajo supuestas.

El ADR 0115 permanece en su ruta porque otros documentos de QA lo enlazan. Su
normalización documental requiere preservar esos enlaces y no se ejecuta como
un cambio silencioso de nombre.

## Documentos de soporte

- [Relevamiento y comprobación de criterios](SIGMA_RelevamientoArquitectura_v1.0.md).
- [Evidencia automatizada de la línea base](SIGMA_EvidenciaArquitectura_v1.0.json).
- [Registro de deuda técnica](../deuda-tecnica/SIGMA_RegistroDeudaTecnica_v1.0.md).

Las referencias originales a entregables #69–71 quedan pendientes de mapeo.
Las carpetas `docs/adr`, `docs/deuda-tecnica` y el prefijo `SIGMA` son una
organización de trabajo local; no se presentan como ubicación oficial del catálogo.

## Observación HT-93 — 23/11/2026

El [SAD v1.0](../arquitectura/SIGMA_SAD_v1.0.md) registra una revisión del árbol
local con huellas propias. El código actual contiene el contrato de trabajos
y motores BullMQ/Redis y en memoria. Esto actualiza la observación de
implementación de ADR-004, sin atribuir una aprobación ni cerrar DT-007.
La arquitectura y las decisiones de las líneas base anteriores conservan su historia.

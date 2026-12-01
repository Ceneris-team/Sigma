# SS-15 / HU-08 — trazabilidad vigente

| Requisito | Implementación | Validación de QA |
|---|---|---|
| Espacio Minsur con gases habilitado | `habilitar-minsur-gases.mjs`, configuración de módulos | SS-252 |
| Traslado desde la copia de CV | Migración 0130 y reversión; `gas_migracion_espacio` registra lote, origen, destino y acción | SS-252 |
| Identidad real sin marca demo | AppShell usa `Proyecto ${espacio.nombre}`; se elimina la constante del brochure | SS-252 · CP-318 · DEF-38 |

Antecedente: SIG-58 / HU-34 y sus subtareas SIG-298, SIG-299 y SIG-300.
Las evidencias históricas se conservan; esta tabla no les atribuye aprobación
sobre la corrección actual. SS-252 sigue siendo el registro de QA vigente.

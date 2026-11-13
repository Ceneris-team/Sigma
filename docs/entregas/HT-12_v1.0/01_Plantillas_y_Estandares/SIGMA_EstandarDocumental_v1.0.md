# Estándar documental local de requisitos SIGMA

Versión 1.0 · 10/11/2026 · Elaborado para SIG-41 / HT-12. Organización propuesta por autorización del usuario; cotejo externo pendiente.

## Nombres y versiones

La convención de trabajo es `SIGMA_TipoDocumento_vX.Y.ext`. SIGMA ocupa el lugar de PRY en esta entrega. X cambia cuando cambia sustancialmente el alcance o significado; Y para correcciones y ampliaciones compatibles. El número #34 es referencia declarada en el encargo, sin verificar contra el catálogo original.

## Ubicación

- `docs/01_Plantillas_y_Estandares`: plantilla y reglas locales reutilizables.
- `docs/requerimientos`: documentos y matrices mantenidos como fuente de la entrega.
- `docs/requerimientos/insumos`: transcripciones de entradas externas utilizadas.
- `docs/requerimientos/_trabajo`: contenido estructurado, generadores y controles de soporte; sus previews no forman parte del paquete.
- `docs/entregas/HT-12_v1.0`: copia congelada de la versión emitida.
- `docs/entregas/SIGMA_PaqueteHT12_v1.0.zip`: paquete listo para compartir; sin publicación externa automática.

Las subcarpetas del paquete son una propuesta local. No se presentan como rutas confirmadas del catálogo original.

## Identificadores y evidencia

RF-xx y RNF-xx son globales en este catálogo; Fxx identifica fuente y P-xx un pendiente. Conservar `MIN:RQ-xx`, `SIG:CP-xx` u otros namespaces históricos sin renumerar su origen. Jira debe citarse por clave, junto a HU/HT si ayuda; no equiparar HU iguales de tableros distintos.

El orden de autoridad es la fuente aceptada del cliente/Producto, los criterios de backlog validados, las decisiones aceptadas y la evidencia de implementación. El código permite describir comportamiento observado; no crea por sí solo un acuerdo funcional. Si las fuentes divergen, registrar el conflicto y su resolución pendiente.

## Presentación

Documento A4 con fuente legible, jerarquía consistente, márgenes amplios y tablas sin texto cortado. Usar azul oscuro para jerarquía y verde azulado para navegación, sin adornos que alteren la lectura. El Excel debe incluir filtros, encabezados congelados, textos ajustados y campos editables de decisión.

## Emisión y aceptación

Emitir un manifiesto SHA256 con los archivos incluidos y verificar las huellas dentro del ZIP. Indicar versión, línea base y límites de cobertura. Una emisión documental no acredita que sus requisitos estén implementados, probados o aceptados. Registrar aprobación real con fecha y evidencia, sin firmas simuladas.

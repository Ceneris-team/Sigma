# SS-14 / HU-07 — entrega de desarrollo

Actualización 02/12/2026: la corrección de DEF-39 y la evidencia de las pruebas con base se documentan en [SS-14 — corrección de ronda 1](ss-14-correccion-ronda1.md). Las comprobaciones de la entrega inicial que siguen son históricas.

Fecha: 27/11/2026. Rama: `jos_cambios`. Alcance: SS-78, SS-79 y SS-80.

## Funcionalidades reutilizadas

- El panel de detalles del espacio permite seleccionar `normaGases`. El backend valida la clave contra el catálogo y guarda la selección en el programa. Los valores propios por gas y su fuente se editan en el catálogo `gas_umbrales` del espacio.
- La importación consulta la norma del programa actual. La clave única `(programa_id, gas)` y el upsert evitan duplicar umbrales al reimportar. Los límites extraídos del equipo se conservan en columnas separadas y no sustituyen los límites vigentes del cliente.
- La plantilla activa vive en `normas-gases.catalogo.ts`; no se utiliza una tabla paralela de umbrales de referencia en el servicio. Las migraciones históricas no se reescriben.
- Un gas no cubierto por la norma conserva límites nulos. Cero es un límite válido y no se trata como ausencia de configuración.

## Ajustes realizados

El aviso «Sin umbral configurado para este gas» se muestra también al consultar el origen equipo: cambiar de pestaña ya no oculta que falta la configuración del cliente.

Se restaura la validación de coherencia de valores antes de la comprobación interna de autor de HU-02. Ambas ocurren antes de consultar o modificar la base. Un valor inválido sigue recibiendo 400 y una edición válida sin autor sigue recibiendo 401; el guard HTTP mantiene el permiso obligatorio.

## Comprobaciones de desarrollo

Tres suites existentes ejecutadas: `hu03-norma-cliente.spec.ts`, `normas-gases.spec.ts` y `analisis-datos-umbrales-referencia.contrato.spec.ts`: **25/25 pruebas aprobadas**. Cubren validación del catálogo, norma ausente/desconocida, gas no cubierto, límites negativos y ausencia de fuentes paralelas. Typecheck de backend y frontend aprobado.

No se ejecutó en esta entrega una prueba de navegador ni SQL entre dos espacios. QA debe comprobar selección y persistencia por espacio, importación repetida sin duplicados, conservación de valores propios del cliente, y aviso sin umbral en ambas pestañas. La aprobación de QA/PO, PR y CI permanece pendiente.

La selección de plantilla sirve para nuevos gases al importar; no reemplaza retroactivamente los límites ya editados. El catálogo global ofrece las plantillas existentes, no un administrador de múltiples documentos normativos versionados. La fuente del máximo de O2 continúa pendiente de validación documental según `docs/hu03-norma-gases.md`; no se afirma resuelta mediante estas pruebas.

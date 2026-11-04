# Plantilla de trabajo para ADR de SIGMA

Versión: 1.0. Fecha: 2026-10-27. Estado: provisional, pendiente de cotejo documental.

Esta plantilla local permite revisar HT-28. No es una copia ni una aprobación
de la plantilla del catálogo externo: ese archivo no fue proporcionado ni se
encontró en el repositorio. Su ubicación y el prefijo `SIGMA` son provisionales.

## Convención de trabajo

`PRY_TipoDocumento_vX.Y.ext`, con `PRY = SIGMA` como propuesta local.
Ejemplo: `SIGMA_ADR001RLS_v1.0.md`. Los números de ADR son identificadores de
decisión, no números de migración ni posiciones del catálogo de entregables.

Cada decisión tiene un documento; el índice conserva su estado, sustituciones
y enlace. Una decisión aceptada se sustituye mediante otro ADR, sin reescribir
su historia. Correcciones editoriales aumentan la versión menor; un cambio de
decisión requiere un ADR nuevo y revisión del responsable.

## Metadatos de cada ADR

- ID y título.
- Versión y fecha de elaboración.
- Historia y ámbito.
- Estado de implementación: observada / parcial / no implementada.
- Estado de decisión: propuesta / diferida / implementada observada pendiente de ratificar /
  aceptada / rechazada / sustituida. «Aceptada» exige evidencia de quién y cuándo.
- Responsable de revisión por rol; no asignar personas ni aprobaciones supuestas.
- Commit completo de la línea base y alcance de la inspección.
- Relación con otros ADR y deuda técnica.

## Contexto

Describir el problema, restricciones y comportamiento observado. Separar hechos
del código, inferencias del relevamiento y necesidades aún no confirmadas.

## Opciones

Comparar al menos mantener la solución actual y una alternativa, con sus costes,
riesgos y condiciones. No presentar alternativas reconstruidas como si existiera
un acta histórica de evaluación.

## Decisión

Identificar qué está implementado y qué se propone. Una propuesta documental no
autoriza cambios de infraestructura, proveedores, permisos ni datos.

## Consecuencias

Registrar beneficios esperados, costes, riesgos y deuda que se conserva.

## Evidencia y límites

Enlazar archivos y símbolos del commit de referencia. Una búsqueda sin resultados
en el repositorio no demuestra el estado de producción ni de servicios externos.

## Verificación y revisión

Indicar cómo validar la decisión, qué falta para aceptarla y qué cambio obliga
a revisarla. Vincular la deuda y los criterios para cerrarla.

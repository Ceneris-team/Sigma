# Plantilla de trabajo para documentos de arquitectura de SIGMA

Versión: 1.0. Fecha: 2026-11-16. Estado: provisional, pendiente de cotejo documental.
Historia: HT-14 (SIG-254 a SIG-257).

Plantilla local para las vistas de arquitectura (modelo conceptual, mapa de
integraciones, modelo de autenticación/autorización y DFD). Igual que la
[plantilla de ADR](SIGMA_PlantillaADR_v1.0.md), no es copia ni aprobación de la
plantilla del catálogo externo, que no fue proporcionada. Aplica las reglas del
[estándar documental](SIGMA_EstandarDocumental_v1.0.md).

## Convención

`PRY_TipoDocumento_vX.Y.ext` con `PRY = SIGMA` (propuesta local). Las vistas se
guardan en `docs/arquitectura/`. Los números de entregable del catálogo (#63–66)
se citan como referencia declarada, sin verificar contra el CSV original.

## Metadatos obligatorios

- Título, versión, fecha, historia Jira (clave SIG) y referencia de catálogo.
- Línea base: commit completo inspeccionado.
- Estado: elaborado / en revisión / aceptado. «Aceptado» exige quién y cuándo.
- Responsable de revisión por rol (no asignar personas ni firmas supuestas).

## Secciones

1. **Alcance y método**: qué se inspeccionó y qué no (código, BD desplegada,
   servicios externos, variables de entorno reales).
2. **Vista**: diagrama en Mermaid (renderizable en GitHub) y tabla que lo explica.
   Cada elemento del diagrama aparece en la tabla.
3. **Observado vs. propuesto**: separar lo implementado en la línea base de lo
   que el alcance aprobado o un ADR propone.
4. **Brechas y riesgos**: con evidencia y relación a deuda técnica / ADR.
5. **Evidencia**: enlaces relativos a archivos y símbolos del commit.
6. **Comprobación de criterios**: tabla criterio → resultado → evidencia.

## Reglas

- No inventar valores de configuración de producción; citar la variable.
- No copiar secretos, contraseñas, tokens ni datos personales reales.
- Las vistas deben coincidir entre sí: las entidades del DFD y del modelo de
  autorización existen en el modelo conceptual; las integraciones del DFD
  existen en el mapa de integraciones.

# ADR-008 — Contrato versionado de agentes de higiene

Fecha: 2026-11-24. Historia: HT-42 / SIG-67. Estado: implementado en código;
ratificación del Arquitecto de Software pendiente.

## Contexto

ADR-002 documentó formularios específicos por agente. Posteriormente HU-28 y
HT-43 incorporaron un editor `FormularioEsquema` v1 y un formulario dinámico.
Ese formato propio no es JSON Schema y no describe condiciones, fotografías ni
cálculos. HT-42 necesita un contrato declarativo comprobable con dosimetría,
vibración y polvo. La revisión actual se hizo sobre el árbol local, que contiene
otros cambios de HT-44; no se atribuyen a esta historia.

## Alternativas

1. Ampliar las configuraciones TypeScript por agente: conserva las pantallas,
   pero cada regla nueva sigue requiriendo programación.
2. Construir un intérprete propio de JSON Schema: obliga a mantener la semántica
   de `if/then`, tipos, referencias y restricciones.
3. Usar JSON Schema Draft-07 con Ajv y una extensión explícita de presentación
   y cálculos: permite separar validación estándar y comportamiento del motor.

## Decisión

Aplicar la opción 3. Se utiliza Ajv 6.15.0, ya presente en el lockfile, declarado
ahora como dependencia de producción. Draft-07 cubre los condicionales exigidos
y evita incorporar otro validador. La ampliación `x-sigma` tiene su propio
metacontrato v1, secciones, fotos, condiciones ambientales y cálculos.

`contrato` identifica la versión del lenguaje; `revision` identifica la revisión
semántica de una definición de agente. La revisión de publicación de HU-26
continúa siendo otra identidad. Cada `$id` incluye agente y revisión exactos.
No se busca automáticamente la última revisión cuando una solicitada falta.

Los cálculos son operaciones enumeradas sobre números o campos: promedio,
suma, producto y división. Se evalúan en orden, sin fórmulas JavaScript ni
`eval`; las dependencias adelantadas/cíclicas se rechazan. Los derivados del
cliente se descartan y recalculan, sin modificar la entrada. Se rechazan
resultados no finitos y referencias remotas. Las condiciones de presentación
no reemplazan las condiciones de obligatoriedad de JSON Schema.

Se conservan las pantallas y los snapshots existentes. HT-42 entrega el contrato,
el catálogo y el motor de validación, no una migración automática de formularios,
datos guardados, editor, sincronización ni exportadores. Al adoptar el contrato,
el flujo deberá congelar documento e identidad en el snapshot de HU-26 y usarlo
en cada lectura/edición, con un adaptador explícito para los payloads anteriores.
No basta con cambiar `FormularioEsquema.version` de 1 a otro número.

## Consecuencias

- Agregar una definición compatible con este lenguaje exige un documento JSON y
  su registro en el catálogo; no exige implementar nuevas reglas del motor.
- Un control o una operación nuevos requieren otra evolución del lenguaje y
  pruebas. El catálogo en disco no sustituye la administración por tenant.
- Los límites ambientales son controles de captura, no límites de exposición.
  La configuración no certifica una evaluación ocupacional ni impone normas
  de exposición nuevas. Las fórmulas clínicas/normativas quedan fuera de alcance.
- No se modifican documentos ya publicados. Cambios de rango, obligatoriedad,
  unidades o cálculo requieren nueva revisión; una migración de datos requiere
  decisión propia y trazabilidad, nunca reinterpretación silenciosa.
- Los metadatos de fotos no verifican el contenido binario. La carga mantiene
  sus controles de permisos, MIME real y tamaño en `FotoCampoFilePipe`.

## Evidencia y revisión

Código y pruebas: `backend/src/modules/agentes/esquemas/`.
Contrato y resultados: [HT-42](../arquitectura/HT-42_esquemas_higiene.md).
La comprobación utiliza datos sintéticos representativos de tres agentes reales;
no contiene datos personales ni implica una prueba de campo con monitoristas.

Este ADR concreta la opción 3 diferida por ADR-002. ADR-002 conserva su validez
para los flujos anteriores. Revisión pendiente del arquitecto y del responsable
de Higiene sobre rangos, equivalencias y adopción en pantalla.

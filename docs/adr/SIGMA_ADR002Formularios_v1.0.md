# ADR-002 · Formularios por agente y selección por preset técnico

Versión: 1.0. Fecha: 2026-10-27. Historia: HT-28 / SIG-38.
Estado de decisión: **implementada observada; ratificación de arquitectura pendiente**.
Implementación: formularios específicos y primitivas compartidas; sin motor universal declarado.
Revisión: Arquitecto de Software y responsables de Campo, por confirmar.
Línea base: `4409cb1d542d1a27a7dc9ed3e089ff1d9c61ada8`.
Plantilla: [plantilla local provisional](../01_Plantillas_y_Estandares/SIGMA_PlantillaADR_v1.0.md).

## Contexto

Las fichas varían por agente y por formato operativo. El modelo combina campos
comunes con `datos_agente` JSONB y copias de campo/oficina. El esquema define
presets con `motor_export` (`pdf_descriptor` o `excel_plantilla`) y `firma_final`.
Las rutas y el shell usan esas capacidades técnicas, además de los módulos y la
visibilidad del rol, en vez de tomar el nombre comercial como motor de pantalla.

El repositorio contiene formularios específicos. Tener JSONB y un preset no
significa que exista un constructor de formularios arbitrarios sin código.
Tampoco acredita que todo formulario use ya un contrato único y versionado.

## Opciones

1. Una aplicación y formularios separados por cliente. Permite variaciones
   rápidas, pero replica correcciones y acopla las reglas a nombres de empresas.
2. Formularios por agente con controles comunes y selección por capacidades del
   preset. Es la línea observada en el código y permite mantener los formatos.
3. Motor completamente declarativo con esquema versionado de campos y reglas.
   Facilita configuración futura, pero exige diseñar validaciones, dependencias,
   migración de borradores, compatibilidad offline y exportaciones.

Las opciones son una comparación actual, no una reconstrucción de aprobaciones.

## Decisión

Documentar la opción 2 como implementación observada. Proponer conservar el
encaminamiento por preset técnico y la reutilización de componentes, sin
incorporar reglas nuevas basadas en códigos de cliente.

Mantener las validaciones de negocio en la API y transportar la misma identidad
de programa al guardar y sincronizar. La posibilidad de cambiar un preset no
autoriza convertir fichas históricas ni reinterpretar sus snapshots.

Diferir la opción 3 hasta disponer de un conjunto representativo de formularios,
reglas y versiones. No se establece en HT-28 una migración a un constructor
universal ni se presentan todos los JSONB existentes como contratos equivalentes.

## Consecuencias

- Los formatos particulares se conservan y pueden evolucionar por agente.
- Se mantienen componentes y validaciones repetidos; su extracción se controla
  con pruebas funcionales y no solo con semejanza visual.
- Un preset debe declarar capacidades coherentes con las pantallas y exports;
  ocultar el menú no reemplaza el control de la API.
- El motor declarativo tendría costes propios de compatibilidad y versionado;
  todavía no se han estimado ni aprobado.
- Relación con DT-002 y DT-006 del [registro de deuda](../deuda-tecnica/SIGMA_RegistroDeudaTecnica_v1.0.md).

## Evidencia y límites

- [Presets y capacidades](../../backend/src/db/schema/proyectos.ts): `presetsFicha`.
- [Datos y snapshots](../../backend/src/db/schema/monitoreo.ts): `fichasMonitoreo`.
- [Rutas y motores](../../frontend/lib/modulos-rutas.ts): `MotorExport`, `MODULOS_RUTAS`.
- [Configuración](../../backend/src/modules/configuracion-espacio/configuracion-espacio.service.ts):
  `motorExport`, `formatoExportPermitido`.
- [Formularios específicos](../../frontend/app/(espacios)/espacios/[codigo]/(app)/campo).

La razón de preservar variantes se infiere de su estructura y comentarios; falta
ratificación del equipo. No se ha realizado una auditoría de todos los campos.

## Verificación y revisión

Revisar una ficha por motor y agentes representativos; validación de API,
borrador, sincronización y exportación. Para un futuro motor declarativo exigir
un prototipo con campos condicionales, edición de un borrador anterior y
equivalencia de datos/exportación. Revisar al introducir un nuevo preset o
cambiar el significado de los snapshots.

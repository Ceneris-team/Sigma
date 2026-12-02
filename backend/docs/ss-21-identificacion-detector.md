# SS-21 / HU-19 — identificar el detector al importar

Actualización 02/12/2026: [Corrección de DEF-47 / SS-302](ss-21-correccion-ronda1.md) añade la resolución de duplicados del inventario desde Importar, dentro de Gases, con autorización, baja lógica y auditoría. La evidencia inicial que sigue es histórica.

Entrega de desarrollo: 01/12/2026. Subtareas SS-81, SS-82 y SS-249.
Los cambios permanecen en develop local; aceptación de QA y CI pendientes.

## Comportamiento

| Archivo / coincidencia | Identificación y resolución |
|---|---|
| Blackline, serie conocida | Usa el identificador del contenido del archivo y la serie canónica del catálogo del espacio. No depende del nombre del archivo. |
| Blackline, serie nueva | Se muestra pendiente; requiere confirmar su registro antes de importar. La serie del archivo no puede reemplazarse por otra. |
| Varias coincidencias activas compatibles | Se informa `motivo: ambiguo` en la revisión y el formulario explica el conflicto. El backend devuelve 409 `DETECTOR_AMBIGUO`, incluso ante un intento de registrar la misma serie. Se corrige el catálogo y se repite la revisión. |
| Crowcon sin serie en el export | Cada archivo requiere elegir un detector del catálogo o escribir y confirmar una serie nueva. No se inventa una identidad desde el nombre del CSV. |
| Detector inactivo o de otra marca | Se conserva el rechazo existente. Un candidato inactivo no oculta a la única coincidencia activa compatible. |
| Resolución parcial del lote | Se valida el plan completo antes de guardar. No se debe importar solo la parte resuelta del lote. |

La asociación existente aplica la serie seleccionada a las lecturas y recalcula
su identidad/hash. Renombrar el archivo mantiene la identidad; elegir otro
detector la distingue. Las altas se realizan dentro de la transacción de
importación; cancelar la selección no crea detectores.

## Corrección de ambigüedad

Antes, el catálogo fusionaba las entradas de inventario con el mismo número de
serie normalizado y conservaba la primera. Eso ocultaba duplicados legados con
variaciones de mayúsculas o espacios. Ahora conserva las identidades del
inventario; la representación de la misma serie en `gas_detectores` completa
metadatos sin crear otro candidato artificial. No modifica datos existentes.

La revisión solo autoriza una asociación automática si existe exactamente una
coincidencia activa de marca compatible. El contrato añade `motivo` opcional,
sin alterar la respuesta de los pendientes que ya se resolvían correctamente.
El formulario no considera resuelta una ambigüedad aunque conserve una elección
previa. El guardado también valida esto, sin confiar únicamente en la interfaz.

Las identidades de las lecturas se basan en serie y espacio; por eso seleccionar
arbitrariamente un UUID entre series duplicadas no resuelve su ambigüedad. Un
responsable debe corregir esos duplicados antes de importar.

## Pruebas y evidencia

- `detectores-identificacion-hu19.spec.ts` y `detectores-importacion.spec.ts`:
  **33 pruebas aprobadas**. Cubren identificación única, serie canónica, varios
  archivos/detectores, serie nueva, ausencia de serie, selección inválida,
  resolución del lote y asociación de lecturas/hash mediante la ruta real de
  importación con persistencia sustituida.
- Pruebas nuevas: ambigüedad y 409, corrección del catálogo seguida de nueva
  revisión, conservación de duplicados reales frente al catálogo de gases y
  coexistencia de una entrada inactiva con la única válida.
- Ocho pruebas de `detectores-importacion.integration.spec.ts` omitidas por
  falta de conexión SQL; no se cuentan como aprobadas.
- Render real de IdentificarDetectores con ReactDOMServer: alerta de ambigüedad
  sin checkbox de alta, confirmación para serie nueva y selección para archivo
  sin serie comprobados. No sustituye una prueba de interacción de navegador.
- Typecheck de backend y frontend aprobado; lint de los archivos de lógica,
  prueba nueva y los dos componentes frontend modificado: aprobado.

Las suites `detectores*.spec.ts` están incluidas en el workflow existente de
Análisis de datos. CI debe ejecutarlas sobre la entrega publicada; este documento
no afirma que una ejecución remota haya terminado en verde.

Comando desde backend con la conexión de pruebas configurada:

```powershell
npx.cmd jest --runInBand --runTestsByPath src/modules/analisis-gases/detectores-identificacion-hu19.spec.ts src/modules/analisis-gases/detectores-importacion.spec.ts src/modules/analisis-gases/detectores-importacion.integration.spec.ts
```

## Pendiente antes de aprobación

Publicar por PR y completar revisión/CI. QA debe importar un archivo conocido,
uno sin coincidencia y uno sin serie; resolverlos, comprobar los registros
guardados y repetir tras renombrar el archivo. Para la ambigüedad, usar dos
entradas activas con la misma serie normalizada: debe bloquear y mostrar el
motivo; corregir el catálogo y repetir debe permitir continuar. Comprobar que
un equipo de otro espacio no se ofrece ni se acepta y que cancelar o dejar un
lote incompleto no genera altas parciales.

No se modifican los casos ni el veredicto de la subtarea de QA. Esta entrega no
ejecutó E2E, no cambió datos de negocio y no requiere una migración nueva.

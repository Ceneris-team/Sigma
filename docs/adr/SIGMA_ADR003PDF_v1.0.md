# ADR-003 · Servicio común de PDF con renderizadores por familia

Versión: 1.0. Fecha: 2026-10-27. Historia: HT-28 / SIG-38.
Estado de decisión: **propuesta; consolidación parcialmente existente**.
Implementación: motor común Excel→PDF y renderizadores PDF directos en paralelo.
Revisión: Arquitecto de Software y responsables de exportación/QA, por confirmar.
Línea base: `4409cb1d542d1a27a7dc9ed3e089ff1d9c61ada8`.
Plantilla: [plantilla local provisional](../01_Plantillas_y_Estandares/SIGMA_PlantillaADR_v1.0.md).

## Contexto

Las cadenas basadas en plantillas construyen un workbook con ExcelJS y lo
renderizan con `HojaExcelPdfService`, que dibuja mediante PDFKit. Dosimetría,
Polvo y Arsénico ya reutilizan ese motor: no conservan necesariamente una copia
manual completa del layout de Excel. Sus anclas de firma y tamaños difieren.

También existen renderizadores PDF directos para fichas, informes y reportes de
gases. `CadenasCustodiaPdfService` tiene 10 687 líneas físicas. En él se observan
bloques muy similares para frío/calor, con diferencias de alineación; los
adaptadores de exportación repiten la secuencia workbook→firma→renderizado.

No se ha demostrado que los documentos completos sean duplicados byte a byte.
Dos formatos de negocio diferentes no se vuelven redundantes por usar PDFKit.
La deuda verificable es la repetición de dibujo/orquestación y la concentración
de responsabilidades, no la existencia de varias clases con «PDF» en el nombre.

## Opciones

1. Mantener implementaciones independientes. Conserva fidelidad a corto plazo,
   pero exige corregir elementos comunes en varios sitios.
2. Un solo layout o conversor para todos los documentos. Simplifica la interfaz,
   pero puede perder los formatos y geometrías específicos ya existentes.
3. Un servicio de orquestación con contratos comunes y adaptadores por familia:
   workbook/plantilla y descriptor PDF directo, con utilidades compartidas.

No se han aprobado sustituciones de librerías ni comparado nuevos proveedores.

## Decisión

Proponer la opción 3 de forma incremental. Aprovechar el motor de hoja ya
existente, compartir recursos (rutas seguras, tipografía, firmas, cabeceras y
paginación cuando sean equivalentes) y mantener por separado el mapeo/layout que
responde a un formato distinto. Una interfaz común no implica un único layout.

Separar autorización y construcción del payload del renderizado. El renderizador
debe recibir datos ya autorizados y recursos de almacenamiento seguro. Las
descargas siguen protegidas; no se reintroducen URLs públicas de `/uploads`.

Extraer primero un bloque repetido con una prueba de equivalencia. Mantener las
anclas específicas y la regla de firma final hasta demostrar su equivalencia.
El servicio común integral aún no está implementado ni aprobado por este ADR.

Esquema de la propuesta, conservando los renderizadores existentes:

```mermaid
flowchart LR
  A[Payload autorizado] --> B[Orquestador propuesto]
  B --> C[Adaptador de plantilla]
  B --> D[Adaptador de descriptor]
  C --> E[HojaExcelPdfService existente]
  D --> F[Renderizadores directos existentes]
  E --> G[PDF privado]
  F --> G
```

## Consecuencias

- Reduce el coste de corregir un elemento común sin forzar formatos iguales.
- Conserva costes de mantener y probar dos familias de renderización.
- Puede alterar saltos, tamaños, posiciones o firmas si la extracción no se
  acompaña de comparación visual; se necesita una colección de referencia.
- El éxito no se mide por borrar wrappers, sino por reducir duplicación sin
  cambiar el documento requerido ni su acceso.
- Deudas relacionadas: DT-001 y DT-003 del [registro](../deuda-tecnica/SIGMA_RegistroDeudaTecnica_v1.0.md).

## Evidencia y límites

- [Motor Excel→PDF](../../backend/src/modules/monitoreo/hoja-excel-pdf.service.ts): `renderizar`.
- [Adaptador Dosimetría](../../backend/src/modules/monitoreo/dosimetria-pdf-export.service.ts),
  [Polvo](../../backend/src/modules/monitoreo/polvo-pdf-export.service.ts) y
  [Arsénico](../../backend/src/modules/monitoreo/arsenico-pdf-export.service.ts): `generarPdf`.
- [PDF de fichas](../../backend/src/modules/cadenas-custodia/cadenas-custodia-pdf.service.ts):
  `_drawEtFrioBloqueColaborador` y `_drawEtCalorBloqueColaborador`.
- [Informes](../../backend/src/modules/informes/services/pdf-generator.service.ts) y
  [reporte de gases](../../backend/src/modules/monitoreo/analisis-datos-reporte.service.ts).
- [Recursos seguros](../../backend/src/common/upload-path.ts) y
  [pruebas de almacenamiento PDF](../../backend/src/modules/informes/services/pdf-storage.spec.ts).

## Verificación y revisión

Antes de aceptar la consolidación: comparar texto, número/tamaño de páginas,
geometría, tablas largas, fotos, firmas y recursos ausentes en ambas familias;
verificar descarga sin sesión y acceso entre programas. Revisar al incorporar
un formato nuevo, cambiar de librería o introducir almacenamiento remoto.

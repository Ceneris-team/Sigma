# Fichas de monitoreo en SIGMA

Una ficha registra una evaluación de un agente en un proyecto. Para decidir qué formulario abrir, qué datos pedir y qué documento producir, identifica el espacio, el proyecto, el agente y la configuración de fichas del programa. Dos espacios pueden compartir el mismo formulario y tener catálogos, responsables y formatos distintos.

## Configurar un espacio

1. Entra por `/espacios/[codigo]` y comprueba la pertenencia del proyecto al espacio. El código identifica el contexto de datos. La interfaz compartida se describe en [Frontend único por espacio](SS-50_HT-28_frontend-unificado.md).
2. Consulta el [preset del proyecto](../../backend/src/common/preset-programa.ts). `motorExport` distingue los flujos `excel_plantilla` y `pdf_descriptor`. Consulta `firmaFinal` por separado. La extensión PDF de un entregable por sí sola no identifica el motor.
3. Comprueba los módulos habilitados y los permisos para capturar, revisar, administrar opciones o firmar. Si hay una asignación temporal, verifica el rol efectivo durante la vigencia y al vencer. Registra quién autorizó el cambio y su periodo. Véase [Acceso a la API](../seguridad/acceso-api.md).
4. Configura las opciones por campo y programa. El [servicio de catálogos](../../backend/src/modules/catalogos/catalogos.service.ts) filtra las opciones activas por defecto. Usa claves distintas cuando dos agentes necesiten listas independientes.

## Captura y revisión

| Momento | Qué debe comprobar el equipo |
| --- | --- |
| Captura | Elegir proyecto y agente, identificar el equipo y guardar el borrador. Cuando el espacio use padrón SAP, contrastar al colaborador y su área. Conservar el área real declarada si difiere del padrón. |
| Evidencias | Volver a abrir la ficha y verificar fotos, firmas y archivos de instrumento. Contrastar los valores extraídos con el documento de origen antes de aprobarlos. |
| Traspaso a oficina | En flujos con esta etapa, entregar la captura como `pendiente_oficina`. Verificar autor, fecha y versión de campo después de completar los datos de oficina. Una misma persona puede actuar en las dos etapas. |
| Revisión | En el envío directo, `enviarRevisionFicha` admite `borrador` u `observado` y registra el envío como `completa`. Para una corrección, conservar el motivo, la persona responsable y la fecha. |
| Aprobación | `aprobarFicha` comprueba programa y estado. Admite `completa`, `sincronizada` u `observado`. Ante una modificación concurrente, recargar la ficha antes de decidir de nuevo. |
| Firma final | Si el preset la exige, comprobar la firma propia del responsable autorizado y su aparición en el formato correspondiente. La aprobación y la firma final son pasos distintos. |

El traspaso a oficina y el envío directo son recorridos distintos. Si una entrega desaparece de la bandeja, revisar el estado persistido, el proyecto, el agente y el historial antes de repetir la captura. Consultar el [servicio de monitoreo](../../backend/src/modules/monitoreo/monitoreo.service.ts) y el [registro de campo y oficina](../../backend/drizzle/0063b_fichas_completado_campo_oficina.sql).

## Incorporar o modificar un agente

- Documentar campos, unidades, obligatoriedad, listas, mediciones y condiciones ambientales a partir de un formato de referencia sin datos personales. Decidir qué datos pertenecen a campo y cuáles completa oficina.
- Revisar los [esquemas de higiene](HT-42_esquemas_higiene.md) y reutilizar los componentes compartidos. Asociar el agente al programa y comprobar que otro espacio con el mismo nombre de agente conserva su propia definición.
- Fijar ejemplos de cálculo con entradas, unidades, norma aplicable y resultado esperado. Para STEL y TWA incluir un caso sin cobertura suficiente. La ausencia de datos no acredita una exposición segura.
- Cuando la plantilla use un código diario, validar el prefijo y correlativo contra un ejemplo aprobado. Los [prefijos de cadena](../../backend/src/modules/monitoreo/prefijo-cadena.util.ts) pertenecen a ese formato. Evitar deducirlos de las iniciales del agente.
- Generar el entregable y comparar con el formato aprobado. Revisar unidades, decimales, textos largos, fotos ausentes y múltiples, márgenes, saltos de página y ubicación de firmas. En la [exportación versionada](../../backend/src/modules/monitoreo/version-agente-export.service.ts), comprobar el adjunto `definicion-agente.json` del PDF o la hoja «Definición del agente» del XLSX.
- Abrir una ficha anterior tras publicar la nueva versión y contrastar su definición y resultados. Repetir la prueba en un espacio con otro preset.

## Verificación de entrega

La exportación conjunta de fichas de campo admite hasta 5.000 filas. Si la selección excede el límite, la API rechaza la solicitud completa. Usar el filtro de proyecto cuando permita reducir la selección. Este límite corresponde a `exportarFichasExcel`.

Para una regresión, usar dos espacios de prueba, un agente compartido y opciones distintas. Cambiar una opción en el primero, comprobar que el segundo conserva la suya e intentar consultar la ficha del primero desde el segundo. Verificar también el contenido del archivo descargado y la ausencia de datos cruzados.

### Trazabilidad de requisitos HT-12

Esta guía sirve como fuente funcional F02 para futuras generaciones. Los criterios de aceptación requieren pruebas por configuración.

| Requisitos | Evidencia que debe conservarse |
| --- | --- |
| RF-11 y RF-13 | Versiones de campo y oficina, responsables, aprobación y firma cuando corresponda. |
| RF-15 y RF-16 | Contraste con el padrón y cambio de catálogo aislado por espacio. |
| RF-17 y RNF-16 | Documento de referencia, resultados numéricos y comparación visual por motor. |
| RF-35 | Membresía, periodo del rol temporal y acceso antes, durante y después de su vigencia. |

# Requerimientos funcionales y no funcionales de SIGMA

Versión 2.0 · 10 de noviembre de 2026 · SIG-41 / HT-12 · Rama Ccasani

Esta versión consolida los requisitos funcionales y no funcionales de San Martín, Cerro Verde y la evolución SaaS de SIGMA, con un anexo del análisis de gases de Minsur. Sirve como base común de la matriz de trazabilidad y como insumo de revisión de Producto, Desarrollo y QA.

**Estado:** Versión 2.0 de elaboración documental con el backlog SIG reconciliado. Pendiente de aceptación funcional y cotejo con el catálogo externo. No certifica la implementación ni sustituye una aprobación de SLA.

## Control y alcance

Línea base técnica: `b508a6f5738318411f46e1af022685cca6873903`. Responsable por rol: Scrum Master. Autoría: preparación documental asistida a solicitud del usuario; sin firmas atribuidas.

Se incluyen planificación SM, cadenas CV, plataforma compartida y análisis de gases Minsur. Las fuentes de implementación se registran como comportamiento observado; los documentos históricos conservan su fecha y alcance. El archivo Jira.csv contiene 843 actividades de SIG: 68 HU y 92 HT principales se identifican por clave. Seis HT tienen tipo Jira Historia y se clasifican por su etiqueta para evitar un conteo incorrecto. No se extrapola a proyectos no incluidos en el archivo.

## Convención y uso

RF-xx identifica comportamiento funcional y RNF-xx una propiedad de calidad. Los identificadores son globales en este catálogo y no sustituyen MIN:RQ-xx. Las claves Jira se conservan cuando están documentadas. Una etiqueta HU sin clave mantiene su contexto y no se convierte en un ticket nuevo.

Prioridades propuestas: Crítica cuando afecta aislamiento, privacidad o integridad; Alta para operación principal; Media para evolución que necesita definición. Todas requieren revisión del equipo. Estado observado no equivale a probado ni aceptado.

## Resumen

87 RF y 28 RNF; 39 fuentes y 34 equivalencias de requisitos históricos. Las 68 HU y las 92 HT de la exportación SIG tienen al menos un enlace. Las referencias legadas MIN se conservan aparte y no aumentan el denominador SIG.

## Requisitos funcionales

### RF-01 Acceder y cerrar sesión

**Ámbito:** SaaS · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe autenticar usuarios, emitir una sesión y permitir su cierre.

**Aceptación verificable:** Un usuario válido accede; credenciales inválidas se rechazan; cerrar sesión invalida su acceso autenticado.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F11.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RF-02 Seleccionar el espacio de trabajo

**Ámbito:** SaaS · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El usuario debe acceder únicamente a los espacios autorizados y operar con el rol de su membresía.

**Aceptación verificable:** Cambiar de espacio actualiza rol y permisos; una membresía ausente impide entrar.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F11, F13.

**Relaciones:** MIN-55 / HT-08.

### RF-03 Configurar módulos y navegación

**Ámbito:** SaaS · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

La administración debe habilitar módulos por espacio y controlar su visibilidad por rol.

**Aceptación verificable:** Deshabilitar un módulo lo retira de navegación e impide sus operaciones de API.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F12, F38, F39.

**Relaciones:** SIG-34 / HT-03; SIG-54 / HT-25; SIG-65 / HT-26; MIN-52 / HT-01; MIN legado:sin clave / HT-01.

### RF-04 Administrar proyectos

**Ámbito:** SM y SaaS · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe registrar proyectos con sede, programa, responsables y estado, conservando su historial.

**Aceptación verificable:** Crear y modificar un proyecto conserva pertenencia e historial y permite consultar su estado.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F04.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RF-05 Planificar el cronograma

**Ámbito:** SM · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe planificar días de traslado, inducción, campo, gabinete y descanso.

**Aceptación verificable:** El consolidado reproduce fechas y bloques registrados; una reprogramación conserva su trazabilidad.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F05.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RF-06 Gestionar disponibilidad y ausencias

**Ámbito:** SM · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe registrar ausencias y considerar sus estados al validar disponibilidad de personal.

**Aceptación verificable:** Un caso de ausencia bloqueante se identifica para su fecha y no se asigna como disponibilidad libre.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F06, F08.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RF-07 Controlar metas y headcount

**Ámbito:** SM · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe importar y consultar headcounts por proyecto para apoyar la planificación de evaluaciones.

**Aceptación verificable:** Una importación válida se vincula al proyecto correcto y sus cantidades se consultan sin mezclar espacios.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F35.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RF-08 Administrar equipos

**Ámbito:** SM y CV · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe registrar ubicación, estado, certificados y asignación o devolución de equipos.

**Aceptación verificable:** La asignación y devolución actualizan su estado e historial y permiten consultar certificados.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F07.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RF-09 Capturar fichas por agente

**Ámbito:** SM y CV · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe registrar datos comunes y específicos del agente, con trabajador o punto según corresponda.

**Aceptación verificable:** Una ficha personal exige sus datos aplicables; una ficha por área no obliga a inventar un trabajador.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F08, F37, F39.

**Relaciones:** SIG-100 / HT-49; SIG-101 / HT-50.

### RF-10 Guardar borradores

**Ámbito:** SM y CV · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe permitir conservar una ficha incompleta y continuar su edición.

**Aceptación verificable:** Reabrir el borrador reproduce datos y referencias capturados sin convertirlo en aprobado.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F08, F37.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RF-11 Completar campo y oficina

**Ámbito:** CV · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe permitir el traspaso de la captura de campo a oficina y conservar las versiones de cada etapa.

**Aceptación verificable:** El traspaso identifica autor y fecha; la versión de campo sigue consultable tras completar oficina.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F02, F37.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RF-12 Revisar y aprobar fichas

**Ámbito:** SM y CV · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

Los roles autorizados deben revisar, corregir y aprobar fichas conforme al flujo del preset.

**Aceptación verificable:** Aprobar cambia la disponibilidad de exportación; una corrección registra actor y fecha; observar solo se ofrece donde el flujo lo admite.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F08, F09.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RF-13 Firmar documentos finales

**Ámbito:** CV · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe registrar la firma propia y aplicar la firma final cuando el preset la requiera.

**Aceptación verificable:** Solo el rol autorizado firma; los documentos reflejan la firma según las reglas del formato.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F02, F08, F09.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RF-14 Adjuntar evidencia de campo

**Ámbito:** SM y CV · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe vincular fotos, firmas y archivos de instrumentos a su ficha.

**Aceptación verificable:** Abrir la ficha recupera los adjuntos correctos; quitar uno no elimina evidencia de otra ficha.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F08, F37.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RF-15 Validar el padrón SAP

**Ámbito:** CV · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe permitir contrastar al colaborador y su área con el padrón SAP del espacio.

**Aceptación verificable:** La consulta recupera al colaborador correcto y permite conservar el área real declarada en campo.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F02.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RF-16 Administrar catálogos

**Ámbito:** CV · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El rol autorizado debe mantener las opciones de formularios por agente y espacio.

**Aceptación verificable:** Una opción editada aparece en el formulario correspondiente y no modifica los catálogos de otro espacio.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F02, F13, F39.

**Relaciones:** SIG-82 / HT-33.

### RF-17 Generar documentos por preset

**Ámbito:** SM y CV · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe generar documentos con el motor del preset y el formato del cliente.

**Aceptación verificable:** Una ficha de muestra produce Excel/PDF aplicables con campos, fotos y firmas en sus posiciones acordadas.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F02, F09, F39.

**Relaciones:** SIG-88 / HT-44; SIG-107 / HT-51.

### RF-18 Consolidar la Base de Datos

**Ámbito:** CV · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe consolidar fichas aprobadas y permitir correcciones de columnas sin alterar la ficha fuente.

**Aceptación verificable:** Un override cambia la salida consolidada y la ficha original conserva su contenido.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F10, F37.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RF-19 Exportar Excel por agente

**Ámbito:** CV y SaaS · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe permitir seleccionar columnas y filtros por agente, solicitar una exportación y descargarla al finalizar.

**Aceptación verificable:** El archivo respeta columnas y filtros; la solicitud muestra estado y notifica al usuario autorizado.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F26, F39.

**Relaciones:** SIG-144 / HU-35.

### RF-20 Capturar sin conexión

**Ámbito:** SM y CV · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe conservar fichas, fotos y firmas offline y sincronizarlas al recuperar conectividad.

**Aceptación verificable:** Guardar, cerrar y reabrir conserva el pendiente; la sincronización confirmada evita una ficha duplicada.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F15, F32, F39.

**Relaciones:** SIG-94 / HU-27.

### RF-21 Importar archivos de detectores

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe reconocer los formatos Blackline y Crowcon y exigir los archivos obligatorios aplicables.

**Aceptación verificable:** Un lote completo importa sus series; uno incompleto es rechazado; el tipo se reconoce por estructura.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F17, F18, F39.

**Relaciones:** SIG-741 / HT-88; MIN-9 / HU-02; MIN legado:sin clave / HU-01; MIN legado:sin clave / HU-24; MIN legado:sin clave / HU-26; MIN legado:sin clave / HU-25; MIN legado:sin clave / HU-02; MIN legado:sin clave / HU-03.

### RF-22 Conservar procedencia y reimportación

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe conservar el origen de las lecturas y permitir eliminar importaciones con recálculo coherente.

**Aceptación verificable:** Reimportar no infla las mediciones; eliminar una importación retira sus aportes sin borrar otras fuentes válidas.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F17, F18.

**Relaciones:** MIN-18 / HU-07; MIN-17 / HU-30; MIN legado:sin clave / HU-07; MIN legado:sin clave / HU-30.

### RF-23 Consultar series y rangos

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe filtrar por detector, gas y rango, mostrando lecturas y huecos temporales.

**Aceptación verificable:** Los extremos del rango se respetan y un hueco no se representa como medición continua.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F17, F25, F39.

**Relaciones:** SIG-31 / HU-02; MIN-32 / HU-36; MIN legado:sin clave / HU-09; MIN legado:sin clave / HU-34; MIN legado:sin clave / HU-10; MIN legado:sin clave / HT-09; MIN legado:sin clave / HU-36; MIN legado:sin clave / HU-08; MIN legado:sin clave / HU-35.

### RF-24 Calcular exposición por jornada

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe calcular STEL y TWA con los intervalos medidos y la jornada de cada día.

**Aceptación verificable:** Casos de referencia reproducen STEL/TWA; días distintos no comparten divisor y el tiempo sin lecturas no se inventa.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F17, F20, F25, F39.

**Relaciones:** SIG-27 / HU-01; SIG-731 / HT-87; SIG-734 / HT-91; MIN legado:sin clave / HU-10; MIN legado:sin clave / HU-12; MIN legado:sin clave / HT-04; MIN legado:sin clave / HU-33.

### RF-25 Identificar alarmas por episodio

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe identificar episodios reales y sus tiempos dentro del rango seleccionado.

**Aceptación verificable:** La tabla y la curva muestran episodios coherentes; eventos de prueba y fin no se cuentan como alarmas nuevas.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F17, F21, F39.

**Relaciones:** SIG-31 / HU-02; SIG-730 / HU-11; MIN legado:sin clave / HU-12; MIN legado:sin clave / HU-31.

### RF-26 Configurar límites y auditarlos

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

Solo el permiso autorizado debe modificar umbrales vigentes, manteniendo valores del equipo separados y un historial del cambio.

**Aceptación verificable:** Sin permiso se rechaza la edición; el cambio autorizado registra actor, fecha y valores anterior/nuevo.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F17, F18, F39.

**Relaciones:** SIG-29 / HU-05; SIG-736 / HU-16; MIN-39 / HU-17; MIN legado:sin clave / HU-16; MIN legado:sin clave / HU-17; MIN legado:sin clave / HU-15.

### RF-27 Justificar exposición y alarmas

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe conservar justificaciones por hora y por episodio como registros distintos.

**Aceptación verificable:** Editar la justificación de una hora no sustituye la del episodio; ambas se recuperan en su contexto.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F17, F39.

**Relaciones:** SIG-742 / HT-92; MIN legado:sin clave / HU-10; MIN legado:sin clave / HU-32; MIN legado:sin clave / HT-13.

### RF-28 Registrar jornada y comunicación

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe guardar jornada, portador y datos de evacuación/comunicación aplicables.

**Aceptación verificable:** Un borrador permite avance parcial; las horas inválidas se rechazan y el cierre exige los datos obligatorios.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F18, F24, F39.

**Relaciones:** SIG-33 / HU-04; SIG-35 / HU-10; SIG-737 / HU-19; MIN legado:sin clave / HU-19; MIN legado:sin clave / HU-20; MIN legado:sin clave / HU-08; MIN legado:sin clave / HU-35.

### RF-29 Cerrar y reabrir jornadas por cambios

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe cerrar una jornada validada e invalidar el cierre cuando cambien hechos relevantes.

**Aceptación verificable:** Una jornada cerrada rechaza edición ordinaria; cambios de lecturas, justificaciones o límites reabren según la regla documentada.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F24, F39.

**Relaciones:** SIG-35 / HU-10.

### RF-30 Advertir cobertura insuficiente

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe informar cadencia, tiempo medido y confiabilidad, y exigir confirmación para una cadencia insuficiente.

**Aceptación verificable:** La previsualización no escribe; la importación no confirmada responde con conflicto; las advertencias siguen tras confirmar.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F20, F39.

**Relaciones:** SIG-735 / HU-14; MIN legado:sin clave / HU-09; MIN legado:sin clave / HU-34; MIN legado:sin clave / HU-14.

### RF-31 Administrar detectores

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe mantener serie, marca, modelo, calibración y último bump por espacio.

**Aceptación verificable:** La serie es única dentro del espacio; reimportar eventos antiguos no retrocede el último bump ni sustituye datos manuales del certificado.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F22, F39.

**Relaciones:** SIG-743 / HU-22.

### RF-32 Consultar flota por excepciones

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe resumir detectores con alarmas, tiempo fuera de límite, jornadas pendientes o problemas de certificado.

**Aceptación verificable:** Un rango de hasta 31 días muestra una fila por detector con lecturas válidas; gases simultáneos no duplican duración.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F23, F39.

**Relaciones:** SIG-744 / HU-23.

### RF-33 Generar reporte y Excel de alarmas

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe exportar el reporte técnico y los episodios del rango con los filtros aplicados.

**Aceptación verificable:** El Excel contiene una fila por episodio y coincide con el rango de pantalla; el PDF conserva la información requerida.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F17, F33, F39.

**Relaciones:** SIG-37 / HU-09; MIN legado:sin clave / HU-10; MIN legado:sin clave / HU-21; MIN legado:sin clave / HT-12.

### RF-34 Asistir la comunicación de resultados

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El asistente debe interpretar hechos calculados, informar limitaciones y recomendar comunicación sin decidir controles operativos.

**Aceptación verificable:** Si faltan datos, lo declara; sin proveedor usa reglas locales; cambiar hechos invalida la caché del análisis.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F21, F39.

**Relaciones:** SIG-731 / HT-87; SIG-738 / HU-20; MIN legado:sin clave / HT-04; MIN legado:sin clave / HU-20; MIN legado:sin clave / HT-07.

### RF-35 Administrar membresías y roles temporales

**Ámbito:** SaaS · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe administrar membresías y reasignaciones temporales autorizadas, con vigencia y trazabilidad.

**Aceptación verificable:** Una reasignación cambia permisos durante su vigencia y al vencer restablece el comportamiento previsto.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F02, F13.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RF-36 Aplicar retención y bloqueo legal

**Ámbito:** SaaS · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe configurar retención por espacio y respetar bloqueos legales al ejecutar una depuración.

**Aceptación verificable:** Una política vencida identifica recursos elegibles; un bloqueo vigente impide su eliminación y queda trazado.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F31, F39.

**Relaciones:** SIG-86 / HU-23.

### RF-37 Versionar configuración del agente

**Ámbito:** SaaS · **Prioridad propuesta:** Alta · **Estado:** Requisito de backlog con criterios; implementación no verificada en HT-12

El sistema deberá conservar la versión de agente usada por cada ficha.

**Aceptación verificable:** Cada ficha referencia su definición versionada; publicar una versión nueva no modifica las existentes; el historial identifica autor y fecha.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F01, F39.

**Relaciones:** SIG-67 / HT-42; SIG-68 / HU-26.

### RF-38 Configurar plantillas por tenant y agente

**Ámbito:** SaaS · **Prioridad propuesta:** Alta · **Estado:** Requisito de backlog con criterios; implementación no verificada en HT-12

La administración deberá configurar las plantillas de entregables por tenant y agente.

**Aceptación verificable:** Las plantillas por agente heredan de una base, ofrecen vista previa, conservan la versión usada por PDF y permiten omitir campos vacíos de forma configurable.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F01, F39.

**Relaciones:** SIG-105 / HU-29; SIG-136 / HT-82.

### RF-39 Presentar una vista para clientes

**Ámbito:** SaaS · **Prioridad propuesta:** Media · **Estado:** Requisito de backlog con criterios; implementación no verificada en HT-12

La landing pública debe presentar SIGMA, funcionalidades, beneficios y contacto y ofrecer acceso a la plataforma.

**Aceptación verificable:** El menú navega a Inicio, Funcionalidades, Beneficios y Contacto; Ingresar a SIGMA abre el login y el contenido funciona sin cortes en computadora, tableta y móvil.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F01, F39.

**Relaciones:** SIG-833 / HU-57.

### RF-40 Optimizar la presentación del análisis

**Ámbito:** SaaS · **Prioridad propuesta:** Media · **Estado:** Backlog sin descripción ni criterios; solo cobertura temática, aceptación pendiente

El sistema deberá revisar el contenido de la vista de análisis de datos conforme a HU-56.

**Aceptación verificable:** Producto valida el contenido y recorrido objetivo; el cambio conserva cálculos y permisos existentes.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F01, F39.

**Relaciones:** SIG-832 / HU-56.

### RF-41 Simular límites sin modificar datos

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe permitir simular límites y recalcular indicadores sin guardar cambios en los datos vigentes.

**Aceptación verificable:** La salida de simulación restablece límites vigentes al cerrar; un reporte simulado se identifica expresamente.

**Verificación:** Validar todos los CA de SIG-746 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-746 / HU-18.

### RF-42 Identificar el detector durante la importación

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

La importación debe usar la identidad del detector contenida en el archivo o solicitar su selección o registro cuando falte.

**Aceptación verificable:** Blackline toma la serie del archivo; Crowcon sin identificador permite seleccionar o registrar serie; una identidad desconocida ofrece alta en el catálogo.

**Verificación:** Validar todos los CA de SIG-739 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-739 / HU-03.

### RF-43 Conservar el original de cada importación

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe conservar el archivo original asociado a la importación y permitir descargarlo sin alteraciones.

**Aceptación verificable:** El archivo descargado reproduce los bytes originales y eliminar la importación registra actor y fecha.

**Verificación:** Validar todos los CA de SIG-740 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-740 / HU-05.

### RF-44 Recuperar credenciales y administrar sesiones

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe permitir recuperación de contraseña por correo, cierre de sesión en todos los dispositivos y rotación de refresh tokens.

**Aceptación verificable:** El token de acceso es de corta duración, el refresh rota, se aplica bloqueo tras cinco fallos y el cierre global invalida sesiones activas. Es un requisito de evolución, distinto de la cookie observada.

**Verificación:** Validar todos los CA de SIG-40 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-40 / HU-19.

### RF-45 Crear agentes mediante un editor visual

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El administrador debe crear, clonar, validar y publicar agentes de higiene mediante un editor de campos y secciones.

**Aceptación verificable:** La vista previa refleja la definición; publicar exige esquema válido, crea versión nueva y no rompe fichas previas; la biblioteca global permite clonar.

**Verificación:** Validar todos los CA de SIG-104 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-104 / HU-28.

### RF-46 Resolver conflictos de fichas sincronizadas

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe detectar por versión las ediciones concurrentes y permitir comparar y resolver un conflicto.

**Aceptación verificable:** Dos dispositivos que editan la misma versión provocan conflicto visible; la elección no sobrescribe silenciosamente la otra versión y queda auditada.

**Verificación:** Validar todos los CA de SIG-96 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-96 / HU-33.

### RF-47 Instalar la aplicación de campo

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

La aplicación debe poder instalarse en dispositivos Android e iOS compatibles y precargar catálogos y agentes del tenant.

**Aceptación verificable:** Abrir la aplicación instalada sin señal conserva el contexto precargado; las actualizaciones son controladas.

**Verificación:** Validar todos los CA de SIG-93 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-93 / HU-32.

### RF-48 Verificar integridad de documentos firmados

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe asociar a la firma el hash SHA256 del PDF y ofrecer su verificación mediante QR o enlace.

**Aceptación verificable:** La verificación pública confirma integridad del documento y detecta una copia alterada sin divulgar contenido sensible innecesario.

**Verificación:** Validar todos los CA de SIG-92 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-92 / HU-31.

### RF-49 Invitar usuarios con vencimiento

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El administrador debe enviar, reenviar o revocar invitaciones de un solo uso a su organización.

**Aceptación verificable:** El enlace vence en 72 horas, el invitado define contraseña al aceptarlo y el alta respeta el límite de usuarios del plan.

**Verificación:** Validar todos los CA de SIG-78 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-78 / HU-18.

### RF-50 Consultar el veredicto de la jornada

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe mostrar jornadas conformes, con alarmas, no conformes o incompletas con filtros y acceso al detalle.

**Aceptación verificable:** La tarjeta identifica gas crítico, valor frente al límite y resumen del asistente; filtros por fecha, equipo y trabajador conservan su contexto.

**Verificación:** Validar todos los CA de SIG-77 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-77 / HU-08.

### RF-51 Separar las secciones de la jornada

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El detalle de jornada debe separar Resumen, Gráficos, Alarmas por rango y Registro de la jornada.

**Aceptación verificable:** Cambiar pestaña conserva equipo, gas y fecha y la URL refleja la sección activa para compartirla.

**Verificación:** Validar todos los CA de SIG-76 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-76 / HU-07.

### RF-52 Organizar las pantallas de gases

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El módulo debe disponer de rutas propias para sus pantallas e importación y ofrecer FAQ y glosario accesibles.

**Aceptación verificable:** La importación tiene pantalla propia con marca, archivos, lote y cobertura; el boceto se valida antes de implementar.

**Verificación:** Validar todos los CA de SIG-75 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-75 / HU-06.

### RF-53 Extraer resultados de reportes de instrumentos

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe reconocer PDFs por tipo, marca y modelo y extraer valores usando su plantilla.

**Aceptación verificable:** El usuario revisa y confirma los valores antes de guardarlos; el sistema no sustituye la validación por una transcripción silenciosa.

**Verificación:** Validar todos los CA de SIG-150 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-150 / HU-39.

### RF-54 Configurar parámetros técnicos de gases

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

La configuración técnica del módulo debe restringirse a gases_configurar y conservar auditoría de sus cambios.

**Aceptación verificable:** Incluye norma, límites del equipo, comparación de orígenes y deriva de cero; roles sin permiso no acceden a su edición.

**Verificación:** Validar todos los CA de SIG-141 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-141 / HU-12.

### RF-55 Importar archivos Hanwei

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe reconocer exportaciones Hanwei, normalizar gases, unidades y fechas y conservar los límites del equipo como solo lectura.

**Aceptación verificable:** Un formato desconocido indica las columnas esperadas; los límites importados no se confunden con la norma vigente.

**Verificación:** Validar todos los CA de SIG-745 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-745 / HU-04.

### RF-56 Configurar la norma de cada cliente

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El administrador debe configurar por espacio la norma, unidades, umbrales y fuentes aplicables a cada gas.

**Aceptación verificable:** Se consolida el catálogo normativo, se reverifican CP-018 y OBS-02 contra la norma del cliente y un gas sin norma muestra sin umbral configurado.

**Verificación:** Validar todos los CA de SIG-52 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-52 / HU-03.

### RF-57 Administrar roles propios de la organización

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

La administración debe crear, editar y desactivar roles del tenant a partir de roles base.

**Aceptación verificable:** Los cambios quedan auditados y un tenant no consulta ni modifica roles de otro.

**Verificación:** Validar todos los CA de SIG-55 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-55 / HU-20.

### RF-58 Operar gases en el espacio de Minsur

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

Minsur debe disponer de su espacio y norma, con el módulo de gases habilitado por configuración.

**Aceptación verificable:** Los datos de la copia CV se migran con trazabilidad y su RTM apunta a Minsur; se retira la marca soloDemo del menú legado.

**Verificación:** Validar todos los CA de SIG-58 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-58 / HU-34.

### RF-59 Mantener datos maestros por organización

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe permitir administrar, importar y exportar catálogos maestros del tenant.

**Aceptación verificable:** La desactivación es lógica, conserva referencias históricas y registra los cambios en auditoría.

**Verificación:** Validar todos los CA de SIG-85 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-85 / HU-22.

### RF-60 Administrar autenticación de doble factor

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El tenant debe permitir enrolamiento de autenticador, códigos de respaldo y exigencia de MFA por rol.

**Aceptación verificable:** El superadministrador requiere MFA y un usuario sin segundo factor válido no completa el acceso cuando es obligatorio.

**Verificación:** Validar todos los CA de SIG-84 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-84 / HU-21.

### RF-61 Registrar consentimiento versionado

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe presentar avisos versionados por tenant y registrar el consentimiento para el tratamiento previsto.

**Aceptación verificable:** El registro conserva fecha y versión del aviso y el administrador autorizado obtiene el reporte del tenant. El contenido legal requiere validación competente.

**Verificación:** Validar todos los CA de SIG-60 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-60 / HU-16; SIG-81 / HT-37.

### RF-62 Consultar y exportar auditoría

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

Los roles autorizados deben consultar, filtrar y exportar la bitácora inmutable del tenant.

**Aceptación verificable:** Cada evento registra usuario, acción, entidad, antes y después, IP y fecha; los filtros incluyen fecha, usuario y entidad y la exportación admite Excel o CSV.

**Verificación:** Validar todos los CA de SIG-62 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-62 / HU-14.

### RF-63 Autorizar soporte temporal

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El acceso de soporte de Ceneris a un tenant debe requerir motivo, durar como máximo 60 minutos y ser visible en la auditoría del cliente.

**Aceptación verificable:** La sesión expira y el acceso se registra; el mecanismo reemplaza la selección libre mediante cabecera en el alcance de la historia.

**Verificación:** Validar todos los CA de SIG-83 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-83 / HU-17.

### RF-64 Personalizar identidad visual

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

La organización debe configurar logo, colores, encabezados y pies para interfaz y documentos.

**Aceptación verificable:** La vista previa permite revisar el cambio; se validan formato y tamaño de imagen y se aplica a PDF y Excel.

**Verificación:** Validar todos los CA de SIG-106 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-106 / HU-30.

### RF-65 Administrar planes y cuotas

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe mantener planes, cuotas y avisos de consumo de cada organización.

**Aceptación verificable:** Al 80 % avisa y al 100 % aplica bloqueo suave; un cambio de plan actualiza límites inmediatamente.

**Verificación:** Validar todos los CA de SIG-131 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-131 / HU-43.

### RF-66 Administrar organizaciones desde Ceneris

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El panel central debe listar y filtrar tenants y permitir cambiar plan, suspender o reactivar con auditoría.

**Aceptación verificable:** La consulta muestra MRR, churn y tenants activos conforme a definiciones financieras validadas; las acciones solo se ejecutan con permiso central.

**Verificación:** Validar todos los CA de SIG-132 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-132 / HU-46.

### RF-67 Exportar información y tramitar la baja

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

La organización debe solicitar un ZIP asíncrono con sus datos y archivos y tramitar su baja respetando retención.

**Aceptación verificable:** La baja produce borrado verificable tras el periodo aplicable y un certificado de eliminación.

**Verificación:** Validar todos los CA de SIG-133 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-133 / HU-47.

### RF-68 Contratar y pagar la suscripción

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe integrar el pago de suscripción, comprobantes y conciliación de eventos del proveedor.

**Aceptación verificable:** Se consulta historial y descarga factura o boleta emitida mediante el servicio aplicable; proveedor de pago y facturación se seleccionan y validan por separado.

**Verificación:** Validar todos los CA de SIG-134 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-134 / HU-44.

### RF-69 Registrar una organización mediante asistente

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El registro debe verificar correo y RUC y ofrecer cinco pasos de configuración que puedan omitirse.

**Aceptación verificable:** Se clonan agentes base de la biblioteca y se mide creación del tenant en menos de un minuto bajo escenario acordado.

**Verificación:** Validar todos los CA de SIG-135 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-135 / HU-45; SIG-136 / HT-82.

### RF-70 Explicar indicadores y agrupar avisos

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

La interfaz debe mostrar términos claros y definiciones de siglas y agrupar las observaciones de calidad.

**Aceptación verificable:** Se muestran como máximo dos avisos principales; los demás se agrupan; la curva principal muestra norma y los límites del equipo quedan en Configuración.

**Verificación:** Validar todos los CA de SIG-137 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-137 / HU-11.

### RF-71 Gestionar solicitudes ARCO

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe registrar solicitudes ARCO, plazos y atención y exportar los datos de la persona solicitante.

**Aceptación verificable:** La anonimización respeta bloqueos y retención aplicables y queda documentada; los plazos legales se validan por el responsable competente.

**Verificación:** Validar todos los CA de SIG-142 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-142 / HU-25.

### RF-72 Configurar acceso corporativo

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El administrador debe configurar SSO por tenant y aprovisionar usuarios con un rol inicial definido.

**Aceptación verificable:** La política permite exigir SSO y deshabilitar contraseña local; un proveedor de otro tenant no concede acceso cruzado.

**Verificación:** Validar todos los CA de SIG-143 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-143 / HU-24.

### RF-73 Aplicar preferencias regionales

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El tenant debe configurar idioma, zona horaria y formatos para interfaz y documentos.

**Aceptación verificable:** Textos externalizados con español inicial e inglés preparado; fechas guardadas en UTC se presentan en zona del tenant también en PDF y Excel.

**Verificación:** Validar todos los CA de SIG-145 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-145 / HU-36.

### RF-74 Integrar al proveedor de EMOs

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

La organización debe configurar su proveedor de EMOs y ejecutar sincronizaciones manuales o programadas.

**Aceptación verificable:** Las credenciales permanecen en el gestor de secretos por tenant y cada ejecución conserva un registro de errores.

**Verificación:** Validar todos los CA de SIG-146 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-146 / HU-38.

### RF-75 Configurar notificaciones

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe permitir plantillas de correo y push por tenant y preferencias individuales.

**Aceptación verificable:** Se registran envíos y rebotes y la configuración de destinatarios no afecta a otras organizaciones.

**Verificación:** Validar todos los CA de SIG-147 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-147 / HU-40.

### RF-76 Alertar excedencias al aprobar fichas

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe aplicar los límites normativos configurados por agente y generar avisos de excedencia al aprobar una ficha.

**Aceptación verificable:** El reporte muestra las excedencias y su regla de referencia; la norma aplicable se confirma por cliente.

**Verificación:** Validar todos los CA de SIG-148 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-148 / HU-42.

### RF-77 Importar programación desde SAP o Excel

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe mapear columnas, previsualizar errores por fila y confirmar importaciones de programación.

**Aceptación verificable:** El mapeo se conserva por tenant y la validación de superintendencia se configura sin alterar el archivo fuente.

**Verificación:** Validar todos los CA de SIG-149 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-149 / HU-37.

### RF-78 Configurar el panel de indicadores

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe ofrecer widgets por rol y filtros por sede, agente, área y fecha.

**Aceptación verificable:** El panel conserva el contexto autorizado y permite exportar a PDF o PNG.

**Verificación:** Validar todos los CA de SIG-151 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-151 / HU-41.

### RF-79 Controlar cuota y seguridad de subidas

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

Las subidas deben respetar la cuota del tenant y pasar por análisis asíncrono de seguridad.

**Aceptación verificable:** Superar cuota se rechaza con motivo; un archivo infectado queda en cuarentena y el consumo es visible.

**Verificación:** Validar todos los CA de SIG-155 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-155 / HU-49.

### RF-80 Gestionar estados de suscripción

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

La suscripción debe distinguir prueba, pago, morosidad, suspensión y cancelación con transiciones documentadas.

**Aceptación verificable:** La prueba de 14 días es configurable; la morosidad aplica gracia y avisos antes de restringir a solo lectura.

**Verificación:** Validar todos los CA de SIG-156 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-156 / HU-50.

### RF-81 Consultar consumo por organización

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe registrar consumo diario y mostrarlo frente a límites del plan.

**Aceptación verificable:** Hay gráfico mensual y exportación; el superadministrador consulta las mismas métricas del tenant autorizado.

**Verificación:** Validar todos los CA de SIG-157 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-157 / HU-51.

### RF-82 Contratar gases como complemento

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

La habilitación comercial de gases debe depender del plan o complemento contratado.

**Aceptación verificable:** La prueba admite 14 o 30 días; la baja conserva consulta y descarga y bloquea importación; mide importaciones, lecturas y consultas IA. El precio requiere aprobación de gerencia.

**Verificación:** Validar todos los CA de SIG-158 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-158 / HU-48.

### RF-83 Acceder a ayuda y soporte

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

La plataforma debe ofrecer guías y un formulario de soporte con tenant, versión y URL.

**Aceptación verificable:** El ticket aplica la matriz de severidad y tiempos del SLA cuando este sea aprobado.

**Verificación:** Validar todos los CA de SIG-159 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-119 / HT-66; SIG-127 / HT-56; SIG-159 / HU-52.

### RF-84 Crear y reiniciar un demo aislado

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

La administración debe crear un espacio de demostración con datos semilla y permitir su reinicio.

**Aceptación verificable:** El demo conserva aislamiento equivalente a cualquier tenant y no reinicia datos del espacio real.

**Verificación:** Validar todos los CA de SIG-160 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-160 / HU-55.

### RF-85 Integrar mediante API y webhooks

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

El sistema debe emitir llaves API por tenant con alcance y rotación y enviar webhooks firmados con reintentos.

**Aceptación verificable:** Se aplica rate limit del plan y se verifica HMAC; los contratos y errores se documentan sin exponer secretos.

**Verificación:** Validar todos los CA de SIG-161 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-90 / HT-46; SIG-161 / HU-54; SIG-162 / HT-85.

### RF-86 Guiar el primer uso

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

La interfaz debe ofrecer un recorrido inicial que pueda omitirse y repetirse desde Ayuda.

**Aceptación verificable:** El texto del recorrido se valida con el stakeholder y no bloquea la operación posterior.

**Verificación:** Validar todos los CA de SIG-163 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-163 / HU-13.

### RF-87 Publicar estado del servicio

**Ámbito:** Evolución SaaS y gases · **Prioridad propuesta:** Alta · **Estado:** Requisito del backlog; implementación no verificada en HT-12

La página pública debe mostrar componentes, incidentes de los últimos 90 días y suscripción a avisos por correo.

**Aceptación verificable:** Un incidente actualiza el componente correcto y su historial; el canal de suscripción confirma el registro.

**Verificación:** Validar todos los CA de SIG-165 preservados en F39. **Fuentes:** F39.

**Relaciones:** SIG-165 / HU-53.

## Requisitos no funcionales

### RNF-01 Tiempo de respuesta del recorrido

**Ámbito:** Rendimiento · **Prioridad propuesta:** Alta · **Estado:** Objetivo por acordar según backlog; evidencia histórica separada

El objetivo de rendimiento debe medirse con escenario, concurrencia, percentil y operaciones documentados. El backlog propone como ejemplo 95 % de respuestas por debajo de 2 s con 200 usuarios.

**Aceptación verificable:** Acordar las nueve metas del plan antes de calificar el resultado; incluir generación masiva de PDF y reportar cada cuello de botella. El ejemplo de 200 usuarios no es una meta aprobada y la prueba histórica con 75 no lo sustituye.

**Verificación:** Prueba de carga reproducible y comparación por endpoint. **Fuentes:** F34, F39.

**Relaciones:** SIG-128 / HT-80; SIG-138 / HT-10; SIG-139 / HT-75.

### RNF-02 Generación pesada controlada

**Ámbito:** Rendimiento · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

La exportación masiva debe desacoplarse de la respuesta interactiva y controlar su concurrencia.

**Aceptación verificable:** La solicitud devuelve identificador/estado y genera en segundo plano; medir duración, memoria y comportamiento ante reinicio. El límite de tiempo final queda por acordar.

**Verificación:** Carga concurrente y prueba de interrupción. **Fuentes:** F26, F39.

**Relaciones:** SIG-128 / HT-80; SIG-144 / HU-35.

### RNF-03 Disponibilidad mensual

**Ámbito:** Disponibilidad · **Prioridad propuesta:** Alta · **Estado:** SLA por acordar; 99,5 % es ejemplo del backlog

La disponibilidad objetivo debe definirse en el SLA con créditos por incumplimiento, severidades y tiempos de soporte. SIG-127 cita 99,5 % solo como ejemplo.

**Aceptación verificable:** Registrar porcentaje acordado, ventana, exclusiones y método; publicar uptime y aplicar el procedimiento de incidentes. No usar 99,5 % como SLA firmado sin aprobación.

**Verificación:** Monitoreo externo y reporte mensual. **Fuentes:** F01, F34, F39.

**Relaciones:** SIG-80 / HT-36; SIG-127 / HT-56.

### RNF-04 Recuperación de respaldos

**Ámbito:** Disponibilidad · **Prioridad propuesta:** Alta · **Estado:** Meta explícita del backlog; sustituye propuesta v1.0 de RPO 24 h

Los respaldos deben permitir RPO menor o igual a 15 minutos y RTO menor o igual a 4 horas, con copias cifradas en otra región, conforme a SIG-53.

**Aceptación verificable:** Restaurar en entorno aislado, medir pérdida temporal y duración real y conservar evidencia de base y archivos recuperados. La meta proviene del backlog y su cumplimiento operativo no se ha probado en HT-12.

**Verificación:** Simulacro de restauración con evidencia. **Fuentes:** F01, F39.

**Relaciones:** SIG-53 / HT-27; SIG-112 / HT-70; SIG-126 / HT-79.

### RNF-05 Sesiones protegidas

**Ámbito:** Seguridad · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

La sesión debe usar cookie HttpOnly, política Secure coherente con HTTPS y validación del servidor.

**Aceptación verificable:** No exponer JWT en respuestas normales ni almacenamiento JS; una sesión inválida o cerrada no ejecuta operaciones privadas.

**Verificación:** Pruebas de API y revisión de cookies. **Fuentes:** F11.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RNF-06 Autorización en el servidor

**Ámbito:** Seguridad · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

Cada operación privada debe exigir sesión, pertenencia, módulo y permiso aplicables, aunque se invoque fuera de la interfaz.

**Aceptación verificable:** Invocar API directamente con roles insuficientes y módulos deshabilitados no modifica ni divulga datos.

**Verificación:** Matriz de acceso positiva y negativa. **Fuentes:** F29, F38, F39.

**Relaciones:** SIG-29 / HU-05; SIG-34 / HT-03; SIG-54 / HT-25; SIG-113 / HT-73; MIN-54 / HT-03; MIN legado:sin clave / HT-03.

### RNF-07 Protección ante intentos de acceso

**Ámbito:** Seguridad · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

El acceso debe aplicar límites de intentos fallidos y bloqueo temporal conforme a configuración validada.

**Aceptación verificable:** Probar umbral, expiración, intentos desde IP y cuenta y recuperación sin revelar si existe una identidad.

**Verificación:** Pruebas del limitador y de autenticación. **Fuentes:** F11, F33, F39.

**Relaciones:** SIG-36 / HU-15.

### RNF-08 Gestión de secretos

**Ámbito:** Seguridad · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

Los secretos deben mantenerse fuera del código y cargarse antes de inicializar conexiones.

**Aceptación verificable:** Escaneo del cambio no encuentra valores reales; arranque obtiene configuración autorizada y falla de forma explícita si falta una variable obligatoria.

**Verificación:** Escaneo de secretos y prueba de arranque controlada. **Fuentes:** F30, F36, F39.

**Relaciones:** SIG-28 / HT-16; SIG-61 / HT-15; SIG-113 / HT-73.

### RNF-09 Archivos privados por pertenencia

**Ámbito:** Seguridad · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

Los documentos y adjuntos privados deben descargarse con autorización de su recurso y organización.

**Aceptación verificable:** Una URL ajena o una solicitud sin sesión no entrega el archivo; la descarga propia autorizada sí funciona.

**Verificación:** Pruebas HTTP con archivos de dos tenants. **Fuentes:** F31, F29, F39.

**Relaciones:** SIG-32 / HT-17.

### RNF-10 Aislamiento de lectura y escritura

**Ámbito:** Multi tenancy · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

Una organización no debe consultar ni modificar datos de otra mediante IDs, cabeceras, parámetros o reintentos.

**Aceptación verificable:** Probar dos tenants reales de prueba, contexto ausente y owner con espacio seleccionado; no se filtran filas ni adjuntos ajenos.

**Verificación:** Pruebas de aislamiento por API y SQL. **Fuentes:** F13, F14, F29, F39.

**Relaciones:** SIG-34 / HT-03; SIG-44 / HT-20; SIG-47 / HT-14; SIG-51 / HT-22; SIG-136 / HT-82; SIG-732 / HT-89; MIN-53 / HT-02; MIN-52 / HT-01; MIN-56 / HT-11; MIN legado:sin clave / HT-02; MIN legado:sin clave / HT-11.

### RNF-11 Integridad de pertenencia

**Ámbito:** Multi tenancy · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

Las filas de negocio deben tener tenant obligatorio e inmutable y relaciones entre padres e hijos de la misma organización.

**Aceptación verificable:** Insertar raíz sin dueño o enlazar padres de otro tenant falla; la migración revierte ante un conflicto sin asignación arbitraria.

**Verificación:** Pruebas de migración y restricciones compuestas. **Fuentes:** F13, F39.

**Relaciones:** SIG-44 / HT-20; SIG-82 / HT-33; SIG-102 / HT-58; SIG-103 / HT-59; MIN-55 / HT-08; MIN legado:sin clave / HT-08.

### RNF-12 Auditoría y concurrencia

**Ámbito:** Integridad · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

Las acciones auditables deben identificar actor, fecha y cambio, y evitar sobrescrituras obsoletas en los contratos versionados.

**Aceptación verificable:** Intentar alterar auditoría inmutable se rechaza; una versión obsoleta de jornada recibe conflicto sin perder datos.

**Verificación:** Pruebas de auditoría y dos clientes concurrentes. **Fuentes:** F17, F24, F39.

**Relaciones:** SIG-29 / HU-05; MIN-39 / HU-17; MIN legado:sin clave / HU-17.

### RNF-13 Idempotencia de sincronización

**Ámbito:** Integridad · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

Los reintentos con la misma identidad de solicitud no deben duplicar la operación dentro del alcance del contrato idempotente.

**Aceptación verificable:** Simular pérdida de respuesta y reintentar; se recupera el resultado coherente y una clave ajena no comparte resultados.

**Verificación:** Reintentos, concurrencia y separación por tenant. **Fuentes:** F32, F39.

**Relaciones:** SIG-94 / HU-27.

### RNF-14 Cifrado de fichas offline

**Ámbito:** Seguridad · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

Los registros offline deben cifrarse con AES-GCM y una clave no exportable del dispositivo, sin fallback a texto plano.

**Aceptación verificable:** El registro almacenado no contiene la ficha legible; un cambio del contenido o contexto autenticado impide descifrar; falta de WebCrypto genera error visible.

**Verificación:** Pruebas de cifrado y revisión de IndexedDB. **Fuentes:** F15, F16, F39.

**Relaciones:** SIG-94 / HU-27.

### RNF-15 Datos enviados al asistente

**Ámbito:** Privacidad · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

El proveedor de IA debe recibir solo hechos necesarios y nombres seudonimizados, sin monitoristas ni acompañantes.

**Aceptación verificable:** Inspeccionar payload simulado; no contiene nombres reales conocidos ni lecturas crudas; las respuestas se restauran solo en el contexto autorizado.

**Verificación:** Pruebas de payload y aislamiento de caché. **Fuentes:** F21, F39.

**Relaciones:** SIG-733 / HT-90; SIG-738 / HU-20; MIN legado:sin clave / HT-07.

### RNF-16 Integridad de cálculos y formatos

**Ámbito:** Calidad · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

Los indicadores y documentos deben ser consistentes con datos, reglas y formato de referencia del programa.

**Aceptación verificable:** Comparar casos de referencia de STEL/TWA y documentos completos; una falta de cobertura no se presenta como resultado seguro. La norma aplicable debe validarse por cliente.

**Verificación:** Casos numéricos y revisión visual de Excel/PDF. **Fuentes:** F02, F17, F20, F39.

**Relaciones:** SIG-27 / HU-01; SIG-102 / HT-58; SIG-103 / HT-59; SIG-731 / HT-87; SIG-735 / HU-14.

### RNF-17 Verificación reproducible

**Ámbito:** Mantenibilidad · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

Los cambios deben contar con controles de CI y evidencias que distingan ejecución actual de resultados históricos.

**Aceptación verificable:** El pipeline ejecuta controles declarados y conserva sus resultados; una falla obligatoria impide marcar verificación satisfactoria.

**Verificación:** Revisión y ejecución del workflow en un PR autorizado. **Fuentes:** F27, F39.

**Relaciones:** SIG-30 / HT-07; SIG-39 / HT-18; SIG-41 / HT-12; SIG-66 / HT-41; SIG-72 / HT-08; SIG-89 / HT-38; SIG-97 / HT-52; SIG-98 / HT-54; SIG-114 / HT-76; SIG-125 / HT-74; SIG-732 / HT-89; MIN-57 / HT-12.

### RNF-18 Despliegue y recuperación documentados

**Ámbito:** Operación · **Prioridad propuesta:** Alta · **Estado:** Requisito propuesto con tareas de roadmap

La entrega deberá documentar instalación, configuración, respaldo, verificación y rollback para ambientes reproducibles.

**Aceptación verificable:** Un operador reproduce el procedimiento en un entorno de prueba y comprueba restauración/rollback con la versión identificada.

**Verificación:** Ejecución guiada por un operador en entorno aislado. **Fuentes:** F01, F03, F27, F39.

**Relaciones:** SIG-59 / HT-69; SIG-122 / HT-71; MIN-56 / HT-11; MIN legado:sin clave / HT-11.

### RNF-19 Aislamiento reforzado en PostgreSQL

**Ámbito:** Multi tenancy · **Prioridad propuesta:** Alta · **Estado:** Exigencia del backlog; implementación y pruebas no verificadas en HT-12

El alcance de SIG-48 exige RLS en tablas tenant y una conexión sin BYPASSRLS.

**Aceptación verificable:** Sin contexto no devuelve filas y los accesos cruzados fallan en CI; no confundir las FK observadas con RLS ya desplegada.

**Verificación:** Revisar CA y evidencias de SIG-48,SIG-51. **Fuentes:** F39.

**Relaciones:** SIG-48 / HT-21; SIG-51 / HT-22.

### RNF-20 Entornos separados y migraciones reproducibles

**Ámbito:** Operación y mantenibilidad · **Prioridad propuesta:** Alta · **Estado:** Exigencia del backlog; implementación y pruebas no verificadas en HT-12

Dev, staging y producción deben aislar red, base y archivos y reproducirse mediante IaC y contenedores sin secretos embebidos.

**Aceptación verificable:** La base vacía migra sin errores ni prefijos duplicados y el estado IaC remoto tiene bloqueo; las imágenes se construyen en CI.

**Verificación:** Revisar CA y evidencias de SIG-49,SIG-43,SIG-42. **Fuentes:** F39.

**Relaciones:** SIG-42 / HT-29; SIG-43 / HT-30; SIG-49 / HT-19; SIG-115 / HT-63.

### RNF-21 Observabilidad sin datos sensibles

**Ámbito:** Operación y mantenibilidad · **Prioridad propuesta:** Alta · **Estado:** Exigencia del backlog; implementación y pruebas no verificadas en HT-12

El servicio debe centralizar logs estructurados con request_id y alertas por versión y tenant.

**Aceptación verificable:** Retención mínima de logs de 30 días, enmascarado de datos sensibles, umbrales y canal de guardia documentados e informe mensual de uptime.

**Verificación:** Revisar CA y evidencias de SIG-79,SIG-80. **Fuentes:** F39.

**Relaciones:** SIG-79 / HT-35; SIG-80 / HT-36; SIG-117 / HT-72.

### RNF-22 Colas y documentos generados en servidor

**Ámbito:** Operación y mantenibilidad · **Prioridad propuesta:** Alta · **Estado:** Exigencia del backlog; implementación y pruebas no verificadas en HT-12

Los trabajos deben contar con reintentos y dead letter; la generación de PDF debe ejecutarse en servidor con worker escalable.

**Aceptación verificable:** SIG-87 exige BullMQ/Redis y centro de descargas; SIG-88 exige p95 menor de 10 s por cadena. Su implementación no se presume del worker local observado.

**Verificación:** Revisar CA y evidencias de SIG-87,SIG-88. **Fuentes:** F39.

**Relaciones:** SIG-87 / HT-34; SIG-88 / HT-44.

### RNF-23 Documentación de ciclo de vida

**Ámbito:** Operación y mantenibilidad · **Prioridad propuesta:** Alta · **Estado:** Exigencia del backlog; implementación y pruebas no verificadas en HT-12

Los entregables de gestión, arquitectura, pruebas y operación deben tener versión, fuente, responsable por rol y registro de aceptación.

**Aceptación verificable:** Cada HT documental conserva su propio contenido y criterios en F39 y su relación; los artefactos respetan el catálogo acordado sin simular firmas ni pruebas.

**Verificación:** Revisar CA y evidencias de SIG-25,SIG-41,SIG-123. **Fuentes:** F39.

**Relaciones:** SIG-25 / HT-01; SIG-26 / HT-02; SIG-38 / HT-28; SIG-41 / HT-12; SIG-45 / HT-45; SIG-47 / HT-14; SIG-50 / HT-40; SIG-57 / HT-93; SIG-66 / HT-41; SIG-70 / HT-04; SIG-71 / HT-06; SIG-73 / HT-05; SIG-81 / HT-37; SIG-90 / HT-46; SIG-91 / HT-47; SIG-98 / HT-54; SIG-99 / HT-55; SIG-108 / HT-60; SIG-109 / HT-61; SIG-110 / HT-62; SIG-111 / HT-77; SIG-113 / HT-73; SIG-114 / HT-76; SIG-115 / HT-63; SIG-116 / HT-65; SIG-118 / HT-64; SIG-119 / HT-66; SIG-120 / HT-67; SIG-121 / HT-68; SIG-122 / HT-71; SIG-123 / HT-57; SIG-124 / HT-78; SIG-152 / HT-84; SIG-154 / HT-86; SIG-162 / HT-85; SIG-164 / HT-39.

### RNF-24 Configuración versionada y paridad histórica

**Ámbito:** Operación y mantenibilidad · **Prioridad propuesta:** Alta · **Estado:** Exigencia del backlog; implementación y pruebas no verificadas en HT-12

Los motores de fichas, cálculos y documentos deben conservar versiones y paridad con agentes reales e históricos.

**Aceptación verificable:** Validar dosimetría, vibración y polvo; fórmulas sin eval, resultados con versión, diferencia numérica cero y comparación de PDF/Excel con fuentes aprobadas.

**Verificación:** Revisar CA y evidencias de SIG-67,SIG-69,SIG-95,SIG-100,SIG-101,SIG-107. **Fuentes:** F39.

**Relaciones:** SIG-65 / HT-26; SIG-67 / HT-42; SIG-69 / HT-43; SIG-74 / HT-09; SIG-95 / HT-48; SIG-100 / HT-49; SIG-101 / HT-50; SIG-107 / HT-51; SIG-118 / HT-64; SIG-741 / HT-88; SIG-742 / HT-92.

### RNF-25 Almacenamiento y cifrado por tenant

**Ámbito:** Seguridad · **Prioridad propuesta:** Alta · **Estado:** Exigencia del backlog; implementación y pruebas no verificadas en HT-12

Los documentos sensibles deben conservarse con prefijo tenant, cifrado administrado y descargas firmadas de corta duración.

**Aceptación verificable:** El acceso autorizado se audita, las políticas de ciclo de vida y versionado se verifican y la migración de uploads conserva sus archivos.

**Verificación:** Revisar CA y evidencias de SIG-63,SIG-64. **Fuentes:** F39.

**Relaciones:** SIG-61 / HT-15; SIG-63 / HT-23; SIG-64 / HT-24; SIG-112 / HT-70.

### RNF-26 Salida a producción con evidencia de seguridad

**Ámbito:** Seguridad · **Prioridad propuesta:** Alta · **Estado:** Exigencia del backlog; implementación y pruebas no verificadas en HT-12

Antes de disponibilidad general no deben quedar vulnerabilidades críticas o altas abiertas y los controles de seguridad deben conservar evidencia.

**Aceptación verificable:** Un PR con vulnerabilidad crítica falla; pentest incluye aislamiento; SBOM y licencias se revisan sin atribuir aceptación legal inexistente.

**Verificación:** Revisar CA y evidencias de SIG-46,SIG-129,SIG-130,SIG-116. **Fuentes:** F39.

**Relaciones:** SIG-46 / HT-31; SIG-116 / HT-65; SIG-129 / HT-81; SIG-130 / HT-53.

### RNF-27 Usabilidad verificable

**Ámbito:** Usabilidad · **Prioridad propuesta:** Alta · **Estado:** Exigencia del backlog; implementación y pruebas no verificadas en HT-12

Las tareas de consulta deben usar lenguaje claro, ayudas y prototipos validados con usuarios.

**Aceptación verificable:** SIG-140 plantea resolver una tarea de consulta en menos de dos minutos sin ayuda; medir éxito y tiempo y registrar hallazgos, sin tratarlo como prueba ejecutada.

**Verificación:** Revisar CA y evidencias de SIG-140,SIG-137,SIG-153. **Fuentes:** F39.

**Relaciones:** SIG-140 / HT-11; SIG-153 / HT-83; SIG-154 / HT-86.

### RNF-28 Promoción y reversión controladas

**Ámbito:** Operación y mantenibilidad · **Prioridad propuesta:** Alta · **Estado:** Exigencia del backlog; implementación y pruebas no verificadas en HT-12

La promoción a producción debe requerir aprobación y conservar versión y registro del despliegue.

**Aceptación verificable:** Main despliega a staging, producción ejecuta migraciones y el rollback restaura la versión anterior en menos de diez minutos; el procedimiento se ensaya.

**Verificación:** Revisar CA y evidencias de SIG-56,SIG-59. **Fuentes:** F39.

**Relaciones:** SIG-56 / HT-32; SIG-59 / HT-69; SIG-117 / HT-72.

## Trazabilidad y referencias históricas

El libro adjunto contiene una fila por relación HU/HT a requisito. La hoja Legado conserva los 34 requisitos MIN:RQ, su localizador y los casos históricos. Estos casos son referencias de diseño de QA, no una nueva ejecución ni una declaración de vigencia de resultados.

Los requisitos históricos de SM y CV sin una historia explícita permanecen con fuente y sin inventar tickets. Las 160 actividades principales del export SIG están reconciliadas por clave. La trazabilidad no acredita que sus criterios estén implementados, probados o aceptados. F39 conserva sus criterios originales, estado y prioridad al exportar.

## Estado de los criterios de aceptación

| Criterio | Estado | Evidencia y límite |
|---|---|---|
| CA1 | Verificado en exportación | 68/68 HU SIG y 92/92 HT con enlace; IDs Jira únicos |
| CA2 | Documentado | Rendimiento disponibilidad seguridad y multi-tenancy incluidos; objetivos distinguidos de pruebas y propuestas |
| CA3 | Incluido localmente | Versión 2.0 incorporada al paquete con manifiesto y huellas |
| CA4 | Propuesta local aplicada | Nombre y plantilla locales revisados por el usuario; cotejo del catálogo externo #34 pendiente |

## Fuentes

- **F01 · Encargo HT-12 y capturas del backlog**. Entrada del usuario. `docs/requerimientos/insumos/HT12_Encargo_y_capturas.md`. Procedimiento, criterios y transcripción de capturas; incorporación local, fuera del commit base.
- **F02 · Resumen histórico de Cerro Verde**. Documentación histórica secundaria. `RESUMEN_PROYECTO_CERRO_VERDE.md`. Secciones 1, 3 a 10 y 16; contrastar rutas con código actual.
- **F03 · Arquitectura general y arranque local**. Documentación técnica. `README.md`. Archivo completo.
- **F04 · Esquema de proyectos y programas**. Código observado. `backend/src/db/schema/proyectos.ts`. Archivo completo.
- **F05 · Planificación del cronograma**. Código observado. `backend/src/modules/cronograma/cronograma.service.ts`. Archivo completo.
- **F06 · Personal y ausencias**. Código observado. `backend/src/modules/ausencias/ausencias.service.ts`. Archivo completo.
- **F07 · Inventario y asignación de equipos**. Código observado. `backend/src/modules/equipos/equipos.service.ts`. Archivo completo.
- **F08 · Fichas y transiciones de monitoreo**. Código observado. `backend/src/modules/monitoreo/monitoreo.service.ts`. Archivo completo.
- **F09 · Presets y motores de documentos**. Código observado. `backend/src/common/preset-programa.ts`. Archivo completo.
- **F10 · Base de datos de cadenas**. Código observado. `backend/src/modules/monitoreo/base-datos.service.ts`. Archivo completo.
- **F11 · Autenticación y cookie de sesión**. Código observado. `backend/src/modules/auth/auth.controller.ts`. Archivo completo.
- **F12 · Módulos y navegación por espacio**. Código observado. `frontend/lib/modulos-rutas.ts`. Archivo completo.
- **F13 · Organizaciones y pertenencia obligatoria**. Especificación técnica. `docs/ht-20-organizaciones-tenant.md`. Modelo, restricciones, backfill y comprobación.
- **F14 · Filtros de contexto de organización**. Código observado. `backend/src/common/programa-contexto.ts`. Archivo completo.
- **F15 · Guardado offline cifrado**. Código observado. `frontend/lib/offline/almacen-offline.ts`. Archivo completo.
- **F16 · Cifrado del almacenamiento local**. Código observado. `frontend/lib/offline/cifrado.ts`. Archivo completo.
- **F17 · RTM previa de Minsur**. Matriz histórica de QA. `backend/qa/minsur/05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx`. Hoja RTM; conservar IDs MIN:RQ y no asumir vigencia normativa.
- **F18 · Correspondencias de historias MIN y SIG**. Registro de QA. `backend/qa/minsur/README.md`. Tabla MIN Sprint 2, SIG-737 y advertencia de IDs ambiguos.
- **F19 · Reglas comunes de trazabilidad**. Estándar interno. `backend/qa/_marco/README.md`. Secciones 1, 2 y 4.
- **F20 · Cobertura y cadencia de gases**. Especificación técnica. `docs/hu-14-cobertura-cadencia.md`. SIG-767 a SIG-770; valores configurables y confiabilidad.
- **F21 · Asistente de comunicación**. Especificación técnica. `docs/hu-20-recomendacion-comunicacion.md`. SIG-779 a SIG-782; hechos, anonimización y respaldo local.
- **F22 · Catálogo de detectores**. Especificación técnica. `backend/docs/hu22-detectores.md`. Archivo completo.
- **F23 · Vista de flota por excepciones**. Especificación técnica. `backend/docs/hu23-flota.md`. Archivo completo.
- **F24 · Cierre de jornadas de gases**. Decisión documentada pendiente de aceptación funcional. `docs/adr/0115-jornada-gases-borrador-y-cierre.md`. Archivo completo.
- **F25 · Jornadas calculadas por día**. Especificación técnica. `docs/ht-91-jornadas-por-dia.md`. Archivo completo.
- **F26 · Exportación Excel por agente**. Código observado. `backend/src/modules/monitoreo/exportacion-excel.service.ts`. Archivo completo.
- **F27 · Plan de CI**. Especificación técnica. `docs/ht-18-integracion-continua.md`. Archivo completo.
- **F28 · Registro de decisiones de arquitectura**. Documento de arquitectura. `docs/adr/SIGMA_IndiceADR_v1.0.md`. Línea base histórica 4409cb1; estados de propuesta no equivalen a aprobación.
- **F29 · Prueba de acceso a módulos**. Evidencia histórica de QA. `backend/qa/sigma/03_Evidencias/SIG-34_HT-03-T04_Sprint1_2026-10-22.md`. Archivo completo.
- **F30 · Inventario y rotación de secretos**. Registro operativo histórico. `docs/seguridad/inventario-secretos.md`. Rotaciones y pendientes; no incluye valores de secretos.
- **F31 · Políticas de retención**. Código observado. `backend/src/modules/retencion/retencion.service.ts`. Archivo completo.
- **F32 · Idempotencia del API**. Código observado. `backend/src/common/idempotencia/idempotencia.interceptor.ts`. Archivo completo.
- **F33 · Resumen de historias SIG**. Registro de QA. `backend/qa/sigma/README.md`. Archivo completo.
- **F34 · Pruebas de estrés SaaS**. Evidencia histórica de rendimiento. `backend/qa/sigma/03_Evidencias/Informe_Prueba_de_Estres_SIGMA_SaaS_2026-10-15.html`. Resultados condicionados por servidor, recorrido y concurrencia; no son SLA.
- **F35 · Metas y headcount**. Código observado. `backend/src/modules/headcounts/headcounts.service.ts`. Archivo completo.
- **F36 · Carga de secretos antes del arranque**. Código observado. `backend/src/main.ts`. Archivo completo.
- **F37 · Esquema de fichas y trazabilidad**. Código observado. `backend/src/db/schema/monitoreo.ts`. Archivo completo.
- **F38 · Guard global de módulos**. Código observado. `backend/src/common/guards/modulo-activo.guard.ts`. Archivo completo.
- **F39 · Exportación Jira del proyecto SIG aportada por el usuario**. Backlog exportado por el usuario. `docs/requerimientos/insumos/SIGMA_BacklogSIG_v2.0.csv`. Columna Clave; 160 padres y 4 subtareas de HT-12. Proyección sin columnas personales..

## Pendientes de validación

- **P-01 · Cobertura del backlog SIG:** Resuelto para la exportación recibida: 68 HU y 92 HT por clave. No certifica proyectos Jira no incluidos en el archivo. Acción: Mantener reconciliación por clave al cambiar el backlog. Rol propuesto: Scrum Master y Producto.
- **P-02 · Fuentes originales de SM y CV:** Se conserva contexto operativo mediante fuentes históricas y código; no se adjuntaron actas y formatos originales del cliente. Acción: Cotejar requisitos históricos con fuentes originales al formalizar su aceptación. Rol propuesto: Producto y responsables del cliente.
- **P-03 · Norma de gases y conflicto de límites:** F39 añade requisitos de norma por cliente y la divergencia D-03. Acción: Resolver D-03 sin trasladar normas entre clientes. Rol propuesto: Producto y responsable de higiene ocupacional.
- **P-04 · Metas de servicio:** RPO/RTO ahora proceden de SIG-53; disponibilidad y carga incluyen ejemplos pendientes de acuerdo. Acción: Ratificar SLA y escenarios; ejecutar mediciones en sus HT responsables. Rol propuesto: Producto Operación y QA.
- **P-05 · Catálogo externo número 34:** Jira.csv es un export de backlog, no el catálogo original de entregables ni su plantilla. Acción: Cotejar la estructura local aprobada por el usuario con el catálogo externo cuando esté disponible. Rol propuesto: Responsable documental.
- **P-06 · Aceptación y prioridades:** El usuario dio conformidad a la elaboración local; no se atribuye aceptación de Producto QA ni SLA. Acción: Registrar decisiones por requisito; prioridad Jira y prioridad propuesta permanecen separadas. Rol propuesto: Producto y Scrum Master.
- **P-07 · Calidad de dos tickets:** SIG-832 carece de CA y SIG-742 tiene título y CA incompatibles. Acción: Corregir los tickets; conservar D-01 y D-02 hasta contar con evidencia. Rol propuesto: Producto.
- **P-08 · Verificación de implementación:** El enlace documental no sustituye prueba funcional carga restauración o aceptación de cada historia. Acción: Derivar y ejecutar casos desde este catálogo sin heredar estados históricos. Rol propuesto: QA y Operación.

## Mantenimiento y entrega

La plantilla y el catálogo local se aplican con la conformidad del usuario a la elaboración local. El prefijo SIGMA sustituye PRY para esta entrega; la relación con el número 34 queda pendiente de cotejo externo. La versión 2.0 se incluye en el ZIP local junto con el catálogo, la matriz, las fuentes, el índice y sus huellas SHA256. No se realizó publicación en SharePoint/OneDrive ni aceptación por terceros.

Actualizar el catálogo conservando IDs; registrar motivo, fuente y versión; reconciliar enlaces con la exportación completa del backlog; solicitar validación de Producto y QA; incorporar la nueva versión al paquete sin modificar evidencias históricas. Versiones menores reflejan ajustes compatibles; cambios de alcance o significado requieren revisar versión mayor y conservar la correspondencia de IDs.

## Historial de versiones

| Versión | Fecha | Cambio | Aceptación |
|---|---|---|---|
| 1.0 | 2026-11-10 | Consolidación inicial con fuentes y trazabilidad local | Conformidad del usuario a la elaboración local |
| 2.0 | 2026-11-10 | Backlog SIG reconciliado y alcance SaaS ampliado; RPO corregido a 15 minutos | Aceptación funcional por responsables pendiente |

## Divergencias y decisiones de consolidación

- **D-01 · Título y criterios incompatibles · SIG-742:** El título habla de justificaciones sin alarma; los CA repiten la interfaz de parsers de SIG-741. Se conserva la relación a RF-27 por título y RNF-24 por CA; no se inventa una resolución. Producto debe corregir el contenido del ticket antes de su aceptación.
- **D-02 · Historia sin descripción ni criterios · SIG-832:** HU-56 solo contiene el título. RF-40 ofrece cobertura temática; el alcance comprobable queda pendiente. Completar criterios antes de implementar o aceptar la historia.
- **D-03 · Límites del archivo frente a norma del cliente · SIG-31 / SIG-52 / MIN:RQ-12:** SIG-31 menciona límite del archivo cargado; el legado MIN:RQ-12 separa límites del equipo y vigentes. El catálogo no decide qué regla normativa tiene prioridad. Validar regla aplicable por cliente y versionarla; no utilizar este mapeo como aprobación normativa.
- **D-04 · RPO corregido por fuente de backlog · SIG-53:** La propuesta v1.0 de 24 h se sustituye por RPO <=15 min y RTO <=4 h de SIG-53. Es una exigencia documentada, sin prueba operativa en esta tarea. Validar implementación y restauración en HT-27; no conservar la meta anterior como vigente.
- **D-05 · Escenario de carga por acordar · SIG-128 / SIG-138:** El backlog menciona 200 usuarios como ejemplo; 75 usuarios pertenecen a evidencia histórica. Ninguna cifra se transforma automáticamente en SLA aprobado. Acordar escenarios y metas del plan y medirlos con la infraestructura objetivo.
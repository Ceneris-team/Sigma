# Requerimientos funcionales y no funcionales de SIGMA

Versión 1.0 · 10 de noviembre de 2026 · SIG-41 / HT-12 · Rama Ccasani

Esta versión consolida los requisitos funcionales y no funcionales de San Martín, Cerro Verde y la evolución SaaS de SIGMA, con un anexo del análisis de gases de Minsur. Sirve como base común de la matriz de trazabilidad y como insumo de revisión de Producto, Desarrollo y QA.

**Estado:** Versión 1.0 de elaboración documental. Pendiente de aceptación funcional y cotejo con el catálogo externo. No certifica la implementación ni sustituye una aprobación de SLA.

## Control y alcance

Línea base técnica: `b508a6f5738318411f46e1af022685cca6873903`. Responsable por rol: Scrum Master. Autoría: preparación documental asistida a solicitud del usuario; sin firmas atribuidas.

Se incluyen planificación SM, cadenas CV, plataforma compartida y análisis de gases Minsur. Las fuentes de implementación se registran como comportamiento observado; los documentos históricos conservan su fecha y alcance. Las capturas son parciales y no definen el universo completo de Jira.

## Convención y uso

RF-xx identifica comportamiento funcional y RNF-xx una propiedad de calidad. Los identificadores son globales en este catálogo y no sustituyen MIN:RQ-xx. Las claves Jira se conservan cuando están documentadas. Una etiqueta HU sin clave mantiene su contexto y no se convierte en un ticket nuevo.

Prioridades propuestas: Crítica cuando afecta aislamiento, privacidad o integridad; Alta para operación principal; Media para evolución que necesita definición. Todas requieren revisión del equipo. Estado observado no equivale a probado ni aceptado.

## Resumen

40 RF y 18 RNF; 38 fuentes; 78 referencias HU/HT y 34 equivalencias de requisitos históricos. Las 48 referencias HU inventariadas tienen enlace; esta cifra incluye referencias legadas con identidad pendiente y no acredita cobertura de todo Jira.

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

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F12, F38.

**Relaciones:** MIN-52 / HT-01; SIG-34 / HT-03; MIN legado:sin clave / HT-01.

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

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F08, F37.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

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

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F02, F13.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RF-17 Generar documentos por preset

**Ámbito:** SM y CV · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe generar documentos con el motor del preset y el formato del cliente.

**Aceptación verificable:** Una ficha de muestra produce Excel/PDF aplicables con campos, fotos y firmas en sus posiciones acordadas.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F02, F09.

**Relaciones:** SIG-105 / HU-29.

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

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F26.

**Relaciones:** SIG:clave pendiente / HU-35.

### RF-20 Capturar sin conexión

**Ámbito:** SM y CV · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe conservar fichas, fotos y firmas offline y sincronizarlas al recuperar conectividad.

**Aceptación verificable:** Guardar, cerrar y reabrir conserva el pendiente; la sincronización confirmada evita una ficha duplicada.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F15, F32.

**Relaciones:** SIG:clave pendiente / HU-27.

### RF-21 Importar archivos de detectores

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe reconocer los formatos Blackline y Crowcon y exigir los archivos obligatorios aplicables.

**Aceptación verificable:** Un lote completo importa sus series; uno incompleto es rechazado; el tipo se reconoce por estructura.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F17, F18.

**Relaciones:** MIN-9 / HU-02; MIN legado:sin clave / HU-01; MIN legado:sin clave / HU-24; MIN legado:sin clave / HU-26; MIN legado:sin clave / HU-25; MIN legado:sin clave / HU-02; MIN legado:sin clave / HU-03.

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

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F17, F25.

**Relaciones:** SIG-31 / HU-02; MIN-32 / HU-36; MIN legado:sin clave / HU-09; MIN legado:sin clave / HU-34; MIN legado:sin clave / HU-10; MIN legado:sin clave / HT-09; MIN legado:sin clave / HU-36; MIN legado:sin clave / HU-08; MIN legado:sin clave / HU-35.

### RF-24 Calcular exposición por jornada

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe calcular STEL y TWA con los intervalos medidos y la jornada de cada día.

**Aceptación verificable:** Casos de referencia reproducen STEL/TWA; días distintos no comparten divisor y el tiempo sin lecturas no se inventa.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F17, F20, F25.

**Relaciones:** SIG-27 / HU-01; SIG:clave pendiente / HT-91; MIN legado:sin clave / HU-10; MIN legado:sin clave / HU-12; MIN legado:sin clave / HT-04; MIN legado:sin clave / HU-33.

### RF-25 Identificar alarmas por episodio

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe identificar episodios reales y sus tiempos dentro del rango seleccionado.

**Aceptación verificable:** La tabla y la curva muestran episodios coherentes; eventos de prueba y fin no se cuentan como alarmas nuevas.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F17, F21.

**Relaciones:** SIG-31 / HU-02; MIN legado:sin clave / HU-12; MIN legado:sin clave / HU-31.

### RF-26 Configurar límites y auditarlos

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

Solo el permiso autorizado debe modificar umbrales vigentes, manteniendo valores del equipo separados y un historial del cambio.

**Aceptación verificable:** Sin permiso se rechaza la edición; el cambio autorizado registra actor, fecha y valores anterior/nuevo.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F17, F18.

**Relaciones:** SIG-29 / HU-05; MIN-39 / HU-17; MIN legado:sin clave / HU-16; MIN legado:sin clave / HU-17; MIN legado:sin clave / HU-15.

### RF-27 Justificar exposición y alarmas

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe conservar justificaciones por hora y por episodio como registros distintos.

**Aceptación verificable:** Editar la justificación de una hora no sustituye la del episodio; ambas se recuperan en su contexto.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F17.

**Relaciones:** MIN legado:sin clave / HU-10; MIN legado:sin clave / HU-32; MIN legado:sin clave / HT-13.

### RF-28 Registrar jornada y comunicación

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe guardar jornada, portador y datos de evacuación/comunicación aplicables.

**Aceptación verificable:** Un borrador permite avance parcial; las horas inválidas se rechazan y el cierre exige los datos obligatorios.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F18, F24.

**Relaciones:** SIG-33 / HU-04; SIG-737 / HU-19; SIG:clave pendiente / HU-SA86; MIN legado:sin clave / HU-19; MIN legado:sin clave / HU-20; MIN legado:sin clave / HU-08; MIN legado:sin clave / HU-35.

### RF-29 Cerrar y reabrir jornadas por cambios

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe cerrar una jornada validada e invalidar el cierre cuando cambien hechos relevantes.

**Aceptación verificable:** Una jornada cerrada rechaza edición ordinaria; cambios de lecturas, justificaciones o límites reabren según la regla documentada.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F24.

**Relaciones:** SIG-737 / HU-19; SIG:clave pendiente / HU-SA86.

### RF-30 Advertir cobertura insuficiente

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe informar cadencia, tiempo medido y confiabilidad, y exigir confirmación para una cadencia insuficiente.

**Aceptación verificable:** La previsualización no escribe; la importación no confirmada responde con conflicto; las advertencias siguen tras confirmar.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F20.

**Relaciones:** SIG:clave pendiente / HU-14; MIN legado:sin clave / HU-09; MIN legado:sin clave / HU-34; MIN legado:sin clave / HU-14.

### RF-31 Administrar detectores

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe mantener serie, marca, modelo, calibración y último bump por espacio.

**Aceptación verificable:** La serie es única dentro del espacio; reimportar eventos antiguos no retrocede el último bump ni sustituye datos manuales del certificado.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F22.

**Relaciones:** SIG:clave pendiente / HU-22.

### RF-32 Consultar flota por excepciones

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe resumir detectores con alarmas, tiempo fuera de límite, jornadas pendientes o problemas de certificado.

**Aceptación verificable:** Un rango de hasta 31 días muestra una fila por detector con lecturas válidas; gases simultáneos no duplican duración.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F23.

**Relaciones:** SIG:clave pendiente / HU-23.

### RF-33 Generar reporte y Excel de alarmas

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El sistema debe exportar el reporte técnico y los episodios del rango con los filtros aplicados.

**Aceptación verificable:** El Excel contiene una fila por episodio y coincide con el rango de pantalla; el PDF conserva la información requerida.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F17, F33.

**Relaciones:** SIG-37 / HU-09; MIN legado:sin clave / HU-10; MIN legado:sin clave / HU-21; MIN legado:sin clave / HT-12.

### RF-34 Asistir la comunicación de resultados

**Ámbito:** Gases Minsur · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

El asistente debe interpretar hechos calculados, informar limitaciones y recomendar comunicación sin decidir controles operativos.

**Aceptación verificable:** Si faltan datos, lo declara; sin proveedor usa reglas locales; cambiar hechos invalida la caché del análisis.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F21.

**Relaciones:** SIG:clave pendiente / HU-20; MIN legado:sin clave / HT-04; MIN legado:sin clave / HU-20; MIN legado:sin clave / HT-07.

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

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F31.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RF-37 Versionar configuración del agente

**Ámbito:** SaaS · **Prioridad propuesta:** Alta · **Estado:** Requisito de backlog visible; detalle y aceptación pendientes

El sistema deberá conservar la versión de agente usada por cada ficha.

**Aceptación verificable:** Una ficha anterior mantiene su contrato tras publicar una versión nueva; se verifica con dos versiones del mismo agente.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F01.

**Relaciones:** SIG-68 / HU-26.

### RF-38 Configurar plantillas por tenant y agente

**Ámbito:** SaaS · **Prioridad propuesta:** Alta · **Estado:** Requisito de backlog visible; detalle y aceptación pendientes

La administración deberá configurar las plantillas de entregables por tenant y agente.

**Aceptación verificable:** Dos tenants pueden usar plantillas distintas para el mismo agente sin modificar sus documentos entre sí.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F01.

**Relaciones:** SIG-105 / HU-29.

### RF-39 Presentar una vista para clientes

**Ámbito:** SaaS · **Prioridad propuesta:** Media · **Estado:** Título de backlog; especificación pendiente

El sistema deberá ofrecer la vista de clientes indicada en HU-57.

**Aceptación verificable:** Definir con Producto el público, acceso, contenido y resultado esperado antes de aceptar la vista.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F01.

**Relaciones:** SIG-833 / HU-57.

### RF-40 Optimizar la presentación del análisis

**Ámbito:** SaaS · **Prioridad propuesta:** Media · **Estado:** Título de backlog; especificación pendiente

El sistema deberá revisar el contenido de la vista de análisis de datos conforme a HU-56.

**Aceptación verificable:** Producto valida el contenido y recorrido objetivo; el cambio conserva cálculos y permisos existentes.

**Verificación:** Revisión funcional con datos de prueba. **Fuentes:** F01.

**Relaciones:** SIG-832 / HU-56.

## Requisitos no funcionales

### RNF-01 Tiempo de respuesta del recorrido

**Ámbito:** Rendimiento · **Prioridad propuesta:** Alta · **Estado:** Meta propuesta; no es SLA

Se propone p95 de respuesta HTTP menor o igual a 2 s para operaciones interactivas bajo un escenario acordado de 75 usuarios simultáneos.

**Aceptación verificable:** Definir hardware, mezcla SM/CV/Minsur, datos, pausas y duración; medir p95 y errores por operación. Exportaciones pesadas se reportan aparte.

**Verificación:** Prueba de carga reproducible y comparación por endpoint. **Fuentes:** F34.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RNF-02 Generación pesada controlada

**Ámbito:** Rendimiento · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

La exportación masiva debe desacoplarse de la respuesta interactiva y controlar su concurrencia.

**Aceptación verificable:** La solicitud devuelve identificador/estado y genera en segundo plano; medir duración, memoria y comportamiento ante reinicio. El límite de tiempo final queda por acordar.

**Verificación:** Carga concurrente y prueba de interrupción. **Fuentes:** F26.

**Relaciones:** SIG:clave pendiente / HU-35.

### RNF-03 Disponibilidad mensual

**Ámbito:** Disponibilidad · **Prioridad propuesta:** Alta · **Estado:** Meta propuesta; requiere responsable operativo

Se propone disponibilidad mensual de 99,5 % del acceso autenticado y consulta principal, con exclusiones acordadas y registradas.

**Aceptación verificable:** Definir ventana de medición, sondeo y mantenimiento; calcular minutos disponibles / minutos comprometidos. No hay SLA aprobado en las fuentes.

**Verificación:** Monitoreo externo y reporte mensual. **Fuentes:** F01, F34.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RNF-04 Recuperación de respaldos

**Ámbito:** Disponibilidad · **Prioridad propuesta:** Alta · **Estado:** Meta propuesta; política por acordar

Se proponen RPO de 24 h y RTO de 4 h para la base y archivos necesarios para restablecer la operación.

**Aceptación verificable:** Restaurar en entorno aislado un respaldo verificable; comprobar fichas, archivos y acceso y registrar pérdida temporal y tiempo real.

**Verificación:** Simulacro de restauración con evidencia. **Fuentes:** F01.

**Relaciones:** SIG-53 / HT-27.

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

**Verificación:** Matriz de acceso positiva y negativa. **Fuentes:** F29, F38.

**Relaciones:** SIG-29 / HU-05; MIN-54 / HT-03; SIG-34 / HT-03; MIN legado:sin clave / HT-03.

### RNF-07 Protección ante intentos de acceso

**Ámbito:** Seguridad · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

El acceso debe aplicar límites de intentos fallidos y bloqueo temporal conforme a configuración validada.

**Aceptación verificable:** Probar umbral, expiración, intentos desde IP y cuenta y recuperación sin revelar si existe una identidad.

**Verificación:** Pruebas del limitador y de autenticación. **Fuentes:** F11, F33.

**Relaciones:** SIG-36 / HU-15.

### RNF-08 Gestión de secretos

**Ámbito:** Seguridad · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

Los secretos deben mantenerse fuera del código y cargarse antes de inicializar conexiones.

**Aceptación verificable:** Escaneo del cambio no encuentra valores reales; arranque obtiene configuración autorizada y falla de forma explícita si falta una variable obligatoria.

**Verificación:** Escaneo de secretos y prueba de arranque controlada. **Fuentes:** F30, F36.

**Relaciones:** SIG:clave pendiente / HT-16.

### RNF-09 Archivos privados por pertenencia

**Ámbito:** Seguridad · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

Los documentos y adjuntos privados deben descargarse con autorización de su recurso y organización.

**Aceptación verificable:** Una URL ajena o una solicitud sin sesión no entrega el archivo; la descarga propia autorizada sí funciona.

**Verificación:** Pruebas HTTP con archivos de dos tenants. **Fuentes:** F31, F29.

**Relaciones:** Sin HU identificada en las fuentes disponibles.

### RNF-10 Aislamiento de lectura y escritura

**Ámbito:** Multi tenancy · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

Una organización no debe consultar ni modificar datos de otra mediante IDs, cabeceras, parámetros o reintentos.

**Aceptación verificable:** Probar dos tenants reales de prueba, contexto ausente y owner con espacio seleccionado; no se filtran filas ni adjuntos ajenos.

**Verificación:** Pruebas de aislamiento por API y SQL. **Fuentes:** F13, F14, F29.

**Relaciones:** MIN-53 / HT-02; MIN-52 / HT-01; MIN-56 / HT-11; SIG:clave pendiente / HT-20; SIG-34 / HT-03; MIN legado:sin clave / HT-02; MIN legado:sin clave / HT-11.

### RNF-11 Integridad de pertenencia

**Ámbito:** Multi tenancy · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

Las filas de negocio deben tener tenant obligatorio e inmutable y relaciones entre padres e hijos de la misma organización.

**Aceptación verificable:** Insertar raíz sin dueño o enlazar padres de otro tenant falla; la migración revierte ante un conflicto sin asignación arbitraria.

**Verificación:** Pruebas de migración y restricciones compuestas. **Fuentes:** F13.

**Relaciones:** MIN-55 / HT-08; SIG:clave pendiente / HT-20; MIN legado:sin clave / HT-08.

### RNF-12 Auditoría y concurrencia

**Ámbito:** Integridad · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

Las acciones auditables deben identificar actor, fecha y cambio, y evitar sobrescrituras obsoletas en los contratos versionados.

**Aceptación verificable:** Intentar alterar auditoría inmutable se rechaza; una versión obsoleta de jornada recibe conflicto sin perder datos.

**Verificación:** Pruebas de auditoría y dos clientes concurrentes. **Fuentes:** F17, F24.

**Relaciones:** SIG-29 / HU-05; MIN-39 / HU-17; SIG:clave pendiente / HU-SA86; MIN legado:sin clave / HU-17.

### RNF-13 Idempotencia de sincronización

**Ámbito:** Integridad · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

Los reintentos con la misma identidad de solicitud no deben duplicar la operación dentro del alcance del contrato idempotente.

**Aceptación verificable:** Simular pérdida de respuesta y reintentar; se recupera el resultado coherente y una clave ajena no comparte resultados.

**Verificación:** Reintentos, concurrencia y separación por tenant. **Fuentes:** F32.

**Relaciones:** SIG:clave pendiente / HU-27.

### RNF-14 Cifrado de fichas offline

**Ámbito:** Seguridad · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

Los registros offline deben cifrarse con AES-GCM y una clave no exportable del dispositivo, sin fallback a texto plano.

**Aceptación verificable:** El registro almacenado no contiene la ficha legible; un cambio del contenido o contexto autenticado impide descifrar; falta de WebCrypto genera error visible.

**Verificación:** Pruebas de cifrado y revisión de IndexedDB. **Fuentes:** F15, F16.

**Relaciones:** SIG:clave pendiente / HU-27.

### RNF-15 Datos enviados al asistente

**Ámbito:** Privacidad · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

El proveedor de IA debe recibir solo hechos necesarios y nombres seudonimizados, sin monitoristas ni acompañantes.

**Aceptación verificable:** Inspeccionar payload simulado; no contiene nombres reales conocidos ni lecturas crudas; las respuestas se restauran solo en el contexto autorizado.

**Verificación:** Pruebas de payload y aislamiento de caché. **Fuentes:** F21.

**Relaciones:** SIG:clave pendiente / HU-20; MIN legado:sin clave / HT-07.

### RNF-16 Integridad de cálculos y formatos

**Ámbito:** Calidad · **Prioridad propuesta:** Crítica · **Estado:** Observado en fuentes

Los indicadores y documentos deben ser consistentes con datos, reglas y formato de referencia del programa.

**Aceptación verificable:** Comparar casos de referencia de STEL/TWA y documentos completos; una falta de cobertura no se presenta como resultado seguro. La norma aplicable debe validarse por cliente.

**Verificación:** Casos numéricos y revisión visual de Excel/PDF. **Fuentes:** F02, F17, F20.

**Relaciones:** SIG-27 / HU-01; SIG:clave pendiente / HU-14.

### RNF-17 Verificación reproducible

**Ámbito:** Mantenibilidad · **Prioridad propuesta:** Alta · **Estado:** Observado en fuentes

Los cambios deben contar con controles de CI y evidencias que distingan ejecución actual de resultados históricos.

**Aceptación verificable:** El pipeline ejecuta controles declarados y conserva sus resultados; una falla obligatoria impide marcar verificación satisfactoria.

**Verificación:** Revisión y ejecución del workflow en un PR autorizado. **Fuentes:** F27.

**Relaciones:** SIG-41 / HT-12; SIG-56 / HT-32; MIN-57 / HT-12; SIG:clave pendiente / HT-18; SIG:clave pendiente / HT-28; SIG-30 / HT-07.

### RNF-18 Despliegue y recuperación documentados

**Ámbito:** Operación · **Prioridad propuesta:** Alta · **Estado:** Requisito propuesto con tareas de roadmap

La entrega deberá documentar instalación, configuración, respaldo, verificación y rollback para ambientes reproducibles.

**Aceptación verificable:** Un operador reproduce el procedimiento en un entorno de prueba y comprueba restauración/rollback con la versión identificada.

**Verificación:** Ejecución guiada por un operador en entorno aislado. **Fuentes:** F01, F03, F27.

**Relaciones:** SIG-43 / HT-30; SIG-49 / HT-19; SIG-56 / HT-32; SIG-302 / HT-69-T01; SIG-303 / HT-69-T02; MIN-56 / HT-11; MIN legado:sin clave / HT-11.

## Trazabilidad y referencias históricas

El libro adjunto contiene una fila por relación HU/HT a requisito. La hoja Legado conserva los 34 requisitos MIN:RQ, su localizador y los casos históricos. Estos casos son referencias de diseño de QA, no una nueva ejecución ni una declaración de vigencia de resultados.

SM y parte de CV carecen de claves de historia confirmadas en las fuentes revisadas. Sus RF permanecen con fuente y sin inventar tickets. Los títulos de roadmap tienen aceptación pendiente y no se presentan como funcionalidades verificadas.

## Estado de los criterios de aceptación

| Criterio | Estado | Evidencia y límite |
|---|---|---|
| CA1 | Parcial | 48/48 HU del inventario enlazadas; universo completo de Jira pendiente |
| CA2 | Elaborado | Rendimiento disponibilidad seguridad y multi-tenancy incluidos; metas propuestas |
| CA3 | Elaborado localmente | Versión 1.0 incluida en paquete local; entrega externa no realizada |
| CA4 | Parcial | Convención y plantilla locales propuestas; catálogo externo por confirmar |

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

## Pendientes de validación

- **P-01 · Inventario completo del backlog:** No hay exportación completa de Jira. Las capturas indican actividades filtradas. Acción: Exportar HU/HT de SM CV y SIGMA; reconciliar claves y retirar ambigüedades. Rol propuesto: Scrum Master y Producto.
- **P-02 · Fuentes originales de clientes:** Resumen CV y RTM MIN son fuentes secundarias; no se adjuntaron formatos y actas originales de SM/CV. Acción: Cotejar requisitos con actas y formatos oficiales y registrar aceptación. Rol propuesto: Producto y responsables del cliente.
- **P-03 · Norma de gases por cliente:** La RTM histórica cita SSOst0026; no se verificó su aplicabilidad actual a Minsur. Acción: Confirmar estándar y versión sin trasladar automáticamente normas entre clientes. Rol propuesto: Producto y responsable de higiene ocupacional.
- **P-04 · Metas de servicio:** p95, disponibilidad, RPO y RTO se proponen en este documento; no hay SLA aprobado. Acción: Acordar escenario umbrales exclusiones y periodicidad de medición. Rol propuesto: Producto Operación y QA.
- **P-05 · Catálogo externo número 34:** No se dispone del CSV ni de la plantilla original. Acción: Comparar con la estructura local propuesta y registrar diferencias; no declarar conformidad externa. Rol propuesto: Responsable documental.
- **P-06 · Prioridades y aceptación:** La prioridad del catálogo es una propuesta técnica por riesgo; no expresa un acuerdo del equipo. Acción: Revisar prioridad y fuente por requisito; registrar aprobador fecha y evidencia. Rol propuesto: Producto y Scrum Master.
- **P-07 · Títulos de roadmap:** HU-26 HU-29 HU-56 y HU-57 solo tienen título en las capturas. Acción: Completar criterios del padre y confirmar los enlaces propuestos. Rol propuesto: Producto y Desarrollo.
- **P-08 · Validación de implementación:** No se ejecutaron pruebas funcionales carga restauración ni comprobación de producción en HT-12. Acción: Actualizar la RTM de pruebas desde esta base sin trasladar estados de pruebas históricas. Rol propuesto: QA y Operación.

## Mantenimiento y entrega

La plantilla y el catálogo local se crean por autorización del usuario como propuesta de organización. El prefijo SIGMA sustituye PRY para esta entrega; la relación con el número 34 queda pendiente de cotejo externo. La versión 1.0 se incluye en el ZIP local junto con el catálogo, la matriz, las fuentes, el índice y sus huellas SHA256. No se realizó publicación en SharePoint/OneDrive ni aceptación por terceros.

Actualizar el catálogo conservando IDs; registrar motivo, fuente y versión; reconciliar enlaces con la exportación completa del backlog; solicitar validación de Producto y QA; incorporar la nueva versión al paquete sin modificar evidencias históricas. Versiones menores reflejan ajustes compatibles; cambios de alcance o significado requieren revisar versión mayor y conservar la correspondencia de IDs.

## Historial de versiones

| Versión | Fecha | Cambio | Aceptación |
|---|---|---|---|
| 1.0 | 2026-11-10 | Consolidación inicial con fuentes y trazabilidad local | Pendiente del equipo |

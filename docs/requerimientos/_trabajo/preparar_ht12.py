"""Reproduce el contenido documental de HT-12 desde fuentes versionadas.
No modifica código de aplicación ni se conecta a servicios externos.
Ejecutar con el Python del runtime de artefactos de Codex.
"""
from pathlib import Path
import csv, hashlib, html, json, re, subprocess
from datetime import date
import openpyxl

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / 'docs/requerimientos'
WORK = OUT / '_trabajo'
BASE = subprocess.check_output(['git','rev-parse','HEAD'], cwd=ROOT, text=True).strip()
DATE = '2026-11-10'
OUT.mkdir(parents=True, exist_ok=True)

# Las fuentes externas se transcriben exclusivamente desde los mensajes del usuario.
sources = []
def source(id, title, path, kind='Código observado', locator='Archivo completo'):
    p = ROOT / path
    if not p.is_file(): raise FileNotFoundError(path)
    sources.append(dict(id=id,title=title,path=path,kind=kind,locator=locator,
        sha256=hashlib.sha256(p.read_bytes()).hexdigest(),baseline=BASE,
        url=f'https://github.com/Ceneris-team/Plataforma_San_Martin/blob/{BASE}/{path}'))

source('F01','Encargo HT-12 y capturas del backlog','docs/requerimientos/insumos/HT12_Encargo_y_capturas.md','Entrada del usuario','Procedimiento, criterios y transcripción de capturas; incorporación local, fuera del commit base')
sources[0]['url'] = ''
sources[0]['baseline'] = 'Entrada incorporada en HT-12; fuera del commit base'
source('F02','Resumen histórico de Cerro Verde','docs/archive/cerro-verde/RESUMEN_PROYECTO_CERRO_VERDE.md','Documentación histórica secundaria','Secciones 1, 3 a 10 y 16; contrastar rutas con código actual')
source('F03','Arquitectura general y arranque local','README.md','Documentación técnica')
source('F04','Esquema de proyectos y programas','backend/src/db/schema/proyectos.ts')
source('F05','Planificación del cronograma','backend/src/modules/cronograma/cronograma.service.ts')
source('F06','Personal y ausencias','backend/src/modules/ausencias/ausencias.service.ts')
source('F07','Inventario y asignación de equipos','backend/src/modules/equipos/equipos.service.ts')
source('F08','Fichas y transiciones de monitoreo','backend/src/modules/monitoreo/monitoreo.service.ts')
source('F09','Presets y motores de documentos','backend/src/common/preset-programa.ts')
source('F10','Base de datos de cadenas','backend/src/modules/monitoreo/base-datos.service.ts')
source('F11','Autenticación y cookie de sesión','backend/src/modules/auth/auth.controller.ts')
source('F12','Módulos y navegación por espacio','frontend/lib/modulos-rutas.ts')
source('F13','Organizaciones y pertenencia obligatoria','docs/ht-20-organizaciones-tenant.md','Especificación técnica','Modelo, restricciones, backfill y comprobación')
source('F14','Filtros de contexto de organización','backend/src/common/programa-contexto.ts')
source('F15','Guardado offline cifrado','frontend/lib/offline/almacen-offline.ts')
source('F16','Cifrado del almacenamiento local','frontend/lib/offline/cifrado.ts')
source('F17','RTM previa de Minsur','backend/qa/minsur/05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx','Matriz histórica de QA','Hoja RTM; conservar IDs MIN:RQ y no asumir vigencia normativa')
source('F18','Correspondencias de historias MIN y SIG','backend/qa/minsur/README.md','Registro de QA','Tabla MIN Sprint 2, SIG-737 y advertencia de IDs ambiguos')
source('F19','Reglas comunes de trazabilidad','backend/qa/_marco/README.md','Estándar interno','Secciones 1, 2 y 4')
source('F20','Cobertura y cadencia de gases','docs/hu-14-cobertura-cadencia.md','Especificación técnica','SIG-767 a SIG-770; valores configurables y confiabilidad')
source('F21','Asistente de comunicación','docs/hu-20-recomendacion-comunicacion.md','Especificación técnica','SIG-779 a SIG-782; hechos, anonimización y respaldo local')
source('F22','Catálogo de detectores','backend/docs/hu22-detectores.md','Especificación técnica')
source('F23','Vista de flota por excepciones','backend/docs/hu23-flota.md','Especificación técnica')
source('F24','Cierre de jornadas de gases','docs/adr/0115-jornada-gases-borrador-y-cierre.md','Decisión documentada pendiente de aceptación funcional')
source('F25','Jornadas calculadas por día','docs/ht-91-jornadas-por-dia.md','Especificación técnica')
source('F26','Exportación Excel por agente','backend/src/modules/monitoreo/exportacion-excel.service.ts')
source('F27','Plan de CI','docs/ht-18-integracion-continua.md','Especificación técnica')
source('F28','Registro de decisiones de arquitectura','docs/adr/SIGMA_IndiceADR_v1.0.md','Documento de arquitectura','Línea base histórica 4409cb1; estados de propuesta no equivalen a aprobación')
source('F29','Prueba de acceso a módulos','backend/qa/sigma/03_Evidencias/SIG-34_HT-03-T04_Sprint1_2026-10-22.md','Evidencia histórica de QA')
source('F30','Inventario y rotación de secretos','docs/seguridad/inventario-secretos.md','Registro operativo histórico','Rotaciones y pendientes; no incluye valores de secretos')
source('F31','Políticas de retención','backend/src/modules/retencion/retencion.service.ts')
source('F32','Idempotencia del API','backend/src/common/idempotencia/idempotencia.interceptor.ts')
source('F33','Resumen de historias SIG','backend/qa/sigma/README.md','Registro de QA')
source('F34','Pruebas de estrés SaaS','backend/qa/sigma/03_Evidencias/Informe_Prueba_de_Estres_SIGMA_SaaS_2026-10-15.html','Evidencia histórica de rendimiento','Resultados condicionados por servidor, recorrido y concurrencia; no son SLA')
source('F35','Metas y headcount','backend/src/modules/headcounts/headcounts.service.ts')
source('F36','Carga de secretos antes del arranque','backend/src/main.ts')
source('F37','Esquema de fichas y trazabilidad','backend/src/db/schema/monitoreo.ts')
source('F38','Guard global de módulos','backend/src/common/guards/modulo-activo.guard.ts')

reqs=[]
def req(id, domain, title, text, criterion, src, priority='Alta', status='Observado en fuentes', validation='Revisión funcional con datos de prueba'):
    reqs.append(dict(id=id,type='RF' if id.startswith('RF') else 'RNF',domain=domain,title=title,
        statement=text,acceptance=criterion,sources=src.split(','),priority=priority,
        priority_status='Propuesta para revisión del equipo',status=status,verification=validation))

req('RF-01','SaaS','Acceder y cerrar sesión','El sistema debe autenticar usuarios, emitir una sesión y permitir su cierre.','Un usuario válido accede; credenciales inválidas se rechazan; cerrar sesión invalida su acceso autenticado.','F11')
req('RF-02','SaaS','Seleccionar el espacio de trabajo','El usuario debe acceder únicamente a los espacios autorizados y operar con el rol de su membresía.','Cambiar de espacio actualiza rol y permisos; una membresía ausente impide entrar.','F11,F13')
req('RF-03','SaaS','Configurar módulos y navegación','La administración debe habilitar módulos por espacio y controlar su visibilidad por rol.','Deshabilitar un módulo lo retira de navegación e impide sus operaciones de API.','F12,F38')
req('RF-04','SM y SaaS','Administrar proyectos','El sistema debe registrar proyectos con sede, programa, responsables y estado, conservando su historial.','Crear y modificar un proyecto conserva pertenencia e historial y permite consultar su estado.','F04')
req('RF-05','SM','Planificar el cronograma','El sistema debe planificar días de traslado, inducción, campo, gabinete y descanso.','El consolidado reproduce fechas y bloques registrados; una reprogramación conserva su trazabilidad.','F05')
req('RF-06','SM','Gestionar disponibilidad y ausencias','El sistema debe registrar ausencias y considerar sus estados al validar disponibilidad de personal.','Un caso de ausencia bloqueante se identifica para su fecha y no se asigna como disponibilidad libre.','F06,F08')
req('RF-07','SM','Controlar metas y headcount','El sistema debe importar y consultar headcounts por proyecto para apoyar la planificación de evaluaciones.','Una importación válida se vincula al proyecto correcto y sus cantidades se consultan sin mezclar espacios.','F35')
req('RF-08','SM y CV','Administrar equipos','El sistema debe registrar ubicación, estado, certificados y asignación o devolución de equipos.','La asignación y devolución actualizan su estado e historial y permiten consultar certificados.','F07')
req('RF-09','SM y CV','Capturar fichas por agente','El sistema debe registrar datos comunes y específicos del agente, con trabajador o punto según corresponda.','Una ficha personal exige sus datos aplicables; una ficha por área no obliga a inventar un trabajador.','F08,F37')
req('RF-10','SM y CV','Guardar borradores','El sistema debe permitir conservar una ficha incompleta y continuar su edición.','Reabrir el borrador reproduce datos y referencias capturados sin convertirlo en aprobado.','F08,F37')
req('RF-11','CV','Completar campo y oficina','El sistema debe permitir el traspaso de la captura de campo a oficina y conservar las versiones de cada etapa.','El traspaso identifica autor y fecha; la versión de campo sigue consultable tras completar oficina.','F02,F37')
req('RF-12','SM y CV','Revisar y aprobar fichas','Los roles autorizados deben revisar, corregir y aprobar fichas conforme al flujo del preset.','Aprobar cambia la disponibilidad de exportación; una corrección registra actor y fecha; observar solo se ofrece donde el flujo lo admite.','F08,F09')
req('RF-13','CV','Firmar documentos finales','El sistema debe registrar la firma propia y aplicar la firma final cuando el preset la requiera.','Solo el rol autorizado firma; los documentos reflejan la firma según las reglas del formato.','F02,F08,F09')
req('RF-14','SM y CV','Adjuntar evidencia de campo','El sistema debe vincular fotos, firmas y archivos de instrumentos a su ficha.','Abrir la ficha recupera los adjuntos correctos; quitar uno no elimina evidencia de otra ficha.','F08,F37')
req('RF-15','CV','Validar el padrón SAP','El sistema debe permitir contrastar al colaborador y su área con el padrón SAP del espacio.','La consulta recupera al colaborador correcto y permite conservar el área real declarada en campo.','F02')
req('RF-16','CV','Administrar catálogos','El rol autorizado debe mantener las opciones de formularios por agente y espacio.','Una opción editada aparece en el formulario correspondiente y no modifica los catálogos de otro espacio.','F02,F13')
req('RF-17','SM y CV','Generar documentos por preset','El sistema debe generar documentos con el motor del preset y el formato del cliente.','Una ficha de muestra produce Excel/PDF aplicables con campos, fotos y firmas en sus posiciones acordadas.','F02,F09')
req('RF-18','CV','Consolidar la Base de Datos','El sistema debe consolidar fichas aprobadas y permitir correcciones de columnas sin alterar la ficha fuente.','Un override cambia la salida consolidada y la ficha original conserva su contenido.','F10,F37')
req('RF-19','CV y SaaS','Exportar Excel por agente','El sistema debe permitir seleccionar columnas y filtros por agente, solicitar una exportación y descargarla al finalizar.','El archivo respeta columnas y filtros; la solicitud muestra estado y notifica al usuario autorizado.','F26')
req('RF-20','SM y CV','Capturar sin conexión','El sistema debe conservar fichas, fotos y firmas offline y sincronizarlas al recuperar conectividad.','Guardar, cerrar y reabrir conserva el pendiente; la sincronización confirmada evita una ficha duplicada.','F15,F32')
req('RF-21','Gases Minsur','Importar archivos de detectores','El sistema debe reconocer los formatos Blackline y Crowcon y exigir los archivos obligatorios aplicables.','Un lote completo importa sus series; uno incompleto es rechazado; el tipo se reconoce por estructura.','F17,F18')
req('RF-22','Gases Minsur','Conservar procedencia y reimportación','El sistema debe conservar el origen de las lecturas y permitir eliminar importaciones con recálculo coherente.','Reimportar no infla las mediciones; eliminar una importación retira sus aportes sin borrar otras fuentes válidas.','F17,F18')
req('RF-23','Gases Minsur','Consultar series y rangos','El sistema debe filtrar por detector, gas y rango, mostrando lecturas y huecos temporales.','Los extremos del rango se respetan y un hueco no se representa como medición continua.','F17,F25')
req('RF-24','Gases Minsur','Calcular exposición por jornada','El sistema debe calcular STEL y TWA con los intervalos medidos y la jornada de cada día.','Casos de referencia reproducen STEL/TWA; días distintos no comparten divisor y el tiempo sin lecturas no se inventa.','F17,F20,F25')
req('RF-25','Gases Minsur','Identificar alarmas por episodio','El sistema debe identificar episodios reales y sus tiempos dentro del rango seleccionado.','La tabla y la curva muestran episodios coherentes; eventos de prueba y fin no se cuentan como alarmas nuevas.','F17,F21')
req('RF-26','Gases Minsur','Configurar límites y auditarlos','Solo el permiso autorizado debe modificar umbrales vigentes, manteniendo valores del equipo separados y un historial del cambio.','Sin permiso se rechaza la edición; el cambio autorizado registra actor, fecha y valores anterior/nuevo.','F17,F18')
req('RF-27','Gases Minsur','Justificar exposición y alarmas','El sistema debe conservar justificaciones por hora y por episodio como registros distintos.','Editar la justificación de una hora no sustituye la del episodio; ambas se recuperan en su contexto.','F17')
req('RF-28','Gases Minsur','Registrar jornada y comunicación','El sistema debe guardar jornada, portador y datos de evacuación/comunicación aplicables.','Un borrador permite avance parcial; las horas inválidas se rechazan y el cierre exige los datos obligatorios.','F18,F24')
req('RF-29','Gases Minsur','Cerrar y reabrir jornadas por cambios','El sistema debe cerrar una jornada validada e invalidar el cierre cuando cambien hechos relevantes.','Una jornada cerrada rechaza edición ordinaria; cambios de lecturas, justificaciones o límites reabren según la regla documentada.','F24')
req('RF-30','Gases Minsur','Advertir cobertura insuficiente','El sistema debe informar cadencia, tiempo medido y confiabilidad, y exigir confirmación para una cadencia insuficiente.','La previsualización no escribe; la importación no confirmada responde con conflicto; las advertencias siguen tras confirmar.','F20')
req('RF-31','Gases Minsur','Administrar detectores','El sistema debe mantener serie, marca, modelo, calibración y último bump por espacio.','La serie es única dentro del espacio; reimportar eventos antiguos no retrocede el último bump ni sustituye datos manuales del certificado.','F22')
req('RF-32','Gases Minsur','Consultar flota por excepciones','El sistema debe resumir detectores con alarmas, tiempo fuera de límite, jornadas pendientes o problemas de certificado.','Un rango de hasta 31 días muestra una fila por detector con lecturas válidas; gases simultáneos no duplican duración.','F23')
req('RF-33','Gases Minsur','Generar reporte y Excel de alarmas','El sistema debe exportar el reporte técnico y los episodios del rango con los filtros aplicados.','El Excel contiene una fila por episodio y coincide con el rango de pantalla; el PDF conserva la información requerida.','F17,F33')
req('RF-34','Gases Minsur','Asistir la comunicación de resultados','El asistente debe interpretar hechos calculados, informar limitaciones y recomendar comunicación sin decidir controles operativos.','Si faltan datos, lo declara; sin proveedor usa reglas locales; cambiar hechos invalida la caché del análisis.','F21')
req('RF-35','SaaS','Administrar membresías y roles temporales','El sistema debe administrar membresías y reasignaciones temporales autorizadas, con vigencia y trazabilidad.','Una reasignación cambia permisos durante su vigencia y al vencer restablece el comportamiento previsto.','F02,F13')
req('RF-36','SaaS','Aplicar retención y bloqueo legal','El sistema debe configurar retención por espacio y respetar bloqueos legales al ejecutar una depuración.','Una política vencida identifica recursos elegibles; un bloqueo vigente impide su eliminación y queda trazado.','F31')
req('RF-37','SaaS','Versionar configuración del agente','El sistema deberá conservar la versión de agente usada por cada ficha.','Una ficha anterior mantiene su contrato tras publicar una versión nueva; se verifica con dos versiones del mismo agente.','F01',status='Requisito de backlog visible; detalle y aceptación pendientes')
req('RF-38','SaaS','Configurar plantillas por tenant y agente','La administración deberá configurar las plantillas de entregables por tenant y agente.','Dos tenants pueden usar plantillas distintas para el mismo agente sin modificar sus documentos entre sí.','F01',status='Requisito de backlog visible; detalle y aceptación pendientes')
req('RF-39','SaaS','Presentar una vista para clientes','El sistema deberá ofrecer la vista de clientes indicada en HU-57.','Definir con Producto el público, acceso, contenido y resultado esperado antes de aceptar la vista.','F01',priority='Media',status='Título de backlog; especificación pendiente')
req('RF-40','SaaS','Optimizar la presentación del análisis','El sistema deberá revisar el contenido de la vista de análisis de datos conforme a HU-56.','Producto valida el contenido y recorrido objetivo; el cambio conserva cálculos y permisos existentes.','F01',priority='Media',status='Título de backlog; especificación pendiente')

req('RNF-01','Rendimiento','Tiempo de respuesta del recorrido','Se propone p95 de respuesta HTTP menor o igual a 2 s para operaciones interactivas bajo un escenario acordado de 75 usuarios simultáneos.','Definir hardware, mezcla SM/CV/Minsur, datos, pausas y duración; medir p95 y errores por operación. Exportaciones pesadas se reportan aparte.','F34',status='Meta propuesta; no es SLA',validation='Prueba de carga reproducible y comparación por endpoint')
req('RNF-02','Rendimiento','Generación pesada controlada','La exportación masiva debe desacoplarse de la respuesta interactiva y controlar su concurrencia.','La solicitud devuelve identificador/estado y genera en segundo plano; medir duración, memoria y comportamiento ante reinicio. El límite de tiempo final queda por acordar.','F26',validation='Carga concurrente y prueba de interrupción')
req('RNF-03','Disponibilidad','Disponibilidad mensual','Se propone disponibilidad mensual de 99,5 % del acceso autenticado y consulta principal, con exclusiones acordadas y registradas.','Definir ventana de medición, sondeo y mantenimiento; calcular minutos disponibles / minutos comprometidos. No hay SLA aprobado en las fuentes.','F01,F34',status='Meta propuesta; requiere responsable operativo',validation='Monitoreo externo y reporte mensual')
req('RNF-04','Disponibilidad','Recuperación de respaldos','Se proponen RPO de 24 h y RTO de 4 h para la base y archivos necesarios para restablecer la operación.','Restaurar en entorno aislado un respaldo verificable; comprobar fichas, archivos y acceso y registrar pérdida temporal y tiempo real.','F01',status='Meta propuesta; política por acordar',validation='Simulacro de restauración con evidencia')
req('RNF-05','Seguridad','Sesiones protegidas','La sesión debe usar cookie HttpOnly, política Secure coherente con HTTPS y validación del servidor.','No exponer JWT en respuestas normales ni almacenamiento JS; una sesión inválida o cerrada no ejecuta operaciones privadas.','F11',priority='Crítica',validation='Pruebas de API y revisión de cookies')
req('RNF-06','Seguridad','Autorización en el servidor','Cada operación privada debe exigir sesión, pertenencia, módulo y permiso aplicables, aunque se invoque fuera de la interfaz.','Invocar API directamente con roles insuficientes y módulos deshabilitados no modifica ni divulga datos.','F29,F38',priority='Crítica',validation='Matriz de acceso positiva y negativa')
req('RNF-07','Seguridad','Protección ante intentos de acceso','El acceso debe aplicar límites de intentos fallidos y bloqueo temporal conforme a configuración validada.','Probar umbral, expiración, intentos desde IP y cuenta y recuperación sin revelar si existe una identidad.','F11,F33',priority='Crítica',validation='Pruebas del limitador y de autenticación')
req('RNF-08','Seguridad','Gestión de secretos','Los secretos deben mantenerse fuera del código y cargarse antes de inicializar conexiones.','Escaneo del cambio no encuentra valores reales; arranque obtiene configuración autorizada y falla de forma explícita si falta una variable obligatoria.','F30,F36',priority='Crítica',validation='Escaneo de secretos y prueba de arranque controlada')
req('RNF-09','Seguridad','Archivos privados por pertenencia','Los documentos y adjuntos privados deben descargarse con autorización de su recurso y organización.','Una URL ajena o una solicitud sin sesión no entrega el archivo; la descarga propia autorizada sí funciona.','F31,F29',priority='Crítica',validation='Pruebas HTTP con archivos de dos tenants')
req('RNF-10','Multi tenancy','Aislamiento de lectura y escritura','Una organización no debe consultar ni modificar datos de otra mediante IDs, cabeceras, parámetros o reintentos.','Probar dos tenants reales de prueba, contexto ausente y owner con espacio seleccionado; no se filtran filas ni adjuntos ajenos.','F13,F14,F29',priority='Crítica',validation='Pruebas de aislamiento por API y SQL')
req('RNF-11','Multi tenancy','Integridad de pertenencia','Las filas de negocio deben tener tenant obligatorio e inmutable y relaciones entre padres e hijos de la misma organización.','Insertar raíz sin dueño o enlazar padres de otro tenant falla; la migración revierte ante un conflicto sin asignación arbitraria.','F13',priority='Crítica',validation='Pruebas de migración y restricciones compuestas')
req('RNF-12','Integridad','Auditoría y concurrencia','Las acciones auditables deben identificar actor, fecha y cambio, y evitar sobrescrituras obsoletas en los contratos versionados.','Intentar alterar auditoría inmutable se rechaza; una versión obsoleta de jornada recibe conflicto sin perder datos.','F17,F24',priority='Crítica',validation='Pruebas de auditoría y dos clientes concurrentes')
req('RNF-13','Integridad','Idempotencia de sincronización','Los reintentos con la misma identidad de solicitud no deben duplicar la operación dentro del alcance del contrato idempotente.','Simular pérdida de respuesta y reintentar; se recupera el resultado coherente y una clave ajena no comparte resultados.','F32',priority='Crítica',validation='Reintentos, concurrencia y separación por tenant')
req('RNF-14','Seguridad','Cifrado de fichas offline','Los registros offline deben cifrarse con AES-GCM y una clave no exportable del dispositivo, sin fallback a texto plano.','El registro almacenado no contiene la ficha legible; un cambio del contenido o contexto autenticado impide descifrar; falta de WebCrypto genera error visible.','F15,F16',priority='Crítica',validation='Pruebas de cifrado y revisión de IndexedDB')
req('RNF-15','Privacidad','Datos enviados al asistente','El proveedor de IA debe recibir solo hechos necesarios y nombres seudonimizados, sin monitoristas ni acompañantes.','Inspeccionar payload simulado; no contiene nombres reales conocidos ni lecturas crudas; las respuestas se restauran solo en el contexto autorizado.','F21',priority='Crítica',validation='Pruebas de payload y aislamiento de caché')
req('RNF-16','Calidad','Integridad de cálculos y formatos','Los indicadores y documentos deben ser consistentes con datos, reglas y formato de referencia del programa.','Comparar casos de referencia de STEL/TWA y documentos completos; una falta de cobertura no se presenta como resultado seguro. La norma aplicable debe validarse por cliente.','F02,F17,F20',priority='Crítica',validation='Casos numéricos y revisión visual de Excel/PDF')
req('RNF-17','Mantenibilidad','Verificación reproducible','Los cambios deben contar con controles de CI y evidencias que distingan ejecución actual de resultados históricos.','El pipeline ejecuta controles declarados y conserva sus resultados; una falla obligatoria impide marcar verificación satisfactoria.','F27',validation='Revisión y ejecución del workflow en un PR autorizado')
req('RNF-18','Operación','Despliegue y recuperación documentados','La entrega deberá documentar instalación, configuración, respaldo, verificación y rollback para ambientes reproducibles.','Un operador reproduce el procedimiento en un entorno de prueba y comprueba restauración/rollback con la versión identificada.','F01,F03,F27',status='Requisito propuesto con tareas de roadmap',validation='Ejecución guiada por un operador en entorno aislado')

# Relaciones identificadas a partir de fuentes explícitas. No se deducen claves Jira de los números HU.
stories=[]
def story(key,label,title,ids,src,kind='HU',note='Relación reconstruida para HT-12; validación de Producto pendiente'):
    stories.append(dict(key=key,label=label,title=title,kind=kind,requirements=ids.split(','),source=src,note=note))
story('SIG-41','HT-12','Consolidar los requerimientos funcionales y no funcionales','RNF-17','F01','HT','Historia documental; gobierna este catálogo')
story('SIG-27','HU-01','Calcular el TWA de cada jornada','RF-24,RNF-16','F33')
story('SIG-31','HU-02','Consultar alarmas por rango horario','RF-23,RF-25','F33')
story('SIG-33','HU-04','Registrar destinatario de comunicación de evacuación','RF-28','F33')
story('SIG-29','HU-05','Controlar edición de umbrales y auditoría','RF-26,RNF-06,RNF-12','F18')
story('SIG-37','HU-09','Exportar alarmas por rango a Excel','RF-33','F33')
story('SIG-36','HU-15','Bloquear temporalmente intentos fallidos','RNF-07','F33')
story('SIG-737','HU-19','Registrar la jornada','RF-28,RF-29','F18')
for key,label,title,ids in [
 ('SIG-43','HT-30','Contenerizar backend y frontend','RNF-18'),
 ('SIG-105','HU-29','Configurar plantillas por tenant y agente','RF-38,RF-17'),
 ('SIG-832','HU-56','Optimizar contenido de análisis de datos','RF-40'),
 ('SIG-833','HU-57','Crear landing de vista para clientes','RF-39'),
 ('SIG-68','HU-26','Conservar versión de agente de cada ficha','RF-37'),
 ('SIG-49','HT-19','Provisionar ambientes mediante infraestructura como código','RNF-18'),
 ('SIG-53','HT-27','Automatizar respaldos y probar restauración','RNF-04'),
 ('SIG-56','HT-32','Automatizar despliegue con aprobación y versión','RNF-18,RNF-17'),
 ('SIG-302','HT-69-T01','Documentar requisitos instalación configuración y carga inicial','RNF-18'),
 ('SIG-303','HT-69-T02','Preparar verificación smoke test y rollback','RNF-18')]:
    story(key,label,title,ids,'F01','HT' if label.startswith('HT') else 'HU','Título visible en captura; criterios y estado no consultados en Jira')
for key,label,title,ids in [
 ('MIN-9','HU-02','Importar exportaciones de Crowcon','RF-21'),
 ('MIN-18','HU-07','Eliminar una importación','RF-22'),
 ('MIN-17','HU-30','Vaciar importaciones del módulo','RF-22'),
 ('MIN-32','HU-36','Filtrar rango con fecha y hora','RF-23'),
 ('MIN-39','HU-17','Auditar cambios de límites','RF-26,RNF-12'),
 ('MIN-54','HT-03','Permisos propios del módulo','RNF-06'),
 ('MIN-53','HT-02','Aislamiento por programa activo','RNF-10'),
 ('MIN-52','HT-01','Separar módulo de Cerro Verde','RF-03,RNF-10'),
 ('MIN-55','HT-08','Revisar alta de invitados en demos','RF-02,RNF-11'),
 ('MIN-56','HT-11','Arranque sin tocar otros programas','RNF-10,RNF-18'),
 ('MIN-57','HT-12','Actualizar librería xlsx del frontend','RNF-17')]:
    story(key,label,title,ids,'F18','HT' if label.startswith('HT') else 'HU')
for label,title,ids,src in [
 ('HU-14','Cobertura y cadencia insuficientes','RF-30,RNF-16','F20'),
 ('HU-20','Recomendación de comunicación','RF-34,RNF-15','F21'),
 ('HU-22','Catálogo de detectores','RF-31','F22'),
 ('HU-23','Vista de flota','RF-32','F23'),
 ('HU-27','Fichas offline cifradas','RF-20,RNF-14,RNF-13','F15'),
 ('HU-35','Exportación Excel por agente','RF-19,RNF-02','F26'),
 ('HU-SA86','Borrador y cierre de jornadas','RF-28,RF-29,RNF-12','F24'),
 ('HT-20','Organizaciones y pertenencia obligatoria','RNF-10,RNF-11','F13'),
 ('HT-18','Integración continua','RNF-17','F27'),
 ('HT-91','Jornadas por día en rangos largos','RF-24','F25'),
 ('HT-28','Documentar arquitectura y deuda técnica','RNF-17','F28'),
 ('HT-16','Inventario y protección de secretos','RNF-08','F30')]:
    story('SIG:clave pendiente',label,title,ids,src,'HT' if label.startswith('HT') else 'HU','Etiqueta documentada; clave Jira del padre por confirmar. No es una clave creada.')
story('SIG-34','HT-03','Acceso al módulo por espacio','RF-03,RNF-06,RNF-10','F29','HT')
story('SIG-30','HT-07','Plan de pruebas y automatización','RNF-17','F33','HT')

# Tabla puente histórica: se preservan las 34 filas de la RTM sin inventar claves.
legacy_map = {
 1:['RF-21'],2:['RF-21'],3:['RF-21'],4:['RF-21'],5:['RF-23','RF-30'],
 6:['RF-23','RF-24'],7:['RF-24'],8:['RF-24'],9:['RF-25'],10:['RF-26'],11:['RF-26'],
 12:['RF-26'],13:['RF-27'],14:['RF-27'],15:['RF-28'],16:['RF-28'],17:['RF-33'],
 18:['RF-33'],19:['RF-34','RNF-15'],20:['RF-34'],21:['RF-34'],22:['RF-23'],23:['RF-25'],
 24:['RF-23'],25:['RF-22'],26:['RF-30'],27:['RNF-06'],28:['RF-23','RF-28'],29:['RF-23'],
 30:['RF-26','RNF-12'],31:['RNF-10'],32:['RF-03'],33:['RNF-11'],34:['RNF-10','RNF-18']}
book = openpyxl.load_workbook(ROOT / sources[16]['path'],data_only=True)
legacy=[]
for rownum,row in enumerate(book['RTM'].iter_rows(min_row=2,values_only=True),2):
    if not row[0]: continue
    num=int(str(row[0]).split('-')[-1]); targets=legacy_map[num]
    legacy.append(dict(id='MIN:'+str(row[0]),original=row[1],backlog=row[3],cases=row[5],requirements=targets,
        source='F17',locator=f'RTM!A{rownum}:K{rownum}',note='Mapeo temático; texto histórico no equivale a norma vigente. HU/HT sin clave conserva contexto MIN legado.'))
    # Una relación por etiqueta histórica; referencias ambiguas no se promueven a Jira.
    for token in re.findall(r'\b(?:HU|HT)-\d+\b',str(row[3])):
        key='MIN legado:sin clave'
        old=next((s for s in stories if s['key']==key and s['label']==token),None)
        if old:
            old['requirements']=sorted(set(old['requirements']+targets))
        else:
            story(key,token,'Referencia histórica de RTM Minsur',','.join(targets),'F17','HT' if token.startswith('HT') else 'HU',
                'No equiparar automáticamente con Jira: MIN:HT-12 de la RTM es exportación; MIN-57 es actualización de xlsx.')

gaps=[
 ('P-01','Inventario completo del backlog','No hay exportación completa de Jira. Las capturas indican actividades filtradas.','Scrum Master y Producto','Exportar HU/HT de SM CV y SIGMA; reconciliar claves y retirar ambigüedades.'),
 ('P-02','Fuentes originales de clientes','Resumen CV y RTM MIN son fuentes secundarias; no se adjuntaron formatos y actas originales de SM/CV.','Producto y responsables del cliente','Cotejar requisitos con actas y formatos oficiales y registrar aceptación.'),
 ('P-03','Norma de gases por cliente','La RTM histórica cita SSOst0026; no se verificó su aplicabilidad actual a Minsur.','Producto y responsable de higiene ocupacional','Confirmar estándar y versión sin trasladar automáticamente normas entre clientes.'),
 ('P-04','Metas de servicio','p95, disponibilidad, RPO y RTO se proponen en este documento; no hay SLA aprobado.','Producto Operación y QA','Acordar escenario umbrales exclusiones y periodicidad de medición.'),
 ('P-05','Catálogo externo número 34','No se dispone del CSV ni de la plantilla original.','Responsable documental','Comparar con la estructura local propuesta y registrar diferencias; no declarar conformidad externa.'),
 ('P-06','Prioridades y aceptación','La prioridad del catálogo es una propuesta técnica por riesgo; no expresa un acuerdo del equipo.','Producto y Scrum Master','Revisar prioridad y fuente por requisito; registrar aprobador fecha y evidencia.'),
 ('P-07','Títulos de roadmap','HU-26 HU-29 HU-56 y HU-57 solo tienen título en las capturas.','Producto y Desarrollo','Completar criterios del padre y confirmar los enlaces propuestos.'),
 ('P-08','Validación de implementación','No se ejecutaron pruebas funcionales carga restauración ni comprobación de producción en HT-12.','QA y Operación','Actualizar la RTM de pruebas desde esta base sin trasladar estados de pruebas históricas.'),
]

payload=dict(project='SIGMA',version='1.0',date=DATE,baseline=BASE,branch='Ccasani',requirements=reqs,sources=sources,stories=stories,legacy=legacy,gaps=gaps)
WORK.mkdir(exist_ok=True)
(WORK/'contenido.json').write_text(json.dumps(payload,ensure_ascii=False,indent=2),encoding='utf-8')

def csv_out(name,headers,rows):
    with (OUT/name).open('w',newline='',encoding='utf-8-sig') as f:
        w=csv.writer(f);w.writerow(headers);w.writerows(rows)
csv_out('SIGMA_CatalogoRequisitos_v1.0.csv',['ID','Tipo','Ámbito','Título','Requisito','Criterio verificable','Prioridad propuesta','Estado','Fuentes','Verificación'],
 [[r['id'],r['type'],r['domain'],r['title'],r['statement'],r['acceptance'],r['priority'],r['status'],', '.join(r['sources']),r['verification']] for r in reqs])
csv_out('SIGMA_InventarioFuentes_v1.0.csv',['ID','Fuente','Tipo','Ruta','Localizador','Commit base','SHA256','Enlace'],
 [[s[k] for k in ['id','title','kind','path','locator','baseline','sha256','url']] for s in sources])
csv_out('SIGMA_CatalogoEntregablesLocal_v1.0.csv',
 ['ID local','Referencia externa declarada','Entregable','Ubicación fuente','Ubicación en paquete','Plantilla o regla','Estado'],[
 ['LOC-01','#34 por confirmar','Requisitos PDF','docs/requerimientos/SIGMA_Requerimientos_v1.0.pdf','02_Requerimientos','SIGMA_PlantillaRequerimientos_v1.0.md','Versión elaborada; aceptación pendiente'],
 ['LOC-02','Anexo de LOC-01','Requisitos HTML y Markdown','docs/requerimientos/SIGMA_Requerimientos_v1.0.html y .md','02_Requerimientos','Mismo contenido del documento','Editable y consultable'],
 ['LOC-03','Anexo de LOC-01','Matriz de trazabilidad','docs/requerimientos/SIGMA_MatrizTrazabilidad_v1.0.xlsx','03_Trazabilidad','SIGMA_EstandarDocumental_v1.0.md','Inventario local; backlog completo pendiente'],
 ['LOC-04','Anexo de LOC-01','Catálogo de requisitos CSV','docs/requerimientos/SIGMA_CatalogoRequisitos_v1.0.csv','02_Requerimientos','Campos de la plantilla local','58 registros'],
 ['LOC-05','Anexo de LOC-01','Inventario de fuentes CSV','docs/requerimientos/SIGMA_InventarioFuentes_v1.0.csv','04_Fuentes','Ruta localizador versión SHA256','38 fuentes'],
 ['LOC-06','No confirmado','Plantilla y estándar','docs/01_Plantillas_y_Estandares','01_Plantillas_y_Estandares','Propuesta autorizada por usuario','Cotejo externo pendiente'],
 ['LOC-07','No confirmado','Encargo transcrito','docs/requerimientos/insumos/HT12_Encargo_y_capturas.md','04_Fuentes','Procedencia de entrada del usuario','Capturas parciales; no export de Jira'],
 ['LOC-08','No confirmado','Evidencias de verificación','docs/requerimientos/_trabajo/verificacion*.json','05_Verificacion','Controles documentales y artefactos','Sin pruebas funcionales de aplicación'],
 ['LOC-09','No confirmado','Índice y límites de entrega','docs/requerimientos/SIGMA_EntregaHT12_v1.0.md','Raíz del paquete','SIGMA_EstandarDocumental_v1.0.md','Inclusión local; recepción externa pendiente'],
 ['LOC-10','No confirmado','Manifiesto de archivos','docs/entregas/HT-12_v1.0/SIGMA_ManifiestoEntrega_v1.0.json','Raíz del paquete','SHA256 por archivo','Generado al empaquetar'],
 ])

rf=sum(r['type']=='RF' for r in reqs);rnf=len(reqs)-rf
hu=[s for s in stories if s['kind']=='HU']; linked=sum(bool(s['requirements']) for s in hu)
assert len(set(r['id'] for r in reqs))==len(reqs)
assert all(Path(ROOT/s['path']).is_file() for s in sources)
ids={r['id'] for r in reqs}; fids={s['id'] for s in sources}
assert all(set(s['requirements']) <= ids for s in stories)
assert all(set(r['sources']) <= fids for r in reqs)
assert all(r['acceptance'] and r['sources'] and r['priority'] for r in reqs)
checks=dict(rf=rf,rnf=rnf,sources=len(sources),stories=len(stories),hu_inventariadas=len(hu),hu_con_enlace=linked,
    referencias_legadas=len(legacy),coverage_scope='Inventario local de fuentes; no acredita cobertura de todo Jira',
    acceptance=[['CA1','Parcial',f'{linked}/{len(hu)} HU del inventario enlazadas; universo completo de Jira pendiente'],
                ['CA2','Elaborado','Rendimiento disponibilidad seguridad y multi-tenancy incluidos; metas propuestas'],
                ['CA3','Elaborado localmente','Versión 1.0 incluida en paquete local; entrega externa no realizada'],
                ['CA4','Parcial','Convención y plantilla locales propuestas; catálogo externo por confirmar']])
(WORK/'verificacion.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(checks,ensure_ascii=False))

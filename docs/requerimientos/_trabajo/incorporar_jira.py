"""Consolida la exportación de Jira aportada por el usuario sin modificarla.

Conserva la base v1.0 y emite contenido v2.0. Las claves Jira son la identidad;
las etiquetas HU/HT repetidas no se usan como clave de unión.
"""
from pathlib import Path
import collections, csv, hashlib, json, re, sys

ROOT=Path(__file__).resolve().parents[3];OUT=ROOT/'docs/requerimientos';WORK=OUT/'_trabajo'
original=Path(sys.argv[1]) if len(sys.argv)>1 else Path('C:/Users/ceneris/Downloads/Jira.csv')
basefile=WORK/'contenido_v1.0.json'
if not basefile.exists():basefile.write_bytes((WORK/'contenido.json').read_bytes())
d=json.loads(basefile.read_text(encoding='utf-8'));d['version']='2.0'
rows=list(csv.DictReader(original.open(encoding='utf-8-sig',newline='')))
parents=[r for r in rows if r['Tipo de Incidencia'] in ('Historia','Tarea')]
assert len({r['Clave de incidencia'] for r in rows})==len(rows), 'Clave Jira duplicada'
assert {r['Clave del proyecto'] for r in rows}=={'SIG'}
assert all(re.match(r'^(HU|HT)-[A-Z0-9]+',r['Resumen']) for r in parents)
bykey={r['Clave de incidencia']:r for r in parents}
hu=[r for r in parents if r['Resumen'].startswith('HU-')]
ht=[r for r in parents if r['Resumen'].startswith('HT-')]

def clean(text):
    text=text.replace('\xa0',' ').replace('\r\n','\n')
    text=re.sub(r'[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}', '[correo del caso]',text)
    text=re.sub(r'\[([^|\]]+)\|[^\]]+\]',r'\1',text)
    text=text.replace('*','').replace('|','')
    return '\n'.join(line.strip() for line in text.splitlines() if line.strip())
def criteria(r):
    desc=clean(r['Descripción'])
    if not desc:return ''
    m=re.search(r'CRITERIOS DE ACEPTACI[ÓO]N\s*:?\s*',desc,re.I)
    if m:desc=desc[m.end():]
    desc=re.split(r'\n(?:DETALLES|PLANIFICACI[ÓO]N|Planificación propuesta)',desc)[0]
    return desc.strip()
def label(r):return re.match(r'^(HU|HT)-[A-Z0-9]+',r['Resumen']).group(0)
def title(r):return re.sub(r'^(?:HU|HT)-[A-Z0-9]+\s*[-–·]?\s*','',r['Resumen']).strip()

# Se conserva una proyección documental, sin responsables, cuentas ni comentarios.
snapshot=OUT/'insumos/SIGMA_BacklogSIG_v2.0.csv'
selected=parents+[r for r in rows if r.get('Clave principal')=='SIG-41']
with snapshot.open('w',encoding='utf-8-sig',newline='') as f:
    w=csv.writer(f);w.writerow(['Clave','Etiqueta','Tipo Jira','Resumen','Estado Jira','Prioridad Jira','Clave padre','Descripción y criterios'])
    for r in selected:w.writerow([r['Clave de incidencia'],label(r),r['Tipo de Incidencia'],r['Resumen'],r['Estado'],r['Prioridad'],r.get('Clave principal',''),clean(r['Descripción'])])
d['sources'].append(dict(id='F39',title='Exportación Jira del proyecto SIG aportada por el usuario',path=str(snapshot.relative_to(ROOT)).replace('\\','/'),
    kind='Backlog exportado por el usuario',locator='Columna Clave; 160 padres y 4 subtareas de HT-12. Proyección sin columnas personales.',
    sha256=hashlib.sha256(snapshot.read_bytes()).hexdigest(),baseline='Entrada incorporada en HT-12 v2.0; fuera del commit base',url=''))

# Los RF existentes conservan sus IDs. Los nuevos requisitos del roadmap no se
# presentan como funcionalidades implementadas. Cada CA original se conserva en F39.
reqs=d['requirements']; byid={r['id']:r for r in reqs}
def amend(id,keys,statement=None,acceptance=None,status=None):
    r=byid[id]
    if 'F39' not in r['sources']:r['sources'].append('F39')
    r['jira_keys']=keys.split(',')
    if statement:r['statement']=statement
    if acceptance:r['acceptance']=acceptance
    if status:r['status']=status

amend('RF-37','SIG-68',acceptance='Cada ficha referencia su definición versionada; publicar una versión nueva no modifica las existentes; el historial identifica autor y fecha.',status='Requisito de backlog con criterios; implementación no verificada en HT-12')
amend('RF-38','SIG-105',acceptance='Las plantillas por agente heredan de una base, ofrecen vista previa, conservan la versión usada por PDF y permiten omitir campos vacíos de forma configurable.',status='Requisito de backlog con criterios; implementación no verificada en HT-12')
amend('RF-39','SIG-833',statement='La landing pública debe presentar SIGMA, funcionalidades, beneficios y contacto y ofrecer acceso a la plataforma.',acceptance='El menú navega a Inicio, Funcionalidades, Beneficios y Contacto; Ingresar a SIGMA abre el login y el contenido funciona sin cortes en computadora, tableta y móvil.',status='Requisito de backlog con criterios; implementación no verificada en HT-12')
amend('RF-40','SIG-832',status='Backlog sin descripción ni criterios; solo cobertura temática, aceptación pendiente')
amend('RNF-01','SIG-128,SIG-138',statement='El objetivo de rendimiento debe medirse con escenario, concurrencia, percentil y operaciones documentados. El backlog propone como ejemplo 95 % de respuestas por debajo de 2 s con 200 usuarios.',acceptance='Acordar las nueve metas del plan antes de calificar el resultado; incluir generación masiva de PDF y reportar cada cuello de botella. El ejemplo de 200 usuarios no es una meta aprobada y la prueba histórica con 75 no lo sustituye.',status='Objetivo por acordar según backlog; evidencia histórica separada')
amend('RNF-03','SIG-127',statement='La disponibilidad objetivo debe definirse en el SLA con créditos por incumplimiento, severidades y tiempos de soporte. SIG-127 cita 99,5 % solo como ejemplo.',acceptance='Registrar porcentaje acordado, ventana, exclusiones y método; publicar uptime y aplicar el procedimiento de incidentes. No usar 99,5 % como SLA firmado sin aprobación.',status='SLA por acordar; 99,5 % es ejemplo del backlog')
amend('RNF-04','SIG-53,SIG-126',statement='Los respaldos deben permitir RPO menor o igual a 15 minutos y RTO menor o igual a 4 horas, con copias cifradas en otra región, conforme a SIG-53.',acceptance='Restaurar en entorno aislado, medir pérdida temporal y duración real y conservar evidencia de base y archivos recuperados. La meta proviene del backlog y su cumplimiento operativo no se ha probado en HT-12.',status='Meta explícita del backlog; sustituye propuesta v1.0 de RPO 24 h')

new_specs=[
 ('SIG-746','Simular límites sin modificar datos','El sistema debe permitir simular límites y recalcular indicadores sin guardar cambios en los datos vigentes.','La salida de simulación restablece límites vigentes al cerrar; un reporte simulado se identifica expresamente.'),
 ('SIG-739','Identificar el detector durante la importación','La importación debe usar la identidad del detector contenida en el archivo o solicitar su selección o registro cuando falte.','Blackline toma la serie del archivo; Crowcon sin identificador permite seleccionar o registrar serie; una identidad desconocida ofrece alta en el catálogo.'),
 ('SIG-740','Conservar el original de cada importación','El sistema debe conservar el archivo original asociado a la importación y permitir descargarlo sin alteraciones.','El archivo descargado reproduce los bytes originales y eliminar la importación registra actor y fecha.'),
 ('SIG-40','Recuperar credenciales y administrar sesiones','El sistema debe permitir recuperación de contraseña por correo, cierre de sesión en todos los dispositivos y rotación de refresh tokens.','El token de acceso es de corta duración, el refresh rota, se aplica bloqueo tras cinco fallos y el cierre global invalida sesiones activas. Es un requisito de evolución, distinto de la cookie observada.'),
 ('SIG-104','Crear agentes mediante un editor visual','El administrador debe crear, clonar, validar y publicar agentes de higiene mediante un editor de campos y secciones.','La vista previa refleja la definición; publicar exige esquema válido, crea versión nueva y no rompe fichas previas; la biblioteca global permite clonar.'),
 ('SIG-96','Resolver conflictos de fichas sincronizadas','El sistema debe detectar por versión las ediciones concurrentes y permitir comparar y resolver un conflicto.','Dos dispositivos que editan la misma versión provocan conflicto visible; la elección no sobrescribe silenciosamente la otra versión y queda auditada.'),
 ('SIG-93','Instalar la aplicación de campo','La aplicación debe poder instalarse en dispositivos Android e iOS compatibles y precargar catálogos y agentes del tenant.','Abrir la aplicación instalada sin señal conserva el contexto precargado; las actualizaciones son controladas.'),
 ('SIG-92','Verificar integridad de documentos firmados','El sistema debe asociar a la firma el hash SHA256 del PDF y ofrecer su verificación mediante QR o enlace.','La verificación pública confirma integridad del documento y detecta una copia alterada sin divulgar contenido sensible innecesario.'),
 ('SIG-78','Invitar usuarios con vencimiento','El administrador debe enviar, reenviar o revocar invitaciones de un solo uso a su organización.','El enlace vence en 72 horas, el invitado define contraseña al aceptarlo y el alta respeta el límite de usuarios del plan.'),
 ('SIG-77','Consultar el veredicto de la jornada','El sistema debe mostrar jornadas conformes, con alarmas, no conformes o incompletas con filtros y acceso al detalle.','La tarjeta identifica gas crítico, valor frente al límite y resumen del asistente; filtros por fecha, equipo y trabajador conservan su contexto.'),
 ('SIG-76','Separar las secciones de la jornada','El detalle de jornada debe separar Resumen, Gráficos, Alarmas por rango y Registro de la jornada.','Cambiar pestaña conserva equipo, gas y fecha y la URL refleja la sección activa para compartirla.'),
 ('SIG-75','Organizar las pantallas de gases','El módulo debe disponer de rutas propias para sus pantallas e importación y ofrecer FAQ y glosario accesibles.','La importación tiene pantalla propia con marca, archivos, lote y cobertura; el boceto se valida antes de implementar.'),
 ('SIG-150','Extraer resultados de reportes de instrumentos','El sistema debe reconocer PDFs por tipo, marca y modelo y extraer valores usando su plantilla.','El usuario revisa y confirma los valores antes de guardarlos; el sistema no sustituye la validación por una transcripción silenciosa.'),
 ('SIG-141','Configurar parámetros técnicos de gases','La configuración técnica del módulo debe restringirse a gases_configurar y conservar auditoría de sus cambios.','Incluye norma, límites del equipo, comparación de orígenes y deriva de cero; roles sin permiso no acceden a su edición.'),
 ('SIG-745','Importar archivos Hanwei','El sistema debe reconocer exportaciones Hanwei, normalizar gases, unidades y fechas y conservar los límites del equipo como solo lectura.','Un formato desconocido indica las columnas esperadas; los límites importados no se confunden con la norma vigente.'),
 ('SIG-52','Configurar la norma de cada cliente','El administrador debe configurar por espacio la norma, unidades, umbrales y fuentes aplicables a cada gas.','Se consolida el catálogo normativo, se reverifican CP-018 y OBS-02 contra la norma del cliente y un gas sin norma muestra sin umbral configurado.'),
 ('SIG-55','Administrar roles propios de la organización','La administración debe crear, editar y desactivar roles del tenant a partir de roles base.','Los cambios quedan auditados y un tenant no consulta ni modifica roles de otro.'),
 ('SIG-58','Operar gases en el espacio de Minsur','Minsur debe disponer de su espacio y norma, con el módulo de gases habilitado por configuración.','Los datos de la copia CV se migran con trazabilidad y su RTM apunta a Minsur; se retira la marca soloDemo del menú legado.'),
 ('SIG-85','Mantener datos maestros por organización','El sistema debe permitir administrar, importar y exportar catálogos maestros del tenant.','La desactivación es lógica, conserva referencias históricas y registra los cambios en auditoría.'),
 ('SIG-84','Administrar autenticación de doble factor','El tenant debe permitir enrolamiento de autenticador, códigos de respaldo y exigencia de MFA por rol.','El superadministrador requiere MFA y un usuario sin segundo factor válido no completa el acceso cuando es obligatorio.'),
 ('SIG-60','Registrar consentimiento versionado','El sistema debe presentar avisos versionados por tenant y registrar el consentimiento para el tratamiento previsto.','El registro conserva fecha y versión del aviso y el administrador autorizado obtiene el reporte del tenant. El contenido legal requiere validación competente.'),
 ('SIG-62','Consultar y exportar auditoría','Los roles autorizados deben consultar, filtrar y exportar la bitácora inmutable del tenant.','Cada evento registra usuario, acción, entidad, antes y después, IP y fecha; los filtros incluyen fecha, usuario y entidad y la exportación admite Excel o CSV.'),
 ('SIG-83','Autorizar soporte temporal','El acceso de soporte de Ceneris a un tenant debe requerir motivo, durar como máximo 60 minutos y ser visible en la auditoría del cliente.','La sesión expira y el acceso se registra; el mecanismo reemplaza la selección libre mediante cabecera en el alcance de la historia.'),
 ('SIG-106','Personalizar identidad visual','La organización debe configurar logo, colores, encabezados y pies para interfaz y documentos.','La vista previa permite revisar el cambio; se validan formato y tamaño de imagen y se aplica a PDF y Excel.'),
 ('SIG-131','Administrar planes y cuotas','El sistema debe mantener planes, cuotas y avisos de consumo de cada organización.','Al 80 % avisa y al 100 % aplica bloqueo suave; un cambio de plan actualiza límites inmediatamente.'),
 ('SIG-132','Administrar organizaciones desde Ceneris','El panel central debe listar y filtrar tenants y permitir cambiar plan, suspender o reactivar con auditoría.','La consulta muestra MRR, churn y tenants activos conforme a definiciones financieras validadas; las acciones solo se ejecutan con permiso central.'),
 ('SIG-133','Exportar información y tramitar la baja','La organización debe solicitar un ZIP asíncrono con sus datos y archivos y tramitar su baja respetando retención.','La baja produce borrado verificable tras el periodo aplicable y un certificado de eliminación.'),
 ('SIG-134','Contratar y pagar la suscripción','El sistema debe integrar el pago de suscripción, comprobantes y conciliación de eventos del proveedor.','Se consulta historial y descarga factura o boleta emitida mediante el servicio aplicable; proveedor de pago y facturación se seleccionan y validan por separado.'),
 ('SIG-135','Registrar una organización mediante asistente','El registro debe verificar correo y RUC y ofrecer cinco pasos de configuración que puedan omitirse.','Se clonan agentes base de la biblioteca y se mide creación del tenant en menos de un minuto bajo escenario acordado.'),
 ('SIG-137','Explicar indicadores y agrupar avisos','La interfaz debe mostrar términos claros y definiciones de siglas y agrupar las observaciones de calidad.','Se muestran como máximo dos avisos principales; los demás se agrupan; la curva principal muestra norma y los límites del equipo quedan en Configuración.'),
 ('SIG-142','Gestionar solicitudes ARCO','El sistema debe registrar solicitudes ARCO, plazos y atención y exportar los datos de la persona solicitante.','La anonimización respeta bloqueos y retención aplicables y queda documentada; los plazos legales se validan por el responsable competente.'),
 ('SIG-143','Configurar acceso corporativo','El administrador debe configurar SSO por tenant y aprovisionar usuarios con un rol inicial definido.','La política permite exigir SSO y deshabilitar contraseña local; un proveedor de otro tenant no concede acceso cruzado.'),
 ('SIG-145','Aplicar preferencias regionales','El tenant debe configurar idioma, zona horaria y formatos para interfaz y documentos.','Textos externalizados con español inicial e inglés preparado; fechas guardadas en UTC se presentan en zona del tenant también en PDF y Excel.'),
 ('SIG-146','Integrar al proveedor de EMOs','La organización debe configurar su proveedor de EMOs y ejecutar sincronizaciones manuales o programadas.','Las credenciales permanecen en el gestor de secretos por tenant y cada ejecución conserva un registro de errores.'),
 ('SIG-147','Configurar notificaciones','El sistema debe permitir plantillas de correo y push por tenant y preferencias individuales.','Se registran envíos y rebotes y la configuración de destinatarios no afecta a otras organizaciones.'),
 ('SIG-148','Alertar excedencias al aprobar fichas','El sistema debe aplicar los límites normativos configurados por agente y generar avisos de excedencia al aprobar una ficha.','El reporte muestra las excedencias y su regla de referencia; la norma aplicable se confirma por cliente.'),
 ('SIG-149','Importar programación desde SAP o Excel','El sistema debe mapear columnas, previsualizar errores por fila y confirmar importaciones de programación.','El mapeo se conserva por tenant y la validación de superintendencia se configura sin alterar el archivo fuente.'),
 ('SIG-151','Configurar el panel de indicadores','El sistema debe ofrecer widgets por rol y filtros por sede, agente, área y fecha.','El panel conserva el contexto autorizado y permite exportar a PDF o PNG.'),
 ('SIG-155','Controlar cuota y seguridad de subidas','Las subidas deben respetar la cuota del tenant y pasar por análisis asíncrono de seguridad.','Superar cuota se rechaza con motivo; un archivo infectado queda en cuarentena y el consumo es visible.'),
 ('SIG-156','Gestionar estados de suscripción','La suscripción debe distinguir prueba, pago, morosidad, suspensión y cancelación con transiciones documentadas.','La prueba de 14 días es configurable; la morosidad aplica gracia y avisos antes de restringir a solo lectura.'),
 ('SIG-157','Consultar consumo por organización','El sistema debe registrar consumo diario y mostrarlo frente a límites del plan.','Hay gráfico mensual y exportación; el superadministrador consulta las mismas métricas del tenant autorizado.'),
 ('SIG-158','Contratar gases como complemento','La habilitación comercial de gases debe depender del plan o complemento contratado.','La prueba admite 14 o 30 días; la baja conserva consulta y descarga y bloquea importación; mide importaciones, lecturas y consultas IA. El precio requiere aprobación de gerencia.'),
 ('SIG-159','Acceder a ayuda y soporte','La plataforma debe ofrecer guías y un formulario de soporte con tenant, versión y URL.','El ticket aplica la matriz de severidad y tiempos del SLA cuando este sea aprobado.'),
 ('SIG-160','Crear y reiniciar un demo aislado','La administración debe crear un espacio de demostración con datos semilla y permitir su reinicio.','El demo conserva aislamiento equivalente a cualquier tenant y no reinicia datos del espacio real.'),
 ('SIG-161','Integrar mediante API y webhooks','El sistema debe emitir llaves API por tenant con alcance y rotación y enviar webhooks firmados con reintentos.','Se aplica rate limit del plan y se verifica HMAC; los contratos y errores se documentan sin exponer secretos.'),
 ('SIG-163','Guiar el primer uso','La interfaz debe ofrecer un recorrido inicial que pueda omitirse y repetirse desde Ayuda.','El texto del recorrido se valida con el stakeholder y no bloquea la operación posterior.'),
 ('SIG-165','Publicar estado del servicio','La página pública debe mostrar componentes, incidentes de los últimos 90 días y suscripción a avisos por correo.','Un incidente actualiza el componente correcto y su historial; el canal de suscripción confirma el registro.'),
]
new_map={}
for key,title_,statement,acceptance in new_specs:
    id=f'RF-{len([r for r in reqs if r["type"]=="RF"])+1:02d}'
    r=dict(id=id,type='RF',domain='Evolución SaaS y gases',title=title_,statement=statement,acceptance=acceptance,
      sources=['F39'],priority='Alta',priority_status='Propuesta del catálogo; la prioridad Jira original se conserva por separado',
      status='Requisito del backlog; implementación no verificada en HT-12',verification='Validar todos los CA de '+key+' preservados en F39',jira_keys=[key])
    reqs.append(r);byid[id]=r;new_map[key]=id

def nfr(id,title_,statement,criterion,keys,domain='Operación y mantenibilidad'):
    r=dict(id=id,type='RNF',domain=domain,title=title_,statement=statement,acceptance=criterion,sources=['F39'],priority='Alta',
       priority_status='Propuesta para revisión del equipo',status='Exigencia del backlog; implementación y pruebas no verificadas en HT-12',
       verification='Revisar CA y evidencias de '+keys,jira_keys=keys.split(','))
    reqs.append(r);byid[id]=r
nfr('RNF-19','Aislamiento reforzado en PostgreSQL','El alcance de SIG-48 exige RLS en tablas tenant y una conexión sin BYPASSRLS.','Sin contexto no devuelve filas y los accesos cruzados fallan en CI; no confundir las FK observadas con RLS ya desplegada.','SIG-48,SIG-51','Multi tenancy')
nfr('RNF-20','Entornos separados y migraciones reproducibles','Dev, staging y producción deben aislar red, base y archivos y reproducirse mediante IaC y contenedores sin secretos embebidos.','La base vacía migra sin errores ni prefijos duplicados y el estado IaC remoto tiene bloqueo; las imágenes se construyen en CI.','SIG-49,SIG-43,SIG-42')
nfr('RNF-21','Observabilidad sin datos sensibles','El servicio debe centralizar logs estructurados con request_id y alertas por versión y tenant.','Retención mínima de logs de 30 días, enmascarado de datos sensibles, umbrales y canal de guardia documentados e informe mensual de uptime.','SIG-79,SIG-80')
nfr('RNF-22','Colas y documentos generados en servidor','Los trabajos deben contar con reintentos y dead letter; la generación de PDF debe ejecutarse en servidor con worker escalable.','SIG-87 exige BullMQ/Redis y centro de descargas; SIG-88 exige p95 menor de 10 s por cadena. Su implementación no se presume del worker local observado.','SIG-87,SIG-88')
nfr('RNF-23','Documentación de ciclo de vida','Los entregables de gestión, arquitectura, pruebas y operación deben tener versión, fuente, responsable por rol y registro de aceptación.','Cada HT documental conserva su propio contenido y criterios en F39 y su relación; los artefactos respetan el catálogo acordado sin simular firmas ni pruebas.','SIG-25,SIG-41,SIG-123')
nfr('RNF-24','Configuración versionada y paridad histórica','Los motores de fichas, cálculos y documentos deben conservar versiones y paridad con agentes reales e históricos.','Validar dosimetría, vibración y polvo; fórmulas sin eval, resultados con versión, diferencia numérica cero y comparación de PDF/Excel con fuentes aprobadas.','SIG-67,SIG-69,SIG-95,SIG-100,SIG-101,SIG-107')
nfr('RNF-25','Almacenamiento y cifrado por tenant','Los documentos sensibles deben conservarse con prefijo tenant, cifrado administrado y descargas firmadas de corta duración.','El acceso autorizado se audita, las políticas de ciclo de vida y versionado se verifican y la migración de uploads conserva sus archivos.','SIG-63,SIG-64','Seguridad')
nfr('RNF-26','Salida a producción con evidencia de seguridad','Antes de disponibilidad general no deben quedar vulnerabilidades críticas o altas abiertas y los controles de seguridad deben conservar evidencia.','Un PR con vulnerabilidad crítica falla; pentest incluye aislamiento; SBOM y licencias se revisan sin atribuir aceptación legal inexistente.','SIG-46,SIG-129,SIG-130,SIG-116','Seguridad')
nfr('RNF-27','Usabilidad verificable','Las tareas de consulta deben usar lenguaje claro, ayudas y prototipos validados con usuarios.','SIG-140 plantea resolver una tarea de consulta en menos de dos minutos sin ayuda; medir éxito y tiempo y registrar hallazgos, sin tratarlo como prueba ejecutada.','SIG-140,SIG-137,SIG-153','Usabilidad')
nfr('RNF-28','Promoción y reversión controladas','La promoción a producción debe requerir aprobación y conservar versión y registro del despliegue.','Main despliega a staging, producción ejecuta migraciones y el rollback restaura la versión anterior en menos de diez minutos; el procedimiento se ensaya.','SIG-56,SIG-59')

existing_map={
 'SIG-744':['RF-32'],'SIG-743':['RF-31'],'SIG-738':['RF-34','RNF-15'],'SIG-736':['RF-26'],
 'SIG-735':['RF-30','RNF-16'],'SIG-737':['RF-28'],'SIG-730':['RF-25'],
 'SIG-27':['RF-24','RNF-16'],'SIG-29':['RF-26','RNF-06','RNF-12'],
 'SIG-31':['RF-23','RF-25'],'SIG-33':['RF-28'],'SIG-35':['RF-29','RF-28'],
 'SIG-36':['RNF-07'],'SIG-37':['RF-33'],'SIG-105':['RF-38'],
 'SIG-94':['RF-20','RNF-14','RNF-13'],'SIG-86':['RF-36'],
 'SIG-832':['RF-40'],'SIG-833':['RF-39'],'SIG-68':['RF-37'],'SIG-144':['RF-19','RNF-02'],
}
existing_map.update({k:[v] for k,v in new_map.items()})
assert {r['Clave de incidencia'] for r in hu}==set(existing_map), 'HU sin mapeo explícito o clave sobrante'

ht_by_label={
 1:['RNF-23'],2:['RNF-23'],3:['RF-03','RNF-06','RNF-10'],4:['RNF-23'],5:['RNF-23'],6:['RNF-23'],7:['RNF-17'],8:['RNF-17'],9:['RNF-24'],10:['RNF-01'],11:['RNF-27'],12:['RNF-23','RNF-17'],14:['RNF-23','RNF-10'],15:['RNF-08','RNF-25'],16:['RNF-08'],17:['RNF-09'],18:['RNF-17'],19:['RNF-20'],20:['RNF-10','RNF-11'],21:['RNF-19'],22:['RNF-10','RNF-19'],23:['RNF-25'],24:['RNF-25'],25:['RF-03','RNF-06'],26:['RF-03','RNF-24'],27:['RNF-04'],28:['RNF-23'],29:['RNF-20'],30:['RNF-20'],31:['RNF-26'],32:['RNF-28'],33:['RF-16','RNF-11'],34:['RNF-22'],35:['RNF-21'],36:['RNF-21','RNF-03'],37:[new_map['SIG-60'],'RNF-23'],38:['RNF-17'],39:['RNF-23'],40:['RNF-23'],41:['RNF-23','RNF-17'],42:['RF-37','RNF-24'],43:['RNF-24'],44:['RF-17','RNF-22'],45:['RNF-23'],46:['RNF-23',new_map['SIG-161']],47:['RNF-23'],48:['RNF-24'],49:['RF-09','RNF-24'],50:['RF-09','RNF-24'],51:['RF-17','RNF-24'],52:['RNF-17'],53:['RNF-26'],54:['RNF-17','RNF-23'],55:['RNF-23'],56:['RNF-03',new_map['SIG-159']],57:['RNF-23'],58:['RNF-11','RNF-16'],59:['RNF-11','RNF-16'],60:['RNF-23'],61:['RNF-23'],62:['RNF-23'],63:['RNF-20','RNF-23'],64:['RNF-23','RNF-24'],65:['RNF-26','RNF-23'],66:['RNF-23',new_map['SIG-159']],67:['RNF-23'],68:['RNF-23'],69:['RNF-18','RNF-28'],70:['RNF-04','RNF-25'],71:['RNF-18','RNF-23'],72:['RNF-21','RNF-28'],73:['RNF-06','RNF-08','RNF-23'],74:['RNF-17'],75:['RNF-01'],76:['RNF-17','RNF-23'],77:['RNF-23'],78:['RNF-23'],79:['RNF-04'],80:['RNF-01','RNF-02'],81:['RNF-26'],82:[new_map['SIG-135'],'RF-38','RNF-10'],83:['RNF-27'],84:['RNF-23'],85:[new_map['SIG-161'],'RNF-23'],86:['RNF-23','RNF-27'],87:['RF-24','RF-34','RNF-16'],88:['RF-21','RNF-24'],89:['RNF-17','RNF-10'],90:['RNF-15'],91:['RF-24'],92:['RF-27','RNF-24'],93:['RNF-23']}
assert {int(label(r).split('-')[1]) for r in ht}==set(ht_by_label)
previous=d['stories'];external=[s for s in previous if s['key'].startswith('MIN')]
stories=[]
for r in sorted(parents,key=lambda x:int(x['Clave de incidencia'].split('-')[-1])):
    key=r['Clave de incidencia'];kind='HU' if r['Resumen'].startswith('HU') else 'HT'
    ids=existing_map[key] if kind=='HU' else ht_by_label[int(label(r).split('-')[1])]
    ca=criteria(r)
    stories.append(dict(key=key,label=label(r),title=title(r),kind=kind,requirements=ids,source='F39',
        note='Relación documental por clave Jira; no implica que la historia esté implementada o aceptada.'+(' CA ausentes en la fuente.' if not ca else ''),
        scope='SIG exportado',jira_type=r['Tipo de Incidencia'],jira_status=r['Estado'],jira_priority=r['Prioridad'],criteria=ca,
        description=clean(r['Descripción']),source_locator='F39 / Clave='+key))
    for id in ids:
        rr=byid[id]
        if 'F39' not in rr['sources']:rr['sources'].append('F39')
        rr.setdefault('jira_keys',[])
        if key not in rr['jira_keys']:rr['jira_keys'].append(key)
d['stories']=stories+external
d['requirements']=reqs

d['conflicts']=[
 dict(id='D-01',keys='SIG-742',subject='Título y criterios incompatibles',detail='El título habla de justificaciones sin alarma; los CA repiten la interfaz de parsers de SIG-741. Se conserva la relación a RF-27 por título y RNF-24 por CA; no se inventa una resolución.',action='Producto debe corregir el contenido del ticket antes de su aceptación.'),
 dict(id='D-02',keys='SIG-832',subject='Historia sin descripción ni criterios',detail='HU-56 solo contiene el título. RF-40 ofrece cobertura temática; el alcance comprobable queda pendiente.',action='Completar criterios antes de implementar o aceptar la historia.'),
 dict(id='D-03',keys='SIG-31 / SIG-52 / MIN:RQ-12',subject='Límites del archivo frente a norma del cliente',detail='SIG-31 menciona límite del archivo cargado; el legado MIN:RQ-12 separa límites del equipo y vigentes. El catálogo no decide qué regla normativa tiene prioridad.',action='Validar regla aplicable por cliente y versionarla; no utilizar este mapeo como aprobación normativa.'),
 dict(id='D-04',keys='SIG-53',subject='RPO corregido por fuente de backlog',detail='La propuesta v1.0 de 24 h se sustituye por RPO <=15 min y RTO <=4 h de SIG-53. Es una exigencia documentada, sin prueba operativa en esta tarea.',action='Validar implementación y restauración en HT-27; no conservar la meta anterior como vigente.'),
 dict(id='D-05',keys='SIG-128 / SIG-138',subject='Escenario de carga por acordar',detail='El backlog menciona 200 usuarios como ejemplo; 75 usuarios pertenecen a evidencia histórica. Ninguna cifra se transforma automáticamente en SLA aprobado.',action='Acordar escenarios y metas del plan y medirlos con la infraestructura objetivo.'),
]
d['gaps']=[
 ['P-01','Cobertura del backlog SIG','Resuelto para la exportación recibida: 68 HU y 92 HT por clave. No certifica proyectos Jira no incluidos en el archivo.','Scrum Master y Producto','Mantener reconciliación por clave al cambiar el backlog.'],
 ['P-02','Fuentes originales de SM y CV','Se conserva contexto operativo mediante fuentes históricas y código; no se adjuntaron actas y formatos originales del cliente.','Producto y responsables del cliente','Cotejar requisitos históricos con fuentes originales al formalizar su aceptación.'],
 ['P-03','Norma de gases y conflicto de límites','F39 añade requisitos de norma por cliente y la divergencia D-03.','Producto y responsable de higiene ocupacional','Resolver D-03 sin trasladar normas entre clientes.'],
 ['P-04','Metas de servicio','RPO/RTO ahora proceden de SIG-53; disponibilidad y carga incluyen ejemplos pendientes de acuerdo.','Producto Operación y QA','Ratificar SLA y escenarios; ejecutar mediciones en sus HT responsables.'],
 ['P-05','Catálogo externo número 34','Jira.csv es un export de backlog, no el catálogo original de entregables ni su plantilla.','Responsable documental','Cotejar la estructura local aprobada por el usuario con el catálogo externo cuando esté disponible.'],
 ['P-06','Aceptación y prioridades','El usuario dio conformidad a la elaboración local; no se atribuye aceptación de Producto QA ni SLA.','Producto y Scrum Master','Registrar decisiones por requisito; prioridad Jira y prioridad propuesta permanecen separadas.'],
 ['P-07','Calidad de dos tickets','SIG-832 carece de CA y SIG-742 tiene título y CA incompatibles.','Producto','Corregir los tickets; conservar D-01 y D-02 hasta contar con evidencia.'],
 ['P-08','Verificación de implementación','El enlace documental no sustituye prueba funcional carga restauración o aceptación de cada historia.','QA y Operación','Derivar y ejecutar casos desde este catálogo sin heredar estados históricos.'],
]
d['jira']=dict(original_name=original.name,original_sha256=hashlib.sha256(original.read_bytes()).hexdigest(),rows=len(rows),
    projects=sorted({r['Clave del proyecto'] for r in rows}),types=dict(collections.Counter(r['Tipo de Incidencia'] for r in rows)),
    hu_count=len(hu),ht_count=len(ht),parent_count=len(parents),snapshot_rows=len(selected),
    hu_keys=sorted(r['Clave de incidencia'] for r in hu),ht_keys=sorted(r['Clave de incidencia'] for r in ht),
    ht12_subtasks=[dict(key=r['Clave de incidencia'],summary=r['Resumen']) for r in rows if r.get('Clave principal')=='SIG-41'],
    missing_criteria=[r['Clave de incidencia'] for r in parents if not criteria(r)],
    source_scope='Todas las HU/HT principales presentes en Jira.csv del proyecto SIG. No se extrapola a otros proyectos o registros que no figuran en el archivo.')

rf=sum(r['type']=='RF' for r in reqs);rnf=len(reqs)-rf
ids={r['id'] for r in reqs}
assert len(ids)==len(reqs)
assert all(s['requirements'] and set(s['requirements'])<=ids for s in stories)
assert {s['key'] for s in stories}==set(bykey)
assert all(hashlib.sha256((ROOT/s['path']).read_bytes()).hexdigest()==s['sha256'] for s in d['sources'])
checks=dict(version='2.0',rf=rf,rnf=rnf,sources=len(d['sources']),stories=len(d['stories']),
    hu_inventariadas=len(hu),hu_con_enlace=len(hu),ht_inventariadas=len(ht),ht_con_enlace=len(ht),
    referencias_legadas=len(d['legacy']),coverage_scope=d['jira']['source_scope'],jira=d['jira'],
    acceptance=[['CA1','Verificado en exportación',f'{len(hu)}/{len(hu)} HU SIG y {len(ht)}/{len(ht)} HT con enlace; IDs Jira únicos'],
                ['CA2','Documentado','Rendimiento disponibilidad seguridad y multi-tenancy incluidos; objetivos distinguidos de pruebas y propuestas'],
                ['CA3','Incluido localmente','Versión 2.0 incorporada al paquete con manifiesto y huellas'],
                ['CA4','Propuesta local aplicada','Nombre y plantilla locales revisados por el usuario; cotejo del catálogo externo #34 pendiente']])
(WORK/'contenido.json').write_text(json.dumps(d,ensure_ascii=False,indent=2),encoding='utf-8')
(WORK/'contenido_v2.0.json').write_text(json.dumps(d,ensure_ascii=False,indent=2),encoding='utf-8')
(WORK/'verificacion.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2),encoding='utf-8')
(WORK/'reconciliacion_jira_v2.0.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2),encoding='utf-8')
def csvout(name,headers,data):
    with (OUT/name).open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f);w.writerow(headers);w.writerows(data)
csvout('SIGMA_CatalogoRequisitos_v2.0.csv',['ID','Tipo','Ámbito','Título','Requisito','Criterio verificable','Prioridad propuesta','Estado documental','Fuentes','Verificación','Claves Jira'],
 [[r['id'],r['type'],r['domain'],r['title'],r['statement'],r['acceptance'],r['priority'],r['status'],', '.join(r['sources']),r['verification'],', '.join(r.get('jira_keys',[]))] for r in reqs])
csvout('SIGMA_InventarioFuentes_v2.0.csv',['ID','Fuente','Tipo','Ruta','Localizador','Línea base','SHA256','Enlace'],
 [[s[k] for k in ['id','title','kind','path','locator','baseline','sha256','url']] for s in d['sources']])
csvout('SIGMA_ReconciliacionBacklog_v2.0.csv',['Clave Jira','Etiqueta','Tipo lógico','Tipo Jira','Título','RF RNF','Estado Jira al exportar','Prioridad Jira','CA disponibles','Fuente'],
 [[s['key'],s['label'],s['kind'],s['jira_type'],s['title'],', '.join(s['requirements']),s['jira_status'],s['jira_priority'],'Sí' if s['criteria'] else 'No',s['source_locator']] for s in stories])
with (OUT/'SIGMA_CatalogoEntregablesLocal_v1.0.csv').open(encoding='utf-8-sig',newline='') as f:
    cat=list(csv.reader(f))
cat=[[v.replace('v1.0','v2.0').replace('58 registros',f'{len(reqs)} registros').replace('38 fuentes','39 fuentes').replace('Inventario local; backlog completo pendiente','68/68 HU y 92/92 HT del export SIG enlazadas') for v in row] for row in cat]
cat.append(['LOC-11','Anexo de LOC-01','Reconciliación del export Jira','docs/requerimientos/SIGMA_ReconciliacionBacklog_v2.0.csv','03_Trazabilidad','Clave Jira única','160 padres con enlace'])
cat.append(['LOC-12','Anexo de LOC-01','Proyección documental de Jira','docs/requerimientos/insumos/SIGMA_BacklogSIG_v2.0.csv','04_Fuentes','Sin columnas personales ni comentarios','160 padres y 4 subtareas de HT-12'])
# Las plantillas no cambian de versión al reemitir la instancia del documento.
for row in cat:
    row[:]=[v.replace('SIGMA_PlantillaRequerimientos_v2.0.md','SIGMA_PlantillaRequerimientos_v1.0.md').replace('SIGMA_EstandarDocumental_v2.0.md','SIGMA_EstandarDocumental_v1.0.md') for v in row]
csvout('SIGMA_CatalogoEntregablesLocal_v2.0.csv',cat[0],cat[1:])
sys.stdout.reconfigure(encoding='utf-8')
print(json.dumps({k:checks[k] for k in ['version','rf','rnf','sources','hu_inventariadas','hu_con_enlace','ht_inventariadas','ht_con_enlace']},ensure_ascii=False))

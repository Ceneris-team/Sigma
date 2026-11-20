"""Informe de avance HT-52 a partir de una ejecución local real, sin simular CI."""
from pathlib import Path
from datetime import datetime, timezone, timedelta
import json
import re
import subprocess
import sys
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, Image, KeepTogether
import pymupdf

ROOT = Path(__file__).resolve().parents[4]
RUN = sys.argv[1]
RUN_DIR = ROOT / 'e2e' / 'reporte' / RUN
OUT_DIR = ROOT / 'backend' / 'qa' / 'sigma' / '06_Informes'
TMP = ROOT / 'tmp' / 'pdfs' / 'ht52'
OUT_DIR.mkdir(parents=True, exist_ok=True)
TMP.mkdir(parents=True, exist_ok=True)
data = json.loads((RUN_DIR / 'SIGMA_ReporteE2E_v1.0.json').read_text(encoding='utf-8-sig'))
matriz = json.loads((RUN_DIR / 'matriz.json').read_text(encoding='utf-8-sig'))
original = json.loads((RUN_DIR / 'resultados.json').read_text(encoding='utf-8-sig'))
assert data['inicio'] == matriz['inicio'] == original['stats']['startTime'], 'Evidencias de distintas corridas'
assert data['entorno'] == 'staging-local-compose' and data['ejecucion'] is None, 'No presentar ejecución local como CI'
s = data['resumen']
corte = datetime.now(timezone(timedelta(hours=-5))).strftime('%d/%m/%Y %H:%M (Lima)')
fecha = '20/11/2026'
output = OUT_DIR / 'SIGMA_InformeAvance_HT-52_v1.0_2026-11-20.pdf'
ci_url = 'https://github.com/Ceneris-team/Sigma/actions/runs/44784088060'

fonts = Path('C:/Windows/Fonts')
for name, file in [('Segoe','segoeui.ttf'),('Segoe-Bold','segoeuib.ttf'),('Segoe-Italic','segoeuii.ttf')]:
    pdfmetrics.registerFont(TTFont(name, str(fonts/file)))
pdfmetrics.registerFontFamily('Segoe',normal='Segoe',bold='Segoe-Bold',italic='Segoe-Italic',boldItalic='Segoe-Bold')
NAVY = colors.HexColor('#1F3A5F')
GRAY = colors.HexColor('#5B6770')
LIGHT = colors.HexColor('#F4F6F8')
AMBER = colors.HexColor('#9A5B00')
GREEN = colors.HexColor('#1E7B4A')
RED = colors.HexColor('#8A2D2D')
W = A4[0]-90
styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name='TitleQA',fontName='Segoe-Bold',fontSize=17,leading=21,textColor=NAVY,spaceAfter=10))
styles.add(ParagraphStyle(name='HQA',fontName='Segoe-Bold',fontSize=11.5,leading=15,textColor=NAVY,spaceBefore=12,spaceAfter=7,keepWithNext=True))
styles.add(ParagraphStyle(name='BodyQA',fontName='Segoe',fontSize=9,leading=12.5,spaceAfter=6))
styles.add(ParagraphStyle(name='CellQA',fontName='Segoe',fontSize=8.2,leading=11,splitLongWords=False))
styles.add(ParagraphStyle(name='HeadQA',fontName='Segoe-Bold',fontSize=8.2,leading=11,textColor=colors.white))
styles.add(ParagraphStyle(name='NoteQA',fontName='Segoe',fontSize=7.8,leading=10.7,textColor=GRAY,spaceAfter=5))
styles.add(ParagraphStyle(name='Metric',fontName='Segoe-Bold',fontSize=18,leading=23,textColor=NAVY))

def p(text,style='BodyQA'):
    return Paragraph(text,styles[style])
def plain(text):
    return escape(str(text)).replace('\n','<br/>')
def table(headers,rows,widths):
    cells = [[p(plain(h),'HeadQA') for h in headers]]
    cells += [[p(str(v),'CellQA') for v in row] for row in rows]
    t = Table(cells,colWidths=widths,hAlign='LEFT',repeatRows=1)
    t.setStyle(TableStyle([
        ('BACKGROUND',(0,0),(-1,0),NAVY),('ROWBACKGROUNDS',(0,1),(-1,-1),[colors.white,LIGHT]),
        ('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),7),('RIGHTPADDING',(0,0),(-1,-1),7),
        ('TOPPADDING',(0,0),(-1,-1),7),('BOTTOMPADDING',(0,0),(-1,-1),7),
        ('LINEBELOW',(0,0),(-1,0),0.6,NAVY),('LINEBELOW',(0,1),(-1,-1),0.3,colors.HexColor('#D5DBE1'))]))
    return t
def status(text):
    color = GREEN if text == 'Listo' else AMBER if text == 'En curso' else GRAY
    return f'<font color="{color.hexval()}"><b>{text}</b></font>'
def header(canvas,doc):
    canvas.saveState()
    canvas.setFillColor(NAVY); canvas.rect(0,A4[1]-36,A4[0],36,fill=1,stroke=0)
    canvas.setFillColor(colors.white); canvas.setFont('Segoe-Bold',9)
    canvas.drawString(45,A4[1]-22,'PLATAFORMA SAN MARTIN · SIGMA')
    canvas.setFont('Segoe',8); canvas.drawRightString(A4[0]-45,A4[1]-22,'HT-52 · Informe de avance')
    canvas.setStrokeColor(colors.HexColor('#D5DBE1'));canvas.line(45,34,A4[0]-45,34)
    canvas.setFillColor(GRAY);canvas.setFont('Segoe',7.5)
    canvas.drawString(45,22,f'HT-52 · v1.0 · {fecha} · Aseguramiento de Calidad')
    canvas.drawRightString(A4[0]-45,22,f'Pág. {doc.page} de 4')
    canvas.restoreState()

story=[]
story += [p('HT-52 · Automatizar los flujos críticos con pruebas E2E','TitleQA'),
          p(f'<b>Padre:</b> SIG-97 · Código anterior: HT-SA69<br/><b>Corte:</b> {corte} · <b>Rama:</b> jorge<br/><b>Versión de la corrida:</b> {data["commit"][:12]} · <b>Entorno:</b> staging local en Docker','NoteQA')]
veredicto = Table([[p('<font color="#9A5B00"><b>VALIDACIÓN PARCIAL · CI PENDIENTE</b></font>'),
                     p('La alternativa local está implementada y ejecutada. La aceptación integral de HT-52 sigue pendiente; este documento registra avance y evidencia, sin cerrar las subtareas de CI y verificación.','CellQA')]],colWidths=[W*.43,W*.57])
veredicto.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),colors.HexColor('#FFF4DE')),('VALIGN',(0,0),(-1,-1),'TOP'),('BOX',(0,0),(-1,-1),.5,colors.HexColor('#E8CE9C')),('LEFTPADDING',(0,0),(-1,-1),9),('RIGHTPADDING',(0,0),(-1,-1),9),('TOPPADDING',(0,0),(-1,-1),9),('BOTTOMPADDING',(0,0),(-1,-1),9)]))
story += [veredicto,Spacer(1,10)]
metrics = Table([[p(f'{s["aprobados"]}/{s["total"]}','Metric'),p(str(matriz['pasos']),'Metric'),p(str(s['defectos']),'Metric'),p('Pendiente','Metric')],
                 [p('Aprobados reales','NoteQA'),p('Pasos de secuencia #61','NoteQA'),p('Falla prevista abierta','NoteQA'),p('Ejecución en CI','NoteQA')]],colWidths=[W/4]*4)
metrics.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),LIGHT),('LEFTPADDING',(0,0),(-1,-1),9),('TOPPADDING',(0,0),(-1,0),7),('BOTTOMPADDING',(0,-1),(-1,-1),5),('VALIGN',(0,0),(-1,-1),'TOP')]))
story += [metrics,p('1. Las cuatro subtareas y su estado propuesto','HQA')]
story += [table(['Subtarea','Estado','Fundamento'],[
 ['<b>SIG-454 · T01</b><br/>Automatizar con Playwright',status('Listo'),'30 escenarios automatizados en SM/CV. La observación de CV mantiene un defecto conocido; la implementación de pruebas no equivale a aprobar todo el producto.'],
 ['<b>SIG-455 · T02</b><br/>Enlazar flujos de secuencia',status('Listo'),f'{matriz["pasos"]} pasos #61 enlazados con escenarios. La matriz distingue cobertura, resultados y defectos previstos.'],
 ['<b>SIG-456 · T03</b><br/>CI, staging y reportes',status('En curso'),'Workflow preparado. GitHub no inició el job por facturación. Falta permiso de administrador para registrar el runner del PC. La ejecución local no acredita CI.'],
 ['<b>SIG-457 · T04</b><br/>Verificar y registrar evidencias',status('En curso'),'Comprobación local e informe registrados. Faltan CI, cierre integral de criterios y documentos comunes de QA.'],
 ],[W*.30,W*.14,W*.56])]
story += [p('Los estados son una propuesta para el tablero; no se modificó Jira. HT-52 no se declara terminada.','NoteQA')]
story += [p('2. Criterios de aceptación del padre','HQA'),table(['CA','Resultado al corte'],[
 ['<b>CA-01 · CI contra staging</b>','<b>Pendiente.</b> El job remoto no llegó a iniciarse. La ejecución documentada es local.'],
 ['<b>CA-02 · Flujos #61</b>',f'<b>Cobertura estructural disponible.</b> {matriz["huecos"]} huecos; revisar la falla prevista de observación de CV y los resultados de la página 2.'],
 ['<b>CA-03 · Reporte #131</b>','<b>Generado en local.</b> HTML, JSON, JUnit y matriz de la corrida; publicación desde una ejecución de CI pendiente.'],
 ],[W*.38,W*.62])]

story += [PageBreak(),p('3. Resultado de la ejecución local','HQA'),p(f'<b>Identificador:</b> {RUN}<br/><b>URL probada:</b> {plain(data["baseURL"])}<br/><b>Inicio:</b> {plain(data["inicio"])} (UTC) · <b>Configuración:</b> Windows, Docker Linux, Chromium, un worker, CI=true y E2E_SIN_SEMILLA=1. CI=true configura la suite; no convierte esta terminal en GitHub Actions.','NoteQA')]
story += [table(['Aprobados','Fallas inesperadas','Fallas previstas','Omitidos','Inestables'],[[str(s[k]) for k in ['aprobados','fallidos','defectos','omitidos','inestables']]],[W*.2]*5)]
story += [p(f'<b>Total:</b> {s["total"]} escenarios · <b>Errores globales:</b> {s["erroresGlobales"]}. Playwright muestra 30 passed porque incluye la falla marcada con test.fail. El reporte #131 distingue los {s["aprobados"]} aprobados reales y el defecto previsto; la matriz y el generador salen con código 1 para impedir su aceptación completa.','BodyQA')]
story += [p('Cobertura de los flujos críticos','HQA'),table(['Flujo','Qué se comprueba','Archivos de la suite'],[
 ['F1 · Sesión','Login, cookies, acceso sin sesión, clave errónea, refresh y logout.','f1-login.spec.ts'],
 ['F2 · Online','Validaciones, borrador y envío a la siguiente etapa.','f2-ficha-online.spec.ts'],
 ['F3 · Offline','Persistencia local, subida al recuperar red y reintentos sin duplicados.','f3-ficha-offline.spec.ts'],
 ['F4 · Revisión','Aprobación, observación y denegación por rol.','f456-sm / f456-cv'],
 ['F5 · Firma','Firma de ficha y firma final; acciones permitidas por rol.','f456-sm / f456-cv'],
 ['F6 · Documentos','PDF y, en CV, Excel; descarga y rechazo sin sesión.','f456-sm / f456-cv'],
 ],[W*.20,W*.50,W*.30])]
story += [p('Observación abierta: OBS-HT52-01','HQA'),p('La pantalla de revisión de Cerro Verde no ofrece el control para observar una cadena con motivo. El escenario está marcado con <b>test.fail</b>: registra una falla prevista, no una aprobación. Resolver el comportamiento de la pantalla y retirar esa marca cuando el caso pase. Responsable de corrección: desarrollo; nueva comprobación: QA.','BodyQA')]
other_failures=[c for c in data['casos'] if c['estado'] in ('unexpected','flaky','skipped')]
if other_failures:
    story += [p('Otros resultados que requieren revisión','HQA'),table(['Escenario','Resultado'],[[plain(c['titulo']),plain(c['estado'])] for c in other_failures],[W*.82,W*.18])]
story += [p('4. Preparación y límites del entorno','HQA'),p('Se construyeron backend y frontend standalone, PostgreSQL 18 y Redis. La semilla quedó limitada al Compose de pruebas: roles de plataforma y aprobador, permisos de revisión, catálogos de CV, historial de firma e idempotencia. La comprobación previa valida acceso y permisos de las cinco cuentas. Se conserva diagnóstico antes de limpiar los contenedores.','BodyQA'),
          p('Los intentos anteriores con datos incompletos se trataron como fallos de preparación y se repitieron; sus logs no se suman como casos aprobados de esta corrida. Un intento de bootstrap falló sin causa determinada y el siguiente arrancó correctamente. No se presenta como defecto del producto ni como causa resuelta.','NoteQA'),
          p('No se acredita staging remoto, DNS/TLS, CI ni escenarios propios de MINSUR. MINSUR sigue el alcance declarado en pasos.json. No se realizaron carga, estrés ni una regresión general del backend; no forman parte de esta comprobación.','NoteQA')]

story += [PageBreak(),p('5. Evidencias y trazabilidad','HQA'),p('Fuentes de esta revisión: código y diagramas del repositorio, JSON original de Playwright, matriz y reporte #131 de la misma ejecución. Las capturas del usuario describen el avance previo y no sustituyen una corrida actual.','BodyQA')]
screenshot = RUN_DIR / 'captura-reporte.png'
if screenshot.exists():
    ancho, alto = ImageReader(str(screenshot)).getSize()
    captura = Image(str(screenshot), width=W, height=W * alto / ancho)
    story += [KeepTogether([p(f'Reporte local #131 · {s["aprobados"]} aprobados reales / {s["total"]} · extracto de cabecera','NoteQA'),captura,p('Captura del HTML consolidado. El detalle íntegro de escenarios se conserva en los archivos originales.','NoteQA')])]
else:
    story += [p('La evidencia principal es el HTML y los resultados originales; no se sustituye una ejecución por una captura fabricada.','NoteQA')]
story += [table(['Evidencia','Ubicación / referencia'],[
 ['Bloqueo de CI',f'<link href="{ci_url}" color="#235F94">GitHub Actions: ejecución 44784088060</link><br/>Commit fa38fdc9. Sin pasos ejecutados ni artefactos.'],
 ['Resultados locales',f'e2e/reporte/{RUN}/<br/>resultados.json · junit.xml · html/index.html'],
 ['Reporte #131','SIGMA_ReporteE2E_v1.0.html y .json, junto a los resultados de esta corrida.'],
 ['Secuencias y matriz','docs/arquitectura/SIGMA_DiagramasSecuencia_v1.0.md<br/>e2e/pasos.json · MATRIZ.md y matriz.json de la corrida.'],
 ['Conservación en el PC',f'%LOCALAPPDATA%/SIGMA/e2e-reportes/{RUN}/<br/>Logs, reportes y trazas; sin subida de artefactos por defecto.'],
 ],[W*.25,W*.75])]
story += [PageBreak(),p('6. Pendientes para el cierre general','HQA'),table(['Pendiente','Responsable'],[
 ['Habilitar un runner de CI con permiso del administrador, o acordar formalmente un cambio del criterio; la ejecución local no lo sustituye.','Administrador / PO'],
 ['Corregir OBS-HT52-01 y volver a ejecutar el escenario sin test.fail.','Desarrollo / QA'],
 ['Ejecutar la suite completa en CI contra staging, publicar sus reportes y conservar URL y SHA.','QA / desarrollo'],
 ['Completar el cierre de SIG-457 y la documentación común de QA; actualizar los estados de Jira con evidencia.','QA / responsable del tablero'],
 ],[W*.78,W*.22])]
story += [p('Planificación de referencia: 48 horas propuestas para el padre y 12 horas para SIG-456 según el texto entregado. No representan tiempo trabajado ni una fecha de compromiso. No se recalcularon Story Points ni se asignó un sprint.','NoteQA')]
story += [p('7. Lectura general y propuesta para el tablero','HQA'),p('HT-52 tiene la automatización y la trazabilidad implementadas, y una ejecución local reproducible con reportes. El criterio de CI sigue sin demostrarse y la observación de Cerro Verde mantiene una falla funcional prevista. Por ello, el padre no está listo para cierre.','BodyQA'),
          table(['Tema','Estado','Qué significa'],[
              ['Automatización y secuencias','Implementadas','SIG-454 y SIG-455 pueden mantenerse en Listo por su entregable de implementación.'],
              ['Ejecución local','Parcialmente favorable','29 aprobados reales; una falla prevista. No hubo fallas inesperadas, omisiones ni inestabilidad en esta corrida.'],
              ['CI / staging','Pendiente','SIG-456 no cumple aún su criterio específico. No hay una corrida remota ejecutada que respalde su cierre.'],
              ['Verificación integral','En curso','SIG-457 no se considera terminada por la sola entrega de este PDF de avance.'],
          ],[W*.25,W*.22,W*.53]),
          p('Comentario de avance para Jira','HQA'),
          p(f'<b>HT-52 / SIG-97 - Avance al {fecha}</b><br/>Se implementaron la ejecución local con staging Docker, la semilla reproducible y el reporte #131. La corrida {RUN}, commit {data["commit"][:8]}, ejecutó 30 escenarios: {s["aprobados"]} aprobados reales, {s["defectos"]} falla prevista y {s["fallidos"]} fallas inesperadas. La falla prevista corresponde a OBS-HT52-01 (observación de cadenas en CV).<br/><br/>CI sigue pendiente: GitHub bloqueó el job antes de iniciarlo por facturación; la cuenta conectada tampoco tiene permiso para registrar un runner. La alternativa local fue solicitada y no se presenta como cumplimiento del criterio de CI.<br/><br/>Estados propuestos: SIG-454 y SIG-455 Listo; SIG-456 y SIG-457 En curso. HT-52 permanece abierta. Evidencia: este PDF y los archivos originales de la ejecución local.','BodyQA'),
          p('Acción del responsable del tablero: revisar y actualizar los estados en Jira y adjuntar la evidencia. Los usuarios, fichas y volúmenes de prueba se eliminaron con la composición al terminar; las imágenes y los reportes locales se conservan para repetir y revisar la ejecución.','NoteQA')]

doc=SimpleDocTemplate(str(output),pagesize=A4,rightMargin=45,leftMargin=45,topMargin=53,bottomMargin=45,title='HT-52 - Informe de avance y subtareas',author='Aseguramiento de Calidad',subject='SIG-97, SIG-454, SIG-455, SIG-456 y SIG-457')
doc.build(story,onFirstPage=header,onLaterPages=header)
pdf=pymupdf.open(output)
assert len(pdf)==4, f'Esperadas 4 páginas; obtenidas {len(pdf)}'
text='\n'.join(page.get_text() for page in pdf)
for clave in ['SIG-454','SIG-455','SIG-456','SIG-457','OBS-HT52-01','CI PENDIENTE']:
    assert clave in text, f'Falta {clave}'
for i,page in enumerate(pdf):
    page.get_pixmap(matrix=pymupdf.Matrix(1.25,1.25)).save(TMP/f'HT52-pagina-{i+1}.png')
(TMP/'texto-verificado.txt').write_text(text,encoding='utf-8')
print(json.dumps({'pdf':str(output),'paginas':len(pdf),'bytes':output.stat().st_size,'resumen':s,'renders':str(TMP)},ensure_ascii=False))

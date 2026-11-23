from pathlib import Path
from reportlab import rl_config

rl_config.useA85 = 0
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Table, TableStyle, Image, PageBreak, Spacer

root=Path(__file__).resolve().parents[1]
ev=root/'03_Evidencias/HT-29/HT-29-T04_2026-11-23'
out=root/'06_Informes/Informe_QA_HT-29_2026-11-23.pdf'
navy=colors.HexColor('#1F3A5F')
green=colors.HexColor('#1E7B4A')
soft=colors.HexColor('#E3F3EA')
gray=colors.HexColor('#5B6770')
light=colors.HexColor('#F4F6F8')
line=colors.HexColor('#D5DBE1')
pdfmetrics.registerFont(TTFont('Segoe','C:/Windows/Fonts/segoeui.ttf'))
pdfmetrics.registerFont(TTFont('Segoe-B','C:/Windows/Fonts/segoeuib.ttf'))
pdfmetrics.registerFontFamily('Segoe',normal='Segoe',bold='Segoe-B')
def style(name, size, leading, color=navy, bold=False, **kw):
    return ParagraphStyle(name,fontName='Segoe-B' if bold else 'Segoe',fontSize=size,leading=leading,textColor=color,**kw)
title=style('Title',17,21,bold=True,spaceAfter=4)
section=style('Section',11.5,14,bold=True,spaceBefore=10,spaceAfter=5,keepWithNext=True)
text=style('Body',9,12,colors.HexColor('#1B2733'))
cell=style('Cell',8.2,11,colors.HexColor('#1B2733'))
white=style('White',8.2,11,colors.white,True)
note=style('Note',7.8,10,gray)
page=SimpleDocTemplate(str(out),pagesize=A4,leftMargin=45,rightMargin=45,topMargin=47,bottomMargin=40,title='HT-29 · Informe de QA',author='Aseguramiento de Calidad')
story=[]
def p(t,s=text): return Paragraph(t,s)
def h(t): story.append(p(t,section))
def tab(rows,widths,header=True,approved=()):
    t=Table([[p(x,white if i==0 and header else cell) for x in row] for i,row in enumerate(rows)],colWidths=widths,hAlign='LEFT')
    rules=[('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),7),('RIGHTPADDING',(0,0),(-1,-1),7),('TOPPADDING',(0,0),(-1,-1),5),('BOTTOMPADDING',(0,0),(-1,-1),5)]
    if header:
        rules += [('BACKGROUND',(0,0),(-1,0),navy),('ROWBACKGROUNDS',(0,1),(-1,-1),[light,colors.white]),('LINEBELOW',(0,-1),(-1,-1),0.4,line)]
    for col,r in approved: rules.append(('BACKGROUND',(col,r),(col,r),soft))
    t.setStyle(TableStyle(rules))
    story.append(t)
story.extend([p('HT-29 · Consolidar la numeración de migraciones',title),p('Plataforma San Martín · SIG-42 · 23/11/2026 · Windows local con PostgreSQL 18.4',note),p('Rama jorge · base 8bb21fdb y corrección local · Revisa Product Owner',note),Spacer(1,12)])
tab([['<b>APTO</b>','Los tres criterios están cumplidos. El esquema se conserva y la base existente reconoce los dos formatos de nombre anteriores.']], [98,407],False,[(0,0),(1,0)])
story.append(Spacer(1,8))
tab([['<b>4 / 4</b><br/>casos aprobados','<b>0 / 1</b><br/>defectos abiertos / cerrados','<b>35</b><br/>pruebas Jest con base','<b>3 / 3</b><br/>criterios aprobados','<b>0</b><br/>decisiones del PO']], [101]*5,False,[(i,0) for i in range(5)])
h('1. Subtareas y estado')
tab([['Subtarea','Alcance','Estado y fundamento'],['SIG-234','Inventario y numeración','Listo · CP-175'],['SIG-235','Migración desde cero','Listo · CP-176 y CP-178'],['SIG-236','Control de numeración en CI','Listo · CP-177'],['SIG-237','HT-29-T04 · Verificación integrada y evidencias','Listo · pruebas, evidencias, defecto cerrado e informe registrados.']], [90,214,201],approved=[(2,x) for x in range(1,5)])
h('2. Fallo detectado y resuelto')
story.append(p('<b>DEF-22 · Menor · Cerrado.</b> Síntoma: 14 números compartidos. Causa: el control aceptaba prefijos con letra. Corrección: números 0140–0153 con posición histórica y alias previos. La reprueba confirmó 150 prefijos únicos.'))
h('3. Cobertura por criterio')
tab([['Criterio','Requisito','Caso','Resultado','Obs.'],['CA-01','RQ-66 · Un prefijo numérico por archivo activo.','CP-175','Aprobado','DEF-22'],['CA-02','RQ-67 · Crear una BD vacía y conservar la compatibilidad.','CP-176 y CP-178','Aprobado','—'],['CA-03','RQ-68 · Rechazar un prefijo duplicado en el control de CI.','CP-177','Aprobado','—']], [55,229,91,78,52],approved=[(3,x) for x in range(1,4)])
h('4. Herramientas y tipo de prueba')
tab([['Herramienta','Uso','Tipo y fundamento','Resultado'],
 ['npm y PostgreSQL','Sí','Integración. Ejecución del flujo oficial y lectura del historial.','150 aplicadas de cero. Reintento: 0 reaplicadas. Base existente: 14 alias reconocidos.'],
 ['npm','Sí','Control negativo. Ejecuta el comando declarado en CI.','Códigos 0, 1 y 0. El duplicado fue identificado.'],
 ['Jest','Sí','Regresión enfocada. Ejecuta las mismas cuatro suites en dos configuraciones.','Con DATABASE_URL local: 35 aprobadas, 0 fallidas y 0 omitidas. Comparación sin URL: 25 aprobadas, 0 fallidas y 10 omitidas.'],
 ['Playwright','Sí','Capturas de terminal y del reporter de Jest.','4 de 4 capturas recortadas.'],
 ['Locust, k6 y ZAP','No','Los criterios no evalúan carga ni un flujo de seguridad web.','No aplica.']], [104,39,163,199])
story.append(PageBreak())
h('5. Evidencias por herramienta')
from PIL import Image as PILImage

def evidencia(titulo, archivo, id_evidencia, fuente, max_height=290):
    story.append(p(titulo, section))
    ruta = ev / archivo
    with PILImage.open(ruta) as imagen:
        ancho, alto = imagen.size
    width = min(480, max_height*ancho/alto)
    story.append(Image(str(ruta), width=width, height=width*alto/ancho, hAlign='LEFT'))
    story.append(p(f'{id_evidencia} · Salida original: {fuente}', note))
    story.append(Spacer(1, 3))

evidencia('npm · 3 escenarios aprobados · 0 fallidos', 'EV-CP-177_captura-ci.png', 'EV-CP-175 y EV-CP-177', 'ci.txt')
evidencia('PostgreSQL · 2 casos aprobados · 0 fallidos', 'EV-CP-176_captura-postgresql.png', 'EV-CP-176 y EV-CP-178', 'migracion.txt, migracion-reintento.txt y compatibilidad.txt')
story.append(p('Carpeta: 03_Evidencias/HT-29/HT-29-T04_2026-11-23/', note))

story.append(PageBreak())
h('5. Evidencias por herramienta (continuación)')
evidencia('Jest con DATABASE_URL · 35 aprobadas · 0 fallidas', 'EV-CP-178_captura-jest-con-postgresql.png', 'EV-RG-082', 'jest-nativo-con-postgresql.html', max_height=265)
evidencia('Comparación sin DATABASE_URL · 25 aprobadas · 0 fallidas', 'EV-CP-178_captura-jest-sin-bd.png', 'EV-RG-081', 'jest-nativo-sin-bd.html', max_height=265)

story.append(PageBreak())
h('6. Observaciones')
tab([['ID','Observación','Responsable'],['DEF-22','Cerrado. La ronda 2 comprobó 150 prefijos únicos.','Desarrolladores Core']], [74,306,125])
h('7. Conclusión y pendientes')
tab([['Tema','Estado','Resultado'],['Criterios de aceptación','Cumplen','4 de 4 casos aprobados. Cero defectos abiertos y cero entregas pendientes.']], [143,79,283],approved=[(1,1)])
story.append(Spacer(1,4))
tab([['No probado','Estado','Por qué y qué falta'],['GitHub Actions alojado y regresión general','Fuera del alcance','Se ejecutó localmente el comando del workflow. La regresión se enfocó en cuatro suites.']], [172,95,238])
story.append(Spacer(1,4))
tab([['Pendiente','Responsable','¿Bloquea?'],['Cambiar los estados de las subtareas en Jira y adjuntar el informe.','QA','No']], [325,94,86])
def decor(c,d):
    w,height=A4
    c.setFillColor(navy)
    c.rect(0,height-30,w,30,fill=1,stroke=0)
    c.setFillColor(colors.white)
    c.setFont('Segoe-B',9)
    c.drawString(45,height-20,'PLATAFORMA SAN MARTÍN · Informe de QA')
    c.setFont('Segoe',8)
    c.drawRightString(w-45,height-20,'HT-29 · Evidencia de SIG-237')
    c.setStrokeColor(line)
    c.line(45,33,w-45,33)
    c.setFillColor(gray)
    c.drawString(45,21,'Informe QA HT-29 · v1.3 · 23/11/2026 · Aseguramiento de Calidad')
    c.drawRightString(w-45,21,f'Pág. {d.page} de 4')
page.build(story,onFirstPage=decor,onLaterPages=decor)
print(out)

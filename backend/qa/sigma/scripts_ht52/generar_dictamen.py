"""Dictamen breve de lo que pasa y lo que falta en SIG-97 / HT-52."""
from pathlib import Path
import json
from datetime import datetime, timezone, timedelta
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Table, TableStyle, Spacer, PageBreak
import pymupdf

root=Path(__file__).resolve().parents[4]
run='ht52-local-20261120-131420-10160'
evidence=root/'e2e/reporte'/run
data=json.loads((evidence/'SIGMA_ReporteE2E_v1.0.json').read_text(encoding='utf-8-sig'))
matrix=json.loads((evidence/'matriz.json').read_text(encoding='utf-8-sig'))
assert data['inicio']==matrix['inicio'] and data['resumen']['aprobados']==29
out=root/'backend/qa/sigma/06_Informes/SIGMA_DictamenSubtareas_HT-52_v1.0_2026-11-20.pdf'
preview=root/'tmp/pdfs/ht52-dictamen'
preview.mkdir(parents=True,exist_ok=True)
for name,file in [('Segoe','segoeui.ttf'),('Segoe-Bold','segoeuib.ttf')]:
    pdfmetrics.registerFont(TTFont(name,str(Path('C:/Windows/Fonts')/file)))
pdfmetrics.registerFontFamily('Segoe',normal='Segoe',bold='Segoe-Bold',italic='Segoe',boldItalic='Segoe-Bold')
navy=colors.HexColor('#1F3A5F'); gray=colors.HexColor('#5B6770'); light=colors.HexColor('#F4F6F8')
width=A4[0]-90
st={
 'title':ParagraphStyle('title',fontName='Segoe-Bold',fontSize=17,leading=21,textColor=navy,spaceAfter=9),
 'h':ParagraphStyle('h',fontName='Segoe-Bold',fontSize=11.5,leading=15,textColor=navy,spaceBefore=12,spaceAfter=7,keepWithNext=True),
 'body':ParagraphStyle('body',fontName='Segoe',fontSize=9,leading=12.5,spaceAfter=6),
 'cell':ParagraphStyle('cell',fontName='Segoe',fontSize=8.3,leading=11.2,splitLongWords=False),
 'th':ParagraphStyle('th',fontName='Segoe-Bold',fontSize=8.3,leading=11,textColor=colors.white),
 'note':ParagraphStyle('note',fontName='Segoe',fontSize=7.8,leading=10.5,textColor=gray,spaceAfter=5),
}
def p(text,style='body'): return Paragraph(text,st[style])
def tab(head,rows,widths):
    t=Table([[p(h,'th') for h in head]]+[[p(c,'cell') for c in row] for row in rows],colWidths=widths,repeatRows=1,hAlign='LEFT')
    t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),navy),('ROWBACKGROUNDS',(0,1),(-1,-1),[colors.white,light]),('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),7),('RIGHTPADDING',(0,0),(-1,-1),7),('TOPPADDING',(0,0),(-1,-1),7),('BOTTOMPADDING',(0,0),(-1,-1),7),('LINEBELOW',(0,0),(-1,-1),.35,colors.HexColor('#D5DBE1'))]))
    return t
yes='<font color="#1E7B4A"><b>PASA</b></font><br/>Listo'
no='<font color="#9A5B00"><b>NO PASA</b></font><br/>En curso'
def frame(c,d):
    c.saveState();c.setFillColor(navy);c.rect(0,A4[1]-36,A4[0],36,fill=1,stroke=0)
    c.setFillColor(colors.white);c.setFont('Segoe-Bold',9);c.drawString(45,A4[1]-22,'PLATAFORMA SAN MARTIN · SIGMA')
    c.setFont('Segoe',8);c.drawRightString(A4[0]-45,A4[1]-22,'HT-52 · Dictamen de subtareas')
    c.setStrokeColor(colors.HexColor('#D5DBE1'));c.line(45,34,A4[0]-45,34)
    c.setFillColor(gray);c.setFont('Segoe',7.5);c.drawString(45,22,'SIG-97 / HT-52 · v1.0 · 20/11/2026 · Aseguramiento de Calidad')
    c.drawRightString(A4[0]-45,22,f'Pág. {d.page} de 2');c.restoreState()

corte=datetime.now(timezone(timedelta(hours=-5))).strftime('%d/%m/%Y %H:%M (Lima)')
story=[p('HT-52 · Qué falta y cuáles subtareas pasan','title'),
 p(f'<b>HU/HT:</b> SIG-97 - Automatizar los flujos críticos con pruebas E2E<br/><b>Ámbito revisado:</b> rama jorge · <b>Corte:</b> {corte}','note')]
box=Table([[p('<font color="#9A5B00"><b>EL PADRE NO PASA A CIERRE</b></font>'),p('Pasan los entregables de automatización y trazabilidad. No se pueden cerrar CI ni la verificación integral: falta una ejecución válida en CI y persiste la observación de Cerro Verde.','cell')]],colWidths=[width*.42,width*.58])
box.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),colors.HexColor('#FFF4DE')),('VALIGN',(0,0),(-1,-1),'TOP'),('TOPPADDING',(0,0),(-1,-1),9),('BOTTOMPADDING',(0,0),(-1,-1),9),('LEFTPADDING',(0,0),(-1,-1),9),('RIGHTPADDING',(0,0),(-1,-1),9)]))
story += [box,Spacer(1,8),p('<b>Resultado local real:</b> 29 de 30 escenarios aprobados; una falla prevista, cero fallas inesperadas y cero omitidos. Hay 31 pasos de secuencia enlazados, sin huecos en la matriz.','body'),
 p('1. Dictamen por subtarea','h'),
 tab(['Subtarea','¿Pasa? / estado','Qué está hecho y qué falta'],[
  ['<b>SIG-454 · HT-52-T01</b><br/>Automatizar login, ficha online/offline, revisión, firma y PDF',yes,'<b>Hecho:</b> 30 escenarios Playwright implementados para SM y CV.<br/><b>Observación:</b> el caso de observar una cadena de CV detecta el defecto conocido OBS-HT52-01. La automatización está entregada; la funcionalidad completa no está aprobada.'],
  ['<b>SIG-455 · HT-52-T02</b><br/>Enlazar escenarios con flujos de secuencia',yes,'<b>Hecho:</b> documento de secuencias #61 y matriz de 31 pasos para SM/CV, sin pasos aplicables sin escenario.<br/><b>Pendiente asociado:</b> volver a validar el paso de observación de CV cuando se corrija. No falta crear la matriz.'],
  ['<b>SIG-456 · HT-52-T03</b><br/>Ejecutar en CI contra staging y publicar reportes',no,'<b>Hecho:</b> workflow, staging Docker, semilla reproducible y reportes locales.<br/><b>Falta:</b> ejecutar realmente en CI contra staging y publicar el resultado de esa misma corrida. GitHub no inició el job por facturación; la cuenta conectada no puede registrar un runner del PC.'],
  ['<b>SIG-457 · HT-52-T04</b><br/>Verificar criterios y registrar evidencias',no,'<b>Hecho:</b> comprobación local y registro del avance.<br/><b>Falta:</b> completar el cierre de verificación, incorporar evidencia de CI y revisar/actualizar los documentos comunes de QA. Este PDF de brechas no equivale a una validación final.'],
 ],[width*.29,width*.16,width*.55]),
 p('PASA se refiere al entregable propio de la subtarea. NO PASA significa que aún no puede cerrarse; no implica que todo lo implementado sea defectuoso. Estados propuestos: no se modificó Jira.','note'),
 p('2. Criterios del padre','h'),
 tab(['Criterio','Dictamen'],[
  ['<b>CA-01 · Corre en CI contra staging</b>','<b>Pendiente.</b> La corrida comprobada fue local y no sustituye CI.'],
  ['<b>CA-02 · Cubre los flujos #61</b>','<b>Trazabilidad disponible.</b> Cobertura estructural completa; validación funcional parcial por OBS-HT52-01.'],
  ['<b>CA-03 · Genera el reporte #131</b>','<b>Generado en local.</b> Existen HTML, JSON, JUnit y matriz. La publicación desde CI sigue dentro del pendiente de SIG-456.'],
 ],[width*.42,width*.58])]

story += [PageBreak(),p('3. Qué falta para terminar HT-52','h'),
 tab(['Acción concreta','Responsable','Evidencia de cierre'],[
  ['<b>1. Habilitar y ejecutar CI.</b> Registrar un runner propio con un administrador o acordar otra alternativa de CI. La opción local no cambia el criterio por sí sola.','Administrador / equipo','Enlace a una corrida que realmente ejecute la suite contra staging, con SHA y resumen de resultados.'],
  ['<b>2. Resolver OBS-HT52-01.</b> Añadir el comportamiento de observación con motivo en la revisión de cadenas de CV y retirar test.fail cuando el caso pase.','Desarrollo + QA','Escenario [CV] F4.3 aprobado sin falla prevista; matriz y reporte actualizados.'],
  ['<b>3. Publicar reportes de la corrida de CI.</b> Conservar resultados completos y su vínculo con la ejecución.','QA / desarrollo','Reporte #131, HTML de Playwright, JSON, JUnit, matriz y trazas cuando existan fallos.'],
  ['<b>4. Terminar la verificación de SIG-457.</b> Revisar/actualizar plan, casos, registro de evidencias, defectos y RTM; registrar el dictamen y los pendientes.','QA','Documentación común revisada para HT-52, evidencias enlazadas y comentario final de QA.'],
 ],[width*.49,width*.17,width*.34]),
 p('SIG-457 no debe retenerse únicamente porque otra subtarea siga pendiente. Aquí se mantiene En curso porque el cierre documental y la verificación integral no están acreditados. Tampoco se afirma que falten archivos: falta comprobar y completar su actualización para HT-52.','note'),
 p('4. Evidencia que sustenta este dictamen','h'),
 tab(['Fuente','Qué demuestra'],[
  ['<b>Ejecución local</b><br/>20/11/2026 · commit c3494d71',f'{run}<br/>30 escenarios: 29 aprobados reales y una falla prevista. Playwright muestra "30 passed" porque incluye test.fail; no son 30 aprobaciones funcionales.'],
  ['<b>Reportes locales</b>',f'e2e/reporte/{run}/<br/>SIGMA_ReporteE2E_v1.0.html y .json; resultados.json; junit.xml; MATRIZ.md; matriz.json.'],
  ['<b>CI bloqueado</b>','<link href="https://github.com/Ceneris-team/Sigma/actions/runs/44784088060" color="#235F94">GitHub Actions: ejecución 44784088060</link><br/>Sin pasos ejecutados ni artefactos. Motivo informado por GitHub: pagos recientes fallidos o límite de gasto que requiere revisión.'],
  ['<b>Flujos #61</b>','docs/arquitectura/SIGMA_DiagramasSecuencia_v1.0.md<br/>e2e/pasos.json y matriz generada. MINSUR no tiene escenarios propios dentro de este alcance.'],
 ],[width*.29,width*.71]),
 p('5. Qué actualizar de la descripción de Jira','h'),
 p('La descripción de la captura conserva una auditoría histórica. En la rama revisada <b>ya existen Playwright, los escenarios, los diagramas, la matriz y el generador del reporte #131</b>; no corresponde seguir describiéndolos como ausentes. Lo que permanece sin cumplir es la ejecución real en CI, la observación funcional de CV y el cierre integral de QA.','body'),
 p('<b>Estados propuestos:</b> SIG-454 y SIG-455: Listo. SIG-456 y SIG-457: En curso. <b>HT-52 / SIG-97: no cerrar.</b> No se validó main ni producción y no se cambió la planificación ni los Story Points.','body')]

SimpleDocTemplate(str(out),pagesize=A4,leftMargin=45,rightMargin=45,topMargin=53,bottomMargin=45,title='HT-52 - Dictamen de subtareas y pendientes',author='Aseguramiento de Calidad').build(story,onFirstPage=frame,onLaterPages=frame)
doc=pymupdf.open(out)
assert len(doc)==2, f'Esperadas 2 páginas; obtenidas {len(doc)}'
text='\n'.join(pg.get_text() for pg in doc)
for key in ['SIG-454','SIG-455','SIG-456','SIG-457','OBS-HT52-01','NO PASA','EL PADRE NO PASA A CIERRE']:
    assert key in text,key
for i,pg in enumerate(doc): pg.get_pixmap(matrix=pymupdf.Matrix(1.4,1.4)).save(preview/f'pagina-{i+1}.png')
print(json.dumps({'pdf':str(out),'paginas':len(doc),'bytes':out.stat().st_size},ensure_ascii=False))

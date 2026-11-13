"""Publica el catálogo HT-12 en Markdown, HTML y PDF desde contenido.json."""
from pathlib import Path
from xml.sax.saxutils import escape
import json, html, math, sys
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

ROOT=Path(__file__).resolve().parents[3]
OUT=ROOT/'docs/requerimientos'; WORK=OUT/'_trabajo'
d=json.loads((WORK/'contenido.json').read_text(encoding='utf-8'))
c=json.loads((WORK/'verificacion.json').read_text(encoding='utf-8'))
E=escape
version=d['version']
name=f'SIGMA_Requerimientos_v{version}'
navy='#17324D';teal='#087E8B';ink='#243447';muted='#52657A';pale='#EDF4F7';amber='#8B5B12'

intro='Esta versión consolida los requisitos funcionales y no funcionales de San Martín, Cerro Verde y la evolución SaaS de SIGMA, con un anexo del análisis de gases de Minsur. Sirve como base común de la matriz de trazabilidad y como insumo de revisión de Producto, Desarrollo y QA.'
status=f'Versión {version} de elaboración documental con el backlog SIG reconciliado. Pendiente de aceptación funcional y cotejo con el catálogo externo. No certifica la implementación ni sustituye una aprobación de SLA.'

md=[f'# Requerimientos funcionales y no funcionales de SIGMA\n',f'Versión {version} · 10 de noviembre de 2026 · SIG-41 / HT-12 · Rama Ccasani\n',intro+'\n',f'**Estado:** {status}\n',
 '## Control y alcance\n',f'Línea base técnica: `{d["baseline"]}`. Responsable por rol: Scrum Master. Autoría: preparación documental asistida a solicitud del usuario; sin firmas atribuidas.\n',
 'Se incluyen planificación SM, cadenas CV, plataforma compartida y análisis de gases Minsur. Las fuentes de implementación se registran como comportamiento observado; los documentos históricos conservan su fecha y alcance. El archivo Jira.csv contiene 843 actividades de SIG: 68 HU y 92 HT principales se identifican por clave. Seis HT tienen tipo Jira Historia y se clasifican por su etiqueta para evitar un conteo incorrecto. No se extrapola a proyectos no incluidos en el archivo.\n',
 '## Convención y uso\n','RF-xx identifica comportamiento funcional y RNF-xx una propiedad de calidad. Los identificadores son globales en este catálogo y no sustituyen MIN:RQ-xx. Las claves Jira se conservan cuando están documentadas. Una etiqueta HU sin clave mantiene su contexto y no se convierte en un ticket nuevo.\n',
 'Prioridades propuestas: Crítica cuando afecta aislamiento, privacidad o integridad; Alta para operación principal; Media para evolución que necesita definición. Todas requieren revisión del equipo. Estado observado no equivale a probado ni aceptado.\n',
 '## Resumen\n',f'{c["rf"]} RF y {c["rnf"]} RNF; {c["sources"]} fuentes y {c["referencias_legadas"]} equivalencias de requisitos históricos. Las {c["hu_inventariadas"]} HU y las {c["ht_inventariadas"]} HT de la exportación SIG tienen al menos un enlace. Las referencias legadas MIN se conservan aparte y no aumentan el denominador SIG.\n']

relations={r['id']:[s for s in d['stories'] if r['id'] in s['requirements']] for r in d['requirements']}
for typ,title in [('RF','Requisitos funcionales'),('RNF','Requisitos no funcionales')]:
    md.append(f'## {title}\n')
    for r in d['requirements']:
        if r['type']!=typ:continue
        refs='; '.join(s['key']+' / '+s['label'] for s in relations[r['id']]) or 'Sin HU identificada en las fuentes disponibles'
        md.extend([f'### {r["id"]} {r["title"]}\n',f'**Ámbito:** {r["domain"]} · **Prioridad propuesta:** {r["priority"]} · **Estado:** {r["status"]}\n',
          r['statement']+'\n',f'**Aceptación verificable:** {r["acceptance"]}\n',f'**Verificación:** {r["verification"]}. **Fuentes:** {", ".join(r["sources"])}.\n',f'**Relaciones:** {refs}.\n'])
md+=['## Trazabilidad y referencias históricas\n','El libro adjunto contiene una fila por relación HU/HT a requisito. La hoja Legado conserva los 34 requisitos MIN:RQ, su localizador y los casos históricos. Estos casos son referencias de diseño de QA, no una nueva ejecución ni una declaración de vigencia de resultados.\n',
 'Los requisitos históricos de SM y CV sin una historia explícita permanecen con fuente y sin inventar tickets. Las 160 actividades principales del export SIG están reconciliadas por clave. La trazabilidad no acredita que sus criterios estén implementados, probados o aceptados. F39 conserva sus criterios originales, estado y prioridad al exportar.\n',
 '## Estado de los criterios de aceptación\n','| Criterio | Estado | Evidencia y límite |\n|---|---|---|']
md.extend('| '+' | '.join(row)+' |' for row in c['acceptance'])
md+=['\n## Fuentes\n']
for s in d['sources']:
    md.append(f'- **{s["id"]} · {s["title"]}**. {s["kind"]}. `{s["path"]}`. {s["locator"]}.')
md+=['\n## Pendientes de validación\n']
for g in d['gaps']:md.append(f'- **{g[0]} · {g[1]}:** {g[2]} Acción: {g[4]} Rol propuesto: {g[3]}.')
md+=['\n## Mantenimiento y entrega\n',f'La plantilla y el catálogo local se aplican con la conformidad del usuario a la elaboración local. El prefijo SIGMA sustituye PRY para esta entrega; la relación con el número 34 queda pendiente de cotejo externo. La versión {version} se incluye en el ZIP local junto con el catálogo, la matriz, las fuentes, el índice y sus huellas SHA256. No se realizó publicación en SharePoint/OneDrive ni aceptación por terceros.\n',
 'Actualizar el catálogo conservando IDs; registrar motivo, fuente y versión; reconciliar enlaces con la exportación completa del backlog; solicitar validación de Producto y QA; incorporar la nueva versión al paquete sin modificar evidencias históricas. Versiones menores reflejan ajustes compatibles; cambios de alcance o significado requieren revisar versión mayor y conservar la correspondencia de IDs.\n',
 '## Historial de versiones\n','| Versión | Fecha | Cambio | Aceptación |\n|---|---|---|---|\n| 1.0 | 2026-11-10 | Consolidación inicial con fuentes y trazabilidad local | Conformidad del usuario a la elaboración local |\n| 2.0 | 2026-11-10 | Backlog SIG reconciliado y alcance SaaS ampliado; RPO corregido a 15 minutos | Aceptación funcional por responsables pendiente |\n']
md+=['## Divergencias y decisiones de consolidación\n']
for x in d.get('conflicts',[]):md.append(f'- **{x["id"]} · {x["subject"]} · {x["keys"]}:** {x["detail"]} {x["action"]}')
(OUT/(name+'.md')).write_text('\n'.join(md),encoding='utf-8')

# HTML autocontenido con búsqueda local y acceso directo a cada requisito.
cards=[]
for r in d['requirements']:
    refs='; '.join(s['key']+' / '+s['label'] for s in relations[r['id']]) or 'Sin HU identificada; ver pendientes P-01 y P-02'
    cards.append(f'''<article class="req" id="{r['id']}" data-type="{r['type']}"><div class="meta">{r['id']} · {html.escape(r['domain'])}</div><h3>{html.escape(r['title'])}</h3><p>{html.escape(r['statement'])}</p><p><b>Aceptación</b> {html.escape(r['acceptance'])}</p><div class="details">Prioridad propuesta: {r['priority']}<br>Estado: {html.escape(r['status'])}<br>Verificación: {html.escape(r['verification'])}<br>Fuentes: {', '.join(r['sources'])}<br>Relaciones: {html.escape(refs)}</div></article>''')
srcrows=''.join(f'<tr><td>{s["id"]}</td><td>{html.escape(s["title"])}</td><td>{html.escape(s["kind"])}</td><td>{html.escape(s["path"])}</td></tr>' for s in d['sources'])
gaprows=''.join(f'<tr><td>{g[0]}</td><td><b>{g[1]}</b><br>{g[2]}</td><td>{g[4]}<br><small>{g[3]}</small></td></tr>' for g in d['gaps'])
doc=f'''<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Requerimientos SIGMA v1.0</title><style>
:root{{--navy:{navy};--teal:{teal};--ink:{ink};--muted:{muted}}}*{{box-sizing:border-box}}body{{margin:0;background:#f4f7fa;color:var(--ink);font:16px/1.6 'Segoe UI',Arial,sans-serif}}main{{max-width:1120px;margin:auto;padding:48px 28px}}header{{background:var(--navy);color:white;padding:54px 48px;border-radius:14px}}header p{{max-width:820px;color:#d5e3ef}}h1{{font-size:38px;line-height:1.15;margin:10px 0 22px}}h2{{font-size:26px;margin:44px 0 16px;color:var(--navy)}}h3{{font-size:20px;margin:8px 0 12px}}.kicker{{font-size:13px;letter-spacing:2px;text-transform:uppercase}}.status{{background:#fff4de;padding:18px 22px;border-left:4px solid #bd8330;margin:24px 0}}.summary{{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin:24px 0}}.metric{{background:white;padding:24px;border-radius:10px}}.metric b{{font-size:32px;color:var(--teal);display:block}}.toolbar{{display:flex;gap:12px;flex-wrap:wrap;margin:24px 0}}input,select{{padding:12px;border:1px solid #c5d3df;border-radius:6px;font:inherit}}input{{flex:1;min-width:220px}}.req{{background:white;border:1px solid #dce5eb;border-radius:10px;padding:26px;margin:16px 0;break-inside:avoid}}.meta{{color:var(--teal);font-weight:650;font-size:13px}}.details{{font-size:13px;color:var(--muted);border-top:1px solid #e4ebf0;padding-top:14px;margin-top:18px}}table{{width:100%;border-collapse:collapse;background:white;font-size:13px}}th{{text-align:left;background:var(--navy);color:white}}td,th{{padding:12px;border-bottom:1px solid #dce5eb;vertical-align:top;overflow-wrap:anywhere}}.baseline{{font:12px Consolas,monospace;overflow-wrap:anywhere}}nav a{{color:var(--teal);margin-right:18px}}footer{{margin:38px 0;font-size:13px;color:var(--muted)}}@media(max-width:650px){{header{{padding:30px 24px}}h1{{font-size:29px}}.summary{{grid-template-columns:1fr}}main{{padding:18px}}}}@media print{{body{{background:white}}main{{max-width:none;padding:0}}header{{color:black;background:white;padding:0}}header p{{color:black}}.toolbar{{display:none}}.req{{box-shadow:none}}h2{{break-before:page}}.status{{border:1px solid #bbb}}}}
</style><main><header><div class="kicker">SIGMA · SIG-41 · HT-12</div><h1>Requerimientos funcionales<br>y no funcionales</h1><p>{intro}</p><div>Versión 1.0 · 10 de noviembre de 2026 · Ccasani</div></header><div class="status">{status}</div><div class="summary"><div class="metric"><b>40</b>Requisitos funcionales</div><div class="metric"><b>18</b>Requisitos no funcionales</div><div class="metric"><b>38</b>Fuentes inventariadas</div></div><nav><a href="#catalogo">Catálogo</a><a href="#fuentes">Fuentes</a><a href="#pendientes">Validaciones pendientes</a></nav><h2>Cómo usar esta versión</h2><p>Consulte un requisito por su ID, revise su fuente y criterio verificable y use la matriz adjunta para enlazarlo con las HU/HT. Las prioridades son propuestas para revisión. Un comportamiento observado en código no equivale a un requisito aceptado ni a una prueba ejecutada.</p><p>Se enlazan las {c['hu_inventariadas']} referencias HU del inventario disponible, incluidas las legadas con identidad pendiente. Las capturas son parciales: no se acredita cobertura de todo Jira. Los IDs RF/RNF no reemplazan los MIN:RQ históricos.</p><p class="baseline">Línea base: {d['baseline']}</p><h2 id="catalogo">Catálogo consolidado</h2><div class="toolbar"><input id="q" aria-label="Buscar requisito" placeholder="Buscar por ID, tema o fuente"><select id="t" aria-label="Tipo"><option value="">Todos los requisitos</option><option>RF</option><option>RNF</option></select></div>{''.join(cards)}<h2 id="fuentes">Inventario de fuentes</h2><table><thead><tr><th>ID</th><th>Fuente</th><th>Tipo</th><th>Ruta</th></tr></thead><tbody>{srcrows}</tbody></table><h2 id="pendientes">Validaciones pendientes</h2><table><thead><tr><th>ID</th><th>Pendiente</th><th>Acción y rol propuesto</th></tr></thead><tbody>{gaprows}</tbody></table><footer>Plantilla y estructura locales propuestas por autorización del usuario. El catálogo externo #34, la aceptación funcional, las prioridades y los SLA siguen pendientes de validación. La versión 1.0 integra el paquete local; no implica entrega externa.</footer></main><script>function filter(){{let q=document.querySelector('#q').value.toLocaleLowerCase('es'),t=document.querySelector('#t').value;document.querySelectorAll('.req').forEach(e=>e.hidden=!!((t&&e.dataset.type!==t)||!e.textContent.toLocaleLowerCase('es').includes(q)));}}document.querySelector('#q').addEventListener('input',filter);document.querySelector('#t').addEventListener('change',filter);</script></html>'''
doc=doc.replace('v1.0',f'v{version}').replace('Versión 1.0',f'Versión {version}').replace('versión 1.0',f'versión {version}')
doc=doc.replace('<b>40</b>Requisitos funcionales',f'<b>{c["rf"]}</b>Requisitos funcionales').replace('<b>18</b>Requisitos no funcionales',f'<b>{c["rnf"]}</b>Requisitos no funcionales').replace('<b>38</b>Fuentes inventariadas',f'<b>{c["sources"]}</b>Fuentes inventariadas')
doc=doc.replace(f'Se enlazan las {c["hu_inventariadas"]} referencias HU del inventario disponible, incluidas las legadas con identidad pendiente. Las capturas son parciales: no se acredita cobertura de todo Jira.',f'Se enlazan {c["hu_con_enlace"]}/{c["hu_inventariadas"]} HU y {c["ht_con_enlace"]}/{c["ht_inventariadas"]} HT principales de Jira.csv. La cobertura se limita al proyecto SIG exportado; los antecedentes MIN se conservan aparte.')
conflict_html='<h2>Divergencias de fuentes</h2>'+''.join(f'<article class="req"><b>{x["id"]} · {html.escape(x["subject"])}</b><p>{html.escape(x["keys"])} · {html.escape(x["detail"])}</p><p>{html.escape(x["action"])}</p></article>' for x in d.get('conflicts',[]))
doc=doc.replace('<h2 id="pendientes">',conflict_html+'<h2 id="pendientes">')
(OUT/(name+'.html')).write_text(doc,encoding='utf-8')
if '--html-only' in sys.argv:
    print('HTML y Markdown actualizados')
    raise SystemExit(0)

# PDF con tipografía embebida, márgenes generosos y bloques sin cortes.
fonts=Path('C:/Windows/Fonts')
for label,file in [('Body','calibri.ttf'),('BodyBold','calibrib.ttf')]:
    pdfmetrics.registerFont(TTFont(label,str(fonts/file)))
pdfmetrics.registerFontFamily('Body',normal='Body',bold='BodyBold',italic='Body',boldItalic='BodyBold')
styles=getSampleStyleSheet()
styles.add(ParagraphStyle(name='TitleCustom',fontName='BodyBold',fontSize=30,leading=34,textColor=colors.HexColor(navy),spaceAfter=20))
styles.add(ParagraphStyle(name='SectionCustom',fontName='BodyBold',fontSize=20,leading=25,textColor=colors.HexColor(navy),spaceAfter=15))
styles.add(ParagraphStyle(name='BodyCustom',fontName='Body',fontSize=11,leading=15,textColor=colors.HexColor(ink),spaceAfter=9))
styles.add(ParagraphStyle(name='SmallCustom',fontName='Body',fontSize=9,leading=12,textColor=colors.HexColor(muted),spaceAfter=7))
styles.add(ParagraphStyle(name='ReqTitle',fontName='BodyBold',fontSize=11.5,leading=15,textColor=colors.HexColor(navy),spaceAfter=7))
styles.add(ParagraphStyle(name='MetaCustom',fontName='BodyBold',fontSize=8,leading=11,textColor=colors.HexColor(teal),spaceAfter=6))
S=styles
def p(txt,sty='BodyCustom'):return Paragraph(txt,S[sty])
def table(headers,rows,widths):
    data=[[p(E(str(x)),'SmallCustom') for x in headers]]+[[p(E(str(x)),'SmallCustom') for x in row] for row in rows]
    t=Table(data,colWidths=widths,repeatRows=1,hAlign='LEFT')
    t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),colors.HexColor(pale)),('LINEBELOW',(0,0),(-1,0),.6,colors.HexColor(teal)),('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),8),('RIGHTPADDING',(0,0),(-1,-1),8),('TOPPADDING',(0,0),(-1,-1),7),('BOTTOMPADDING',(0,0),(-1,-1),6),('LINEBELOW',(0,1),(-1,-1),.3,colors.HexColor('#DCE5EB'))]))
    return t

flow=[Spacer(1,48),p('SIGMA   /   SIG-41   /   HT-12','MetaCustom'),Spacer(1,18),p('Requerimientos funcionales<br/>y no funcionales','TitleCustom'),p(intro),Spacer(1,22),table(['Documento','Identificación'],[['Versión y fecha',version+' · 10 de noviembre de 2026'],['Responsable por rol','Scrum Master'],['Ámbito','San Martín · Cerro Verde · SaaS · anexo de gases Minsur'],['Estado','Backlog SIG reconciliado; aceptación funcional pendiente'],['Rama y línea base','Ccasani · '+d['baseline'][:12]]],[145,346]),Spacer(1,22),p(status),Spacer(1,16),p(f'{c["rf"]} RF     {c["rnf"]} RNF     {c["sources"]} fuentes','SectionCustom'),p('Incluye trazabilidad de las 68 HU y 92 HT principales de Jira.csv y equivalencias de 34 requisitos históricos de Minsur.','SmallCustom'),PageBreak()]
flow += [p('Alcance y lectura del catálogo','SectionCustom'),p('El catálogo reúne comportamiento documentado y observado para establecer una base verificable. Las fuentes históricas de cliente y de QA se conservan con su procedencia; no se convierten automáticamente en acuerdos vigentes.'),
 p('Identificadores y prioridad','ReqTitle'),p('RF-xx y RNF-xx son únicos dentro de esta versión. La prioridad es propuesta: Crítica para aislamiento, privacidad e integridad; Alta para operación principal; Media para evolución pendiente de definición. Producto y el equipo deben validarla.'),
 p('Trazabilidad y límites','ReqTitle'),p(f'La exportación recibida contiene 843 actividades del proyecto SIG. Sus {c["hu_inventariadas"]} HU y {c["ht_inventariadas"]} HT principales tienen al menos un enlace. Seis HT tienen tipo Jira Historia: se clasifican por etiqueta y clave. Los antecedentes MIN no se cuentan como HU SIG. No se afirma cobertura de proyectos ajenos al archivo.'),
 p('Estados de evidencia','ReqTitle'),p('Observado en fuentes indica respaldo documental o de código. Meta propuesta identifica un umbral no aprobado. Un título de backlog requiere completar criterios. Ninguna de estas etiquetas significa prueba aprobada o aceptación funcional.'),
 table(['Tema','Tratamiento'],[['SM','Planificación, cronogramas, personal, equipos, metas y fichas.'],['CV','Cadenas, campo y oficina, SAP, revisión, firmas y formatos.'],['SaaS','Espacios, membresías, módulos, aislamiento, operación y retención.'],['Minsur','Series de gases, calidad de medición, jornadas, flota y asistente.']],[90,401]),Spacer(1,16),p('El índice de fuentes y la matriz permiten volver del requisito a su documento o archivo. Los enlaces de repositorio fijan el commit base; F01 conserva la transcripción de la entrada del usuario.','SmallCustom'),PageBreak()]

for typ,label in [('RF','Requisitos funcionales'),('RNF','Requisitos no funcionales')]:
    items=[r for r in d['requirements'] if r['type']==typ]
    for offset in range(0,len(items),4):
        group=items[offset:offset+4]
        flow.append(p(label,'SectionCustom'))
        flow.append(p(f'{group[0]["id"]} a {group[-1]["id"]} · Prioridades propuestas para revisión','SmallCustom'))
        for r in group:
            jira_refs=list(dict.fromkeys(s['key'] for s in relations[r['id']] if s['key'].startswith('SIG-')))
            jira_text=', '.join(jira_refs[:3])+(' y otras en la matriz' if len(jira_refs)>3 else '') if jira_refs else 'Sin HU/HT SIG explícita; fuente operativa conservada'
            parts=[p(f'{r["id"]} · {E(r["domain"])} · {r["priority"]}','MetaCustom'),p(E(r['title']),'ReqTitle'),p(E(r['statement'])),p('<b>Aceptación</b> '+E(r['acceptance']),'SmallCustom'),p('<b>Fuente</b> '+', '.join(r['sources'])+' · <b>Jira</b> '+E(jira_text)+'<br/><b>Estado</b> '+E(r['status']),'SmallCustom'),Spacer(1,10)]
            flow.append(KeepTogether(parts))
        flow.append(PageBreak())

flow += [p('Trazabilidad y criterios de aceptación','SectionCustom'),p('La matriz Excel es el registro detallado de relaciones. Una referencia de RTM legada no se trata como clave Jira confirmada. Por ejemplo, el HT-12 histórico de exportación no es SIG-41 ni MIN-57.'),
 table(['Criterio','Estado','Evidencia y límite'],c['acceptance'],[45,100,346]),Spacer(1,18),p('Resultados de la consolidación','ReqTitle'),p(f'68/68 HU y 92/92 HT SIG con enlace; 34 requisitos MIN:RQ preservados mediante equivalencias. El libro incluye catálogo, relaciones, criterios originales del backlog, legado, fuentes, divergencias y pendientes.'),
 p('Cobertura documental e implementación','ReqTitle'),p('La matriz acredita enlace documental de las actividades del archivo. Los criterios originales se conservan en F39 y en la hoja Backlog SIG. SIG-832 no tiene descripción ni criterios y SIG-742 contiene una divergencia de título y CA. La cobertura no certifica cumplimiento funcional ni cambia estados en Jira.'),
 p('Normativa y calidad de medición','ReqTitle'),p('La RTM de Minsur contiene referencias históricas a SSOst0026. Su aplicabilidad y versión deben confirmarse para cada cliente. Este catálogo no crea límites de exposición ni recomendaciones de control de higiene ocupacional.'),PageBreak()]

for offset in range(0,len(d['sources']),13):
    flow.append(p('Fuentes y procedencia','SectionCustom'))
    flow.append(p('El inventario adjunto conserva ruta, localizador, SHA256 y enlace al commit. Los títulos siguientes identifican las fuentes citadas en cada requisito.','SmallCustom'))
    rows=[]
    for s in d['sources'][offset:offset+13]:
        title=E(s['title'])
        if s['url']:title=f'<link href="{E(s["url"])}" color="{teal}">{title}</link>'
        rows.append([p(s['id'],'SmallCustom'),p(title+'<br/>'+E(s['kind']),'SmallCustom')])
    t=Table([[p('ID','MetaCustom'),p('Fuente y naturaleza','MetaCustom')]]+rows,colWidths=[42,449],hAlign='LEFT')
    t.setStyle(TableStyle([('VALIGN',(0,0),(-1,-1),'TOP'),('BOTTOMPADDING',(0,0),(-1,-1),4),('LINEBELOW',(0,0),(-1,-1),.3,colors.HexColor('#DCE5EB'))]))
    flow.extend([t,PageBreak()])

flow += [p('Divergencias de fuentes','SectionCustom')]
for x in d.get('conflicts',[]):
    flow.append(p(x['id']+' · '+E(x['subject']),'ReqTitle'))
    flow.append(p(E(x['keys'])+' · '+E(x['detail'])+' '+E(x['action']),'SmallCustom'))
flow.append(PageBreak())
flow += [p('Validaciones y entrega','SectionCustom')]
for g in d['gaps']:
    flow.append(p(g[0]+' · '+E(g[1]),'ReqTitle'))
    flow.append(p(E(g[2])+' '+E(g[4]),'SmallCustom'))
flow.extend([Spacer(1,8),p('Versión y aceptación','ReqTitle'),p(f'La versión {version} está incluida en el paquete local. El usuario dio conformidad a la elaboración y estructura locales. Queda pendiente cotejar el entregable #34 del catálogo original y registrar la aceptación funcional por los responsables. No se atribuyen firmas ni aprobaciones de terceros.','SmallCustom')])

def footer(canvas,doc):
    canvas.saveState();w,h=A4
    canvas.setStrokeColor(colors.HexColor('#DCE5EB'));canvas.line(52,43,w-52,43)
    canvas.setFont('Body',8);canvas.setFillColor(colors.HexColor(muted));canvas.drawString(52,29,f'SIGMA · Requerimientos v{version} · Aceptación funcional pendiente');canvas.drawRightString(w-52,29,str(doc.page))
    if doc.page>1:
        canvas.setFont('BodyBold',8);canvas.setFillColor(colors.HexColor(teal));canvas.drawString(52,h-32,'SIGMA   /   HT-12   /   10 NOV 2026')
    canvas.restoreState()
pdf=OUT/(name+'.pdf')
SimpleDocTemplate(str(pdf),pagesize=A4,rightMargin=52,leftMargin=52,topMargin=54,bottomMargin=58,title='Requerimientos funcionales y no funcionales de SIGMA',author='SIGMA · Elaboración documental HT-12').build(flow,onFirstPage=footer,onLaterPages=footer)
print('Documentos creados:',pdf.name)

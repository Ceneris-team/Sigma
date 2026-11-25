from pathlib import Path
from xml.sax.saxutils import escape

import fitz
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle

ROOT = Path(__file__).resolve().parent
OUT = ROOT / 'Informe_correccion_HT-21_2026-11-20.pdf'
TMP = ROOT / '_local' / 'pdf_revision'
TMP.mkdir(parents=True, exist_ok=True)
FONT = Path('C:/Windows/Fonts')
pdfmetrics.registerFont(TTFont('Segoe', str(FONT / 'segoeui.ttf')))
pdfmetrics.registerFont(TTFont('Segoe-Bold', str(FONT / 'segoeuib.ttf')))
pdfmetrics.registerFontFamily('Segoe', normal='Segoe', bold='Segoe-Bold')
NAVY = colors.HexColor('#1F3A5F')
GREY = colors.HexColor('#5B6770')
styles = {
    'body': ParagraphStyle('body', fontName='Segoe', fontSize=9, leading=12, spaceAfter=5),
    'title': ParagraphStyle('title', fontName='Segoe-Bold', fontSize=17, leading=21, textColor=NAVY, spaceAfter=6),
    'head': ParagraphStyle('head', fontName='Segoe-Bold', fontSize=10.5, leading=14, textColor=NAVY, spaceBefore=7, spaceAfter=5, keepWithNext=True),
    'small': ParagraphStyle('small', fontName='Segoe', fontSize=7.8, leading=10.5, textColor=GREY, spaceAfter=5),
    'cell': ParagraphStyle('cell', fontName='Segoe', fontSize=8.2, leading=11, alignment=TA_LEFT),
    'th': ParagraphStyle('th', fontName='Segoe-Bold', fontSize=8.2, leading=11, textColor=colors.white),
}

def p(text, kind='body'):
    return Paragraph(text, styles[kind])

def table(rows, widths):
    data = [[p(value, 'th' if i == 0 else 'cell') for value in row] for i, row in enumerate(rows)]
    t = Table(data, colWidths=widths, repeatRows=1, hAlign='LEFT')
    t.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), NAVY),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('LEFTPADDING', (0, 0), (-1, -1), 7), ('RIGHTPADDING', (0, 0), (-1, -1), 7),
        ('TOPPADDING', (0, 0), (-1, -1), 5), ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.HexColor('#F4F6F8'), colors.white]),
        ('LINEBELOW', (0, 0), (-1, -1), .35, colors.HexColor('#D5DBE1')),
    ]))
    return t

def page(canvas, doc):
    canvas.saveState()
    w, h = doc.pagesize
    canvas.setFillColor(NAVY)
    canvas.rect(0, h - 1.05 * cm, w, 1.05 * cm, fill=1, stroke=0)
    canvas.setFillColor(colors.white)
    canvas.setFont('Segoe-Bold', 9)
    canvas.drawString(1.6 * cm, h - .69 * cm, 'SIGMA | VERIFICACIÓN DE DESARROLLO')
    canvas.setStrokeColor(colors.HexColor('#D5DBE1'))
    canvas.line(1.6 * cm, 1.3 * cm, w - 1.6 * cm, 1.3 * cm)
    canvas.setFont('Segoe', 7.5)
    canvas.setFillColor(GREY)
    canvas.drawString(1.6 * cm, .85 * cm, 'HT-21 / SIG-48 | DEF-HT21-01 | 20/11/2026')
    canvas.drawRightString(w - 1.6 * cm, .85 * cm, f'Página {doc.page}')
    canvas.restoreState()

story = [
    p('HT-21 · Corrección del aislamiento RLS', 'title'),
    p('DEF-HT21-01: fuga de datos por la vista de retención', 'body'),
    p('20/11/2026 · PostgreSQL 18.4 · bases locales desechables<br/>'
      'Rama de entrega: qa/correcciones · base de las pruebas: 81f75029 + cambios locales al probar.', 'small'),
    p('<b>Resultado: defecto corregido y validado localmente. Pendiente de retest de QA (SIG-845).</b>'),
    p('Corrección aplicada', 'head'),
    p('La migración <b>0135</b> fija <b>security_invoker=true</b> en '
      '<b>retencion_recursos_vivos</b>. La <b>0136</b> completa RLS y las políticas '
      'ausentes en tablas con tenant_id. Se ampliaron el verificador, las pruebas, '
      'el flujo de CI y el ADR-006. Se mantiene el rol de aplicación sin BYPASSRLS.'),
    p('Resultados comprobados', 'head'),
    table([
        ['Prueba', 'Resultado'],
        ['HT-21: rol, políticas y contexto', '<b>16 comprobaciones aprobadas.</b> 73 tablas y una vista; sin contexto, 0 filas de 30 415 filas de tablas.'],
        ['Vista: aislamiento por tenant', 'Sin contexto: <b>0</b>. Tenants: <b>2</b> y <b>645</b> recursos propios, <b>0 ajenos</b>. Tenant sin recursos: <b>0</b>. Plataforma: <b>647</b>.'],
        ['Control negativo', 'La configuración insegura vuelve a exponer 647 recursos y el verificador la detecta; también detecta vistas indirectas sin tenant_id. Prueba revertida.'],
        ['Flujo de CI simulado localmente', '<b>Aprobado</b> desde base vacía: HT-20, migraciones, HT-21, vista y verificador. 67 tablas tenant, 58 filas y un recurso.'],
        ['Regresión Jest seleccionada', '<b>60 aprobadas / 1 fallida</b> en 6 suites. Retención: espera 2 eliminados y obtiene 1; mismo fallo con configuración original de la vista (10/11 aprobadas).'],
        ['Comprobaciones estáticas', 'TypeScript, ESLint de los tres scripts y Prettier: <b>aprobados</b>.'],
    ], [5.0 * cm, 12.8 * cm]),
    p('Observaciones y límites', 'head'),
    p('<b>COR-HT21-OBS-01:</b> datos huérfanos confirmados en la base original: '
      '234 filas de gas_lectura_fuentes y 696 de regimenes_laborales; también '
      '234 referencias inválidas por cada relación de fuentes con lecturas e importaciones. '
      'La copia no pudo recrear seis claves foráneas: no acredita integridad completa.'),
    p('<b>COR-HT21-OBS-02:</b> el fallo de retención indicado arriba se reproduce '
      'con ambas configuraciones de la vista; no se ejecutó todo el commit base '
      'en otro checkout. La regresión no se declara aprobada completa.'),
    p('No se repitieron API, k6 ni toda la suite Jest. No se modificaron producción '
      'ni la base original. Las dos bases desechables se eliminaron. Se conservan '
      'las excepciones globales de HT-14 y la observación del owner/JWT/X-Programa.', 'small'),
    p('Paso necesario para el cierre', 'head'),
    p('Aplicar <b>0135</b> y <b>0136</b> en QA y repetir <b>test:ht21</b>, '
      '<b>qa-ht21-vistas.ts</b> y <b>db:verificar:organizaciones</b>. '
      'QA debe confirmar CA-3 y el cierre de DEF-HT21-01; registrar por separado '
      'el tratamiento de las observaciones antes de pasar la HT a Listo.'),
    p('Evidencia: backend/qa/correcciones/HT-21/ · README.md y archivos '
      '01-antes.txt a 09-estaticos.txt. Documento generado a partir de esas '
      'ejecuciones; no constituye una nueva ronda de QA.', 'small'),
]
doc = SimpleDocTemplate(str(OUT), pagesize=(21 * cm, 29.7 * cm),
                        leftMargin=1.6 * cm, rightMargin=1.6 * cm,
                        topMargin=1.55 * cm, bottomMargin=1.6 * cm,
                        title='HT-21 - Corrección de DEF-HT21-01', author='Proyecto SIGMA')
doc.build(story, onFirstPage=page, onLaterPages=page)
with fitz.open(OUT) as pdf:
    assert len(pdf) == 1, f'Se esperaba una página, generado: {len(pdf)}'
    text = '\n'.join(page.get_text() for page in pdf)
    for token in ['647', '60 aprobadas', 'COR-HT21-OBS-01', 'Pendiente de retest']:
        assert token in text, token
    pdf[0].get_pixmap(matrix=fitz.Matrix(1.7, 1.7)).save(TMP / 'pagina-1.png')
print(str(OUT))
print(str(TMP / 'pagina-1.png'))

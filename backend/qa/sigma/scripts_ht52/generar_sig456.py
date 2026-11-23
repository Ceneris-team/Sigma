"""Informe de SIG-456 (HT-52-T03) a partir de la corrida local real del 23/11/2026.

No presenta la corrida local como CI: el CA-01 queda pendiente.
Uso: py generar_sig456.py <ht52-local-...>
"""
from pathlib import Path
from collections import OrderedDict
import json
import sys
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle

ROOT = Path(__file__).resolve().parents[4]
RUN = sys.argv[1]
RUN_DIR = ROOT / 'e2e' / 'reporte' / RUN
OUT_DIR = ROOT / 'backend' / 'qa' / 'sigma' / '06_Informes'
OUT_DIR.mkdir(parents=True, exist_ok=True)
data = json.loads((RUN_DIR / 'SIGMA_ReporteE2E_v1.0.json').read_text(encoding='utf-8-sig'))
original = json.loads((RUN_DIR / 'resultados.json').read_text(encoding='utf-8-sig'))
assert data['inicio'] == original['stats']['startTime'], 'Evidencias de distintas corridas'
assert data['entorno'] == 'staging-local-compose' and data['ejecucion'] is None, 'No presentar ejecución local como CI'
s = data['resumen']
output = OUT_DIR / 'SIGMA_InformeSubtarea_SIG-456_v1.0_2026-11-23.pdf'
COMMIT_FIX = '1cba8516'
CI_URL = 'https://github.com/Ceneris-team/Sigma/actions/runs/44784088060'

fonts = Path('C:/Windows/Fonts')
for name, file in [('Segoe', 'segoeui.ttf'), ('Segoe-Bold', 'segoeuib.ttf'), ('Segoe-Italic', 'segoeuii.ttf')]:
    pdfmetrics.registerFont(TTFont(name, str(fonts / file)))
pdfmetrics.registerFontFamily('Segoe', normal='Segoe', bold='Segoe-Bold', italic='Segoe-Italic', boldItalic='Segoe-Bold')
NAVY = colors.HexColor('#1F3A5F')
GRAY = colors.HexColor('#5B6770')
LIGHT = colors.HexColor('#F4F6F8')
AMBER = colors.HexColor('#9A5B00')
GREEN = colors.HexColor('#1E7B4A')
RED = colors.HexColor('#8A2D2D')
W = A4[0] - 90
st = getSampleStyleSheet()
st.add(ParagraphStyle(name='T', fontName='Segoe-Bold', fontSize=17, leading=21, textColor=NAVY, spaceAfter=4))
st.add(ParagraphStyle(name='Sub', fontName='Segoe', fontSize=9.5, leading=13, textColor=GRAY, spaceAfter=10))
st.add(ParagraphStyle(name='H', fontName='Segoe-Bold', fontSize=11.5, leading=15, textColor=NAVY, spaceBefore=12, spaceAfter=6, keepWithNext=True))
st.add(ParagraphStyle(name='B', fontName='Segoe', fontSize=9, leading=12.5, spaceAfter=5))
st.add(ParagraphStyle(name='C', fontName='Segoe', fontSize=8.2, leading=11))
st.add(ParagraphStyle(name='CH', fontName='Segoe-Bold', fontSize=8.2, leading=11, textColor=colors.white))
st.add(ParagraphStyle(name='N', fontName='Segoe', fontSize=7.8, leading=10.7, textColor=GRAY, spaceAfter=4))


def p(t, s='B'):
    return Paragraph(t, st[s])


def esc(t):
    return escape(str(t))


def tabla(headers, rows, widths):
    cells = [[p(esc(h), 'CH') for h in headers]] + [[p(str(v), 'C') for v in r] for r in rows]
    t = Table(cells, colWidths=widths, hAlign='LEFT', repeatRows=1)
    t.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), NAVY), ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, LIGHT]),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'), ('LEFTPADDING', (0, 0), (-1, -1), 6), ('RIGHTPADDING', (0, 0), (-1, -1), 6),
        ('TOPPADDING', (0, 0), (-1, -1), 5), ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
        ('LINEBELOW', (0, 1), (-1, -1), 0.3, colors.HexColor('#D5DBE1'))]))
    return t


def color(texto, c):
    return f'<font color="{c.hexval()}"><b>{texto}</b></font>'


def cabecera(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(NAVY)
    canvas.rect(0, A4[1] - 36, A4[0], 36, fill=1, stroke=0)
    canvas.setFillColor(colors.white)
    canvas.setFont('Segoe-Bold', 9)
    canvas.drawString(45, A4[1] - 22, 'PLATAFORMA SAN MARTIN · SIGMA')
    canvas.setFont('Segoe', 8)
    canvas.drawRightString(A4[0] - 45, A4[1] - 22, 'SIG-456 · HT-52-T03 · Informe de subtarea')
    canvas.setFillColor(GRAY)
    canvas.setFont('Segoe', 7.5)
    canvas.drawString(45, 25, 'Aseguramiento de Calidad · 23/11/2026')
    canvas.drawRightString(A4[0] - 45, 25, f'Página {doc.page}')
    canvas.restoreState()


# Resultados por flujo, desde el JSON original de Playwright.
flujos = OrderedDict([
    ('f1-login', 'F1 · Login, refresh y logout'),
    ('f2-ficha-online', 'F2 · Ficha / cadena en línea'),
    ('f3-ficha-offline', 'F3 · Sin conexión e idempotencia'),
    ('f456-sm-revision-firma-pdf', 'F4–F6 · Revisión, firma y PDF (SM)'),
    ('f456-cv-revision-firma-pdf', 'F4–F6 · Revisión, firma y PDF (CV)'),
])
conteo = {k: [0, 0, 0, 0] for k in flujos}  # total, aprobados, defecto previsto, inestables
for c in data['casos']:
    k = c['archivo'].split('.spec')[0]
    fila = conteo[k]
    fila[0] += 1
    if c['estado'] == 'flaky':
        fila[3] += 1
    elif c['defectoAbierto']:
        fila[2] += 1
    elif c['estado'] == 'expected':
        fila[1] += 1

minutos = original['stats']['duration'] / 60000
story = [
    p('SIG-456 · Ejecutar la suite en CI contra staging y publicar sus reportes', 'T'),
    p('HT-52 (SIG-97) · Automatizar los flujos críticos con pruebas E2E · Subtarea T03', 'Sub'),
    tabla(['Dato', 'Valor'], [
        ['Estado propuesto', color('En curso', AMBER) + ' · no pasa a Listo: falta una ejecución real de GitHub Actions (CA-01).'],
        ['Rama / commit', f'jorge · <b>{COMMIT_FIX}</b> (corrección de esta jornada, con push)'],
        ['Corrida de evidencia', f'{esc(RUN)} · {minutos:.1f} min de suite · staging efímero en Docker (local)'],
        ['Resultado', f'<b>{s["aprobados"]}/{s["total"]}</b> aprobados · {s["fallidos"]} fallidos · '
                      f'{s["defectos"]} defecto previsto (OBS-HT52-01) · {s["omitidos"]} omitidos · {s["inestables"]} inestables'],
        ['Veredicto del reporte #131', color(esc(data['veredicto']), RED) + ' · por CA-01 y OBS-HT52-01, no por fallos nuevos'],
    ], [110, W - 110]),

    p('1. Qué se entrega', 'H'),
    p('El workflow <b>.github/workflows/e2e.yml</b> levanta un staging efímero (frontend, backend, PostgreSQL y Redis) '
      'con la composición de HT-30, siembra datos de prueba, ejecuta Playwright en Chromium y publica el reporte #131 '
      '(HTML y JSON), JUnit, la matriz contra los diagramas #61 y las trazas. Al terminar elimina contenedores y volúmenes de '
      'la ejecución. Corre en un ejecutor del PC (etiquetas self-hosted, Windows, X64, sigma-e2e), sin consumir minutos ni '
      'almacenamiento de GitHub. El script <b>scripts/ci/ejecutar-e2e-local.ps1</b> reproduce los mismos pasos sin GitHub.'),

    p('2. Resultado por flujo (corrida local del 23/11/2026)', 'H'),
    tabla(['Flujo (#61)', 'Escenarios', 'Aprobados', 'Defecto previsto', 'Inestables'],
          [[esc(flujos[k]), v[0], v[1], v[2] or '–', v[3] or '–'] for k, v in conteo.items()]
          + [['<b>Total</b>', f'<b>{s["total"]}</b>', f'<b>{s["aprobados"]}</b>', f'<b>{s["defectos"]}</b>', f'<b>{s["inestables"]}</b>']],
          [W - 250, 60, 60, 75, 55]),
    p(f'Matriz de trazabilidad: {data["trazabilidad"]["pasos"]} pasos × SM y CV, {data["trazabilidad"]["huecos"]} pasos sin escenario.', 'N'),

    p('3. Defecto encontrado y corregido en esta subtarea', 'H'),
    p('<b>Síntoma.</b> En la primera corrida del día (ht52-local-20261123-160410-22368) el escenario '
      '«[CV] F3.1–F3.5 · sin red…» falló en el primer intento con <b>409</b> y pasó en el reintento (caso inestable).'),
    p('<b>Causa.</b> Al volver la red la app empieza a subir la ficha; si en ese momento se recarga o cambia de pantalla, '
      'el navegador corta la petición pero el servidor la termina. La página nueva resube con la misma Idempotency-Key y el '
      'interceptor responde 409 «la misma operación se está procesando». El cliente no reintentaba: la ficha quedaba con error '
      'hasta el siguiente disparo automático (hasta 2 minutos). No había pérdida ni duplicado de datos.'),
    p(f'<b>Corrección (commit {COMMIT_FIX}).</b> Nuevo <b>frontend/lib/offline/reintento-en-curso.ts</b>: ante un 409 espera '
      '1, 2 y 4 s y reintenta hasta recibir la respuesta guardada; otros errores se tratan igual que antes. Se aplica en la cola de '
      'CV (cv-offline.ts: ficha y fotos) y en la de SM (campo-offline.ts: postIdempotente). La E2E F3.1–F3.5 ahora espera la '
      'subida aceptada y solo admite 409 previos con la misma clave, para seguir probando que no hay duplicados.'),
    tabla(['Verificación', 'Resultado'], [
        ['Pruebas unitarias lib/offline (node --test)', color('8/8', GREEN) + ' · 3 nuevas del reintento'],
        ['Build de imágenes (incluye chequeo de tipos de Next.js)', color('OK', GREEN)],
        ['Hook de commit (ESLint + Prettier)', color('OK', GREEN)],
        ['Suite E2E completa tras la corrección', color(f'{s["aprobados"]}/{s["total"]}, 0 inestables', GREEN)],
    ], [W - 170, 170]),
    p('Limitación: en la corrida de verificación no se reprodujo la carrera, así que el camino del 409 se validó con las pruebas '
      'unitarias y la lectura del interceptor del backend, no en el navegador. La corrida se hizo sobre los mismos cambios antes '
      f'del commit; el reporte #131 muestra la base 8bb21fdb. El commit {COMMIT_FIX} añade solo el formato aplicado por el hook (ESLint --fix y Prettier).', 'N'),

    p('4. Criterios de aceptación de HT-52', 'H'),
    tabla(['CA', 'Requisito', 'Estado', 'Evidencia / motivo'], [
        ['CA-01', 'Corre en CI contra staging', color('Pendiente', AMBER),
         f'El job en GitHub-hosted fue bloqueado por facturación (<link href="{CI_URL}">run 44784088060</link>). '
         'El ejecutor del PC está preparado pero sin registrar: requiere un token que solo genera un administrador del repositorio.'],
        ['CA-02', 'Cubre los flujos de secuencia #61', color('Cumple en local', GREEN),
         'F1–F6 en SM y CV, 31 pasos, 0 huecos (MATRIZ.md).'],
        ['CA-03', 'Genera el reporte #131', color('Cumple en local', GREEN),
         'SIGMA_ReporteE2E_v1.0.html/.json, junit.xml, matriz.json y trazas en %LOCALAPPDATA%\\SIGMA\\e2e-reportes.'],
    ], [38, 105, 70, W - 213]),

    p('5. Pendientes y bloqueos', 'H'),
    tabla(['#', 'Pendiente', 'Responsable'], [
        ['1', 'Registrar el ejecutor del PC: Settings › Actions › Runners › New self-hosted runner (Windows x64) y '
              'ejecutar scripts/ci/configurar-runner-e2e.ps1 -Iniciar con el token. Alternativa: resolver la facturación de Actions.',
         'Administrador de Ceneris-team'],
        ['2', 'Lanzar «E2E HT-52 · staging y reporte 131» (workflow_dispatch) y registrar URL, SHA y resultado en SIG-457.', 'QA'],
        ['3', 'OBS-HT52-01: CV no tiene control para observar la cadena. Mientras siga abierto, el pipeline queda en rojo a propósito.', 'Desarrollo'],
        ['4', 'Llevar e2e/ y la corrección de jorge a develop (PR).', 'QA / Desarrollo'],
    ], [18, W - 138, 120]),
]

doc = SimpleDocTemplate(str(output), pagesize=A4, leftMargin=45, rightMargin=45, topMargin=55, bottomMargin=45,
                        title='SIG-456 · Informe de subtarea', author='Aseguramiento de Calidad · SIGMA')
doc.build(story, onFirstPage=cabecera, onLaterPages=cabecera)
print(output)

"""Informe de QA de HU-02 según 06_Informes/Plantilla_Informe_QA.pdf. Uso: py generar_informe_HU-02.py"""
from io import BytesIO
from pathlib import Path

from PIL import Image as PILImage
from reportlab import rl_config
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas as lienzo
from reportlab.platypus import BaseDocTemplate, Frame, Image, KeepTogether, PageBreak, PageTemplate, Paragraph, Spacer, Table, TableStyle

rl_config.useA85 = 0  # sin ASCII85: el visor de Jira falla con imágenes así codificadas
AQUI = Path(__file__).resolve().parent
EV = AQUI.parent / "03_Evidencias" / "HU-02"
SALIDA = AQUI / "Informe_QA_HU-02_2026-11-12.pdf"
FECHA = "12/11/2026"
VERSION = "v1.1"
PROYECTO = "PLATAFORMA SAN MARTIN"

F = Path("C:/Windows/Fonts")
pdfmetrics.registerFont(TTFont("Segoe", str(F / "segoeui.ttf")))
pdfmetrics.registerFont(TTFont("Segoe-B", str(F / "segoeuib.ttf")))
pdfmetrics.registerFont(TTFont("Segoe-I", str(F / "segoeuii.ttf")))
pdfmetrics.registerFont(TTFont("Segoe-BI", str(F / "segoeuiz.ttf")))
pdfmetrics.registerFontFamily("Segoe", normal="Segoe", bold="Segoe-B", italic="Segoe-I", boldItalic="Segoe-BI")

MARINO = colors.HexColor("#1F3A5F")
GRIS = colors.HexColor("#5B6770")
LINEA = colors.HexColor("#D5DBE1")
ALT = colors.HexColor("#F4F6F8")
TIPO = {
    "ok": ("#1E7B4A", "#E3F3EA"), "am": ("#9A5B00", "#FFF4DE"),
    "no": ("#8A2D2D", "#F8E7E7"), "az": ("#33536F", "#E6EEF5"), "gr": ("#4B5563", "#ECEEF1"),
}


def E(nombre, **k):
    base = dict(fontName="Segoe", fontSize=9, leading=11.6, textColor=colors.HexColor("#1B2733"))
    base.update(k)
    return ParagraphStyle(nombre, **base)


TXT = E("t")
TIT = E("tit", fontName="Segoe-B", fontSize=17, leading=21, textColor=MARINO, spaceAfter=3)
SEC = E("sec", fontName="Segoe-B", fontSize=11.5, leading=14, textColor=MARINO, spaceBefore=7, spaceAfter=3, keepWithNext=1)
CEL = E("cel", fontSize=8.2, leading=10)
CELB = E("celb", fontSize=8.2, leading=10, fontName="Segoe-B")
ENC = E("enc", fontSize=8.2, leading=10, fontName="Segoe-B", textColor=colors.white)
NOT = E("not", fontSize=7.8, leading=9.6, textColor=GRIS)


def etiqueta(texto, tipo):
    color = TIPO[tipo][0]
    return Paragraph(f'<font color="{color}"><b>{texto}</b></font>', E("et", fontSize=8.2, leading=10, alignment=TA_CENTER))


def tabla(filas, anchos, marcas=None, negrita=(0,), despues=4):
    """filas[0] es el encabezado. marcas: {(fila, col): (texto, tipo)}."""
    marcas = marcas or {}
    datos = [[Paragraph(str(c), ENC) for c in filas[0]]]
    for i, f in enumerate(filas[1:], 1):
        fila = []
        for j, c in enumerate(f):
            if (i, j) in marcas:
                fila.append(etiqueta(*marcas[(i, j)]))
            else:
                fila.append(Paragraph(str(c), CELB if j in negrita else CEL))
        datos.append(fila)
    t = Table(datos, colWidths=[a * cm for a in anchos], repeatRows=1)
    est = [("BACKGROUND", (0, 0), (-1, 0), MARINO), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
           ("TOPPADDING", (0, 0), (-1, -1), 2.2), ("BOTTOMPADDING", (0, 0), (-1, -1), 2.6),
           ("LEFTPADDING", (0, 0), (-1, -1), 4), ("RIGHTPADDING", (0, 0), (-1, -1), 4),
           ("LINEBELOW", (0, 1), (-1, -1), 0.3, LINEA)]
    for i in range(2, len(datos), 2):
        est.append(("BACKGROUND", (0, i), (-1, i), ALT))
    for (i, j), (_, tipo) in marcas.items():
        est.append(("BACKGROUND", (j, i), (j, i), colors.HexColor(TIPO[tipo][1])))
    t.setStyle(TableStyle(est))
    t.spaceAfter = despues
    return t


class Numerado(lienzo.Canvas):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self._paginas = []

    def showPage(self):
        self._paginas.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        total = len(self._paginas)
        for p in self._paginas:
            self.__dict__.update(p)
            self.setFont("Segoe", 7.8)
            self.setFillColor(GRIS)
            self.drawRightString(A4[0] - 1.6 * cm, 0.95 * cm, f"Pág. {self._pageNumber} de {total}")
            super().showPage()
        super().save()


def marco(c, doc):
    an, al = A4
    c.setFillColor(MARINO)
    c.rect(0, al - 1.05 * cm, an, 1.05 * cm, stroke=0, fill=1)
    c.setFillColor(colors.white)
    c.setFont("Segoe-B", 9)
    c.drawString(1.6 * cm, al - 0.68 * cm, f"{PROYECTO}  ·  Informe de QA")
    c.setFont("Segoe", 8.5)
    c.drawRightString(an - 1.6 * cm, al - 0.68 * cm, "HU-02  ·  Evidencia de SIG-193")
    c.setStrokeColor(LINEA)
    c.line(1.6 * cm, 1.3 * cm, an - 1.6 * cm, 1.3 * cm)
    c.setFillColor(GRIS)
    c.setFont("Segoe", 7.8)
    c.drawString(1.6 * cm, 0.95 * cm, f"Informe QA HU-02  ·  {VERSION}  ·  {FECHA}  ·  JS, Aseguramiento de Calidad (QA)")


def indicador(num, texto, tipo):
    return [Paragraph(f'<font color="{TIPO[tipo][0]}"><b>{num}</b></font>', E("n", fontSize=20, leading=23, alignment=TA_CENTER)),
            Paragraph(texto, E("nt", fontSize=7.8, leading=9.4, alignment=TA_CENTER, textColor=GRIS))]


def recorte(nombre, caja, ancho_cm):
    """La imagen original completa queda en la carpeta de evidencias."""
    img = PILImage.open(EV / nombre).crop(caja).convert("RGB")
    salida = BytesIO()
    img.save(salida, "JPEG", quality=88)  # JPEG: el visor de Jira no previsualiza bien PNG grandes en ASCII85
    salida.seek(0)
    return Image(salida, width=ancho_cm * cm, height=ancho_cm * cm * img.height / img.width)




A = []
A.append(Paragraph("HU-02 · Consultar alarmas por rango horario", TIT))
A.append(Paragraph("Proyecto Plataforma San Martin, SIGMA (tablero SIG, SIG-31) · Local, PostgreSQL sigma_db, transacciones que se deshacen · Fecha 12/11/2026", E("m", fontSize=8.4, leading=10.6, textColor=GRIS)))
A.append(Paragraph("Rama revisada: qa_jorge en 1b4cf661 (incluye el refactor HT-88). Primera validación: 23/10/2026 en jorge (84c1b850) · Revisa: Product Owner", E("m2", fontSize=8.4, leading=10.6, textColor=GRIS, spaceAfter=5)))
bloque = Table([[Paragraph('<font color="white"><b>APTO</b></font>', E("v", fontSize=15, leading=18, alignment=TA_CENTER)),
                 Paragraph("Los 8 criterios cumplen. Cada alarma del rango sale con gas, inicio y fin al segundo, duración, extremo, límite y nivel; "
                           "el rango y el bloque son editables y cada bloque cuenta sus alarmas. <b>0 defectos abiertos</b> (DEF-07 cerrado el 23/10). "
                           "Hoy se repitió sobre el commit actual, tras el refactor HT-88: 48 de 48 en verde.", E("r", fontSize=8.8, leading=11.2))]],
                colWidths=[4.6 * cm, 13.2 * cm])
bloque.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0])), ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(TIPO["ok"][1])),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
bloque.spaceAfter = 6
A.append(bloque)
ind = Table([[indicador("9 / 9", "casos funcionales<br/>aprobados", "ok"), indicador("0", "defectos abiertos<br/>1 cerrado (DEF-07)", "ok"),
              indicador("48", "pruebas Jest aprobadas<br/>(35 QA + 13 del dev; 1 todo)", "ok"), indicador("8 / 8", "requisitos aprobados<br/>(RTM)", "ok"),
              indicador("1", "observación de entorno<br/>(OBS-43, decide el PO)", "am")]], colWidths=[3.56 * cm] * 5)
ind.setStyle(TableStyle([("BOX", (i, 0), (i, 0), 0.5, LINEA) for i in range(5)] + [("BACKGROUND", (0, 0), (-1, -1), ALT), ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
ind.spaceAfter = 3
A.append(ind)

A.append(Paragraph("1. Subtareas y estado propuesto", SEC))
A.append(tabla([
    ["Subtarea", "Tarea", "Estado", "Fundamento"],
    ["SIG-190", "HU-02-T01 · Consultar episodios continuos y límites de alarma", "", "785b79e3. CA2, CA3 y CA7 cumplen (CP-015, CP-016, CP-021); DEF-07 corregido y reprobado."],
    ["SIG-191", "HU-02-T02 · Implementar los filtros de rango y sus contadores", "", "4a00cb98, bb6b5e10 y 0db7d6f6. CA4 y CA5 cumplen (CP-017 a CP-019)."],
    ["SIG-192", "HU-02-T03 · Mostrar las alarmas y sus niveles en la tabla", "", "34ff839e. CA1 y CA6 cumplen (CP-014, CP-020)."],
    ["SIG-193", "Validar criterios de aceptación, flujos y errores. Registrar evidencias y defectos", "", "QA terminó: pruebas ejecutadas, evidencias y defectos registrados, e informe adjunto en esta subtarea."],
], [1.5, 6.4, 1.6, 8.3], {(i, 2): ("Listo", "ok") for i in range(1, 5)}))

fallos = Table([[Paragraph(
    '<font color="#8A2D2D"><b>2. Fallos previos y cómo se resolvieron · 1 defecto del producto, cerrado</b></font><br/>'
    "<b>DEF-07, producto (Baja, SIG-190).</b> <i>Síntoma:</i> GET monitoreo/analisis-datos/alarmas con una fecha inexistente (2026-02-30) o las 24:00 respondía 500. "
    "<i>Causa:</i> alarmasRango() solo validaba la forma y PostgreSQL rechazaba la fecha. <i>Solución:</i> valida la fecha y responde 400 «El rango no es una fecha válida.»; reprobado el 23/10 (RG-016) y hoy.<br/>"
    "<b>Entorno (QA), 12/11.</b> <i>Síntoma:</i> la regresión de monitoreo en paralelo dio 88 fallos en 7 suites, ninguna de HU-02. "
    "<i>Causa:</i> timeouts de 5 s y 60 s con la base cargada por varios procesos (OBS-43). <i>Solución:</i> esas 7 suites en serie: 257 de 257.",
    E("f", fontSize=8.4, leading=10.8))]], colWidths=[17.8 * cm])
fallos.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(TIPO["no"][1])), ("LINEBEFORE", (0, 0), (0, -1), 3, colors.HexColor(TIPO["no"][0])), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
A.append(Spacer(1, 3))
A.append(fallos)

A.append(Paragraph("3. Cobertura por criterio de aceptación", SEC))
A.append(tabla([
    ["Criterio", "Requisito verificado", "Casos", "Resultado", "Obs."],
    ["CA-01", "RQ-10 · La tabla lista cada alarma: gas, inicio y fin al segundo, duración, extremo y límite", "CP-014", "", "Ninguna"],
    ["CA-02", "RQ-11 · Una alarma es cada tramo continuo fuera del límite", "CP-015", "", "Ninguna"],
    ["CA-03", "RQ-12 · O₂ bajo 19.5 tres veces entre 10:00 y 11:00 da tres filas", "CP-016", "", "Ninguna"],
    ["CA-04", "RQ-13 · Bloque de 15, 30, 60 min o personalizado; inicio y fin editables", "CP-017, CP-018", "", "DEF-07"],
    ["CA-05", "RQ-14 · Contador por bloque; sin alarmas dice «Sin alarmas»", "CP-019", "", "Ninguna"],
    ["CA-06", "RQ-15 · Distingue límite bajo, límite alto y evacuación", "CP-020", "", "Ninguna"],
    ["CA-07", "RQ-16 · Reutiliza EpisodioAlarma; idénticas al Registro de la jornada", "CP-021", "", "Ninguna"],
    ["CA-08", "RQ-17 · Validado por el stakeholder con el export real de Blackline", "CP-022", "", "OBS-11"],
], [1.5, 8.6, 2.5, 1.7, 3.5], {(i, 3): ("Aprobado", "ok") for i in range(1, 9)}))
A.append(Paragraph("CA-08: export real del detector 3571044063 (24/08/2026): 1 alarma de O₂, 06:39:14 a 06:39:28, extremo 19.5 %vol, confirmada por el validador el 23/10.", NOT))

A.append(Paragraph("4. Herramientas y tipo de prueba", SEC))
A.append(tabla([
    ["Herramienta", "¿Se usó?", "Tipo de prueba", "Por qué se usó o no", "Resultado"],
    ["Jest con PostgreSQL", "Sí", "API, reglas, negativas y límites", "Herramienta del repo; SQL real en transacción que se deshace. qa-hu02-alarmas-rango (35 y 1 todo) y analisis-datos.alarmas-rango (13).", ""],
    ["Jest, regresión en paralelo", "Sí", "Carpeta monitoreo (47 suites)", "Configuración por defecto: 933 de 1 022 y 1 todo; 88 timeouts: hu22 42, cp-jornada 32, hu19 3, archivo-original 3, ht92 3, cp-registro 3, hu03 2.", ""],
    ["Jest, regresión en serie", "Sí", "Las 7 suites que fallaron", "--runInBand: 257 de 257. Los 88 eran del entorno, no de HU-02 (OBS-43).", ""],
    ["Export real Blackline", "Sí", "Aceptación (CA-08)", "Cinco archivos reales importados en rollback; fila revisada por el validador el 23/10.", ""],
    ["Playwright", "No", "Pantalla", "Se acordó verificar por código; columnas, selector y «Sin alarmas» se leyeron en el fuente.", ""],
    ["k6, ZAP y axe", "No", "Carga, seguridad y accesibilidad", "Ni los criterios ni SIG-193 las piden; los permisos los cubre HT-03.", ""],
], [3.3, 1.1, 3.4, 7.0, 3.0], {(1, 4): ("48 aprobadas · 0 fallidas", "ok"), (2, 4): ("933 aprobadas · 88 fallidas", "am"), (3, 4): ("257 aprobadas · 0 fallidas", "ok"),
                               (4, 4): ("1 alarma, la esperada", "ok"), (5, 4): ("No aplica", "gr"), (6, 4): ("No aplica", "gr")}))

A.append(KeepTogether([
    Paragraph("5. Evidencias: captura del HTML que generó cada herramienta", SEC),
    Paragraph("<b>Jest · 48 aprobadas · 0 fallidas · extracto: primeras 4 de 36 filas de qa-hu02-alarmas-rango</b>", TXT), Spacer(1, 2),
    recorte("EV-CP-014_captura-informe-jest.png", (0, 0, 1800, 1700), 11.0),
    Paragraph("EV-CP-014-X. HTML completo: backend/qa/sigma/03_Evidencias/HU-02/EV-HU02_jest-hu02_2026-11-12.html", NOT), Spacer(1, 3)]))
A.append(Paragraph("Sin HTML: regresión (EV-HU02_regresion-monitoreo-paralelo y EV-HU02_regresion-7-suites-en-serie, .json, en 03_Evidencias/HU-02) y export real (03_Evidencias/SIG-193_HU-02_export_real_Blackline_2026-10-23.json).", NOT))

A.append(Paragraph("6. Observaciones (no cambian el estado)", SEC))
o = [["ID", "Observación", "Decide"],
     ["DEF-07", "Cerrado. Una fecha inexistente o las 24:00 en el rango de alarmas daba 500; ahora 400 con mensaje.", ""],
     ["OBS-11", "Cerrada. CA-08 sin export real; el validador confirmó la alarma del export de Blackline el 23/10.", ""],
     ["OBS-43", "(Ya registrada en HT-88) Pruebas con base que pasan el timeout si corren en paralelo; hoy 88 en 7 suites ajenas a HU-02. Decidir si se corrige ahora o después.", ""]]
A.append(tabla(o, [1.6, 14.7, 1.5], {(1, 2): ("Dev", "az"), (2, 2): ("QA", "az"), (3, 2): ("PO", "am")}))

A.append(PageBreak())
A.append(Paragraph("7. Conclusión y pendientes", SEC))
A.append(Paragraph("<b>Apto:</b> 9 de 9 casos aprobados, sin fallidos, bloqueados ni pendientes.", TXT))
barra = Table([[""]], colWidths=[17.8 * cm], rowHeights=[0.22 * cm])
barra.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0]))]))
A.extend([Spacer(1, 3), barra, Spacer(1, 4)])
A.append(tabla([
    ["Tema", "Estado", "Qué significa"],
    ["Alarmas por rango", "", "Cada tramo fuera del límite es una fila con sus seis datos y su nivel; coincide con el Registro de la jornada."],
    ["Rango y contador", "", "Bloques de 15, 30, 60 min o personalizados; contador por bloque y «Sin alarmas»; rangos inválidos dan 400."],
    ["Tras el refactor HT-88", "", "Las 48 pruebas de HU-02 siguen en verde en 1b4cf661."],
    ["Regresión", "", "En paralelo, 88 timeouts en 7 suites ajenas a HU-02 (OBS-43); en serie esas 7 dan 257 de 257."],
], [3.2, 1.8, 12.8], {(1, 1): ("Aprobado", "ok"), (2, 1): ("Aprobado", "ok"), (3, 1): ("Aprobado", "ok"), (4, 1): ("Parcial", "am")}))
A.append(tabla([
    ["No se probó", "Estado", "Por qué", "Qué falta"],
    ["Clic en el navegador", "", "Se acordó verificar por código.", "Recorrido en pantalla, si el PO lo pide."],
    ["Staging y producción", "", "Los criterios no los nombran.", "Humo RG-003 al desplegar."],
    ["Regresión en paralelo", "", "La base no aguanta los procesos en paralelo (OBS-43).", "Decisión del PO."],
], [4.0, 1.8, 6.4, 5.6], {(1, 1): ("Parcial", "am"), (2, 1): ("No aplica", "gr"), (3, 1): ("Parcial", "am")}, despues=2))
A.append(Paragraph("Parcial: cubierto solo en parte. Bloqueado: no se pudo ejecutar; no hay casos así. No aplica: fuera del alcance de esta HU.", NOT))
A.append(Paragraph("Pendientes", SEC))
A.append(tabla([
    ["#", "Pendiente", "Responsable", "¿Bloquea?"],
    ["1", "Decidir si los timeouts de la regresión en paralelo (OBS-43) se corrigen ahora o después.", "PO", "No"],
    ["2", "Si se corrigen: subir los timeouts de las suites con base o correr la regresión con --runInBand en CI.", "Dev", "No"],
    ["3", "Cambiar los estados de las subtareas en Jira según la sección 1.", "QA", "No"],
], [0.8, 13.2, 2.1, 1.7], negrita=()))

doc = BaseDocTemplate(str(SALIDA), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.5 * cm, bottomMargin=1.55 * cm,
                      title="Informe QA HU-02", author="Aseguramiento de Calidad (QA)")
doc.addPageTemplates([PageTemplate(id="p", frames=[Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, 0, 0, 0, 0)], onPage=marco)])
doc.build(A, canvasmaker=Numerado)

# Normaliza el PDF para el visor de Jira: descomprime todo, recomprime en Flate, limpia y subconjunta fuentes.
import pymupdf
tmp = SALIDA.with_suffix(".tmp.pdf")
SALIDA.replace(tmp)
d = pymupdf.open(tmp)
d.save(SALIDA, garbage=4, clean=True, deflate=True)
d.close()
tmp.unlink()
print(SALIDA)

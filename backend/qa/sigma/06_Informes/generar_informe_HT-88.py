"""Informe de QA de HT-88 según 06_Informes/Plantilla_Informe_QA.pdf. Uso: py generar_informe_HT-88.py"""
from io import BytesIO
from pathlib import Path

from PIL import Image as PILImage
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas as lienzo
from reportlab.platypus import BaseDocTemplate, Frame, Image, KeepTogether, PageTemplate, Paragraph, Spacer, Table, TableStyle

AQUI = Path(__file__).resolve().parent
EV = AQUI.parent / "03_Evidencias" / "HT-88"
SALIDA = AQUI / "Informe_QA_HT-88_2026-11-11.pdf"
FECHA = "11/11/2026"
VERSION = "v1.0"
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
    c.drawRightString(an - 1.6 * cm, al - 0.68 * cm, "HT-88  ·  Evidencia de SIG-818")
    c.setStrokeColor(LINEA)
    c.line(1.6 * cm, 1.3 * cm, an - 1.6 * cm, 1.3 * cm)
    c.setFillColor(GRIS)
    c.setFont("Segoe", 7.8)
    c.drawString(1.6 * cm, 0.95 * cm, f"Informe QA HT-88  ·  {VERSION}  ·  {FECHA}  ·  JS, Aseguramiento de Calidad (QA)")


def indicador(num, texto, tipo):
    return [Paragraph(f'<font color="{TIPO[tipo][0]}"><b>{num}</b></font>', E("n", fontSize=20, leading=23, alignment=TA_CENTER)),
            Paragraph(texto, E("nt", fontSize=7.8, leading=9.4, alignment=TA_CENTER, textColor=GRIS))]


def recorte(nombre, caja, ancho_cm):
    """La imagen original completa queda en la carpeta de evidencias."""
    img = PILImage.open(EV / nombre).crop(caja)
    salida = BytesIO()
    img.save(salida, "PNG")
    salida.seek(0)
    return Image(salida, width=ancho_cm * cm, height=ancho_cm * cm * img.height / img.width)


A = []
A.append(Paragraph("HT-88 · Refactor en parsers por origen y migraciones", TIT))
A.append(Paragraph("Proyecto Plataforma San Martin, SIGMA (tablero SIG; subtareas SIG-791 a SIG-794, QA SIG-818) · Local, PostgreSQL sigma_db, API y Next locales con login real · Fecha 11/11/2026", E("m", fontSize=8.4, leading=10.6, textColor=GRIS)))
A.append(Paragraph("Ramas revisadas: jorge en ddc0ddea (HT-88), unida a qa_jorge (d8e1f547); correcciones en qa/correcciones (0016673f y 2d06fb1a); aún no está en develop · Revisa: Product Owner", E("m2", fontSize=8.4, leading=10.6, textColor=GRIS, spaceAfter=5)))
bloque = Table([[Paragraph('<font color="white"><b>APTO CON<br/>OBSERVACIONES</b></font>', E("v", fontSize=13, leading=16, alignment=TA_CENTER)),
                 Paragraph("Los tres criterios cumplen: un fabricante nuevo solo necesita su parser, la importación y el cálculo leen exactamente igual que antes del refactor "
                           "y el lint del módulo está en 0. La ronda 1 halló <b>DEF-18</b> (Baja), corregido y cerrado en la ronda 2: <b>0 defectos abiertos</b>. "
                           "El PO decide cuatro observaciones (OBS-40, OBS-41, OBS-42 y OBS-44).", E("r", fontSize=8.8, leading=11.2))]],
                colWidths=[4.6 * cm, 13.2 * cm])
bloque.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0])), ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(TIPO["ok"][1])),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
bloque.spaceAfter = 6
A.append(bloque)
ind = Table([[indicador("13 / 13", "casos aprobados<br/>(ronda 2)", "ok"), indicador("0", "defectos abiertos<br/>1 cerrado (DEF-18)", "ok"),
              indicador("93", "pruebas aprobadas<br/>(76 Jest, 4 Playwright, 13 estáticas)", "ok"), indicador("4 / 4", "requisitos aprobados<br/>(RTM)", "ok"),
              indicador("5", "observaciones nuevas<br/>(4 para el PO)", "am")]], colWidths=[3.56 * cm] * 5)
ind.setStyle(TableStyle([("BOX", (i, 0), (i, 0), 0.5, LINEA) for i in range(5)] + [("BACKGROUND", (0, 0), (-1, -1), ALT), ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
ind.spaceAfter = 3
A.append(ind)

A.append(Paragraph("1. Subtareas y estado propuesto", SEC))
A.append(tabla([
    ["Subtarea", "Tarea", "Estado", "Fundamento"],
    ["SIG-791", "HT-88 · Revisar los parsers actuales y separar las reglas por origen", "", "Cada parser declara su marca, aportes y obligatorios; ningún otro archivo nombra un fabricante (CP-104, CP-106)."],
    ["SIG-792", "HT-88 · Refactorizar los parsers manteniendo un formato de salida común", "", "Interfaz común y registro (CP-105). DEF-18 corregido en la ronda 2 (0016673f, 2d06fb1a); reprueba RG-057 aprobada."],
    ["SIG-793", "HT-88 · Preparar y validar las migraciones necesarias", "", "0074–0086 en db:migrate, en orden e idempotentes (RG-054); umbrales atados a 0079/0113 (CP-109)."],
    ["SIG-794", "HT-88 · Ejecutar pruebas de regresión con archivos de cada origen", "", "Instantáneas de los 7 exports generadas con el código previo; idénticas (CP-107, CP-114)."],
    ["SIG-818", "HT-88 · Validar criterios de aceptación, flujos y errores. Registrar evidencias y defectos", "", "QA terminó: pruebas ejecutadas, evidencias y defectos registrados, e informe adjunto en esta subtarea."],
], [1.5, 6.4, 1.6, 8.3], {(i, 2): ("Listo", "ok") for i in range(1, 6)}))

fallos = Table([[Paragraph(
    '<font color="#8A2D2D"><b>2. Fallos previos y cómo se resolvieron · 1 defecto del producto, cerrado</b></font><br/>'
    "<b>DEF-18, producto (Baja, SIG-792).</b> <i>Síntoma:</i> tras el refactor, <i>tsc --noEmit -p tsconfig.json</i> del backend daba código 2: "
    "qa-ht92-justificaciones.spec.ts:443 llamaba a <i>parserBlackline.acepta('STEL.xlsx')</i> (TS2554). CI no lo veía: su typecheck excluye los specs. "
    "<i>Causa:</i> los parsers se exportaban con el tipo inferido (<i>acepta: () =&gt; true</i>). <i>Solución:</i> 0016673f (declararParser, buffer opcional). "
    "La reprueba vio que esa versión dejaba compilar un tipo de export sin parser; 2d06fb1a lo corrige. Resultado: 13 de 13 verificaciones.<br/>"
    "<b>Pruebas y entorno (QA).</b> <i>Síntoma:</i> el E2E no hallaba «Subir archivos» y el envío del STEL solo no llegaba al API. "
    "<i>Causa:</i> un espacio vacío muestra el asistente de primera importación, y la pantalla ya bloquea el lote incompleto. "
    "<i>Solución:</i> siembra con una lectura previa y el rechazo se prueba en pantalla y por HTTP. Además, timeouts de 5 s con la base cargada (OBS-43).",
    E("f", fontSize=8.4, leading=10.8))]], colWidths=[17.8 * cm])
fallos.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(TIPO["no"][1])), ("LINEBEFORE", (0, 0), (0, -1), 3, colors.HexColor(TIPO["no"][0])), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
A.append(Spacer(1, 3))
A.append(fallos)

A.append(Paragraph("3. Cobertura por criterio de aceptación", SEC))
A.append(tabla([
    ["Criterio", "Requisito verificado", "Casos", "Resultado", "Obs."],
    ["CA-1", "RQ-47 · Un fabricante nuevo solo requiere un parser con la interfaz común", "CP-104, CP-105, CP-106", "", "OBS-42"],
    ["CA-2", "RQ-48 · La importación y el cálculo no cambian; las pruebas pasan", "CP-107, CP-108, CP-111 a CP-114, CP-116", "", "OBS-43"],
    ["CA-3", "RQ-49 · El lint del módulo queda sin errores", "CP-115", "", "Ninguna"],
    ["Procedimiento", "RQ-50 · Sin duplicados: tipos BE/FE, umbrales, cruces, jornada, AM/PM", "CP-109, CP-110", "", "DEF-18, OBS-41"],
    ["Procedimiento", "RQ-46 · Migraciones 0074–0086 en el proceso oficial (de HT-92)", "CP-102 (RG-054)", "", "OBS-40"],
], [2.3, 6.6, 3.7, 1.7, 3.5], {(i, 3): ("Aprobado", "ok") for i in range(1, 6)}))

A.append(Paragraph("4. Herramientas y tipo de prueba", SEC))
A.append(tabla([
    ["Herramienta", "¿Se usó?", "Tipo de prueba", "Por qué se usó o no", "Resultado"],
    ["Jest", "Sí", "Reglas, contrato, regresión dorada, cruce SQL", "Herramienta del repo. Instantáneas del código previo (c3622519); cruce comparado en PostgreSQL con las expresiones anteriores.", ""],
    ["tsc, ESLint y mutación", "Sí", "Estática y validez de las pruebas", "CA-1 y CA-3 son de compilación y lint; 4 mutaciones prueban que las suites detectan un cambio de regla.", ""],
    ["Playwright 1.56.1", "Sí", "E2E de humo", "Login, pantalla, API y base reales: Blackline, Crowcon y lote incompleto.", ""],
    ["Jest, regresión con base", "Sí", "Backend completo", "DATABASE_URL local, en serie. Corrida 2: 1 401 de 1 402 y 1 todo. La corrida 1 dio 1 timeout por carga (OBS-43).", ""],
    ["Jest, regresión sin base", "Sí", "Backend completo", "DATABASE_URL vacía: 588 omitidas porque necesitan base, 1 todo.", ""],
    ["pytest y Locust", "No", "API y carga", "El proyecto es TypeScript.", ""],
    ["k6, ZAP y axe", "No", "Carga, seguridad y accesibilidad", "Ni los criterios ni SIG-818 las piden.", ""],
], [3.3, 1.1, 3.6, 6.9, 2.9], {(1, 4): ("76 aprobadas · 0 fallidas", "ok"), (2, 4): ("13 aprobadas · 0 fallidas", "ok"), (3, 4): ("4 aprobadas · 0 fallidas", "ok"),
                               (4, 4): ("1 401 aprobadas · 0 fallidas", "ok"), (5, 4): ("813 aprobadas · 0 fallidas", "ok"), (6, 4): ("No aplica", "gr"), (7, 4): ("No aplica", "gr")}))
A.append(Paragraph(
    "Regresión de la ronda 1 (d8e1f547): con base 1 401 de 1 402, sin base 813 y 588 omitidas, 0 fallidas en las dos; el tsc del backend fallaba (DEF-18). "
    "Ronda 2 (2d06fb1a): mismas cifras en las dos configuraciones; en una de las dos corridas con base, 1 prueba de qa-cp-ejecucion pasó de 5 s, "
    "sola tarda menos de 1 s y no se repitió (OBS-43). No es de HT-88.",
    E("n2", fontSize=9, leading=11.4)))

A.append(KeepTogether([
    Paragraph("5. Evidencias: captura del HTML que generó cada herramienta", SEC),
    Paragraph("<b>Jest · 76 aprobadas · 0 fallidas · extracto: resumen y casos del documento</b>", TXT), Spacer(1, 2),
    recorte("EV-CP-104_captura-informe-jest.png", (0, 0, 1800, 1300), 11.5),
    Paragraph("EV-CP-104 y EV-HT88-03. HTML completo: backend/qa/sigma/03_Evidencias/HT-88/reporte-qa.html", NOT), Spacer(1, 4)]))
A.append(KeepTogether([
    Paragraph("<b>tsc, ESLint y mutación · 13 aprobadas · 0 fallidas · tabla completa</b>", TXT), Spacer(1, 2),
    recorte("EV-CP-106_captura-verificaciones.png", (0, 0, 2200, 1988), 16.5),
    Paragraph("EV-CP-106, EV-CP-110, EV-CP-115, EV-CP-116 y EV-HT88-04. HTML completo: backend/qa/sigma/03_Evidencias/HT-88/verificaciones.html", NOT), Spacer(1, 4)]))
A.append(KeepTogether([
    Paragraph("<b>Playwright · 4 aprobadas · 0 fallidas · lista completa</b>", TXT), Spacer(1, 2),
    recorte("EV-CP-113_captura-informe-playwright.png", (0, 0, 2000, 1024), 13.5),
    Paragraph("EV-CP-113 y EV-HT88-05. HTML completo: backend/qa/sigma/03_Evidencias/HT-88/playwright/index.html", NOT), Spacer(1, 3)]))
A.append(Paragraph("La regresión no genera HTML: regresion-total-con-bd.json, regresion-total-con-bd-corrida1.json y regresion-total-sin-bd.json en la misma carpeta (EV-HT88-01, EV-HT88-09 y EV-HT88-02).", NOT))

A.append(Paragraph("6. Observaciones (no cambian el estado)", SEC))
o = [["ID", "Observación", "Decide"],
     ["DEF-18", "Cerrado. Tras el refactor el backend no compilaba con tsconfig.json; corregido en qa/correcciones (0016673f, 2d06fb1a).", ""],
     ["OBS-40", "El procedimiento dice «journal de Drizzle»; el proceso oficial es db:migrate, y así se validó. Confirmar.", ""],
     ["OBS-41", "Los umbrales siguen escritos en 0079 y 0113 (ya aplicadas); un contrato los ata al código (CP-109). Aceptarlo o no.", ""],
     ["OBS-42", "Para Hanwei el frontend también necesita su entrada (selector, formato.ts, detectar-export.ts). Proponer que entre en HU-04.", ""],
     ["OBS-43", "Pruebas con base que pasan de 5 s con la base cargada; solas tardan menos de 1 s. Entorno, no es de HT-88.", ""],
     ["OBS-44", "Desarrollo y QA de HT-88 los hizo la misma persona; si el PO quiere, otra persona revisa el diff ddc0ddea.", ""]]
A.append(tabla(o, [1.6, 14.7, 1.5], {(1, 2): ("Dev", "az"), (2, 2): ("PO", "am"), (3, 2): ("PO", "am"), (4, 2): ("PO", "am"),
                                     (5, 2): ("QA", "az"), (6, 2): ("PO", "am")}))

A.append(Paragraph("7. Conclusión y pendientes", SEC))
A.append(Paragraph("<b>Apto con observaciones:</b> 13 de 13 casos aprobados, sin fallidos, bloqueados ni pendientes.", TXT))
barra = Table([[""]], colWidths=[17.8 * cm], rowHeights=[0.22 * cm])
barra.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0]))]))
A.extend([Spacer(1, 3), barra, Spacer(1, 4)])
A.append(tabla([
    ["Tema", "Estado", "Qué significa"],
    ["Fabricante nuevo", "", "Basta un parser con la interfaz común y su entrada en PARSERS; si falta, el backend no compila y lo dice."],
    ["Comportamiento", "", "Lecturas, hashes, límites, cobertura, alarmas y mensajes idénticos al código previo, en API y pantalla."],
    ["Lint y duplicados", "", "Lint en 0; tipos, cruces, jornada y AM/PM en un solo sitio; umbrales atados por contrato."],
    ["Regresión", "", "Con base 1 401 de 1 402 (1 todo); sin base 813 y 588 omitidas; 0 fallidas en las dos (OBS-43 aparte)."],
], [3.2, 1.8, 12.8], {(1, 1): ("Aprobado", "ok"), (2, 1): ("Aprobado", "ok"), (3, 1): ("Aprobado", "ok"), (4, 1): ("Aprobado", "ok")}))
A.append(tabla([
    ["No se probó", "Estado", "Por qué", "Qué falta"],
    ["Staging y producción", "", "Los criterios no los nombran y HT-88 no está desplegado.", "Humo RG-056 al desplegar."],
    ["Parser real de Hanwei", "", "Es HU-04; aquí se probó con un fabricante de prueba.", "Probarlo en HU-04."],
    ["Pantalla de un fabricante nuevo", "", "El frontend no es parte del criterio (OBS-42).", "Definirlo en HU-04."],
], [4.0, 1.8, 6.4, 5.6], {(1, 1): ("No aplica", "gr"), (2, 1): ("No aplica", "gr"), (3, 1): ("No aplica", "gr")}, despues=2))
A.append(Paragraph("Parcial: cubierto solo en parte; no hay casos así. Bloqueado: no se pudo ejecutar; no hay casos así. No aplica: fuera del alcance de esta HT.", NOT))
A.append(Paragraph("Pendientes", SEC))
A.append(tabla([
    ["#", "Pendiente", "Responsable", "¿Bloquea?"],
    ["1", "Llevar las correcciones de qa/correcciones (0016673f y 2d06fb1a) a jorge antes del PR a develop.", "Dev", "No"],
    ["2", "Decidir OBS-40, OBS-41, OBS-42 y OBS-44.", "PO", "No"],
    ["3", "Cambiar los estados de las subtareas en Jira según la sección 1.", "QA", "No"],
], [0.8, 13.2, 2.1, 1.7], negrita=()))

doc = BaseDocTemplate(str(SALIDA), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.5 * cm, bottomMargin=1.55 * cm,
                      title="Informe QA HT-88", author="Aseguramiento de Calidad (QA)")
doc.addPageTemplates([PageTemplate(id="p", frames=[Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, 0, 0, 0, 0)], onPage=marco)])
doc.build(A, canvasmaker=Numerado)
print(SALIDA)

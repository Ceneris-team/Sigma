"""Informe de QA de HU-03 según 06_Informes/Plantilla_Informe_QA.pdf. Uso: py generar_informe_HU-03.py"""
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
EV = AQUI.parent / "03_Evidencias" / "HU-03"
REP = EV / "reprueba_2026-11-24"
SALIDA = AQUI / "Informe_QA_HU-03_2026-11-24_borrador.pdf"
FECHA = "24/11/2026"
VERSION = "v0.2 borrador"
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
    c.drawRightString(an - 1.6 * cm, al - 0.68 * cm, "HU-03  ·  Evidencia de SIG-819")
    c.setStrokeColor(LINEA)
    c.line(1.6 * cm, 1.3 * cm, an - 1.6 * cm, 1.3 * cm)
    c.setFillColor(GRIS)
    c.setFont("Segoe", 7.8)
    c.drawString(1.6 * cm, 0.95 * cm, f"Informe QA HU-03  ·  {VERSION}  ·  {FECHA}  ·  JS, Aseguramiento de Calidad (QA)  ·  BORRADOR")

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

def captura_rep(nombre, ancho_cm):
    ruta = REP / nombre
    w, h = PILImage.open(ruta).size
    return Image(str(ruta), width=ancho_cm * cm, height=ancho_cm * cm * h / w)

A = []
A.append(Paragraph("HU-03 · Identificar el detector al importar", TIT))
A.append(Paragraph("Proyecto Plataforma San Martin, SIGMA (tablero SIG) · Local, PostgreSQL sigma_db e identidad real por login · Ronda 1 06/11/2026 · Ronda 2 (reprueba de DEF-13) 24/11/2026", E("m", fontSize=8.4, leading=10.6, textColor=GRIS)))
A.append(Paragraph("Ramas revisadas: qa_jorge en 002b9cc1 (ronda 1) y 0f633a4f (ronda 2); HU-03 entró por bb498d0c y la corrección de DEF-13 por 98f036fe, en develop · Revisa: Product Owner", E("m2", fontSize=8.4, leading=10.6, textColor=GRIS, spaceAfter=5)))
bloque = Table([[Paragraph('<font color="white"><b>NO APTO</b></font>', E("v", fontSize=13, leading=16, alignment=TA_CENTER)),
                 Paragraph("CA-01, CA-02 y CA-03 cumplen: <b>DEF-13 se corrigió en 98f036fe y la reprueba del 24/11 pasa</b> (CP-077, CP-086). <b>Sigue DEF-15:</b> la pantalla ofrece un alta imposible con series de otro instrumento (CP-082). Cinco decisiones esperan al PO. Informe en borrador hasta cerrar SIG-785.", E("r", fontSize=8.8, leading=11.2))]],
                colWidths=[4.6 * cm, 13.2 * cm])
bloque.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["no"][0])), ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(TIPO["no"][1])),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
bloque.spaceAfter = 6
A.append(bloque)
ind = Table([[indicador("20 / 21", "casos funcionales<br/>aprobados (1 fallido)", "no"), indicador("1", "defecto abierto<br/>1 cerrado (DEF-13)", "no"),
              indicador("56", "pruebas aprobadas en la ronda 2 (39 Jest + 17 Playwright); 1 con fallo esperado", "am"), indicador("5 / 6", "requisitos aprobados<br/>(RTM)", "am"),
              indicador("7", "observaciones nuevas<br/>(6 para el PO)", "am")]], colWidths=[3.56 * cm] * 5)
ind.setStyle(TableStyle([("BOX", (i, 0), (i, 0), 0.5, LINEA) for i in range(5)] + [("BACKGROUND", (0, 0), (-1, -1), ALT), ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
ind.spaceAfter = 3
A.append(ind)

A.append(Paragraph("1. Subtareas y estado propuesto", SEC))
A.append(tabla([
    ["Subtarea", "Tarea", "Estado", "Fundamento"],
    ["SIG-783", "Revisar los datos del archivo que permiten identificar el detector", "", "Blackline se identifica por Device ID; Crowcon no aporta serie. Queda OBS-27 para el PO."],
    ["SIG-784", "Implementar la identificación y asociación de registros al detector", "", "DEF-13 corregido en 98f036fe; la reprueba del 24/11 pasa (sección 7)."],
    ["SIG-785", "Mostrar y permitir resolver los casos de detector no identificado", "", "DEF-15: ofrece un alta imposible con series de otro instrumento; no guarda datos."],
    ["SIG-786", "Probar identificaciones correctas, ambiguas y sin coincidencia", "", "Las pruebas de desarrollo pasan y QA confirma esos casos (CP-067, CP-070, CP-071)."],
    ["SIG-819", "Validar criterios de aceptación, flujos y errores. Registrar evidencias y defectos", "", "QA terminó: pruebas ejecutadas, evidencias y defectos registrados, e informe adjunto en esta subtarea."],
], [1.5, 6.4, 1.6, 8.3], {(1, 2): ("Listo", "ok"), (2, 2): ("Listo", "ok"), (3, 2): ("En curso", "am"), (4, 2): ("Listo", "ok"), (5, 2): ("Listo", "ok")}))

fallos = Table([[Paragraph(
    '<font color="#8A2D2D"><b>2. Fallos previos y cómo se resolvieron · 2 defectos del producto, 1 cerrado y 1 abierto</b></font><br/>'
    "<b>DEF-13, producto (Alta, viene de HU-22).</b> <i>Síntoma:</i> un detector registrado pide registrarse o no aparece en la lista. <i>Causa:</i> HU-22 guarda en gas_detectores y la importación consulta equipos. <i>Solución:</i> la importación une gas_detectores con equipos (98f036fe). Cerrado el 24/11.<br/>"
    "<b>DEF-15, producto (Media).</b> <i>Síntoma:</i> ofrece registrar una serie de otro instrumento y luego la rechaza. <i>Causa:</i> la pantalla busca el conflicto en un catálogo que excluye esos equipos. <i>Solución:</i> pendiente de desarrollo.<br/>"
    "<b>Pruebas y entorno (QA).</b> <i>Síntoma:</i> dos fallos en la primera corrida y 108 en la primera regresión; en la ronda 2, las pruebas de pantalla buscaban el modal. <i>Causa:</i> un selector, un mensaje esperado y demasiada carga; HU-06 llevó la importación a la pantalla Importar. <i>Solución:</i> ajustar las pruebas, correr con 2 procesos y adaptar el spec a la pantalla Importar.",
    E("f", fontSize=8.4, leading=10.8))]], colWidths=[17.8 * cm])
fallos.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(TIPO["no"][1])), ("LINEBEFORE", (0, 0), (0, -1), 3, colors.HexColor(TIPO["no"][0])), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
A.append(Spacer(1, 3))
A.append(fallos)

A.append(Paragraph("3. Cobertura por criterio de aceptación", SEC))
A.append(tabla([
    ["Criterio", "Requisito verificado", "Casos", "Resultado", "Obs."],
    ["CA-01", "RQ-34 · Sin identificador, elegir del catálogo o registrar la serie", "CP-066 a CP-068, CP-077 a CP-079, CP-083, CP-086", "", "OBS-27, OBS-28"],
    ["CA-02", "RQ-35 · Con identificador, se toma del archivo sin pedir datos", "CP-069, CP-077, CP-080, CP-086", "", "Ninguna"],
    ["CA-03", "RQ-36 · Si no existe, se ofrece registrarlo al confirmar", "CP-070, CP-075, CP-076, CP-081, CP-085", "", "OBS-30"],
    ["Declaración", "RQ-37 · Las lecturas se agrupan por equipo, no por archivo", "CP-073", "", "OBS-29, OBS-31"],
    ["SIG-785", "RQ-38 · Casos ambiguos o sin coincidencia", "CP-071, CP-082", "", "DEF-15"],
    ["Transversal", "RQ-39 · Sesión, permiso, módulo, espacio y entradas inválidas", "CP-072, CP-074, CP-084", "", "Ninguna"],
], [2.2, 6.6, 3.9, 1.7, 3.4], {(1, 3): ("Aprobado", "ok"), (2, 3): ("Aprobado", "ok"), (3, 3): ("Aprobado", "ok"), (4, 3): ("Aprobado", "ok"), (5, 3): ("Fallido", "no"), (6, 3): ("Aprobado", "ok")}))

A.append(Paragraph("4. Comportamiento esperado vs. obtenido", SEC))
A.append(Paragraph("Cada celda es el <b>comportamiento esperado</b> según los criterios y las subtareas. «Rechazado» es un resultado correcto, no un error. La última columna dice si el sistema lo cumplió.", NOT))
A.append(Spacer(1, 2))
filas = [["Situación del archivo", "Al revisar", "Al importar", "Por qué es lo esperado", "Casos", "Resultado"]]
m = {}
for i, (s, rev, imp, ok, por, cp) in enumerate([
    ("Crowcon sin elegir detector", "Pide detector", 0, 1, "CA-01", "CP-066, CP-078"),
    ("Crowcon con detector elegido", "Lista del catálogo", 1, 1, "CA-01", "CP-067, CP-078"),
    ("Crowcon con serie nueva", "Pide confirmar", 1, 1, "CA-01 y CA-03", "CP-068, CP-079"),
    ("Blackline en Equipos", "Sin preguntar", 1, 1, "CA-02", "CP-069, CP-080"),
    ("Blackline desconocido", "Ofrece el alta", 1, 1, "CA-03", "CP-070, CP-081"),
    ("Serie inactiva o de otra marca", "Avisa, sin alta", 0, 1, "No se reasigna un equipo no disponible", "CP-071, CP-082"),
    ("Serie de otro instrumento", "Avisa, sin alta", 0, 0, "Mismo caso; hoy ofrece el alta (DEF-15)", "CP-071, CP-082"),
    ("Detector del catálogo de HU-22", "Lo reconoce", 1, 1, "CA-01 y CA-02; DEF-13 cerrado el 24/11", "CP-077, CP-086"),
], 1):
    filas.append([s, rev, "", por, cp, ""])
    m[(i, 2)] = ("Permitido", "ok") if imp else ("Rechazado", "az")
    m[(i, 5)] = ("Aprobado", "ok") if ok else ("Fallido", "no")
A.append(tabla(filas, [4.3, 2.5, 1.8, 4.7, 2.8, 1.7], m, negrita=()))
filas = [["Perfil", "Revisar e importar", "Por qué es lo esperado", "Casos", "Resultado"]]
m = {}
for i, (p, v, por, cp) in enumerate([
    ("Gabinete y administrador", 1, "Tienen campo.fichas_revisar", "CP-078, CP-085"),
    ("Monitorista", 0, "Sin campo.fichas_revisar", "CP-084"),
    ("Sin sesión, sin módulo o con módulo oculto", 0, "401 o 403", "CP-084"),
], 1):
    filas.append([p, "", por, cp, ""])
    m[(i, 1)] = ("Permitido", "ok") if v else ("Denegado", "az")
    m[(i, 4)] = ("Aprobado", "ok")
A.append(tabla(filas, [5.6, 2.6, 4.9, 3, 1.7], m, negrita=()))

A.append(Paragraph("5. Herramientas y tipo de prueba", SEC))
A.append(tabla([
    ["Herramienta", "¿Se usó?", "Tipo de prueba", "Por qué se usó o no", "Resultado"],
    ["Jest con PostgreSQL", "Sí", "API, reglas y negativas", "Herramienta del repo; corre sobre tablas reales y deshace cada prueba. Incluye 32 pruebas de desarrollo.", ""],
    ["Playwright 1.56.1", "Sí", "Pantalla, E2E y seguridad HTTP", "El script qa-hu03-ui.cjs simula el API; aquí se prueba con login, API y base reales.", ""],
    ["Jest, regresión con base", "Sí", "Suite completa", "DATABASE_URL local, 2 procesos: 1 250 aprobadas, 44 fallidas y 1 todo.", ""],
    ["Jest, regresión sin base", "Sí", "Suite completa", "Sin DATABASE_URL: 731 aprobadas, 18 fallidas, 545 omitidas y 1 todo.", ""],
    ["pytest y Locust", "No", "API y carga", "El proyecto es TypeScript.", ""],
    ["k6, ZAP y axe", "No", "Carga, seguridad y accesibilidad", "Ni los criterios ni SIG-819 las piden.", ""],
], [3.3, 1.1, 3.7, 6.8, 2.9], {(1, 4): ("69 aprobadas · 2 fallo esperado", "am"), (2, 4): ("15 aprobadas · 3 fallo esperado", "am"), (3, 4): ("1 250 aprobadas · 44 fallidas", "am"), (4, 4): ("731 aprobadas · 18 fallidas", "am"), (5, 4): ("No aplica", "gr"), (6, 4): ("No aplica", "gr")}))
A.append(Paragraph("Jest y Playwright marcan «passed» en 71 y 18 pruebas porque los 5 fallos esperados por DEF-13 y DEF-15 usan it.failing y test.fail. Con base, 39 fallos se repiten y son previos: OBS-19 18 (qa-hu19-jornada 13, qa-cp-jornada 4, qa-cp-importacion 1) y OBS-26 21 (jornadas-campo.trigger 12, proyectos.service.hu49 4, bloqueo-login 3, cronograma.controller.hu15 2). Los otros 5 fueron por carga (qa-hu02 4, qa-hu23 1) y dan 78 de 78 en serie (OBS-33). Sin base fallan jornadas-campo.trigger 12, proyectos.service.hu49 4 y cronograma.controller.hu15 2. Ninguno está en la suite de HU-03, pero qa-cp-importacion viene de bb498d0c (OBS-32). El PO decide si se corrigen ahora.", E("n2", fontSize=9, leading=11.4)))

A.append(KeepTogether([
    Paragraph("6. Evidencias: captura del HTML que generó cada herramienta", SEC),
    Paragraph("<b>Ronda 1 · Jest · 69 aprobadas · 2 con fallo esperado · extracto: primeras 2 de 71 filas</b>", TXT), Spacer(1, 2),
    recorte("EV-CP-066_captura-informe-jest.png", (0, 0, 1800, 1072), 12.4),
    Paragraph("EV-CP-066. HTML completo: backend/qa/sigma/03_Evidencias/HU-03/reporte-qa.html. Lo cuenta como «passed» por it.failing.", NOT), Spacer(1, 4)]))
A.append(KeepTogether([
    Paragraph("<b>Ronda 1 · Playwright · 15 aprobadas · 3 con fallo esperado · extracto: primeras 7 de 18 filas</b>", TXT), Spacer(1, 2),
    recorte("EV-CP-078_captura-informe-playwright.png", (0, 0, 2000, 1285), 12.5),
    Paragraph("EV-CP-078. HTML completo: backend/qa/sigma/03_Evidencias/HU-03/playwright/index.html", NOT), Spacer(1, 4)]))
d13 = recorte("EV-CP-086_blackline-catalogo-pide-alta.png", (345, 232, 935, 568), 8.7)
d15 = recorte("EV-CP-082_error-otro-instrumento.png", (345, 205, 935, 595), 8.7)
A.append(KeepTogether([
    Paragraph("<b>Ronda 1 · DEF-13 en pantalla · pide registrar un detector que ya está en el catálogo de HU-22</b>", TXT), Spacer(1, 2), d13,
    Paragraph("EV-CP-086-A. Archivo: backend/qa/sigma/03_Evidencias/HU-03/EV-CP-086_blackline-catalogo-pide-alta.png", NOT), Spacer(1, 4)]))
A.append(KeepTogether([
    Paragraph("<b>Ronda 1 · DEF-15 en pantalla · ofrece el alta y la rechaza al enviar</b>", TXT), Spacer(1, 2), d15,
    Paragraph("EV-CP-082-C. Archivo: backend/qa/sigma/03_Evidencias/HU-03/EV-CP-082_error-otro-instrumento.png", NOT), Spacer(1, 3)]))

A.append(Paragraph("7. Reprueba de DEF-13 (ronda 2, 24/11/2026)", SEC))
A.append(Paragraph("DEF-13 se corrigió en 98f036fe (serujos, 20/11, ya en develop): la importación reconoce también los detectores de gas_detectores, el catálogo de HU-22. El desarrollador quitó los it.failing y test.fail de DEF-13. Con HU-06 la importación pasó a la pantalla Importar: QA adaptó playwright_hu03 (sin modal, botón «Importar lote», «Volver a los archivos») y su siembra ahora espera 61 s a la caché de espacios del API.", E("r2", fontSize=9, leading=11.4)))
A.append(Spacer(1, 3))
A.append(tabla([
    ["Prueba", "Herramienta", "Resultado"],
    ["CP-077 · CP-HU03-12: Blackline de gas_detectores no pide datos; Crowcon lo ofrece para elegir", "Jest con base", ""],
    ["CP-086 · Blackline del catálogo se importa sin pedir datos (RG-043)", "Playwright", ""],
    ["CP-086 · Crowcon del catálogo aparece para elegirlo (RG-043)", "Playwright", ""],
    ["CP-082 · la serie de otro instrumento se explica antes de ofrecer un alta imposible (RG-044)", "Playwright", ""],
], [11.6, 3.4, 2.8], {(1, 2): ("Aprobado", "ok"), (2, 2): ("Aprobado", "ok"), (3, 2): ("Aprobado", "ok"), (4, 2): ("Fallo esperado", "no")}))
A.append(Paragraph("Jest qa-hu03-identificacion 39 de 39, sin it.failing. Playwright 17 de 17 y 1 fallo esperado por DEF-15. La mutación M1 de la reprueba de HU-22 (catálogo solo de equipos) hace fallar las dos pruebas de CP-HU03-12 (EV-HU22-08).", E("r3", fontSize=9, leading=11.4)))
A.append(KeepTogether([
    Paragraph("<b>Ronda 2 · CP-086 · Blackline del catálogo de HU-22 importado sin pedir alta</b>", TXT), Spacer(1, 2),
    captura_rep("EV-CP-086_blackline-catalogo-importa.png", 11.5),
    Paragraph("EV-HU03-09. RG-043 · EV-HU03-06 a EV-HU03-09 en backend/qa/sigma/03_Evidencias/HU-03/reprueba_2026-11-24/.", NOT), Spacer(1, 3)]))

A.append(Paragraph("8. Observaciones (no cambian el estado)", SEC))
o = [["ID", "Observación", "Decide"],
     ["DEF-15", "Media. La pantalla ofrece registrar una serie de otro instrumento, que el servidor siempre rechaza.", ""],
     ["OBS-19", "(Ya registrada en HU-23) 18 fallos de regresión ajenos a la HU, solo visibles con base de datos.", ""],
     ["OBS-26", "(Ya registrada en HU-22) 21 fallos de regresión previos a HU-22. Decidir si se corrigen ahora.", ""],
     ["OBS-27", "Sigue abierta la pregunta de la HU: ¿cómo se identifica el detector Crowcon en campo?", ""],
     ["OBS-28", "Una muestra CSV declara Device_Serial y el parser lo ignora (revisión de código). ¿Es un formato real?", ""],
     ["OBS-29", "No hay migración para lecturas antiguas «Crowcon · nombre». Local: 0 filas; producción no se revisó.", ""],
     ["OBS-30", "Gabinete crea equipos desde la importación sin equipos:crear. Coincide con CA-03 y queda auditado.", ""],
     ["OBS-31", "El mismo CSV asignado a dos detectores guarda las lecturas dos veces, sin aviso ni forma de reasignar.", ""],
     ["OBS-32", "De los 39 fallos reproducibles, ninguno está en la suite de HU-03; qa-cp-importacion debe actualizarse.", ""],
     ["OBS-33", "La regresión con base debe correr con 2 procesos y sin servidores activos.", ""]]
A.append(tabla(o, [1.6, 14.7, 1.5], {(1, 2): ("Dev", "az"), (2, 2): ("PO", "am"), (3, 2): ("PO", "am"), (4, 2): ("PO", "am"), (5, 2): ("PO", "am"), (6, 2): ("PO", "am"), (7, 2): ("PO", "am"), (8, 2): ("PO", "am"), (9, 2): ("PO", "am"), (10, 2): ("QA", "az")}))

A.append(Paragraph("9. Conclusión y pendientes", SEC))
A.append(Paragraph("<b>No apto:</b> 20 de 21 casos aprobados y 1 fallido (CP-082, por DEF-15), sin bloqueados ni pendientes. La reprueba del 24/11 aprobó CP-077 y CP-086.", TXT))
barra = Table([["", ""]], colWidths=[17.8 * 20 / 21 * cm, 17.8 * 1 / 21 * cm], rowHeights=[0.22 * cm])
barra.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0])), ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(TIPO["no"][0]))]))
A.extend([Spacer(1, 3), barra, Spacer(1, 4)])
A.append(tabla([
    ["Tema", "Estado", "Qué significa"],
    ["Criterios", "", "CA-01, CA-02 y CA-03 cumplen. Falla RQ-38 (SIG-785) por DEF-15."],
    ["Seguridad", "", "401 sin sesión; 403 sin permiso, sin módulo o con módulo oculto; sin cruce entre espacios."],
    ["Regresión", "", "Con base 1 250 aprobadas y 44 fallidas; sin base 731 aprobadas, 18 fallidas y 545 omitidas. Desglose en la sección 5."],
], [2.6, 1.8, 13.4], {(1, 1): ("Parcial", "am"), (2, 1): ("Aprobado", "ok"), (3, 1): ("Parcial", "am")}))
A.append(tabla([
    ["No se probó", "Estado", "Por qué", "Qué falta"],
    ["Staging y producción", "", "Los criterios no los nombran.", "Repetir humo RG-040 a RG-042 al desplegar."],
    ["Exports reales", "", "Se usaron archivos construidos con el formato del parser.", "Importar un CSV de Crowcon y una jornada de Blackline."],
    ["Lecturas antiguas en producción", "", "Solo se consultó la base local (OBS-29).", "Decisión del PO."],
], [4.4, 1.8, 6.1, 5.5], {(1, 1): ("No aplica", "gr"), (2, 1): ("Parcial", "am"), (3, 1): ("No aplica", "gr")}, despues=2))
A.append(Paragraph("Parcial: cubierto solo en parte. Bloqueado: no se pudo ejecutar; no hay casos así. No aplica: fuera del alcance de esta HU.", NOT))
A.append(Paragraph("Pendientes", SEC))
A.append(tabla([
    ["#", "Pendiente", "Responsable", "¿Bloquea?"],
    ["1", "Corregir DEF-15 en SIG-785; QA reprueba RG-044.", "Dev", "Sí"],
    ["2", "Responder OBS-27 y OBS-28: pueden cambiar CA-01.", "PO", "No"],
    ["3", "Decidir OBS-29, OBS-30 y OBS-31.", "PO", "No"],
    ["4", "Decidir OBS-19, OBS-26 y OBS-32: corregir ahora o después, y asignar responsables.", "PO", "No"],
    ["5", "Pasar SIG-784 a Listo en Jira con la reprueba; el commit 98f036fe no cita la clave.", "QA", "No"],
], [0.8, 13.2, 2.1, 1.7], negrita=()))

doc = BaseDocTemplate(str(SALIDA), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.5 * cm, bottomMargin=1.55 * cm,
                      title="Informe QA HU-03", author="Aseguramiento de Calidad (QA)")
doc.addPageTemplates([PageTemplate(id="p", frames=[Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, 0, 0, 0, 0)], onPage=marco)])
doc.build(A, canvasmaker=Numerado)
print(SALIDA)

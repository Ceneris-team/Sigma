"""Informe de QA de HU-22 según 06_Informes/Plantilla_Informe_QA.pdf. Uso: py generar_informe_HU-22.py"""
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
EV = AQUI.parent / "03_Evidencias" / "HU-22"
SALIDA = AQUI / "Informe_QA_HU-22_2026-11-06_borrador.pdf"
FECHA = "06/11/2026"
VERSION = "v0.1 borrador"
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
    c.drawRightString(an - 1.6 * cm, al - 0.68 * cm, "HU-22  ·  Evidencia de SIG-816")
    c.setStrokeColor(LINEA)
    c.line(1.6 * cm, 1.3 * cm, an - 1.6 * cm, 1.3 * cm)
    c.setFillColor(GRIS)
    c.setFont("Segoe", 7.8)
    c.drawString(1.6 * cm, 0.95 * cm, f"Informe QA HU-22  ·  {VERSION}  ·  {FECHA}  ·  JS, Aseguramiento de Calidad (QA)  ·  BORRADOR")

def indicador(num, texto, tipo):
    return [Paragraph(f'<font color="{TIPO[tipo][0]}"><b>{num}</b></font>', E("n", fontSize=20, leading=23, alignment=TA_CENTER)),
            Paragraph(texto, E("nt", fontSize=7.8, leading=9.4, alignment=TA_CENTER, textColor=GRIS))]

def captura(nombre, ancho_cm):
    ruta = EV / nombre
    w, h = PILImage.open(ruta).size
    return Image(str(ruta), width=ancho_cm * cm, height=ancho_cm * cm * h / w)

def recorte(nombre, caja, ancho_cm):
    """Solo el modal: la imagen original completa queda en la carpeta de evidencias."""
    img = PILImage.open(EV / nombre).crop(caja)
    salida = BytesIO()
    img.save(salida, "PNG")
    salida.seek(0)
    return Image(salida, width=ancho_cm * cm, height=ancho_cm * cm * img.height / img.width)

A = []
A.append(Paragraph("HU-22 · Registrar catálogo de detectores", TIT))
A.append(Paragraph("Proyecto Plataforma San Martin, SIGMA (tablero SIG) · Local, PostgreSQL sigma_db e identidad real por login · Fecha 06/11/2026", E("m", fontSize=8.4, leading=10.6, textColor=GRIS)))
A.append(Paragraph("Ramas revisadas: qa_jorge en bb2db21c; HU-22 entró por 4409cb1d y bb498d0c, están en develop y aún no en main · Revisa: Product Owner", E("m2", fontSize=8.4, leading=10.6, textColor=GRIS, spaceAfter=5)))
bloque = Table([[Paragraph('<font color="white"><b>NO APTO</b></font>', E("v", fontSize=13, leading=16, alignment=TA_CENTER)),
                 Paragraph("CA-01 y CA-03 cumplen. <b>CA-02 falla en dos escenarios:</b> un detector ya registrado no se reconoce al importar (DEF-13) y un archivo solo con eventos se rechaza (DEF-14). Con los tres exports y el alta confirmada, el último bump sí se actualiza. Cinco observaciones esperan al PO. Informe en borrador: SIG-800 sigue Por hacer.", E("r", fontSize=8.8, leading=11.2))]],
                colWidths=[4.6 * cm, 13.2 * cm])
bloque.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["no"][0])), ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(TIPO["no"][1])),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
bloque.spaceAfter = 6
A.append(bloque)
ind = Table([[indicador("17 / 19", "casos funcionales<br/>aprobados (2 fallidos)", "no"), indicador("2", "defectos abiertos<br/>0 cerrados", "no"),
              indicador("91", "pruebas aprobadas (67 Jest + 24 Playwright); 5 con fallo esperado", "am"), indicador("3 / 4", "requisitos aprobados<br/>(RTM)", "no"),
              indicador("6", "observaciones<br/>(5 para el PO)", "am")]], colWidths=[3.56 * cm] * 5)
ind.setStyle(TableStyle([("BOX", (i, 0), (i, 0), 0.5, LINEA) for i in range(5)] + [("BACKGROUND", (0, 0), (-1, -1), ALT), ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
ind.spaceAfter = 3
A.append(ind)

A.append(Paragraph("1. Subtareas y estado propuesto", SEC))
A.append(tabla([
    ["Subtarea", "Tarea", "Estado", "Fundamento"],
    ["SIG-799", "Definir los campos obligatorios y las reglas de identificación única", "", "Obligatorios, longitudes y serie única por programa verificados (CP-049, CP-050)."],
    ["SIG-800", "Implementar el registro y almacenamiento de detectores", "", "DEF-13 y DEF-14: el registro funciona, pero no se conecta bien con la importación."],
    ["SIG-801", "Crear el formulario y la consulta del catálogo", "", "Registro, búsqueda, edición, errores y permisos pasan en pantalla (CP-057, CP-058)."],
    ["SIG-802", "Probar registros válidos, duplicados y datos incompletos", "", "Las pruebas de desarrollo pasan y QA confirma esos casos (CP-047, CP-049, CP-050)."],
    ["SIG-816", "Validar criterios de aceptación, flujos y errores. Registrar evidencias y defectos", "", "QA terminó: pruebas ejecutadas, evidencias y defectos registrados, e informe adjunto en esta subtarea."],
], [1.5, 6.4, 1.6, 8.3], {(1, 2): ("Listo", "ok"), (2, 2): ("Por hacer", "gr"), (3, 2): ("Listo", "ok"), (4, 2): ("Listo", "ok"), (5, 2): ("Listo", "ok")}))

fallos = Table([[Paragraph(
    '<font color="#8A2D2D"><b>2. Fallos previos y cómo se resolvieron · 2 defectos del producto, ambos abiertos</b></font><br/>'
    "<b>DEF-13, producto (Alta).</b> <i>Síntoma:</i> al importar un detector ya registrado responde 409 «no existe en el catálogo». <i>Causa:</i> HU-22 guarda en gas_detectores y la importación consulta equipos. <i>Solución:</i> pendiente de desarrollo.<br/>"
    "<b>DEF-14, producto (Media).</b> <i>Síntoma:</i> un archivo solo con eventos responde 400 y pide los tres exports. <i>Causa:</i> leerLote los exige antes de mirar los eventos. <i>Solución:</i> pendiente; el PO decide si ese archivo existe.<br/>"
    "<b>Pruebas (QA).</b> <i>Síntoma:</i> fallos en las primeras corridas de CP-060 a CP-062 y de un selector. <i>Causa:</i> lote de un solo archivo, selector amplio y servidor recién arrancado. <i>Solución:</i> armar los tres exports, ajustar el selector y calentar el servidor.",
    E("f", fontSize=8.4, leading=10.8))]], colWidths=[17.8 * cm])
fallos.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(TIPO["no"][1])), ("LINEBEFORE", (0, 0), (0, -1), 3, colors.HexColor(TIPO["no"][0])), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
A.append(Spacer(1, 3))
A.append(fallos)

A.append(Paragraph("3. Cobertura por criterio de aceptación", SEC))
A.append(tabla([
    ["Criterio", "Requisito verificado", "Casos", "Resultado", "Obs."],
    ["CA-01", "RQ-30 · Al registrar queda en el programa con su estado", "CP-047, CP-049 a CP-051, CP-057, CP-058", "", "OBS-23, OBS-24"],
    ["CA-02", "RQ-31 · Importar eventos actualiza el último bump", "CP-052 a CP-054, CP-060 a CP-062, CP-065", "", "DEF-13, DEF-14, OBS-22, OBS-25"],
    ["CA-03", "RQ-32 · Con la calibración vencida, la serie muestra un aviso", "CP-059, CP-064", "", "OBS-21"],
    ["Transversal", "RQ-33 · Sesión, permiso, módulo, programa y entradas inválidas", "CP-048, CP-055, CP-056, CP-063", "", "OBS-23"],
], [2.2, 6.6, 3.9, 1.7, 3.4], {(1, 3): ("Aprobado", "ok"), (2, 3): ("Fallido", "no"), (3, 3): ("Aprobado", "ok"), (4, 3): ("Aprobado", "ok")}))

A.append(Paragraph("4. Comportamiento esperado vs. obtenido", SEC))
A.append(Paragraph("Cada celda es el <b>comportamiento esperado</b> según los criterios y backend/docs/hu22-detectores.md. «Sin aviso» y «Denegado» son resultados correctos, no errores.", NOT))
A.append(Spacer(1, 2))
filas = [["Calibración del detector", "Catálogo", "Aviso en la serie", "Por qué es lo esperado", "Casos", "Resultado"]]
m = {}
for i, (c, cat, aviso, tipo, por, cp) in enumerate([
    ("Vence en más de 30 días", "Vigente", "Sin aviso", "az", "CA-01", "CP-047, CP-059"),
    ("Vence en 0 a 30 días", "Por vencer", "Sin aviso", "az", "CA-03 solo pide aviso si está vencida", "CP-047, CP-059"),
    ("Vencimiento ya pasado", "Vencido", "Aviso rojo", "ok", "CA-03", "CP-059, CP-064"),
    ("Sin vigencia registrada", "Sin calibración", "Aviso ámbar", "ok", "hu22-detectores.md: no se presume aptitud", "CP-059, CP-064"),
], 1):
    filas.append([c, cat, "", por, cp, ""])
    m[(i, 2)] = (aviso, tipo)
    m[(i, 5)] = ("Aprobado", "ok")
A.append(tabla(filas, [3.9, 2.2, 2, 5, 3, 1.7], m, negrita=()))
filas = [["Perfil", "Consultar", "Crear y editar", "Importar", "Por qué es lo esperado", "Casos", "Resultado"]]
m = {}
for i, (p, c, e, im, por, cp) in enumerate([
    ("Administrador", 1, 1, 1, "Tiene equipos:crear y editar, y revisa fichas", "CP-056, CP-057"),
    ("Líder de proyecto", 1, 0, None, "Solo equipos:ver", "CP-055, CP-058"),
    ("Monitorista", 1, None, 0, "Sin campo.fichas_revisar", "CP-063"),
    ("Aprobador firmante", 0, None, None, "Sin permisos de equipos", "CP-055"),
], 1):
    filas.append([p, "", "", "", por, cp, ""])
    for j, v in ((1, c), (2, e), (3, im)):
        m[(i, j)] = ("No probado", "gr") if v is None else (("Permitido", "ok") if v else ("Denegado", "az"))
    m[(i, 6)] = ("Aprobado", "ok")
A.append(tabla(filas, [3, 1.7, 1.7, 1.7, 4.8, 3.1, 1.8], m, negrita=()))
A.append(Paragraph("«No probado»: esa combinación de perfil y acción no tiene prueba propia.", NOT))

A.append(Paragraph("5. Herramientas y tipo de prueba", SEC))
A.append(tabla([
    ["Herramienta", "¿Se usó?", "Tipo de prueba", "Por qué se usó o no", "Resultado"],
    ["Jest con PostgreSQL", "Sí", "API, reglas y negativas", "Es la herramienta del repo; corre sobre las tablas reales y deshace cada prueba.", ""],
    ["Playwright 1.56.1", "Sí", "Pantalla, E2E y seguridad HTTP", "Comprueba formulario, aviso e importación con login real.", ""],
    ["Jest, regresión con base", "Sí", "Suite completa", "1 215 aprobadas, 40 fallidas y 1 todo, con DATABASE_URL local.", ""],
    ["Jest, regresión sin base", "Sí", "Suite completa", "731 aprobadas, 18 fallidas, 506 omitidas y 1 todo, sin DATABASE_URL.", ""],
    ["pytest y Locust", "No", "API y carga", "El proyecto es TypeScript.", ""],
    ["k6, ZAP y axe", "No", "Carga, seguridad y accesibilidad", "Ni los criterios ni SIG-816 las piden.", ""],
], [3.3, 1.1, 3.7, 6.8, 2.9], {(1, 4): ("67 aprobadas · 0 fallidas", "ok"), (2, 4): ("24 aprobadas · 5 fallo esperado", "am"), (3, 4): ("1 215 aprobadas · 40 fallidas", "am"), (4, 4): ("731 aprobadas · 18 fallidas", "am"), (5, 4): ("No aplica", "gr"), (6, 4): ("No aplica", "gr")}))
A.append(Paragraph("Playwright cuenta 29 «passed»: 24 son aprobadas y 5 son fallos esperados por DEF-13 y DEF-14, marcados con test.fail. Ningún fallo de regresión se atribuye a HU-22. Con base, por módulo: qa-hu19-jornada 13, qa-cp-jornada 4 y qa-cp-importacion 1 (OBS-19); jornadas-campo.trigger 12, proyectos.service.hu49 4, bloqueo-login 3 y cronograma.controller.hu15 2, que ya fallan en d92b70e4 (OBS-26); qa-hu23-flota 1 por tiempo de espera, que sin carga da 43 de 43. Sin base fallan jornadas-campo.trigger 12, proyectos.service.hu49 4 y cronograma.controller.hu15 2. El PO decide si se corrigen ahora.", E("n2", fontSize=9, leading=11.4)))

A.append(KeepTogether([
    Paragraph("6. Evidencias: captura del HTML que generó cada herramienta", SEC),
    Paragraph("<b>Jest · 67 aprobadas · 0 fallidas · extracto: primeras 2 de 67 filas</b>", TXT), Spacer(1, 2),
    captura("EV-CP-047_captura-informe-jest.png", 17.8),
    Paragraph("EV-CP-047. HTML completo: backend/qa/sigma/03_Evidencias/HU-22/reporte-qa.html. Su encabezado fijo dice «Cerro Verde»: es texto del script, no el espacio probado.", NOT), Spacer(1, 5)]))
A.append(KeepTogether([
    Paragraph("<b>Playwright · 24 aprobadas · 5 con fallo esperado · extracto: primeras 8 de 29 filas</b>", TXT), Spacer(1, 2),
    captura("EV-CP-055_captura-informe-playwright.png", 13.4),
    Paragraph("EV-CP-055. HTML completo: backend/qa/sigma/03_Evidencias/HU-22/playwright/index.html. Las pruebas con fallo esperado están en las filas 23 a 25, 28 y 29.", NOT), Spacer(1, 5)]))
A.append(KeepTogether([
    Paragraph("<b>DEF-13 en pantalla · el modal pide registrar un detector que ya está en el catálogo</b>", TXT), Spacer(1, 2),
    recorte("EV-CP-062_modal-importar.png", (345, 232, 935, 568), 10.5),
    Paragraph("EV-CP-062-A. Archivo: backend/qa/sigma/03_Evidencias/HU-22/EV-CP-062_modal-importar.png", NOT), Spacer(1, 3)]))

A.append(Paragraph("7. Observaciones (no cambian el estado)", SEC))
o = [["ID", "Observación", "Decide"],
     ["DEF-13", "Alta. Importar pide registrar un detector que ya está en el catálogo de HU-22. Al confirmar el alta sí importa.", ""],
     ["DEF-14", "Media. Un archivo solo con eventos de bump no se puede importar, aunque el documento de la HU lo admite.", ""],
     ["OBS-19", "(Ya registrada en HU-23) 18 fallos de regresión ajenos a la HU, solo visibles con base de datos.", ""],
     ["OBS-21", "El aviso usa el estado de hoy, no el del día medido, y la HU pide saber si «estaba apto».", ""],
     ["OBS-22", "Una calibración importada no renueva la vigencia: el detector sigue Vencido.", ""],
     ["OBS-23", "No existe el rol «Responsable de mantenimiento»; solo administrador y soporte técnico crean y editan.", ""],
     ["OBS-24", "Editar el bump a una fecha anterior dice «Detector guardado», pero no la aplica.", ""],
     ["OBS-25", "CA-02 solo aplica a Blackline: los CSV de Crowcon no traen eventos.", ""],
     ["OBS-26", "21 fallos de regresión previos a HU-22 (sección 5). Decidir si se corrigen ahora.", ""]]
A.append(tabla(o, [1.6, 14.7, 1.5], {(1, 2): ("Dev", "az"), (2, 2): ("PO", "am"), (3, 2): ("PO", "am"), (4, 2): ("PO", "am"), (5, 2): ("PO", "am"), (6, 2): ("PO", "am"), (7, 2): ("Dev", "az"), (8, 2): ("PO", "am"), (9, 2): ("PO", "am")}))

A.append(Paragraph("8. Conclusión y pendientes", SEC))
A.append(Paragraph("<b>No apto:</b> 17 de 19 casos aprobados y 2 fallidos (CP-062, CP-065), sin bloqueados ni pendientes.", TXT))
barra = Table([["", ""]], colWidths=[17.8 * 17 / 19 * cm, 17.8 * 2 / 19 * cm], rowHeights=[0.22 * cm])
barra.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0])), ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(TIPO["no"][0]))]))
A.extend([Spacer(1, 3), barra, Spacer(1, 4)])
A.append(tabla([
    ["Tema", "Estado", "Qué significa"],
    ["Criterios", "", "CA-01 y CA-03 cumplen. CA-02 falla sin el alta confirmada y con un archivo solo de eventos."],
    ["Seguridad", "", "401 sin sesión; 403 sin permiso, sin módulo o con módulo oculto; sin cruce entre programas."],
    ["Regresión", "", "Con base 1 215 aprobadas y 40 fallidas; sin base 731 aprobadas, 18 fallidas y 506 omitidas. Desglose en la sección 5. No son de HU-22."],
], [2.6, 1.8, 13.4], {(1, 1): ("Fallido", "no"), (2, 1): ("Aprobado", "ok"), (3, 1): ("Parcial", "am")}))
A.append(tabla([
    ["No se probó", "Estado", "Por qué", "Qué falta"],
    ["Staging y producción", "", "Los criterios no los nombran; main no tiene HU-22.", "Repetir humo RG-034 y RG-035 al desplegar."],
    ["Export real de Blackline", "", "Se usaron archivos construidos con cabeceras reales.", "Importar una jornada real con Gas bump."],
    ["Crowcon", "", "Sus CSV no traen eventos (OBS-25).", "Confirmar el alcance con el PO."],
], [4.4, 1.8, 6.1, 5.5], {(1, 1): ("No aplica", "gr"), (2, 1): ("Parcial", "am"), (3, 1): ("No aplica", "gr")}, despues=2))
A.append(Paragraph("Parcial: cubierto solo en parte. Bloqueado: no se pudo ejecutar; no hay casos así. No aplica: fuera del alcance de esta HU.", NOT))
A.append(Paragraph("Pendientes", SEC))
A.append(tabla([
    ["#", "Pendiente", "Responsable", "¿Bloquea?"],
    ["1", "Corregir DEF-13 en SIG-800; QA reprueba RG-036.", "Dev", "Sí"],
    ["2", "Decidir si existe el archivo solo con eventos (DEF-14).", "PO", "Sí"],
    ["3", "Corregir DEF-14 o el documento, según esa decisión; QA reprueba RG-037.", "Dev", "Sí"],
    ["4", "Decidir OBS-21, OBS-22, OBS-23 y OBS-25.", "PO", "No"],
    ["5", "Decidir OBS-19 y OBS-26: corregir ahora o después, y asignar responsables.", "PO", "No"],
    ["6", "Decidir OBS-24 según lo que resuelva el PO.", "Dev", "No"],
    ["7", "Cambiar los estados de las subtareas en Jira según la sección 1.", "QA", "No"],
], [0.8, 13.2, 2.1, 1.7], negrita=()))

doc = BaseDocTemplate(str(SALIDA), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.5 * cm, bottomMargin=1.55 * cm,
                      title="Informe QA HU-22", author="Aseguramiento de Calidad (QA)")
doc.addPageTemplates([PageTemplate(id="p", frames=[Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, 0, 0, 0, 0)], onPage=marco)])
doc.build(A, canvasmaker=Numerado)
print(SALIDA)

"""Informe de QA de la reprueba de HU-04 (SIG-33) según 06_Informes/Plantilla_Informe_QA.pdf.

Uso: py generar_informe_HU-04.py
Las cifras de la regresión se leen de los JSON de 03_Evidencias/HU-04_reprueba.
"""
import json
from collections import Counter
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
EV = AQUI.parent / "03_Evidencias" / "HU-04_reprueba"
SALIDA = AQUI / "Informe_QA_HU-04_2026-11-12.pdf"
FECHA = "12/11/2026"
VERSION = "v1.3"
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


def mil(n):
    return f"{n:,}".replace(",", " ")


def leer(nombre):
    return json.loads((EV / nombre).read_text(encoding="utf-8"))


def fallos_por_suite(r):
    """{suite: fallos}; una suite que no llegó a correr (hook con timeout) vale 0 y se rotula aparte."""
    c = Counter()
    for s in r["testResults"]:
        n = sum(1 for a in s["assertionResults"] if a["status"] == "failed")
        if n or s["status"] == "failed":
            nombre = Path(s["name"]).name.replace(".spec.ts", "").replace("qa-", "").replace("analisis-datos", "ad")
            c[nombre] = n
    return c


def desglose(c):
    return ", ".join(f"{k} {v}" if v else f"{k} (no corrió)" for k, v in c.most_common()) or "ninguno"


REG = leer("EV-HU04_jest-cp-registro_2026-11-12.json")
SERIE = leer("EV-HU04_regresion-monitoreo-serie_2026-11-12.json")
PAR = leer("EV-HU04_regresion-monitoreo-paralelo_2026-11-12.json")
assert REG["numPassedTests"] == REG["numTotalTests"] == 41, "qa-cp-registro no está en 41/41"
S_OK, S_FAIL, S_TOT = SERIE["numPassedTests"], SERIE["numFailedTests"], SERIE["numTotalTests"]
P_OK, P_FAIL, P_TOT = PAR["numPassedTests"], PAR["numFailedTests"], PAR["numTotalTests"]
P_SUITES = fallos_por_suite(PAR)
S_SUITES = fallos_por_suite(SERIE)
P_DESGLOSE = desglose(P_SUITES)
S_DESGLOSE = desglose(S_SUITES)
assert set(S_SUITES) <= {"hu23-flota"}, f"en serie falla algo más que hu23: {S_SUITES}"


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
    c.drawRightString(an - 1.6 * cm, al - 0.68 * cm, "HU-04  ·  Evidencia de SIG-201")
    c.setStrokeColor(LINEA)
    c.line(1.6 * cm, 1.3 * cm, an - 1.6 * cm, 1.3 * cm)
    c.setFillColor(GRIS)
    c.setFont("Segoe", 7.8)
    c.drawString(1.6 * cm, 0.95 * cm, f"Informe QA HU-04  ·  {VERSION}  ·  {FECHA}  ·  JS, Aseguramiento de Calidad (QA)")


def indicador(num, texto, tipo):
    return [Paragraph(f'<font color="{TIPO[tipo][0]}"><b>{num}</b></font>', E("n", fontSize=20, leading=23, alignment=TA_CENTER)),
            Paragraph(texto, E("nt", fontSize=7.8, leading=9.4, alignment=TA_CENTER, textColor=GRIS))]


def imagen(nombre, ancho_cm):
    """La imagen original completa queda en la carpeta de evidencias."""
    img = PILImage.open(EV / nombre).convert("RGB")
    salida = BytesIO()
    img.save(salida, "JPEG", quality=88)
    salida.seek(0)
    return Image(salida, width=ancho_cm * cm, height=ancho_cm * cm * img.height / img.width)


A = []
A.append(Paragraph("HU-04 · Registrar el destinatario de la comunicación de evacuación", TIT))
A.append(Paragraph("Proyecto Plataforma San Martin, SIGMA (tablero SIG, SIG-33; código anterior HU-SA81) · Local, PostgreSQL sigma_db, transacciones que se deshacen · Fecha 12/11/2026", E("m", fontSize=8.4, leading=10.6, textColor=GRIS)))
A.append(Paragraph("Rama revisada: qa_jorge en d8b7476c, con el mismo código que develop 1b4cf661 (incluye HT-88 y el cierre de jornada de HU-19). Corrección de QA: a287ca32 en qa/correcciones (OBS-51). Primera validación: 22 y 23/10/2026 en jorge (5ac5dad y 84c1b850) · Revisa: Product Owner", E("m2", fontSize=8.4, leading=10.6, textColor=GRIS, spaceAfter=5)))
bloque = Table([[Paragraph('<font color="white"><b>APTO CON<br/>OBSERVACIONES</b></font>', E("v", fontSize=13, leading=16, alignment=TA_CENTER)),
                 Paragraph("Los 3 criterios cumplen sobre el código actual: cerrar una evacuación sin destinatario se rechaza en la API y en el formulario, "
                           "pendientes() la deja en ámbar y CP-025 corre como prueba normal (2 de 2). <b>0 defectos del producto.</b> "
                           "Una observación para el PO: el borrador se guarda sin destinatario y solo el cierre lo exige (OBS-50).", E("r", fontSize=8.8, leading=11.2))]],
               colWidths=[4.6 * cm, 13.2 * cm])
bloque.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0])), ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(TIPO["ok"][1])),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
bloque.spaceAfter = 6
A.append(bloque)
ind = Table([[indicador("6 / 6", "casos funcionales<br/>aprobados", "ok"), indicador("0", "defectos<br/>del producto", "ok"),
              indicador("41", "pruebas Jest aprobadas<br/>(qa-cp-registro; CP-025 2)", "ok"), indicador("3 / 3", "requisitos aprobados<br/>(RTM)", "ok"),
              indicador("3", "observaciones nuevas<br/>(1 para el PO, 1 cerrada)", "am")]], colWidths=[3.56 * cm] * 5)
ind.setStyle(TableStyle([("BOX", (i, 0), (i, 0), 0.5, LINEA) for i in range(5)] + [("BACKGROUND", (0, 0), (-1, -1), ALT), ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
ind.spaceAfter = 3
A.append(ind)

A.append(Paragraph("1. Subtareas y estado propuesto", SEC))
A.append(tabla([
    ["Subtarea", "Tarea", "Estado", "Fundamento"],
    ["SIG-198", "HU-04-T01 · Exigir comunicadoA en el formulario de evacuación", "", "Campo obligatorio y «Cerrar jornada» deshabilitado sin destinatario (CP-119, revisión de código)."],
    ["SIG-199", "HU-04-T02 · Validar comunicadoA en la API de jornadas", "", "400 al cerrar sin destinatario; con él se guarda (CP-117, CP-118; CP-025 2 de 2)."],
    ["SIG-200", "HU-04-T03 · Incluir la comunicación de evacuación en pendientes", "", "pendientes() añade «a quién se comunicó» y el día sale en ámbar (CP-120)."],
    ["SIG-201", "Validar criterios de aceptación, flujos y errores. Registrar evidencias y defectos", "", "QA terminó: pruebas ejecutadas, evidencias y defectos registrados, e informe adjunto en esta subtarea."],
], [1.5, 6.4, 1.6, 8.3], {(i, 2): ("Listo", "ok") for i in range(1, 5)}))

fallos = Table([[Paragraph(
    '<font color="#9A5B00"><b>2. Fallos previos y cómo se resolvieron · 0 defectos del producto en esta ronda</b></font><br/>'
    "<b>Producto, antes de esta ronda (libro de Minsur).</b> <i>Síntoma:</i> en la auditoría de 58dd06e (30/09) CP-025 era it.failing: la evacuación se guardaba sin destinatario. "
    "<i>Causa:</i> la API no validaba comunicadoA. <i>Solución:</i> 03688a0 (09/10) lo exige; validado el 22 y 23/10 y hoy sigue en verde.<br/>"
    f"<b>Entorno (QA), 12/11.</b> <i>Síntoma:</i> la regresión de monitoreo en paralelo dio {mil(P_FAIL)} fallos en {len(P_SUITES)} suites, ninguna de HU-04. "
    f"Entre ellos, 4 validaciones de CP-024 en qa-cp-registro (CP-025 pasó). <i>Causa:</i> timeouts con la base cargada por varios procesos y un deadlock de las migraciones con DDL concurrente (OBS-43). <i>Solución:</i> en serie, {mil(S_OK)} de {mil(S_TOT)}; el único fallo es CP-HU23-13, que corre cerca de su límite de 240 s (OBS-49).",
    E("f", fontSize=8.4, leading=10.8))]], colWidths=[17.8 * cm])
fallos.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(TIPO["am"][1])), ("LINEBEFORE", (0, 0), (0, -1), 3, colors.HexColor(TIPO["am"][0])), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
A.append(Spacer(1, 3))
A.append(fallos)

A.append(Paragraph("3. Cobertura por criterio de aceptación", SEC))
A.append(tabla([
    ["Criterio", "Requisito verificado", "Casos", "Resultado", "Obs."],
    ["CA-01", "RQ-51 · Con evacuación, comunicadoA es obligatorio en el formulario y en la API", "CP-117, CP-118, CP-119, CP-122", "", "OBS-50, OBS-52"],
    ["CA-02", "RQ-52 · pendientes() incluye la falta del destinatario", "CP-120", "", "OBS-51, OBS-52"],
    ["CA-03", "RQ-53 · CP-025 del archivo de pruebas pasa a verde como prueba normal", "CP-117, CP-118, CP-121", "", "Ninguna"],
], [1.5, 8.0, 3.1, 1.7, 3.5], {(i, 3): ("Aprobado", "ok") for i in range(1, 4)}))
A.append(Paragraph("CP-025 es el nombre del caso en qa-cp-registro.spec.ts; en el libro de sigma esas pruebas son CP-117 y CP-118 (el CP-025 del libro es de HT-03). "
                   "Tras el refactor HT-88 la regla vive en analisis-datos-jornada.ts:683.", NOT))

A.append(Paragraph("4. Herramientas y tipo de prueba", SEC))
A.append(tabla([
    ["Herramienta", "¿Se usó?", "Tipo de prueba", "Por qué se usó o no", "Resultado"],
    ["Jest con PostgreSQL", "Sí", "API, reglas y negativas", "Herramienta del repo; SQL real en transacción que se deshace. qa-cp-registro.spec.ts completo (CP-024, CP-025, CP-065, CP-066…).", ""],
    ["Revisión de código", "Sí", "Formulario y pendientes()", "El frontend no tiene pruebas automáticas; se leyó SeguridadJornadas.tsx en develop (OBS-52).", ""],
    ["Jest, regresión en paralelo", "Sí", f"Carpeta monitoreo ({PAR['numTotalTestSuites']} suites)", f"Configuración por defecto: {mil(P_OK)} de {mil(P_TOT)}. Fallos: {P_DESGLOSE}. 81 timeouts y 1 deadlock; en serie pasan (OBS-43).", ""],
    ["Jest, regresión en serie", "Sí", "La misma carpeta, --runInBand", f"{mil(S_OK)} de {mil(S_TOT)} y 1 todo. Fallo: {S_DESGLOSE} (CP-HU23-13: más de 240 s también solo; OBS-49).", ""],
    ["Playwright", "No", "Pantalla", "Se verificó por código; el recorrido queda si el PO lo pide (OBS-52).", ""],
    ["k6, ZAP y axe", "No", "Carga, seguridad y accesibilidad", "Ni los criterios ni SIG-201 las piden.", ""],
], [3.3, 1.1, 3.4, 7.0, 3.0], {(1, 4): ("41 aprobadas · 0 fallidas", "ok"), (2, 4): ("2 de 2 casos", "ok"),
                               (3, 4): (f"{mil(P_OK)} aprobadas · {mil(P_FAIL)} fallidas", "am"), (4, 4): (f"{mil(S_OK)} aprobadas · {mil(S_FAIL)} fallida{'s' if S_FAIL != 1 else ''}", "am"),
                               (5, 4): ("No aplica", "gr"), (6, 4): ("No aplica", "gr")}))

A.append(KeepTogether([
    Paragraph("5. Evidencias: captura del HTML que generó cada herramienta", SEC),
    Paragraph("<b>Jest · 41 aprobadas · 0 fallidas · extracto: resumen y las 3 filas de HU-04 (de 41)</b>", TXT), Spacer(1, 2),
    imagen("EV-HU04_captura-informe-jest.png", 10.5),
    Paragraph("EV-HU04-02. HTML completo: backend/qa/sigma/03_Evidencias/HU-04_reprueba/EV-HU04_jest-cp-registro_2026-11-12.html (EV-HU04-01)", NOT), Spacer(1, 3)]))
A.append(Paragraph("Sin HTML: regresión en serie y en paralelo y CP-HU23-13 solo (EV-HU04-04, EV-HU04-05 y EV-HU04_regresion-monitoreo-paralelo, .json, en 03_Evidencias/HU-04_reprueba). Evidencia anterior: SIG-33_HU-04_T01-T03_Evidencia_2026-10-22.pdf y SIG-201_HU-04_Evidencia_2026-10-23.pdf.", NOT))

A.append(Paragraph("6. Observaciones (no cambian el estado)", SEC))
o = [["ID", "Observación", "Decide"],
     ["OBS-50", "El CA-1 dice «cuando guardo»; desde HU-19 el borrador se guarda sin destinatario y solo el cierre lo exige. La jornada no se cierra ni figura completa sin el dato. Confirmar la lectura «al cerrar» o pedirlo también en el borrador.", ""],
     ["OBS-51", "Cerrada. El comentario de pendientes() (SeguridadJornadas.tsx:185-186) decía «La API ya no la acepta»; QA lo corrigió en a287ca32 para explicar borrador y cierre. Sin cambio de comportamiento.", ""],
     ["OBS-52", "Formulario y pendientes() verificados solo por código: el frontend no tiene pruebas automáticas ni hubo clic en el navegador.", ""],
     ["OBS-49", "(Ya registrada en HT-90) CP-HU23-13 (flota, volumen) tarda 202–219 s con límite de 240 s; hoy lo pasó con la máquina cargada. Mismo código que cuando pasó: margen, no regresión. Ajena a HU-04.", ""],
     ["OBS-43", "(Ya registrada en HT-88) Pruebas con base que pasan el timeout si corren en paralelo; hoy " + f"{mil(P_FAIL)} en {len(P_SUITES)} suites ajenas a HU-04. Decidir si se corrige ahora o después.", ""]]
A.append(tabla(o, [1.6, 14.7, 1.5], {(1, 2): ("PO", "am"), (2, 2): ("QA", "az"), (3, 2): ("QA", "az"), (4, 2): ("PO", "am"), (5, 2): ("PO", "am")}))

A.append(Paragraph("7. Conclusión y pendientes", SEC))
A.append(Paragraph("<b>Apto con observaciones:</b> 6 de 6 casos aprobados, sin fallidos, bloqueados ni pendientes; 0 defectos del producto.", TXT))
barra = Table([[""]], colWidths=[17.8 * cm], rowHeights=[0.22 * cm])
barra.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0]))]))
A.extend([Spacer(1, 3), barra, Spacer(1, 4)])
A.append(tabla([
    ["Tema", "Estado", "Qué significa"],
    ["Destinatario obligatorio", "", "Con evacuación, la API (400) y el formulario (botón deshabilitado) impiden cerrar sin comunicadoA."],
    ["Pendientes de la jornada", "", "Sin destinatario el día sale en ámbar «Falta a quién se comunicó» y cuenta como sin cerrar."],
    ["CP-025", "", "2 de 2 como pruebas normales; ningún it.failing en el archivo."],
    ["Tras HT-88 y HU-19", "", "La regla se movió a analisis-datos-jornada.ts y solo aplica al cierre (OBS-50)."],
    ["Regresión", "", f"En serie {mil(S_OK)} de {mil(S_TOT)}: falla CP-HU23-13, ajeno (OBS-49). En paralelo {mil(P_FAIL)} fallos en {len(P_SUITES)} suites (81 timeouts y 1 deadlock), que en serie pasan (OBS-43)."],
], [3.6, 1.8, 12.4], {(1, 1): ("Aprobado", "ok"), (2, 1): ("Aprobado", "ok"), (3, 1): ("Aprobado", "ok"), (4, 1): ("Aprobado", "ok"), (5, 1): ("Parcial", "am")}))
A.append(tabla([
    ["No se probó", "Estado", "Por qué", "Qué falta"],
    ["Clic en el navegador", "", "Se verificó por código (OBS-52).", "Recorrido en pantalla, si el PO lo pide."],
    ["Staging y producción", "", "Los criterios no los nombran.", "Humo al desplegar."],
    ["Regresión en paralelo", "", "La base no aguanta los procesos en paralelo (OBS-43).", "Decisión del PO."],
], [4.0, 1.8, 6.4, 5.6], {(1, 1): ("Parcial", "am"), (2, 1): ("No aplica", "gr"), (3, 1): ("Parcial", "am")}, despues=2))
A.append(Paragraph("Parcial: cubierto solo en parte. Bloqueado: no se pudo ejecutar; no hay casos así. No aplica: fuera del alcance de esta HU.", NOT))
A.append(Paragraph("Pendientes", SEC))
A.append(tabla([
    ["#", "Pendiente", "Responsable", "¿Bloquea?"],
    ["1", "Confirmar si el CA-1 se lee «al cerrar la jornada» o si el borrador también debe exigir el destinatario (OBS-50).", "PO", "No"],
    ["2", "Decidir si los timeouts de la regresión en paralelo (OBS-43) y el margen de CP-HU23-13 (OBS-49) se corrigen ahora o después.", "PO", "No"],
    ["3", "Si el PO lo decide, subir el límite de CP-HU23-13 o reducir su volumen (OBS-49).", "Dev", "No"],
    ["4", "Cambiar los estados de las subtareas en Jira según la sección 1.", "QA", "No"],
], [0.8, 13.2, 2.1, 1.7], negrita=()))

doc = BaseDocTemplate(str(SALIDA), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.5 * cm, bottomMargin=1.55 * cm,
                      title="Informe QA HU-04", author="Aseguramiento de Calidad (QA)")
doc.addPageTemplates([PageTemplate(id="p", frames=[Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, 0, 0, 0, 0)], onPage=marco)])
doc.build(A, canvasmaker=Numerado)

# Normaliza el PDF para el visor de Jira: recomprime en Flate, limpia y subconjunta fuentes.
import pymupdf
tmp = SALIDA.with_suffix(".tmp.pdf")
SALIDA.replace(tmp)
d = pymupdf.open(tmp)
d.save(SALIDA, garbage=4, clean=True, deflate=True)
d.close()
tmp.unlink()
print(SALIDA)

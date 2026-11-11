"""Informe de QA de HT-92 según 06_Informes/Plantilla_Informe_QA.pdf. Uso: py generar_informe_HT-92.py"""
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
EV = AQUI.parent / "03_Evidencias" / "HT-92"
SALIDA = AQUI / "Informe_QA_HT-92_2026-11-11.pdf"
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
    c.drawRightString(an - 1.6 * cm, al - 0.68 * cm, "HT-92  ·  Evidencia de SIG-817")
    c.setStrokeColor(LINEA)
    c.line(1.6 * cm, 1.3 * cm, an - 1.6 * cm, 1.3 * cm)
    c.setFillColor(GRIS)
    c.setFont("Segoe", 7.8)
    c.drawString(1.6 * cm, 0.95 * cm, f"Informe QA HT-92  ·  {VERSION}  ·  {FECHA}  ·  JS, Aseguramiento de Calidad (QA)")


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
A.append(Paragraph("HT-92 · Justificaciones de alarma sin alarma", TIT))
A.append(Paragraph("Proyecto Plataforma San Martin, SIGMA (tablero SIG, SIG-742) · Local, PostgreSQL sigma_db e identidad real por login · Fecha 11/11/2026", E("m", fontSize=8.4, leading=10.6, textColor=GRIS)))
A.append(Paragraph("Ramas revisadas: qa_jorge en 1824bfbf, que une jorge con 65472c7b (HT-92) y 644013b5 (corrección del refactor); aún no está en develop · Revisa: Product Owner", E("m2", fontSize=8.4, leading=10.6, textColor=GRIS, spaceAfter=5)))
bloque = Table([[Paragraph('<font color="white"><b>APTO CON<br/>OBSERVACIONES</b></font>', E("v", fontSize=13, leading=16, alignment=TA_CENTER)),
                 Paragraph("Una justificación ya solo se guarda sobre el comienzo real de una alarma del espacio; lo demás responde 400 y no guarda nada. "
                           "Los tres criterios del refactor que trae la HT en Jira también cumplen. <b>0 defectos del producto.</b> "
                           "Quedan decisiones del PO: el alcance de la HT (OBS-34) y la auditoría en producción al desplegar (OBS-36).", E("r", fontSize=8.8, leading=11.2))]],
                colWidths=[4.6 * cm, 13.2 * cm])
bloque.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0])), ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(TIPO["ok"][1])),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
bloque.spaceAfter = 6
A.append(bloque)
ind = Table([[indicador("17 / 17", "casos funcionales<br/>aprobados", "ok"), indicador("0", "defectos abiertos<br/>0 cerrados", "ok"),
              indicador("71", "pruebas aprobadas<br/>(68 Jest + 3 Playwright)", "ok"), indicador("7 / 7", "requisitos aprobados<br/>(RTM)", "ok"),
              indicador("6", "observaciones nuevas<br/>(4 para el PO)", "am")]], colWidths=[3.56 * cm] * 5)
ind.setStyle(TableStyle([("BOX", (i, 0), (i, 0), 0.5, LINEA) for i in range(5)] + [("BACKGROUND", (0, 0), (-1, -1), ALT), ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
ind.spaceAfter = 3
A.append(ind)

A.append(Paragraph("1. Subtareas y estado propuesto", SEC))
A.append(tabla([
    ["Subtarea", "Tarea", "Estado", "Fundamento"],
    ["SIG-795", "HT-92 · Revisar los casos que generan justificaciones sin una alarma asociada", "", "Causa hallada en 65472c7b: se guardaba cualquier clave. CP-090 prueba 9 variantes y todas se rechazan."],
    ["SIG-796", "HT-92 · Corregir las validaciones para exigir una asociación válida", "", "Rechaza sin alarma, de otro espacio, fechas imposibles y sin permiso. CP-090 a CP-093, CP-095, CP-098 y CP-099."],
    ["SIG-797", "HT-92 · Revisar los registros existentes y aplicar la corrección acordada", "", "Script de auditoría entregado (CP-094). Local: 1 revisada, 0 sin alarma. Producción, al desplegar (OBS-36)."],
    ["SIG-798", "HT-92 · Probar creación, modificación y consulta de justificaciones", "", "CP-087 a CP-089 y CP-097 aprobados, en el API y en la pantalla."],
    ["SIG-817", "HT-92 · Validar criterios de aceptación, flujos y errores. Registrar evidencias y defectos", "", "QA terminó: pruebas ejecutadas, evidencias y defectos registrados, e informe adjunto en esta subtarea."],
], [1.5, 6.4, 1.6, 8.3], {(i, 2): ("Listo", "ok") for i in range(1, 6)}))

fallos = Table([[Paragraph(
    '<font color="#9A5B00"><b>2. Fallos previos y cómo se resolvieron · 0 defectos del producto</b></font><br/>'
    "<b>Datos de prueba (QA).</b> <i>Síntoma:</i> la pantalla mostraba las alarmas 5 h más tarde. <i>Causa:</i> la siembra pasaba la hora como "
    "<i>::timestamp</i> y la librería postgres la convertía con la zona local. <i>Solución:</i> sembrar con <i>::text::timestamp</i>.<br/>"
    "<b>Pruebas (QA).</b> <i>Síntoma:</i> 49 errores de tipos en el spec de QA. <i>Causa:</i> Object.assign con el db privado del servicio "
    "daba never. <i>Solución:</i> tipar el servicio aparte; lint y tsc en 0.<br/>"
    "<b>Entorno.</b> <i>Síntoma:</i> la prueba de idempotencia salía omitida. <i>Causa:</i> ese spec no carga el .env (OBS-37). "
    "<i>Solución:</i> correrlo con DATABASE_URL exportada: 3 de 3.",
    E("f", fontSize=8.4, leading=10.8))]], colWidths=[17.8 * cm])
fallos.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(TIPO["am"][1])), ("LINEBEFORE", (0, 0), (0, -1), 3, colors.HexColor(TIPO["am"][0])), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
A.append(Spacer(1, 3))
A.append(fallos)

A.append(Paragraph("3. Cobertura por criterio de aceptación", SEC))
A.append(tabla([
    ["Criterio", "Requisito verificado", "Casos", "Resultado", "Obs."],
    ["SIG-798", "RQ-40 · Crear, modificar, borrar y consultar la justificación", "CP-087 a CP-089, CP-097", "", "Ninguna"],
    ["SIG-795/796", "RQ-41 · Solo sobre el comienzo real de una alarma del espacio", "CP-090 a CP-093, CP-095, CP-098, CP-099", "", "Ninguna"],
    ["SIG-797", "RQ-42 · Inventario de justificaciones sin alarma", "CP-094", "", "OBS-36"],
    ["CA-R1", "RQ-43 · Un fabricante nuevo entra con un parser de interfaz común", "CP-096", "", "OBS-35"],
    ["CA-R2", "RQ-44 · La importación y el cálculo no cambian", "CP-100, CP-103", "", "OBS-19, OBS-26, OBS-33"],
    ["CA-R3", "RQ-45 · El lint del módulo queda sin errores", "CP-101", "", "Ninguna"],
    ["Procedimiento", "RQ-46 · Migraciones 0074–0086 en el proceso oficial e idempotentes", "CP-102", "", "OBS-37"],
], [2.3, 6.6, 3.7, 1.7, 3.5], {(i, 3): ("Aprobado", "ok") for i in range(1, 8)}))
A.append(Paragraph("CA-R1 a CA-R3 son los criterios del refactor que trae la descripción de HT-92 en Jira; el título y las subtareas hablan de justificaciones. QA validó las dos partes (OBS-34).", NOT))

A.append(Paragraph("4. Herramientas y tipo de prueba", SEC))
A.append(tabla([
    ["Herramienta", "¿Se usó?", "Tipo de prueba", "Por qué se usó o no", "Resultado"],
    ["Jest con PostgreSQL", "Sí", "API, reglas, negativas y límites", "Herramienta del repo; corre sobre tablas reales y deshace cada prueba. 5 suites: QA (30), alarmas por rango, parser, contrato y migraciones.", ""],
    ["Playwright 1.56.1", "Sí", "Pantalla, E2E y seguridad HTTP", "Login, API y base reales: crear, editar, borrar, error en pantalla, 400 y 403.", ""],
    ["ESLint", "Sí", "Estático (CA-R3)", "Es el criterio. 22 archivos analisis-datos*.ts, el script y el spec de QA.", ""],
    ["Jest, regresión con base", "Sí", "Backend completo", "DATABASE_URL local, 2 procesos, sin servidores: 1 341 de 1 366 y 1 todo.", ""],
    ["Jest, regresión sin base", "Sí", "Backend completo", "Sin DATABASE_URL: 778 aprobadas, 587 omitidas y 1 todo.", ""],
    ["pytest y Locust", "No", "API y carga", "El proyecto es TypeScript.", ""],
    ["k6, ZAP y axe", "No", "Carga, seguridad y accesibilidad", "Ni los criterios ni SIG-817 las piden.", ""],
], [3.3, 1.1, 3.6, 6.9, 2.9], {(1, 4): ("68 aprobadas · 0 fallidas", "ok"), (2, 4): ("3 aprobadas · 0 fallidas", "ok"), (3, 4): ("0 errores", "ok"),
                               (4, 4): ("1 341 aprobadas · 24 fallidas", "am"), (5, 4): ("778 aprobadas · 0 fallidas", "ok"), (6, 4): ("No aplica", "gr"), (7, 4): ("No aplica", "gr")}))
A.append(Paragraph(
    "Las 24 fallidas con base no son de HT-92. 18 son OBS-19 (qa-hu19-jornada 13, qa-cp-jornada 4, qa-cp-importacion 1) y 3 son OBS-26 "
    "(bloqueo-login: bloquea 30 min en vez de 15). Las 21 fallan igual en c0f4ea50, antes de HT-92. Las otras 3 (qa-hu16-limites) son "
    "esperas por carga y pasan al correr solas (OBS-33). En el módulo, una segunda corrida dio 35 fallidas: las mismas 18 y 17 esperas "
    "(qa-cp028 15, qa-hu23 1, qa-hu02 1), que también pasan solas. Sin base no falla ninguna. El PO decide si OBS-19 y OBS-26 se corrigen ahora.",
    E("n2", fontSize=9, leading=11.4)))

A.append(KeepTogether([
    Paragraph("5. Evidencias: captura del HTML que generó cada herramienta", SEC),
    Paragraph("<b>Jest · 68 aprobadas · 0 fallidas · extracto: primeras 4 de 30 filas de qa-ht92</b>", TXT), Spacer(1, 2),
    recorte("EV-CP-087_captura-informe-jest.png", (0, 0, 1800, 1250), 12.4),
    Paragraph("EV-CP-087-X. HTML completo: backend/qa/sigma/03_Evidencias/HT-92/reporte-qa.html", NOT), Spacer(1, 4)]))
A.append(KeepTogether([
    Paragraph("<b>Playwright · 3 aprobadas · 0 fallidas · lista completa</b>", TXT), Spacer(1, 2),
    recorte("EV-CP-097_captura-informe-playwright.png", (0, 0, 2000, 838), 13.5),
    Paragraph("EV-CP-097-X. HTML completo: backend/qa/sigma/03_Evidencias/HT-92/playwright/index.html", NOT), Spacer(1, 4)]))
A.append(KeepTogether([
    Paragraph("<b>Pantalla · la alarma de las 10:30 dejó de existir: Guardar avisa, conserva el texto y no guarda</b>", TXT), Spacer(1, 2),
    recorte("EV-CP-098_error-alarma-inexistente.png", (290, 1170, 1240, 1585), 11.5),
    Paragraph("EV-CP-098-A. Archivo: backend/qa/sigma/03_Evidencias/HT-92/EV-CP-098_error-alarma-inexistente.png", NOT), Spacer(1, 3)]))
A.append(Paragraph("ESLint, auditoría y regresión no generan HTML: lint-modulo.log, auditoria-sig797-local.log y regresion-*.json en la misma carpeta (EV-CP-101, EV-CP-094-A, EV-HT92-01 a EV-HT92-04).", NOT))

A.append(Paragraph("6. Observaciones (no cambian el estado)", SEC))
o = [["ID", "Observación", "Decide"],
     ["OBS-19", "(Ya registrada en HU-23) 18 fallos de regresión con base, previos a HT-92: jornada e importación.", ""],
     ["OBS-26", "(Ya registrada en HU-22) Fallos previos de regresión; hoy quedan los 3 de bloqueo-login.", ""],
     ["OBS-33", "(Ya registrada en HU-03) Con base, correr con 2 procesos y sin servidores; aun así hay esperas por carga.", ""],
     ["OBS-34", "La descripción de HT-92 en Jira es la del refactor de analisis-datos, no la del título. Confirmar el alcance.", ""],
     ["OBS-35", "CA-R1: Hanwei además debe registrarse en PARSERS_DETECTORES, OrigenLecturas, TipoExport, APORTES y detectar-export.ts.", ""],
     ["OBS-36", "Al desplegar, correr la auditoría en producción (solo lectura) y acordar qué hacer con lo que liste.", ""],
     ["OBS-37", "analisis-datos-migraciones.spec.ts no carga el .env: sin DATABASE_URL exportada omite la idempotencia.", ""],
     ["OBS-38", "Siguen duplicados del procedimiento: umbrales de referencia (código y 0079) y parseo AM/PM. No son criterios.", ""],
     ["OBS-39", "tsc falla en exportacion-excel.integration.spec.ts:181 (HU-35, PR #129). Ajena a HT-92.", ""]]
A.append(tabla(o, [1.6, 14.7, 1.5], {(1, 2): ("PO", "am"), (2, 2): ("PO", "am"), (3, 2): ("QA", "az"), (4, 2): ("PO", "am"), (5, 2): ("PO", "am"),
                                     (6, 2): ("PO", "am"), (7, 2): ("Dev", "az"), (8, 2): ("PO", "am"), (9, 2): ("Dev", "az")}))

A.append(Paragraph("7. Conclusión y pendientes", SEC))
A.append(Paragraph("<b>Apto con observaciones:</b> 17 de 17 casos aprobados, sin fallidos, bloqueados ni pendientes.", TXT))
barra = Table([[""]], colWidths=[17.8 * cm], rowHeights=[0.22 * cm])
barra.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0]))]))
A.extend([Spacer(1, 3), barra, Spacer(1, 4)])
A.append(tabla([
    ["Tema", "Estado", "Qué significa"],
    ["Justificaciones", "", "Solo se guardan sobre una alarma real del espacio; crear, editar, borrar y consultar funcionan en API y pantalla."],
    ["Seguridad", "", "403 sin campo.gases_configurar; la alarma de otro espacio no sirve; el gabinete solo lee."],
    ["Refactor", "", "Interfaz de parsers, lint en 0, migraciones en orden e idempotentes, detección de exports igual en back y front."],
    ["Regresión", "", "Con base 1 341 de 1 366: 21 fallos previos (OBS-19, OBS-26) y 3 esperas (OBS-33). Sin base, 0 fallidas."],
], [2.6, 1.8, 13.4], {(1, 1): ("Aprobado", "ok"), (2, 1): ("Aprobado", "ok"), (3, 1): ("Aprobado", "ok"), (4, 1): ("Parcial", "am")}))
A.append(tabla([
    ["No se probó", "Estado", "Por qué", "Qué falta"],
    ["Staging y producción", "", "Los criterios no los nombran y HT-92 no está desplegado.", "Auditoría y humo RG-047 a RG-049 al desplegar."],
    ["Dos guardados a la vez", "", "El bloqueo de tablas no se ejercitó con dos sesiones.", "Prueba de concurrencia, si el PO la pide."],
    ["Parser de Hanwei", "", "Es HU-04; aquí solo se verificó la interfaz.", "Probarlo en HU-04."],
], [4.0, 1.8, 6.4, 5.6], {(1, 1): ("No aplica", "gr"), (2, 1): ("Parcial", "am"), (3, 1): ("No aplica", "gr")}, despues=2))
A.append(Paragraph("Parcial: cubierto solo en parte. Bloqueado: no se pudo ejecutar; no hay casos así. No aplica: fuera del alcance de esta HT.", NOT))
A.append(Paragraph("Pendientes", SEC))
A.append(tabla([
    ["#", "Pendiente", "Responsable", "¿Bloquea?"],
    ["1", "Confirmar el alcance de HT-92 (OBS-34) y decidir OBS-35 y OBS-38.", "PO", "No"],
    ["2", "Al desplegar, correr auditar-justificaciones-alarma.ts en producción y acordar la corrección (OBS-36).", "PO y Dev", "No"],
    ["3", "Decidir si OBS-19 y OBS-26 se corrigen ahora y asignar responsables.", "PO", "No"],
    ["4", "Cargar el .env en el spec de migraciones (OBS-37) y corregir el tipo en el spec de HU-35 (OBS-39).", "Dev", "No"],
    ["5", "Cambiar los estados de las subtareas en Jira según la sección 1.", "QA", "No"],
], [0.8, 13.2, 2.1, 1.7], negrita=()))

doc = BaseDocTemplate(str(SALIDA), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.5 * cm, bottomMargin=1.55 * cm,
                      title="Informe QA HT-92", author="Aseguramiento de Calidad (QA)")
doc.addPageTemplates([PageTemplate(id="p", frames=[Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, 0, 0, 0, 0)], onPage=marco)])
doc.build(A, canvasmaker=Numerado)
print(SALIDA)

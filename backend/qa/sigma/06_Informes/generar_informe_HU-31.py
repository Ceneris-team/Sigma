"""Genera el informe de QA de HU-31 (SIG-92, subtarea SIG-437) desde los JSON de Jest, la RTM y las capturas.

Uso, desde esta carpeta:  py -3 generar_informe_HU-31.py
Sale como BORRADOR mientras DEF-22 siga abierto.
"""
import json
from pathlib import Path
from xml.sax.saxutils import escape

import openpyxl
from PIL import Image as PILImage
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfgen import canvas as canvas_mod
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (Image, KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table,
                                TableStyle)

HERE = Path(__file__).resolve().parent
QA = HERE.parent
EV = QA / "03_Evidencias/HU-31"
DATE = "20/11/2026"
VERSION = "v0.1 borrador"
OUT = HERE / "Informe_QA_HU-31_2026-11-20_borrador.pdf"
RESP = "Jorge Luis Sacayco Rojas"
W = A4[0] - 3.2 * cm

BLUE = colors.HexColor("#1F3A5F")
GRAY = colors.HexColor("#5B6770")
LINE = colors.HexColor("#D5DBE1")
ALT = colors.HexColor("#F4F6F8")
TAGS = {
    "verde": ("#1E7B4A", "#E3F3EA"), "ambar": ("#9A5B00", "#FFF4DE"), "rojo": ("#8A2D2D", "#F8E7E7"),
    "azul": ("#33536F", "#E6EEF5"), "gris": ("#4B5563", "#ECEEF1"),
}
TAG_DE = {
    "Listo": "verde", "Aprobado": "verde", "Cumple": "verde", "Cerrado": "verde",
    "En curso": "ambar", "PO": "ambar", "Parcial": "ambar", "Informativo": "ambar", "Pendiente": "ambar",
    "Fallido": "rojo", "Abierto": "rojo", "Sí": "rojo", "No cumple": "rojo",
    "Dev": "azul", "QA": "azul",
    "No aplica": "gris", "Por hacer": "gris", "No probado": "gris", "No": "gris",
}

fonts = Path("C:/Windows/Fonts")
normal, bold, italic = "Helvetica", "Helvetica-Bold", "Helvetica-Oblique"
if (fonts / "segoeui.ttf").exists():
    normal, bold, italic = "Segoe", "SegoeBold", "SegoeItalic"
    for name, filename in [(normal, "segoeui.ttf"), (bold, "segoeuib.ttf"), (italic, "segoeuii.ttf")]:
        pdfmetrics.registerFont(TTFont(name, str(fonts / filename)))
    pdfmetrics.registerFontFamily(normal, normal=normal, bold=bold, italic=italic)


def p(text, size=9, color=colors.black, strong=False, center=False, markup=False):
    texto = str(text) if markup else escape(str(text))
    return Paragraph(texto, ParagraphStyle("t", fontName=bold if strong else normal, fontSize=size,
                                           leading=size * 1.25, textColor=color,
                                           alignment=TA_CENTER if center else 0, splitLongWords=False))


def title(text):
    out = p(text, 11.5, BLUE, True)
    out.style.spaceBefore = 8
    out.style.spaceAfter = 4
    out.style.keepWithNext = True
    return out


def table(headers, rows, widths, tag_cols=(), first_bold=True, size=8.2):
    data = [[p(h, size, colors.white, True) for h in headers]]
    estilos = [
        ("BACKGROUND", (0, 0), (-1, 0), BLUE),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, ALT]),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LINEBELOW", (0, 1), (-1, -1), .25, LINE),
    ]
    for r, row in enumerate(rows, 1):
        celdas = []
        for c, v in enumerate(row):
            if c in tag_cols and v in TAG_DE:
                fg, bg = TAGS[TAG_DE[v]]
                celdas.append(p(v, size, colors.HexColor(fg), True, center=True))
                estilos.append(("BACKGROUND", (c, r), (c, r), colors.HexColor(bg)))
            else:
                celdas.append(p(v, size, colors.black, first_bold and c == 0))
        data.append(celdas)
    out = Table(data, colWidths=[W * v / sum(widths) for v in widths], repeatRows=1)
    out.setStyle(TableStyle(estilos))
    return out


def banner(canvas, pagina, total):
    w, h = A4
    canvas.saveState()
    canvas.setFillColor(BLUE)
    canvas.rect(0, h - 1.05 * cm, w, 1.05 * cm, fill=1, stroke=0)
    canvas.setFillColor(colors.white)
    canvas.setFont(bold, 9)
    canvas.drawString(1.6 * cm, h - 18, "PLATAFORMA SAN MARTIN · Informe de QA")
    canvas.setFont(normal, 8.2)
    canvas.drawRightString(w - 1.6 * cm, h - 18, "HU-31 · Evidencia de SIG-437")
    canvas.setStrokeColor(LINE)
    canvas.line(1.6 * cm, 34, w - 1.6 * cm, 34)
    canvas.setFillColor(GRAY)
    canvas.drawString(1.6 * cm, 22, f"Informe QA HU-31 · {VERSION} · {DATE} · {RESP}, Aseguramiento de Calidad (QA)")
    canvas.drawRightString(w - 1.6 * cm, 22, f"Pág. {pagina} de {total}")
    canvas.restoreState()


def captura(encabezado, png, ev_id, html, ancho=1.0, alto_max=230):
    with PILImage.open(png) as img:
        aw, ah = img.size
    esc = min(W * ancho / aw, alto_max / ah)
    imagen = Image(str(png), aw * esc, ah * esc)
    imagen.hAlign = "CENTER"
    return KeepTogether([p(encabezado, 8.6, colors.black, markup=True), Spacer(1, 3), imagen,
                         p(f"{ev_id}. HTML completo: {html}", 7.8, GRAY), Spacer(1, 7)])


def kpis(valores):
    celdas = []
    for numero, texto, tono in valores:
        fg = TAGS[tono][0]
        celdas.append([p(numero, 20, colors.HexColor(fg), True, center=True), p(texto, 7.8, GRAY, center=True)])
    t = Table([[c[0] for c in celdas], [c[1] for c in celdas]], colWidths=[W / 5] * 5)
    t.setStyle(TableStyle([
        ("BOX", (i, 0), (i, 1), .5, LINE) for i in range(5)] + [
        ("BACKGROUND", (0, 0), (-1, -1), ALT), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, 0), 8), ("BOTTOMPADDING", (0, 1), (-1, 1), 8)]))
    return t


def recuadro(titulo, lineas, tono):
    fg, bg = TAGS[tono]
    filas = [[p(titulo, 9.5, colors.HexColor(fg), True)]] + [[p(l, 8.4, markup=True)] for l in lineas]
    t = Table(filas, colWidths=[W])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(bg)),
                           ("LINEBEFORE", (0, 0), (0, -1), 3, colors.HexColor(fg)),
                           ("LEFTPADDING", (0, 0), (-1, -1), 8), ("TOPPADDING", (0, 0), (-1, -1), 2),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
    return t


def resumen_jest(ruta):
    j = json.loads(ruta.read_text(encoding="utf-8"))
    por_archivo = {}
    for s in j["testResults"]:
        f = sum(a["status"] == "failed" for a in s["assertionResults"])
        if f:
            por_archivo[Path(s["name"].replace("\\", "/")).name] = f
    return {"ok": j["numPassedTests"], "fallos": j["numFailedTests"], "omitidas": j["numPendingTests"],
            "porhacer": j["numTodoTests"], "archivos": por_archivo}


def main():
    jest = json.loads((EV / "Jest_HU-31.json").read_text(encoding="utf-8"))
    jest_ok, jest_n = jest["numPassedTests"], jest["numTotalTests"]
    assert jest_ok == jest_n == 19, (jest_ok, jest_n)
    pw_ok, pw_n = 9, 9  # EV/playwright/index.html: 9 de 9
    sin, con = resumen_jest(EV / "Regresion_sin-base.json"), resumen_jest(EV / "Regresion_con-base.json")
    assert sin["archivos"] == {"endpoints-publicos.spec.ts": 2, "analisis-datos.parser.spec.ts": 1}, sin["archivos"]
    assert con["archivos"].get("endpoints-publicos.spec.ts") == 2 and con["fallos"] == 103, con
    rtm = openpyxl.load_workbook(QA / "05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx", read_only=True)
    reqs = [row for row in rtm["RTM"].values if row[3] == "SIG-92"]
    rtm.close()
    assert len(reqs) == 4 and all(r[9] == "Aprobado" for r in reqs)

    s = [
        p("HU-31 · Firmar documentos y verificar su integridad", 17, BLUE, True),
        p("Proyecto Plataforma San Martin (tablero SIG) · Local: base sigma_qa_hu31 (aparte), API :3011 y web :3012, espacio QA31A, "
          f"roles supervisor y monitorista · Fecha {DATE}", 8.2, GRAY),
        p("Rama revisada: qa_jorge 98f036fe (= origin/develop, commit de serujos del 20/11/2026) · Revisa: Product Owner · "
          "BORRADOR: DEF-22 sigue abierto", 8.2, GRAY),
        Spacer(1, 8),
    ]
    vfg, vbg = TAGS["rojo"]
    vt = Table([[p("NO APTO<br/>(borrador)", 12, colors.white, True, center=True, markup=True),
                 p("Los 3 criterios de aceptación se cumplen: 12 de 12 casos aprobados en API y pantalla, sin defectos del producto en las "
                   "funciones de HU-31. La regresión halló <b>1 defecto (DEF-22, Media)</b>: el endpoint público de verificación no está en la "
                   "lista blanca de endpoints-publicos.spec.ts y el CI queda en rojo. Pasa a APTO al corregirlo y reaprobar RG-080 y RG-081. "
                   "<b>2 observaciones necesitan decisión del PO</b> (OBS-69, OBS-70).", 8.8, markup=True)]],
               colWidths=[W * .26, W * .74])
    vt.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(vfg)),
                            ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(vbg)),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 9),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 9), ("LEFTPADDING", (1, 0), (1, 0), 9)]))
    s += [vt, Spacer(1, 7), kpis([
        ("12 / 12", "casos funcionales aprobados", "verde"),
        ("1 / 0", "defectos del producto abiertos / cerrados", "rojo"),
        (f"{jest_ok + pw_ok}", f"pruebas automatizadas aprobadas ({jest_ok} Jest + {pw_ok} Playwright)", "verde"),
        ("4 / 4", "requisitos aprobados (RTM); RQ-68 con DEF-22", "ambar"),
        ("6", "observaciones (2 para el PO, 3 para Dev, 1 para QA)", "ambar"),
    ])]

    s += [title("1. Subtareas y estado propuesto"), table(["Subtarea", "Tarea", "Estado", "Fundamento"], [
        ["SIG-434", "HU-31-T01 Guardar el hash SHA-256 del PDF con su firma", "Listo",
         "CA-1: CP-175, CP-176 y CP-183 aprobados; el hash guardado coincide con el PDF firmado."],
        ["SIG-435", "HU-31-T02 Incluir el QR o enlace de verificación en el PDF", "Listo",
         "CA-2: CP-177, CP-178 y CP-183 aprobados. Enlace clicable e impreso; sin QR (OBS-69)."],
        ["SIG-436", "HU-31-T03 Publicar la consulta de integridad del documento", "En curso",
         "CA-3 cumple (CP-179 a CP-182), pero DEF-22 deja el CI en rojo. Vuelve a Listo al corregirlo."],
        ["SIG-437", "Validar criterios, flujos y errores; registrar evidencias y defectos", "Listo",
         "QA terminó: pruebas ejecutadas, evidencias y defectos registrados, e informe adjunto en esta subtarea."],
    ], [.85, 2.45, .7, 3.2], tag_cols=(2,))]

    s += [Spacer(1, 8), recuadro("2. Fallos previos y cómo se resolvieron · 1 defecto del producto", [
        "<b>Producto (DEF-22, SIG-436).</b> <i>Síntoma:</i> la regresión falla 2 pruebas de endpoints-publicos.spec.ts en las dos "
        "configuraciones; sobra «POST /verificar-documento/:token». <i>Causa:</i> 98f036fe añadió VerificarDocumentoController con "
        "@Public() y no lo declaró en LISTA_BLANCA (mismo patrón de un defecto de HU-18, ya cerrado). <i>Solución:</i> agregarlo a LISTA_BLANCA y al "
        "arreglo de «los públicos que escriben». El endpoint debe seguir público (CA-3). <b>Abierto.</b>",
        "<b>Pruebas (Jest, ensayo).</b> <i>Síntoma:</i> CP-HU31-03 falló una vez. <i>Causa:</i> la aserción buscaba el texto del enlace "
        "sin descomprimir el flujo del PDF. <i>Solución:</i> se corrigió la prueba, no el producto; corrida oficial 19 de 19.",
        "<b>Entorno.</b> <i>Síntoma:</i> el primer login de Playwright excedió 30 s y la regresión completa dio 102 timeouts de 5 s. "
        "<i>Causa:</i> compilación inicial de Next en modo dev y carga de la máquina con API, web y base a la vez. "
        "Las 4 suites afectadas pasan 189 de 189 en aislado (OBS-73).",
    ], "rojo")]

    s += [title("3. Cobertura por criterio de aceptación"), table(
        ["Criterio", "Requisito verificado", "Casos", "Resultado", "Obs."],
        [[f"CA-{i}" if i < 4 else "Transversal", f"{r[0]} · {r[1]}", r[6], r[9],
          {1: "OBS-70", 2: "OBS-69, OBS-72", 3: "DEF-22; OBS-71", 4: "—"}[i]] for i, r in enumerate(reqs, 1)] +
        [["Transversal", "Regresión del backend: por defecto y con base (RG-080, RG-081) y en aislado (RG-082)",
          "RG-080, RG-081, RG-082", "Fallido", "DEF-22; OBS-73"]],
        [.85, 3.4, 1.45, .85, 1.15], tag_cols=(3,), size=7.9)]

    s += [title("4. Herramientas y tipo de prueba"), table(["Herramienta", "¿Se usó?", "Tipo de prueba", "Por qué", "Resultado"], [
        ["Jest + PostgreSQL", "Sí", "API, reglas y seguridad",
         "Servicio real contra tablas reales en una transacción que se deshace; trigger de inmutabilidad; permisos con el guard real.",
         f"{jest_ok} aprobadas · {jest_n - jest_ok} fallidas"],
        ["Playwright 1.56 (Edge)", "Sí", "UI y HTTP real",
         "Firmar desde la pantalla, descargar, abrir el enlace sin sesión, PDF íntegro y alterado, 401 y 403.",
         f"{pw_ok} aprobadas · {pw_n - pw_ok} fallidas"],
        ["Jest (npm run test:ci)", "Sí", "Regresión · por defecto", "Configuración del CI, sin DATABASE_URL.",
         f"{sin['ok']} aprobadas · {sin['fallos']} fallidas"],
        ["Jest --runInBand", "Sí", "Regresión · con base", "DATABASE_URL de sigma_qa_hu31, en serie.",
         f"{con['ok']} aprobadas · {con['fallos']} fallidas"],
        ["Jest (4 suites aisladas)", "Sí", "Regresión · repetición", "Las suites con timeout, sin carga.", "189 aprobadas · 0 fallidas"],
        ["k6 / Locust / ZAP / axe", "No", "Carga, seguridad y accesibilidad",
         "Ningún criterio las pide; la falta de límite de peticiones queda como OBS-71.", "No aplica"],
    ], [1.35, .6, 1.2, 2.75, 1.45], tag_cols=(4,), size=7.9)]
    s += [p(f"Desglose de la regresión. Por defecto ({sin['omitidas']} omitidas por no haber DATABASE_URL): endpoints-publicos.spec.ts 2 (DEF-22) y "
            f"analisis-datos.parser.spec.ts 1 (timeout de 5 s por carga, OBS-73). Con base ({con['omitidas']} omitidas): endpoints-publicos.spec.ts 2 (DEF-22), "
            "qa-ht03-acceso-espacio.spec.ts 92, analisis-datos-veredicto.spec.ts 8 y analisis-datos-migraciones.spec.ts 1 (todas timeouts por carga, "
            "previas a HU-31, OBS-73). <b>La regresión no queda en verde en ninguna configuración; el PO decide si DEF-22 se corrige ahora o después.</b>",
            8, markup=True)]

    s += [title("5. Evidencias: captura del HTML que generó cada herramienta"),
          captura(f"<b>Jest</b> · <font color='#1E7B4A'><b>{jest_ok} aprobadas · 0 fallidas</b></font> · tabla de casos",
                  EV / "EV-HU31-09_captura-informe-jest.png", "EV-HU31-09",
                  "QA/03_Evidencias/HU-31/Jest_HU-31_reporte.html", ancho=.85, alto_max=210),
          captura(f"<b>Playwright</b> · <font color='#1E7B4A'><b>{pw_ok} aprobadas · 0 fallidas</b></font> · lista completa",
                  EV / "EV-HU31-10_captura-informe-playwright.png", "EV-HU31-10",
                  "QA/03_Evidencias/HU-31/playwright/index.html", ancho=.72, alto_max=280),
          captura("<b>Pantalla</b> · página pública sin sesión: «Documento íntegro» para el PDF firmado (la burbuja «Issue» es de Next en modo dev)",
                  EV / "EV-CP-HU31-21b_integro.png", "EV-CP-182b",
                  "QA/03_Evidencias/HU-31/playwright/index.html", ancho=.7, alto_max=210),
          p("Regresión: JSON y log de cada corrida en QA/03_Evidencias/HU-31/ (Regresion_sin-base.json y .log, Regresion_con-base.json y .log).",
            7.8, GRAY)]

    filas_obs = [
        ["DEF-22", "Abierto. La lista blanca de endpoints-publicos.spec.ts no incluye POST /verificar-documento/:token: CI en rojo (SIG-436).", "Dev"],
        ["OBS-69", "El PDF trae enlace clicable e impreso, sin código QR. El criterio dice «QR o enlace»: cumple. ¿Basta o se quiere QR?", "PO"],
        ["OBS-70", "El «sello de tiempo» es la fecha de la base (firmado_en), no un sello de una autoridad externa. ¿Basta como prueba?", "PO"],
        ["OBS-71", "El endpoint público no lleva ThrottlerGuard, a diferencia de /auth/invitaciones/*. Limitar por IP.", "Dev"],
        ["OBS-72", "Sin APP_URL en producción firmar responde 503. Confirmar APP_URL al desplegar; producción aún no incluye 98f036fe.", "Dev"],
        ["OBS-73", "Regresión con 102 timeouts de 5 s por carga de la máquina; 189 de 189 en aislado. Repetir sin otros procesos.", "QA"],
        ["OBS-74", "El commit 98f036fe mezcla HU-31 con fichas, HT-20 y correcciones de QA, y no cita SIG-434 a SIG-437.", "Dev"],
    ]
    s += [title("6. Observaciones (no cambian el estado)"),
          table(["ID", "Observación", "Decide"], filas_obs, [.8, 5.7, .7], tag_cols=(2,), size=7.9)]

    s += [title("7. Conclusión y pendientes"),
          p("<b>NO APTO (borrador).</b> Los 3 criterios se cumplen y SIG-434, SIG-435 y SIG-437 pasan a Listo; SIG-436 queda En curso por DEF-22. "
            "No hay entregas pendientes: es un defecto del producto.", 9, markup=True),
          Spacer(1, 4),
          table(["Tema", "Estado", "Qué significa"], [
              ["Criterios CA-1 a CA-3", "Cumple", f"12 de 12 casos; {jest_ok + pw_ok} pruebas automatizadas en verde."],
              ["Regresión por defecto (CI)", "Fallido", f"{sin['ok']} aprobadas, {sin['fallos']} fallidas: DEF-22 (2) y un timeout por carga (1)."],
              ["Regresión con base", "Fallido", f"{con['ok']} aprobadas, {con['fallos']} fallidas: DEF-22 (2) y 101 timeouts por carga, previos a HU-31."],
              ["Decisiones de alcance", "Pendiente", "QR y sello de tiempo de terceros (OBS-69, OBS-70)."],
          ], [1.7, .8, 4.7], tag_cols=(1,), size=7.9),
          Spacer(1, 4),
          table(["No se probó", "Estado", "Por qué", "Qué falta"], [
              ["Producción y otros navegadores", "No aplica", "La subtarea pide entorno local; solo Edge. Producción no incluye 98f036fe", "Probar al desplegar con APP_URL definido"],
              ["Carga sobre el endpoint público", "No aplica", "No la pide la subtarea", "Meta del PO si se quiere (OBS-71)"],
              ["Regresión completa sin carga", "Parcial", "Se corrió con API y web encendidos", "Repetirla sola (OBS-73)"],
          ], [1.9, .95, 2.3, 2.05], tag_cols=(1,), size=7.9),
          p("Parcial: se probó con una limitación. No aplica: no lo pide la subtarea.", 7.8, GRAY),
          Spacer(1, 4),
          table(["#", "Pendiente", "Responsable", "¿Bloquea?"], [
              ["1", "Corregir DEF-22: agregar POST /verificar-documento/:token a LISTA_BLANCA en endpoints-publicos.spec.ts (SIG-436).", "Dev", "Sí"],
              ["2", "QA reaprueba RG-080 y RG-081 tras la corrección y emite la versión final de este informe.", "QA", "Sí"],
              ["3", "Decidir si DEF-22 se corrige ahora o después, y OBS-69 y OBS-70.", "PO", "No"],
              ["4", "Atender OBS-71, OBS-72 y OBS-74.", "Dev", "No"],
              ["5", "Cambiar los estados de las subtareas en Jira según la sección 1.", "QA", "No"],
          ], [.35, 5.0, .95, .8], tag_cols=(2, 3), first_bold=False, size=7.9)]

    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.6 * cm,
                            bottomMargin=1.6 * cm, title="Informe QA HU-31", author=RESP)
    doc.build(s, canvasmaker=CanvasNumerado)
    print(OUT)


class CanvasNumerado(canvas_mod.Canvas):
    """Dibuja banda y pie al final, cuando ya se conoce el total de páginas."""

    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self._paginas = []

    def showPage(self):
        self._paginas.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        total = len(self._paginas)
        for estado in self._paginas:
            self.__dict__.update(estado)
            banner(self, self._pageNumber, total)
            super().showPage()
        super().save()


if __name__ == "__main__":
    main()

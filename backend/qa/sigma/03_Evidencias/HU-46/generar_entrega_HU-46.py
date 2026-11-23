"""Genera la nota de entrega de HU-46 · SIG-594 (T01), SIG-595 (T02) y SIG-596 (T03).
Mismo formato que las entregas de HU-11, HU-34 y HT-21, en versión corta. Uso, desde esta carpeta:
    py generar_entrega_HU-46.py
Lee las capturas captura-sig59*.jpg de esta carpeta (localhost, 18/11/2026).
"""
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas as canvas_mod
from reportlab.platypus import Image, KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

HERE = Path(__file__).resolve().parent
DATE = "18/11/2026"
OUT = HERE / "Entrega_desarrollo_HU-46_2026-11-18.pdf"
RESP = "Jorge Luis Sacayco Rojas"
COMMITS = "0dff22c8 (SIG-594), b65b07fe (SIG-595) y e68f09a0 (SIG-596)"
W = A4[0] - 3.2 * cm

BLUE = colors.HexColor("#1F3A5F")
GRAY = colors.HexColor("#5B6770")
LINE = colors.HexColor("#D5DBE1")
ALT = colors.HexColor("#F4F6F8")
TAGS = {
    "verde": ("#1E7B4A", "#E3F3EA"), "ambar": ("#9A5B00", "#FFF4DE"), "rojo": ("#8A2D2D", "#F8E7E7"),
    "gris": ("#4B5563", "#ECEEF1"),
}
TAG_DE = {"PASA": "verde", "Listo": "verde", "Por hacer": "gris", "No evaluada": "gris", "Abierta": "ambar"}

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
                celdas.append(p(v, size, colors.black, first_bold and c == 0, markup=True))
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
    canvas.drawString(1.6 * cm, h - 18, "PLATAFORMA SAN MARTIN · Entrega de desarrollo")
    canvas.setFont(normal, 8.2)
    canvas.drawRightString(w - 1.6 * cm, h - 18, "HU-46 · SIG-594, SIG-595 y SIG-596")
    canvas.setStrokeColor(LINE)
    canvas.line(1.6 * cm, 34, w - 1.6 * cm, 34)
    canvas.setFillColor(GRAY)
    canvas.drawString(1.6 * cm, 22, f"Entrega HU-46 · v1.0 · {DATE} · {RESP}")
    canvas.drawRightString(w - 1.6 * cm, 22, f"Pág. {pagina} de {total}")
    canvas.restoreState()


def recuadro(titulo, lineas, tono):
    fg, bg = TAGS[tono]
    filas = [[p(titulo, 9.5, colors.HexColor(fg), True)]] + [[p(l, 8.6, markup=True)] for l in lineas]
    t = Table(filas, colWidths=[W])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(bg)),
                           ("LINEBEFORE", (0, 0), (0, -1), 3, colors.HexColor(fg)),
                           ("LEFTPADDING", (0, 0), (-1, -1), 8), ("TOPPADDING", (0, 0), (-1, -1), 2),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
    return t


def imagen(nombre, ancho):
    img = Image(str(HERE / nombre))
    escala = ancho / img.imageWidth
    img.drawWidth, img.drawHeight = img.imageWidth * escala, img.imageHeight * escala
    return img


def par_capturas(izq, der, pie_izq, pie_der):
    t = Table([[imagen(izq, W * .48), imagen(der, W * .48)],
               [p(pie_izq, 7.6, GRAY, center=True), p(pie_der, 7.6, GRAY, center=True)]],
              colWidths=[W * .5, W * .5])
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("ALIGN", (0, 0), (-1, -1), "CENTER")]))
    return KeepTogether([t])


def main():
    s = [
        p("HU-46 · Administrar las organizaciones desde el panel de Ceneris", 17, BLUE, True),
        p(f"Nota de entrega de SIG-594, SIG-595 y SIG-596 · Fecha {DATE} · Rama jorge, commits {COMMITS}", 8.2, GRAY),
        p("Historia SIG-132 (código anterior HU-SA56) · Super-admin de Ceneris = rol owner · "
          "SIG-597 (verificación de criterios) no se evalúa aquí", 8.2, GRAY),
        Spacer(1, 8),
    ]
    vfg, vbg = TAGS["verde"]
    vt = Table([[p("SIG-594, SIG-595<br/>Y SIG-596 PASAN", 12, colors.white, True, center=True, markup=True),
                 p("El owner tiene en <b>/organizaciones</b> todos los tenants con plan, estado y uso, filtrables por "
                   "texto, plan, estado y tipo. Puede <b>cambiar el plan, suspender y reactivar</b> con motivo obligatorio; "
                   "cada operación queda en <b>auditoria_acciones</b> (inmutable) y la suspensión corta el acceso al momento. "
                   "Sobre el listado ve <b>tenants activos, MRR y churn</b> con los últimos seis meses. "
                   "40 pruebas unitarias en verde; verificado en API y navegador.", 8.8, markup=True)]],
               colWidths=[W * .26, W * .74])
    vt.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(vfg)),
                            ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(vbg)),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 9),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 9), ("LEFTPADDING", (1, 0), (1, 0), 9)]))
    s += [vt]

    s += [title("1. Subtareas: estado en Jira"), table(["Subtarea", "Nombre", "Pasa a", "Qué se entregó"], [
        ["SIG-594<br/>HU-46-T01", "Consultar y filtrar organizaciones en el panel Ceneris", "Listo",
         "GET /organizaciones (solo owner, 403 al resto) con plan, estado, tipo, usuarios/cupo, subproyectos y último "
         "acceso; filtros q, plan, estado y tipo. Página /organizaciones y acceso desde el selector."],
        ["SIG-595<br/>HU-46-T02", "Cambiar planes y suspender o reactivar tenants con auditoría", "Listo",
         "PATCH :id/plan, POST :id/suspender y :id/reactivar, GET :id/auditoria. Migración 0133: la suspensión va en "
         "columnas propias porque el trigger de 0117 pisa organizaciones.estado."],
        ["SIG-596<br/>HU-46-T03", "Mostrar MRR, churn y tenants activos", "Listo",
         "GET /organizaciones/indicadores?meses=6. Migración 0134: historial organizaciones_actividad, llenado por "
         "trigger, para el churn por mes. Precios en PRECIOS_PLANES_MENSUALES (ver OBS-HU46-01)."],
        ["SIG-597<br/>HU-46-T04", "Validar criterios, flujos y errores; registrar evidencias", "Por hacer",
         "Corresponde a QA. Esta nota y sus capturas sirven de insumo."],
    ], [1.0, 2.2, .8, 4.2], tag_cols=(2,))]

    s += [title("2. Criterios de aceptación"), table(["CA", "Criterio", "Evidencia", "Resultado"], [
        ["1", "Puedo consultar y filtrar el listado de tenants",
         "5 organizaciones; «qa» deja 2 de 5; sin tildes ni mayúsculas («martín» encuentra San Martín). "
         "Administrador: 403; sin sesión: 401; tipo inválido: 400.", "PASA"],
        ["2", "Puedo cambiar el plan, suspender o reactivar un tenant y cada operación queda auditada",
         "QA08A suspendida: su usuario recibe 401 «La organización … está suspendida»; reactivada vuelve a 200. "
         "Repetir la operación: 409; plan inexistente: 422. Historial con motivo, autor, IP y fecha.", "PASA"],
        ["3", "Puedo consultar los indicadores de MRR, churn y tenants activos",
         "5 activos; churn de octubre 0 % (0 de 2) y en curso 0 % (0 de 3); tabla de 6 meses. "
         "MRR «—» en local por falta de precios (OBS-HU46-01).", "PASA"],
    ], [.4, 2.4, 4.4, .8], tag_cols=(3,))]

    s += [title("3. Capturas (localhost, 18/11/2026)")]
    s += [par_capturas("captura-sig594-listado-filtrado.jpg", "captura-sig596-indicadores.jpg",
                       "SIG-594 · Búsqueda «qa»: 2 de 5, con sus acciones.",
                       "SIG-596 · Tenants activos, MRR, churn y últimos 6 meses."), Spacer(1, 6)]
    s += [par_capturas("captura-sig595-suspender.jpg", "captura-sig595-historial.jpg",
                       "SIG-595 · Suspender pide motivo y avisa del corte de acceso (no se confirmó).",
                       "SIG-595 · Historial auditado de QA08A: dos suspensiones y dos reactivaciones.")]

    s += [title("4. Pruebas"), table(["Ejecución", "Resultado"], [
        ["Jest · módulo organizaciones (listado, operaciones con transacción simulada, indicadores)", "40/40"],
        ["Jest · auth, usuarios y migraciones tras el bloqueo por suspensión", "71 pasan, 0 fallan"],
        ["Trigger de 0134 en transacción revertida: suspender y cambiar plan registran; renombrar no", "Correcto"],
        ["tsc y ESLint de backend y frontend en lo tocado", "Sin errores"],
    ], [6.4, 1.6], first_bold=False)]

    s += [title("5. Observaciones y pendientes")]
    s += [recuadro("OBS-HU46-01 · Precios de los planes · Media · Decide: Product Owner · Abierta", [
        "No existían. El MRR usa PRECIOS_PLANES_MENSUALES y MONEDA_PLANES (PEN por defecto) en el servidor; sin ellos "
        "el panel muestra «—» con un aviso. Hace falta el precio mensual de cada plan. El cálculo con precios solo está "
        "probado en pruebas unitarias.",
    ], "ambar"), Spacer(1, 5)]
    s += [recuadro("Alcance y pendientes", [
        "El churn anterior al 18/11/2026 está subestimado: 0134 no tiene historia previa y toma el estado de ese día. "
        "El MRR de meses pasados usa los precios actuales.",
        "Solo existe el plan «estandar» en local: el cambio de plan exitoso se probó en pruebas unitarias.",
        "<b>Pendiente:</b> push de jorge y PR; aplicar 0133 y 0134 en cada entorno antes de desplegar (sin 0133 toda "
        "petición autenticada da 500); SIG-597 (QA).",
    ], "gris")]

    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.6 * cm,
                            bottomMargin=1.6 * cm, title="Entrega de desarrollo HU-46", author=RESP)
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

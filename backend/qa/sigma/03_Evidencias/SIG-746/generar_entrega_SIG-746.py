"""Genera la nota de entrega de desarrollo de SIG-746 (HU-18) para QA (SIG-814).

Uso, desde esta carpeta:  py generar_entrega_SIG-746.py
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
QA = HERE.parent.parent
EV = HERE
DATE = "16/11/2026"
OUT = HERE / "Entrega_desarrollo_SIG-746_2026-11-16.pdf"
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
    "Listo": "verde", "Aprobado": "verde", "Aceptado": "verde", "Permitido": "verde", "Cumple": "verde",
    "En curso": "ambar", "PO": "ambar", "Parcial": "ambar",
    "Fallido": "rojo", "Abierto": "rojo",
    "Rechazado 400": "azul", "Rechazado 409": "azul", "Rechazado 403/404": "azul", "Dev": "azul", "QA": "azul",
    "Cerrado": "verde", "No aplica": "gris", "Por hacer": "gris", "Pendiente": "gris", "Bloqueado": "gris",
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
    canvas.drawString(1.6 * cm, h - 18, "PLATAFORMA SAN MARTIN · Entrega de desarrollo")
    canvas.setFont(normal, 8.2)
    canvas.drawRightString(w - 1.6 * cm, h - 18, "SIG-746 · Para QA (SIG-814)")
    canvas.setStrokeColor(LINE)
    canvas.line(1.6 * cm, 34, w - 1.6 * cm, 34)
    canvas.setFillColor(GRAY)
    canvas.drawString(1.6 * cm, 22, f"Entrega SIG-746 · v1.0 · {DATE} · {RESP}, desarrollo")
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
    filas = [[p(titulo, 9.5, colors.HexColor(fg), True)]] + [[p(l, 8.6, markup=True)] for l in lineas]
    t = Table(filas, colWidths=[W])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(bg)),
                           ("LINEBEFORE", (0, 0), (0, -1), 3, colors.HexColor(fg)),
                           ("LEFTPADDING", (0, 0), (-1, -1), 8), ("TOPPADDING", (0, 0), (-1, -1), 2),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
    return t





TAG_DE.update({"Desarrollado": "azul", "Por probar": "gris", "Geampi": "azul"})


def main():
    jest = json.loads((EV / "jest-simulacion.json").read_text(encoding="utf-8"))
    por = {Path(r["name"]).name: (sum(a["status"] == "passed" for a in r["assertionResults"]), len(r["assertionResults"]))
           for r in jest["testResults"]}
    u_ok, u_tot = por["analisis-datos-simulacion.spec.ts"]
    i_ok, i_tot = por["analisis-datos-simulacion.integration.spec.ts"]
    c_ok, c_tot = por["qa-cp028-export-alarmas.spec.ts"]
    total, aprob = jest["numTotalTests"], jest["numPassedTests"]
    obs = openpyxl.load_workbook(QA / "04_Defectos/Registro_de_Defectos.xlsx", read_only=True)["Observaciones"]
    fila = next(r for r in obs.values if r[0] == "OBS-68")

    s = [
        p("SIG-746 · HU-18 · Simular escenario «¿qué pasaría si?»", 17, BLUE, True),
        p(f"Nota de entrega de desarrollo para QA · Fecha {DATE} · Rama jorge sobre 5b414fe5, cambios sin commit",
          8.2, GRAY),
        p("No confundir con HU-18 de SIG-78 (invitaciones) · QA: Geampi (SIG-814)", 8.2, GRAY),
        Spacer(1, 8),
    ]
    vfg, vbg = TAGS["azul"]
    vt = Table([[p("LISTO PARA QA", 12, colors.white, True, center=True),
                 p("SIG-811, SIG-812 y SIG-813 están desarrolladas. <b>Esto no es un informe de QA:</b> son las pruebas del "
                   f"desarrollador ({aprob} de {total} en verde) y lo necesario para que QA ejecute SIG-814. "
                   "Hay una decisión de diseño pendiente del PO (OBS-68).", 8.8, markup=True)]],
               colWidths=[W * .26, W * .74])
    vt.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(vfg)),
                            ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(vbg)),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 9),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 9), ("LEFTPADDING", (1, 0), (1, 0), 9)]))
    s += [vt]

    s += [title("1. Subtareas"), table(["Subtarea", "Tarea", "Estado", "Qué se entrega"], [
        ["SIG-811", "Definir las variables modificables y las reglas de simulación", "Desarrollado",
         "backend/src/modules/monitoreo/analisis-datos-simulacion.ts: variables y reglas del escenario."],
        ["SIG-812", "Implementar el cálculo del escenario sin alterar los datos originales", "Desarrollado",
         "GET /monitoreo/analisis-datos/serie?escenario={…}: calcula con una copia en memoria, no escribe."],
        ["SIG-813", "Crear la interfaz para modificar variables y comparar resultados", "Desarrollado",
         "Botón «Simular escenario», panel con vigente vs. simulado y Excel marcado como simulado."],
        ["SIG-814", "Validar criterios de aceptación, flujos y errores; registrar evidencias y defectos", "Por probar",
         "A cargo de Geampi. Ver secciones 3 a 5."],
    ], [.8, 2.4, .9, 3.2], tag_cols=(2,))]

    s += [title("2. Variables y reglas (SIG-811)"), table(["Variable", "Aplica a", "Regla"], [
        ["Límite inferior, alarma baja, evacuación", "Todos los gases", "Número ≥ 0; vacío = sin límite en el escenario."],
        ["STEL, TWA (8 h)", "Solo gases por exposición (no O₂ ni LEL)", "Número ≥ 0. El TWA se ajusta a la jornada como el vigente."],
        ["Jornada", "Solo gases por exposición", "Entre 1 y 24 h; vacío = horas del Excel."],
        ["Coherencia", "El escenario ya mezclado con lo vigente", "Inferior < superior y alarma baja < evacuación (mismo mensaje que al guardar)."],
        ["No simulables", "—", "Holgura, umbral de cambio, tolerancia de deriva, lecturas y límites del equipo: se rechazan."],
    ], [1.8, 1.9, 3.6], size=8)]

    s += [title("3. Qué debe validar QA por criterio"), table(["Criterio", "Cómo probarlo", "Resultado esperado"], [
        ["CA-01", "Abrir una jornada, pulsar «Simular escenario», cambiar un límite y «Aplicar escenario».",
         "KPI, gráficos, banner y tabla cambian con el escenario; la tabla «Vigente / Simulado» muestra la diferencia."],
        ["CA-02", "Pulsar «Salir de la simulación»; cambiar de gas o fechas durante la simulación.",
         "Vuelven los valores vigentes. En Configuración y en gas_umbrales nada cambió; no hay registros nuevos en auditoría."],
        ["CA-03", "Durante la simulación, en «Alarmas por rango» pulsar «Exportar a Excel». Intentar el «Reporte técnico».",
         "Archivo SIMULADO-…xlsx con «ESCENARIO SIMULADO» y los cambios en cada hoja. El PDF está deshabilitado (OBS-68)."],
        ["Errores", "Alarma baja ≥ evacuación, jornada 30 h, texto en un campo, STEL en O₂ (por API).",
         "Mensaje claro y la serie no cambia. Por API: 400 con el motivo."],
        ["Flujos", "Simular sin permisos de configuración; justificar una hora durante la simulación.",
         "Simular no requiere configurar. En simulación las justificaciones son de solo lectura."],
    ], [.8, 3.0, 3.5], size=8)]
    s += [p("Ejemplo con datos sembrados: SO₂ 06:00–15:59 a 1 ppm con 3 ppm de 06:30 a 06:44 y vigentes 2/5, STEL 5, TWA 2. "
            "Con alarma baja 0,8 las horas fuera pasan de 1 a 10; con jornada 12 h el TWA pasa de 1,05 a 0,87 ppm y su "
            "límite ajustado de 1,4 a 1 ppm.", 8.2, GRAY)]

    s += [title("4. Pruebas del desarrollador (no sustituyen a QA)"), table(["Archivo", "Tipo", "Resultado"], [
        ["analisis-datos-simulacion.spec.ts", "Unitaria (reglas)", f"{u_ok} de {u_tot}"],
        ["analisis-datos-simulacion.integration.spec.ts", "Integración con PostgreSQL y rollback", f"{i_ok} de {i_tot}"],
        ["qa-cp028-export-alarmas.spec.ts", "Regresión del Excel de HU-09", f"{c_ok} de {c_tot}"],
    ], [3.2, 2.6, 1.5], size=8)]
    s += [p("Comando: cd backend && npx jest --runInBand analisis-datos-simulacion qa-cp028 (necesita DATABASE_URL local). "
            "Resultado guardado en QA/03_Evidencias/SIG-746/jest-simulacion.json. Sin probar por el desarrollador: el clic real "
            "de «Exportar a Excel» en simulación.", 8.2, GRAY)]

    s += [title("5. Decisión pendiente del PO"), recuadro(f"{fila[0]} · {fila[8]} · {fila[9]} · Decide: {fila[10]} · {fila[7]}", [
        f"<b>Observación.</b> {escape(fila[3])}",
        f"<b>Sugerencia.</b> {escape(fila[4])}",
        f"<b>Estado actual.</b> {escape(fila[13])}",
    ], "ambar")]
    s += [p("Si el PO no acepta la OBS-68, CA-03 debería registrarse como no cumplido para el PDF.", 8.2, GRAY)]

    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.6 * cm,
                            bottomMargin=1.6 * cm, title="Entrega de desarrollo SIG-746", author=RESP)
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

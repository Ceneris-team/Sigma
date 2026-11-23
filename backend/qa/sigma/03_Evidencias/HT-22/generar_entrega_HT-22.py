"""Genera la nota de entrega de HT-22 · SIG-270 (HT-22-T01) y SIG-271 (HT-22-T02).
Mismo formato que la entrega de HT-21. Uso, desde esta carpeta:  py generar_entrega_HT-22.py
Lee resultados-con-rls.json, resultados-sin-rls.json, resultados-autoprueba.json e
inventario-endpoints.json de esta misma carpeta (salidas de npm run test:ht22).
"""
import json
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfgen import canvas as canvas_mod
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

HERE = Path(__file__).resolve().parent
DATE = "16/11/2026"
OUT = HERE / "Entrega_desarrollo_HT-22_2026-11-16.pdf"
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
TAG_DE = {"PASA": "verde", "NO PASA": "rojo", "Por hacer": "gris", "No evaluada": "gris",
          "Abierto": "rojo", "Abierta": "ambar", "Lectura": "ambar", "Escritura": "rojo"}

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
    canvas.drawRightString(w - 1.6 * cm, h - 18, "HT-22 · SIG-270 y SIG-271")
    canvas.setStrokeColor(LINE)
    canvas.line(1.6 * cm, 34, w - 1.6 * cm, 34)
    canvas.setFillColor(GRAY)
    canvas.drawString(1.6 * cm, 22, f"Entrega HT-22 · v1.0 · {DATE} · {RESP}, Aseguramiento de Calidad")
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


def c(texto):
    return escape(texto)


def leer(nombre):
    return json.loads((HERE / nombre).read_text(encoding="utf-8"))


def main():
    inv = leer("inventario-endpoints.json")
    rls = leer("resultados-con-rls.json")
    sin = leer("resultados-sin-rls.json")
    auto = leer("resultados-autoprueba.json")["resumen"]
    R, S = rls["resumen"], sin["resumen"]
    total = inv["total"]
    gets = inv["porMetodo"]["GET"]
    tablas = f'{inv["tablasSembradas"]}/{inv["tablasConTenant"]}'
    fuera = len(inv["rutasFueraDeControladores"])
    fugas_rls = [f for f in rls["resultados"] if f["veredicto"] != "AISLADO"]
    fugas_sin = [f for f in sin["resultados"] if f["veredicto"] != "AISLADO"]
    ve_2xx = R["endpointsDondeAResponde2xx"]

    s = [
        p("HT-22 · Automatizar las pruebas de aislamiento entre tenants", 17, BLUE, True),
        p(f"Nota de entrega de las subtareas SIG-270 y SIG-271 · Fecha {DATE} · Rama jorge, commit 6fb1c664",
          8.2, GRAY),
        p("Código anterior HT-SA13 · Avance 2 · Plataforma segura y multi-cliente · Depende de HT-21 · "
          "SIG-272: Matías León Pastuzo · SIG-273: Josmer Jáuregui", 8.2, GRAY),
        Spacer(1, 8),
    ]
    vfg, vbg = TAGS["verde"]
    vt = Table([[p("SIG-270 Y SIG-271<br/>PASAN", 12, colors.white, True, center=True, markup=True),
                 p(f"La suite <b>npm run test:ht22</b> inventaría los <b>{total} endpoints</b> registrados, siembra dos tenants "
                   f"en las <b>{tablas} tablas</b> con tenant_id y ataca cada endpoint con datos del otro tenant "
                   f"(<b>{R['intentos']} intentos</b>). Sale con código 1 ante cualquier fuga. En la ejecución del 16/11 "
                   f"detectó <b>{len(fugas_rls)} fuga real con RLS activo</b> (DEF-HT22-01, a corregir por desarrollo). "
                   "SIG-272 y SIG-273 no se evalúan aquí.", 8.8, markup=True)]],
               colWidths=[W * .26, W * .74])
    vt.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(vfg)),
                            ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(vbg)),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 9),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 9), ("LEFTPADDING", (1, 0), (1, 0), 9)]))
    s += [vt]

    s += [title("1. Subtareas: veredicto y justificación"), table(["Subtarea", "Nombre de la subtarea", "Veredicto", "Justificación"], [
        ["SIG-270<br/>HT-22-T01", "Inventariar los endpoints y preparar datos de tenants diferentes", "PASA",
         f"El inventario sale de la app en ejecución: {total} endpoints ({gets} GET, {total - gets} de escritura) y "
         f"{fuera} rutas de Express fuera de él. Los dos tenants quedan sembrados en {tablas} tablas, con un usuario por rol en A."],
        ["SIG-271<br/>HT-22-T02", "Automatizar los intentos de lectura y escritura cruzadas", "PASA",
         f"{R['endpointsProbados']}/{total} endpoints atacados: {R['intentosLectura']} lecturas y {R['intentosEscritura']} "
         f"escrituras cruzadas. La autoprueba detecta {auto['fugas']} accesos del owner a B, y la suite encontró "
         f"DEF-HT22-01: el automatismo detecta y hace fallar."],
        ["SIG-272<br/>HT-22-T03", "Ejecutar la suite en cada PR y hacer fallar CI ante cualquier acceso entre tenants",
         "No evaluada", "A cargo de Matías León Pastuzo. La suite ya devuelve código 1 ante una fuga."],
        ["SIG-273<br/>HT-22-T04", "Verificar los criterios de aceptación y registrar evidencias", "No evaluada",
         "A cargo de Josmer Jáuregui."],
    ], [1.0, 2.3, .9, 4.0], tag_cols=(2,))]

    s += [title("2. Verificación de cada subtarea"), table(["Subtarea", "Qué se verificó", "Esperado", "Obtenido", "Resultado"], [
        ["SIG-270", "Recorre todos los endpoints registrados", "Inventario = rutas de Express",
         f"{total} endpoints; {fuera} fuera del inventario", "PASA"],
        ["SIG-270", "Datos de tenants diferentes en todas las tablas", "Una fila de A y una de B por tabla",
         f"{tablas} tablas sembradas; 0 omitidas", "PASA"],
        ["SIG-270", "A puede usar sus propios datos (control positivo)", "A recibe 2xx con lo suyo",
         f"{ve_2xx} endpoints con 2xx de A", "PASA"],
        ["SIG-271", "Lecturas cruzadas (ruta, query, cuerpo, X-Programa)", "B = lo mismo que algo inexistente",
         f"{R['intentosLectura']} intentos; 0 fugas de lectura con RLS", "PASA"],
        ["SIG-271", "Escrituras cruzadas (huella de B y referencias A→B)", "B no cambia",
         f"{R['intentosEscritura']} intentos; 1 fuga detectada (DEF-HT22-01)", "PASA"],
        ["SIG-271", "El detector reconoce un acceso cruzado (autoprueba)", "Fugas al atacar como owner",
         f"{auto['fugas']} fugas en {auto['endpointsProbados']} GET", "PASA"],
        ["SIG-271", "Falla ante cualquier acceso cruzado", "Código de salida 1", "Código 1 con la fuga de DEF-HT22-01", "PASA"],
    ], [.8, 2.6, 1.9, 2.4, .8], tag_cols=(4,))]
    s += [p("El resultado mide la subtarea (el automatismo), no la seguridad del producto: encontrar DEF-HT22-01 es justo lo "
            "que la suite debía hacer.", 7.8, GRAY)]

    s += [title("3. Defecto encontrado por la suite")]
    s += [recuadro("DEF-HT22-01 · Seguridad · Alta · Responsable: desarrollo · Abierto", [
        f"<b>Endpoint.</b> {c('PATCH /equipo-trabajo/:id/hibrido')}, con RLS activo (como en producción).",
        "<b>Qué pasa.</b> Un lider_proyecto del tenant A cambió el modo híbrido de un usuario del tenant B (B = 200, "
        "id inexistente = 404) y recibió sus datos.",
        f"<b>Causa.</b> {c('EquipoTrabajoService.cambiarHibrido')} busca y actualiza usuarios solo por id. La tabla usuarios "
        "es global (sin tenant_id), así que la RLS de HT-21 no la cubre.",
        "<b>Sugerencia.</b> Exigir que el usuario pertenezca al programa de la petición, como ya hace el listado del mismo servicio.",
        "<b>Impacto en HT-22.</b> Mientras siga abierto, la suite falla; SIG-272 no puede hacerla obligatoria en CI sin corregirlo.",
    ], "rojo")]

    s += [title("4. Ejecuciones (16/11/2026, base desechable sigma_ht22_test)"), table(["Ejecución", "Qué mide", "Resultado"], [
        ["Con RLS (sigma_app)", "Como producción después de HT-21", f"{R['intentos']} intentos · {R['fugas']} fuga · código 1"],
        ["Sin RLS (--sin-rls)", "Solo la capa de aplicación", f"{S['intentos']} intentos · {S['fugas']} fugas"],
        ["Autoprueba (--autoprueba)", "Que el detector reconozca un acceso cruzado", f"{auto['fugas']} fugas · código 0 (esperado)"],
        ["Lint (eslint)", "Archivos nuevos de scripts/ht22", "0 errores"],
    ], [1.6, 2.6, 2.6])]
    s += [p("Comando: cd backend && npm run test:ht22. Resultados en qa/sigma/03_Evidencias/HT-22 "
            "(resultados-*.json, inventario-endpoints.json). Documentación: docs/ht-22-aislamiento-tenants.md.", 7.8, GRAY)]

    s += [title("5. Observaciones y alcance")]
    s += [recuadro(f"OBS-HT22-01 · Capa de aplicación · Media · Decide: Equipo / PO · Abierta", [
        f"Sin RLS aparecen {len(fugas_sin)} fugas que hoy solo tapa la base, entre ellas "
        f"{c('GET /personal/export')}, {c('GET /programas')}, {c('POST /ajustes-descanso')}, "
        f"{c('PATCH /informes/aprobar')} y {c('DELETE /catalogos/opciones/:id')}. Con RLS no son explotables; "
        "quedan como deuda de defensa en profundidad (detalle en resultados-sin-rls.json).",
    ], "ambar"), Spacer(1, 5)]
    s += [recuadro("Límites de cobertura (no son defectos)", [
        f"En {ve_2xx} de {total} endpoints el propio A recibe 2xx y el aislamiento queda demostrado. En los otros "
        f"{total - ve_2xx} el ataque se hace, pero prueba menos: solo owner o reglas de rol (15), programa sin preset "
        "de ficha (28), validaciones que el generador no deduce (≈ 45) y archivos o servicios externos ausentes.",
        "<b>Pendiente:</b> push del commit 6fb1c664 a origin.",
    ], "gris")]

    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.6 * cm,
                            bottomMargin=1.6 * cm, title="Entrega de desarrollo HT-22", author=RESP)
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

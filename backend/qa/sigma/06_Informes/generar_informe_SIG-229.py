"""Genera el informe SIG-229 a partir de la evidencia consolidada y la RTM."""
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
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Image, KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

HERE = Path(__file__).resolve().parent
QA = HERE.parent
EV = QA / "03_Evidencias/SIG-229"
BLUE = colors.HexColor("#1F3A5F")
GREEN = colors.HexColor("#1E7B4A")
AMBER = colors.HexColor("#9A5B00")
GRAY = colors.HexColor("#5B6770")
W = A4[0] - 3.2 * cm
DATE = "13/11/2026"
OUT = HERE / "Informe_QA_SIG-229_2026-11-13.pdf"

fonts = Path("C:/Windows/Fonts")
normal, bold = "Helvetica", "Helvetica-Bold"
if (fonts / "segoeui.ttf").exists():
    normal, bold = "Segoe", "SegoeBold"
    for name, filename in [(normal, "segoeui.ttf"), (bold, "segoeuib.ttf"), ("SegoeItalic", "segoeuii.ttf")]:
        pdfmetrics.registerFont(TTFont(name, str(fonts / filename)))
    pdfmetrics.registerFontFamily(normal, normal=normal, bold=bold, italic="SegoeItalic")


def p(text, size=9, color=colors.black, strong=False, center=False):
    return Paragraph(escape(str(text)), ParagraphStyle("text", fontName=bold if strong else normal,
        fontSize=size, leading=size * 1.2, textColor=color, alignment=TA_CENTER if center else 0,
        splitLongWords=False))


def title(text):
    out = p(text, 11.5, BLUE, True)
    out.style.spaceBefore = 7
    out.style.spaceAfter = 4
    out.style.keepWithNext = True
    return out


def table(headers, rows, widths):
    values = [[p(t, 8.2, colors.white, True) for t in headers]]
    values += [[p(t, 8.2, GREEN if t in ("Listo", "Aprobado") else colors.black,
                 t in ("Listo", "Aprobado")) for t in row] for row in rows]
    out = Table(values, colWidths=[W * v / sum(widths) for v in widths], repeatRows=1)
    out.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), BLUE),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F4F6F8")]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LINEBELOW", (0, 1), (-1, -1), .25, colors.HexColor("#D5DBE1")),
    ]))
    return out


def banner(canvas, doc):
    w, h = A4
    canvas.setFillColor(BLUE)
    canvas.rect(0, h - 1.05 * cm, w, 1.05 * cm, fill=1, stroke=0)
    canvas.setFillColor(colors.white)
    canvas.setFont(bold, 9)
    canvas.drawString(1.6 * cm, h - 18, "Plataforma San Martin · Informe de QA")
    canvas.setFont(normal, 8.2)
    canvas.drawRightString(w - 1.6 * cm, h - 18, "HU-19 · Evidencia de SIG-229")
    canvas.setStrokeColor(colors.HexColor("#D5DBE1"))
    canvas.line(1.6 * cm, 34, w - 1.6 * cm, 34)
    canvas.setFillColor(GRAY)
    canvas.drawString(1.6 * cm, 22, f"Informe QA SIG-229 · v1.0 · {DATE} · Jorge Luis Sacayco Rojas")
    canvas.drawRightString(w - 1.6 * cm, 22, f"Pág. {doc.page} de 4")


def captura(titulo, png, html):
    ruta = EV / png
    with PILImage.open(ruta) as img:
        ancho, alto = img.size
    limite = 185
    escala = min(W / ancho, limite / alto)
    return KeepTogether([p(titulo, 9, BLUE, True), Spacer(1, 4),
                         Image(str(ruta), ancho * escala, alto * escala),
                         p(f"HTML completo · 03_Evidencias/SIG-229/{html}", 7.8, GRAY), Spacer(1, 8)])


def main():
    datos = json.loads((EV / "resultado.json").read_text(encoding="utf-8"))
    rtm = openpyxl.load_workbook(QA / "05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx", read_only=True)
    reqs = [row for row in rtm["RTM"].values if row[3] == "SIG-229"]
    rtm.close()
    assert len(reqs) == 4 and all(row[9] == "Aprobado" for row in reqs)
    assert len(datos["casos"]) == 28
    obs = reqs[3][11]
    regresion = datos["regresion"]
    fallos = [r for r in regresion if r["fallos"] or r["suitesFallidas"]]
    veredicto = "APTO CON OBSERVACIONES" if fallos else "APTO"
    s = [
        p("HU-19 · Gestionar la seguridad de contraseña y sesión", 17, BLUE, True),
        p(f"Local · sigma_db y buzón STARTTLS · {DATE} · Revisa Product Owner", 8.2, GRAY),
        p("Rama qa/correcciones, commit 90ea5cbe. Código de producto f5f88633, también en jorge.", 8.2, GRAY),
        Spacer(1, 8),
        table([veredicto, "Resultado"], [["4 de 4 criterios", "28 casos aprobados. 0 defectos de producto abiertos."]], [1.3, 3.2]),
        Spacer(1, 7),
        table(["Casos", "Defectos", "Automatizadas", "Requisitos", "Observaciones"],
              [["28 / 28", "0 abiertos", "22 API · 6 UI", "4 / 4", f"2 QA resueltas · {len(fallos)} corridas con incidencias"]], [1, 1, 1, 1, 1.45]),
        title("1. Subtareas y estado propuesto"),
        table(["Subtarea", "Tarea", "Estado", "Fundamento"], [
            ["SIG-226", "Bloqueo temporal", "Listo", "Quinto fallo bloquea la cuenta. Se verificó también la recuperación del acceso."],
            ["SIG-227", "Acceso corto y refresh rotativo", "Listo", "Rotación, expiración, reúso y renovación en el navegador aprobados."],
            ["SIG-228", "Recuperar contraseña y cerrar sesiones", "Listo", "Correo local, inicio con la contraseña nueva y cierre en dos navegadores aprobados."],
            ["SIG-229", "Validar y registrar QA", "Listo", "Pruebas ejecutadas. Evidencias, observaciones e informe preparados para Jira."],
        ], [1.05, 2, .85, 3]),
        title("2. Fallos previos y cómo se resolvieron · 0 defectos del producto"),
        p(f"{obs}. Playwright esperaba una alerta genérica o el evento load. Se acotó el mensaje y se verificó navegación más sesión HTTP."),
        p("La API esperó un bloqueo de PostgreSQL durante la siembra de gases. El buzón conservó correos de otra corrida. La reprueba en serie con el filtro de correos completó 22 de 22."),
        title("3. Cobertura por criterio de aceptación"),
        table(["Criterio", "Requisito de la RTM", "Casos", "Resultado"], [
            [f"CA-{i:02d}", f"{r[0]} · {r[1]}", r[6], "Aprobado"] for i, r in enumerate(reqs, 1)
        ], [1, 3.3, 3.0, 1.1]),
        title("4. Comportamiento esperado y obtenido"),
        p("Un 401 esperado confirma que el servidor rechazó una credencial que ya no debía aceptar.", 8.2, GRAY),
        table(["Acción", "Sesión vigente", "Refresh rotado dentro de la gracia", "Refresh rotado fuera de la gracia", "Sesión cerrada"], [
            ["Renovar acceso", "200, rota el refresh", "200, emite acceso", "401, revoca sesión", "401"],
            ["Usar el acceso", "200 mientras esté vigente", "200 mientras esté vigente", "401 después del reúso", "401"],
        ], [1, 1.1, 1.4, 1.45, 1]),
        PageBreak(), title("5. Herramientas y tipo de prueba"),
        table(["Herramienta", "Tipo", "Fundamento", "Resultado"], [
            ["Jest y SMTP local", "API y seguridad funcional", "HTTP, cookies, base de datos, credenciales inválidas y enlace de un solo uso.", "22 aprobadas"],
            ["Playwright", "Navegador", "Recuperación, renovación, navegación y cierre en dos contextos.", "6 aprobadas"],
            *[["Jest", "Regresión", r["config"], r["resumen"]] for r in regresion],
            ["k6, ZAP, axe", "Carga, escaneo y accesibilidad", "Alcance fuera de la estrategia acordada.", "No aplica"],
        ], [1.35, 1.25, 2.45, 2.25]),
        p("Las 22 omitidas en cada regresión corresponden a la suite de API ejecutada por separado. El caso todo pertenece a la validación de un archivo real en SIG-193.", 7.8, GRAY),
        p(datos["nota_base"], 7.8, GRAY),
        title("6. Evidencias"),
        captura("Jest API · 22 aprobadas · extracto", "EV-SIG229_captura-api.png", "EV-SIG229_jest-api.html"),
        captura("Playwright · 6 aprobadas · lista de casos", "EV-SIG229_captura-playwright.png", "playwright/index.html"),
        PageBreak(), title("6. Evidencias de regresión"),
        *[captura(r["resumen"], f"EV-SIG229_captura-regresion-{r['modo']}.png", f"EV-SIG229_regresion-{r['modo']}.html") for r in regresion],
        captura(datos["nota_base"], "EV-SIG229_captura-regresion-base.png", "EV-SIG229_regresion-base.html"),
        PageBreak(), title("7. Observaciones"),
        table(["ID", "Observación", "Decide"], [
            [obs, "Esperas de Playwright resueltas. Casos CP-SIG229-23 y CP-SIG229-24 aprobados.", "QA"],
            [datos["obs_api"], "Bloqueo de base y correos antiguos. La repetición en serie con filtro por ejecución aprobó los 22 casos.", "QA"],
            *[[r.get("observacion", "Regresión"), ", ".join(f"{x['archivo']} ({x['fallos']})" for x in r["suitesFallidas"]) + ". " + datos["nota_base"], "PO"] for r in fallos],
        ], [1.2, 5.2, .8]),
        title("8. Conclusión y pendientes"),
        p(f"{veredicto} · 28 aprobados de 28", 12, GREEN, True),
        table(["Tema", "Estado", "Qué significa"], [
            ["Aceptación HU-19", "Aprobado", "Bloqueo, renovación, cierre global y correo local comprobados."],
            ["Regresión", "Con observaciones" if fallos else "Aprobado", datos["nota_regresion"]],
            ["Integración", "Pendiente", "Validación en qa/correcciones. Integración en develop pendiente."],
        ], [1.4, 1.15, 4.8]),
        Spacer(1, 10),
        table(["Fuera de validación", "Estado", "Alcance"], [
            ["Entrega por Gmail", "Parcial", "Captura y consumo del enlace mediante SMTP local STARTTLS."],
            ["Producción y carga", "No aplica", "Estrategia aprobada para QA funcional local."],
        ], [2, 1.1, 4]),
        Spacer(1, 10),
        table(["Pendiente", "Responsable", "¿Bloquea?"], [
            ["Actualizar los estados en Jira y adjuntar el informe.", "QA", "No"],
            *([["Decidir si se atiende ahora el timeout de volumen de HU-23 (OBS-49).", "PO", "No"],
               ["Revisar la siembra de volumen y repetir CP-HU23-13 según decisión del PO.", "QA", "No"]] if fallos else []),
        ], [5.2, 1.4, 1.0]),
    ]
    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=1.6*cm, rightMargin=1.6*cm,
                            topMargin=1.6*cm, bottomMargin=1.6*cm, title="Informe QA SIG-229")
    doc.build(s, onFirstPage=banner, onLaterPages=banner)
    print(OUT)


if __name__ == "__main__":
    main()

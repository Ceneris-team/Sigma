"""Genera la nota de entrega de HT-43 · SIG-342 (T01), SIG-343 (T02), SIG-344 (T03) y SIG-345 (T04).
Mismo formato que las entregas de HU-46 y HU-11. Uso, desde esta carpeta:
    py generar_entrega_HT-43.py
Lee las capturas captura-*.jpg, los render-*.png y la muestra Excel de esta carpeta (localhost, 19/11/2026).
Las muestras se regeneran con generar_muestras_export.ts.
"""
from pathlib import Path
from xml.sax.saxutils import escape

from openpyxl import load_workbook
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas as canvas_mod
from reportlab.platypus import Image, KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

HERE = Path(__file__).resolve().parent
DATE = "19/11/2026"
OUT = HERE / "Entrega_desarrollo_HT-43_2026-11-19.pdf"
RESP = "Jorge Luis Sacayco Rojas"
COMMITS = "ca154732 (SIG-342), 3e336a6d (SIG-343), 2d3ab02e (SIG-344) y ca85418a (SIG-345)"
W = A4[0] - 3.2 * cm

BLUE = colors.HexColor("#1F3A5F")
GRAY = colors.HexColor("#5B6770")
LINE = colors.HexColor("#D5DBE1")
ALT = colors.HexColor("#F4F6F8")
TAGS = {
    "verde": ("#1E7B4A", "#E3F3EA"), "ambar": ("#9A5B00", "#FFF4DE"), "rojo": ("#8A2D2D", "#F8E7E7"),
    "gris": ("#4B5563", "#ECEEF1"),
}
TAG_DE = {"PASA": "verde", "Listo": "verde", "Igual": "verde", "Pendiente": "ambar", "Distinto": "ambar",
          "No aplica": "gris", "Abierta": "ambar"}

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
    canvas.drawRightString(w - 1.6 * cm, h - 18, "HT-43 · SIG-342, SIG-343, SIG-344 y SIG-345")
    canvas.setStrokeColor(LINE)
    canvas.line(1.6 * cm, 34, w - 1.6 * cm, 34)
    canvas.setFillColor(GRAY)
    canvas.drawString(1.6 * cm, 22, f"Entrega HT-43 · v1.0 · {DATE} · {RESP}")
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
    return KeepTogether([t])


def imagen(nombre, ancho):
    img = Image(str(HERE / nombre))
    escala = ancho / img.imageWidth
    img.drawWidth, img.drawHeight = img.imageWidth * escala, img.imageHeight * escala
    img.hAlign = "CENTER"
    return img


def par_capturas(izq, der, pie_izq, pie_der):
    t = Table([[imagen(izq, W * .48), imagen(der, W * .48)],
               [p(pie_izq, 7.6, GRAY, center=True), p(pie_der, 7.6, GRAY, center=True)]],
              colWidths=[W * .5, W * .5])
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                           ("BOX", (0, 0), (0, 0), .4, LINE), ("BOX", (1, 0), (1, 0), .4, LINE)]))
    return KeepTogether([t, Spacer(1, 6)])


def filas_excel():
    """Contenido de la muestra Excel de Cerro Verde (primera hoja), tal cual sale del API."""
    archivo = next(HERE.glob("muestra-*.xlsx"))
    hoja = load_workbook(archivo).active
    filas = []
    for a, b in hoja.iter_rows(min_col=1, max_col=2, values_only=True):
        if a is None and b is None:
            continue
        filas.append([escape(str(a)), escape(str(b)) if b is not None else ""])
    return archivo.name, filas


def main():
    s = [
        p("HT-43 · Implementar el renderizador dinámico de fichas", 17, BLUE, True),
        p(f"Nota de entrega de SIG-342, SIG-343, SIG-344 y SIG-345 · Fecha {DATE} · Rama jorge", 8.2, GRAY),
        p(f"Commits {COMMITS} · Padre SIG-69 (código anterior HT-SA25)", 8.2, GRAY),
        Spacer(1, 8),
    ]
    vfg, vbg = TAGS["verde"]
    vt = Table([[p("LAS 4 SUBTAREAS<br/>PASAN", 12, colors.white, True, center=True, markup=True),
                 p("Un agente diseñado en el editor visual se llena en una <b>sola pantalla</b> generada desde su "
                   "definición, en San Martín y en Cerro Verde. Valida con su esquema en <b>cliente y servidor</b>, "
                   "admite <b>borrador, multicadena, fotos y firma</b>, entra en las bandejas de cada espacio y se "
                   "exporta en su formato: <b>PDF en San Martín y Excel en Cerro Verde</b>. Los agentes de código "
                   "conservan sus pantallas y plantillas sin cambios. 110 + 28 pruebas en verde; verificado en "
                   "API y navegador.", 8.8, markup=True)]],
               colWidths=[W * .26, W * .74])
    vt.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(vfg)),
                            ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(vbg)),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 9),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 9), ("LEFTPADDING", (1, 0), (1, 0), 9)]))
    s += [vt]

    s += [title("1. Subtareas: estado en Jira"), table(["Subtarea", "Nombre", "Pasa a", "Qué se entregó"], [
        ["SIG-342<br/>HT-43-T01", "Implementar el renderizador de fichas desde las definiciones de agente", "Listo",
         "RenderizadorFicha (también lo usa la vista previa del editor) y pantalla /campo/ficha. "
         "GET /monitoreo/agentes/:id/definicion y POST /monitoreo/fichas/dinamica. Un borrador se reabre con la "
         "definición congelada en la ficha (HU-26)."],
        ["SIG-343<br/>HT-43-T02", "Aplicar las validaciones del esquema en cliente y servidor", "Listo",
         "validar-datos-ficha (cliente) y datos-ficha-esquema (servidor) comparten casos. Borrador: solo forma; "
         "firmas: obligatorios y evaluado. El servidor responde 422 con errores por campo."],
        ["SIG-344<br/>HT-43-T03", "Incorporar borrador, multicadena, fotos y firma", "Listo",
         "Fotos JPG/PNG; «Guardar y registrar otra cadena» con el código de cada espacio; la URL sigue a la cadena "
         "en pantalla; agentes de área o fuente sin firma del trabajador."],
        ["SIG-345<br/>HT-43-T04", "Comprobar la paridad funcional con las fichas actuales de SM y CV", "Listo",
         "Matriz de paridad (sección 3). Se cerraron las brechas acordadas: exportación PDF/Excel, selector y "
         "bandejas de Cerro Verde, plantilla del editor sin datos repetidos."],
    ], [1.0, 2.2, .8, 4.2], tag_cols=(2,))]

    s += [title("2. Criterios de aceptación del padre"), table(["CA", "Criterio", "Evidencia", "Resultado"], [
        ["1", "Una sola pantalla de ficha para todos los agentes",
         "SM (/campo) y CV (Cadenas → Nueva ficha de campo) listan los agentes diseñados junto a los de código y "
         "los abren en la misma pantalla /campo/ficha. Los agentes de código mantienen su pantalla propia por "
         "decisión (funcionan y no se migran en esta historia).", "PASA"],
        ["2", "Validaciones del esquema en cliente y servidor",
         "Cliente: «abc» en un número marca «Debe ser un número.» y no envía nada; firmas sin obligatorios marca 9 "
         "campos. Servidor llamado directo: 422 con «Debe ser un número.», «Responde Sí o No.» y «Este campo no "
         "existe en la ficha del agente.»; un envío válido da 201.", "PASA"],
        ["3", "Soporta borrador, multicadena, fotos y firma",
         "SM: GLO.SM.01-00-26-001…004 en una jornada; foto subida a una cadena nueva la guarda como borrador. "
         "CV: 19.11_RCQH-01 y -02. Área: firmas con «Colaborador — NO APLICA», ficha completa y enviada a "
         "Informes (estado completa).", "PASA"],
        ["4", "Paridad funcional con las fichas actuales de SM y CV",
         "Matriz de la sección 3: igual en selección, cabecera, validación, borrador, código de cadena, fotos, "
         "firma, bandejas y formato de exportación. Brechas no cerradas, registradas en la sección 6.", "PASA"],
    ], [.4, 2.2, 4.6, .8], tag_cols=(3,))]

    s += [title("3. Matriz de paridad"), table(["Aspecto", "San Martín (fichas de código)", "Cerro Verde (fichas de código)",
                                               "Ficha única (agente diseñado)", "Paridad"], [
        ["Elegir el agente", "/campo, tarjetas por agente", "Cadenas → Nueva ficha de campo, previo a condiciones "
         "ambientales del día", "Aparece en ambos selectores; en CV pasa por las condiciones ambientales", "Igual"],
        ["Cabecera", "Proyecto, fecha, horario, equipo, evaluado", "Ídem, con fecha de las condiciones",
         "Ídem; según tipo de referencia pide trabajador, área o punto; en CV toma la fecha de las condiciones", "Igual"],
        ["Cuerpo", "Formulario programado por agente", "Formulario programado por agente",
         "Generado desde la definición publicada (congelada al crear la ficha)", "Igual"],
        ["Validación", "Propia de cada formulario", "Propia de cada formulario",
         "Esquema en cliente y servidor (422 por campo)", "Igual"],
        ["Borrador", "Guardar borrador, Borradores/Observadas", "Borradores y Por completar",
         "Guardar borrador; Borradores y Observadas (SM) y bandejas de CV lo abren en la ficha única", "Igual"],
        ["Código de cadena", "Correlativo GLO.SM", "Por día {DD.MM}_{prefijo}-{nn}_…",
         "Mismo formato de cada espacio (prefijo desde la clave del agente)", "Igual"],
        ["Multicadena", "Otra cadena desde la jornada", "Correlativo por día (-01, -02…); «Cadena múltiple» aún "
         "es una página sin función",
         "«Guardar y registrar otra cadena» conserva la jornada", "Igual"],
        ["Fotos", "Fotos de la ficha", "Fotos de la ficha", "Mismos endpoints; JPG/PNG hasta 15 MB", "Igual"],
        ["Firma", "Monitorista, jefe, trabajador", "Monitorista, responsable",
         "Misma pantalla de firmas; sin firma del trabajador en área/fuente", "Igual"],
        ["Exportación", "PDF FICHA DE CAMPO por agente", "Excel por agente (guard de preset)",
         "PDF genérico en SM y Excel genérico en CV desde el esquema", "Igual"],
        ["Revisión por versión (CV)", "No aplica", "Campo / oficina / gabinete",
         "La ficha única no tiene versiones por etapa", "Distinto"],
        ["Sin conexión", "Guardado offline y sincronización", "Guardado offline y sincronización",
         "Requiere conexión", "Pendiente"],
        ["Trabajador y equipo", "Búsqueda por nombre; EquipoSelector con calibración", "Ídem",
         "Búsqueda por DNI; lista de equipos del proyecto", "Pendiente"],
    ], [1.2, 1.6, 1.7, 2.3, .8], tag_cols=(4,), size=7.6)]

    s += [PageBreak(), title("4. Capturas (localhost, 19/11/2026)")]
    s += [par_capturas("captura-sm-ficha-unica.jpg", "captura-sm-validacion-cliente.jpg",
                       "SM · Ficha única de «Radón QA HT-43» (definición v1).",
                       "SM · El cliente marca «Debe ser un número.» antes de enviar.")]
    s += [par_capturas("captura-sm-multicadena-fotos.jpg", "captura-sm-firma-area.jpg",
                       "SM · Dos cadenas de la jornada (001 y 004) y foto de la cadena nueva.",
                       "SM · Agente de área: «Colaborador — NO APLICA» y área evaluada.")]
    s += [par_capturas("captura-cv-selector-agentes.jpg", "captura-cv-condiciones-a-ficha-unica.jpg",
                       "CV · «15 de 15 agentes»: el diseñado junto a los de código.",
                       "CV · Tras las condiciones ambientales abre la ficha única con su fecha.")]
    s += [par_capturas("captura-cv-bandeja-borradores.jpg", "captura-cv-firma-area.jpg",
                       "CV · Borradores lista las cadenas 19.11_RCQH-01 y -02.",
                       "CV · Firma del agente de área en Cerro Verde.")]
    s += [par_capturas("render-sm-pdf-area.png", "captura-editor-plantilla-sin-cabecera.jpg",
                       "SM · PDF FICHA DE CAMPO generado (antes respondía 404).",
                       "Editor · Un agente nuevo nace solo con «Resultados».")]

    nombre_xlsx, contenido = filas_excel()
    s += [title("5. Muestra del Excel de Cerro Verde"),
          p(f"Archivo {escape(nombre_xlsx)}, servido por GET /monitoreo/fichas/:id/export/ficha-dinamica-excel "
            "(200, guard de preset Excel). Este agente se creó antes del cambio de plantilla: su definición v1, "
            "congelada en la ficha, aún trae «Identificación» y «Equipo de medición»; los agentes nuevos ya no.",
            8.2, GRAY), Spacer(1, 3),
          table(["Celda A", "Celda B"], contenido, [3, 4], size=7.4)]

    s += [title("6. Pruebas"), table(["Ejecución", "Resultado"], [
        ["Jest · agentes, ficha dinámica, exportación, completitud y configuración del espacio", "110/110"],
        ["node --test · ficha-dinamica y validar-datos-ficha (frontend)", "28/28"],
        ["tsc de backend y frontend; ESLint en lo tocado", "Sin errores (2 specs ajenos ya fallaban en tsc)"],
        ["API · validación del servidor (número mal formado, Sí/No inválido, clave ajena, obligatorios)", "422 por campo"],
        ["API · formato por espacio: Excel en SM y PDF en CV rechazados por el guard de preset", "422, correcto"],
        ["Navegador · SM: crear, borrador, otra cadena, fotos, firmas, enviar a Informes, PDF", "Correcto"],
        ["Navegador · CV: selector, condiciones ambientales, ficha única, código por día, bandeja, Excel", "Correcto"],
    ], [6.2, 1.8], first_bold=False)]

    s += [title("7. Observaciones y pendientes")]
    s += [recuadro("Brechas registradas (acordadas para después) · Decide: Product Owner", [
        "<b>Sin conexión:</b> la ficha única necesita red. Puede reutilizar el flujo de sincronización existente "
        "(acepta un endpoint propio por ficha) guardando la definición del agente en caché.",
        "<b>Trabajador y equipo:</b> búsqueda por nombre y EquipoSelector con validación de calibración.",
        "<b>Revisión por versión en CV:</b> el modal de revisión no abre versiones campo / oficina / gabinete de "
        "una ficha diseñada; la ficha única se revisa en su propia pantalla.",
    ], "ambar"), Spacer(1, 5)]
    s += [recuadro("Observaciones ajenas a HT-43", [
        "La bandeja de Borradores de CV muestra la fecha un día antes (18/11 para una ficha del 19/11): "
        "fmtFechaCv interpreta la fecha sin hora como UTC. Afecta a todos los agentes de CV.",
        "Con el personal local vacío en el proyecto de CV no se pudo completar firma y aprobación en la interfaz; "
        "el Excel se verificó por API sobre la cadena 19.11_RCQH-02.",
    ], "gris"), Spacer(1, 5)]
    s += [recuadro("Despliegue", [
        "Requiere las migraciones 0131 (HU-26) y 0132 (HU-28) en cada entorno. No hay migraciones nuevas.",
        "<b>Pendiente:</b> push de jorge y PR. Datos de prueba locales: agentes «Radón QA HT-43», «Ruido Área QA "
        "HT-43» (SM), «Radón CV QA HT-43» y «Radiación Ionizante QA HT-43» (CV) con sus fichas.",
    ], "gris")]

    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.6 * cm,
                            bottomMargin=1.6 * cm, title="Entrega de desarrollo HT-43", author=RESP)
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

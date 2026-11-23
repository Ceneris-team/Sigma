"""Genera la nota de entrega de HU-11 · SIG-614 (T01), SIG-615 (T02) y SIG-616 (T03).
Mismo formato que las entregas de HU-34, HT-21, HT-22 y HT-29. Uso, desde esta carpeta:  py generar_entrega_HU-11.py
Lee las capturas captura-sig61*.jpg de esta carpeta (localhost, 18/11/2026).
"""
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
from reportlab.platypus import Image, KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

HERE = Path(__file__).resolve().parent
DATE = "18/11/2026"
OUT = HERE / "Entrega_desarrollo_HU-11_2026-11-18.pdf"
RESP = "Jorge Luis Sacayco Rojas"
COMMITS = "0ecf9ed0 (SIG-614 y SIG-615) y 09cfdfbb (SIG-616)"
W = A4[0] - 3.2 * cm

BLUE = colors.HexColor("#1F3A5F")
GRAY = colors.HexColor("#5B6770")
LINE = colors.HexColor("#D5DBE1")
ALT = colors.HexColor("#F4F6F8")
TAGS = {
    "verde": ("#1E7B4A", "#E3F3EA"), "ambar": ("#9A5B00", "#FFF4DE"), "rojo": ("#8A2D2D", "#F8E7E7"),
    "azul": ("#33536F", "#E6EEF5"), "gris": ("#4B5563", "#ECEEF1"),
}
TAG_DE = {"PASA": "verde", "NO PASA": "rojo", "No evaluada": "gris", "Pendiente": "gris", "Abierta": "ambar",
          "Sí": "verde", "No": "gris", "Se quita": "rojo", "Queda": "verde"}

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
    canvas.drawRightString(w - 1.6 * cm, h - 18, "HU-11 · SIG-614, SIG-615 y SIG-616")
    canvas.setStrokeColor(LINE)
    canvas.line(1.6 * cm, 34, w - 1.6 * cm, 34)
    canvas.setFillColor(GRAY)
    canvas.drawString(1.6 * cm, 22, f"Entrega HU-11 · v1.0 · {DATE} · {RESP}")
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


def captura(nombre, pie, fraccion=.7):
    return KeepTogether([imagen(nombre, W * fraccion), Spacer(1, 2), p(pie, 7.8, GRAY, center=True)])


def par_capturas(izq, der, pie_izq, pie_der):
    t = Table([[imagen(izq, W * .48), imagen(der, W * .48)],
               [p(pie_izq, 7.6, GRAY, center=True), p(pie_der, 7.6, GRAY, center=True)]],
              colWidths=[W * .5, W * .5])
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("ALIGN", (0, 0), (-1, -1), "CENTER")]))
    return KeepTogether([t])


def main():
    s = [
        p("HU-11 · Consultar el módulo con lenguaje claro y avisos agrupados", 17, BLUE, True),
        p(f"Nota de entrega de las subtareas SIG-614, SIG-615 y SIG-616 · Fecha {DATE} · Rama jorge, commits {COMMITS}",
          8.2, GRAY),
        p("Código anterior HU-SA92 · Avance 1 · Análisis de datos de gases · Clave de la historia SIG-137 · "
          "SIG-617 (verificación de criterios) no se evalúa aquí", 8.2, GRAY),
        Spacer(1, 8),
    ]
    vfg, vbg = TAGS["verde"]
    vt = Table([[p("SIG-614, SIG-615<br/>Y SIG-616 PASAN", 12, colors.white, True, center=True, markup=True),
                 p("Las siglas del módulo de gases se leen con su <b>nombre simple</b> —«Promedio de la jornada (TWA)»— y "
                   "su definición aparece al pasar el mouse. Se ven <b>como máximo dos avisos</b>, los más graves; el resto "
                   "se pliega en «N observaciones de calidad del dato». El <b>gráfico principal</b> dibuja solo las alarmas "
                   "de la norma y los límites del equipo quedan en <b>Configuración</b>. Tipos, ESLint y npm test (15/15) "
                   "en verde; verificado en el navegador.", 8.8, markup=True)]],
               colWidths=[W * .26, W * .74])
    vt.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(vfg)),
                            ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(vbg)),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 9),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 9), ("LEFTPADDING", (1, 0), (1, 0), 9)]))
    s += [vt]

    s += [title("1. Subtareas: veredicto y justificación"), table(["Subtarea", "Nombre de la subtarea", "Veredicto", "Justificación"], [
        ["SIG-614<br/>HU-11-T01", "Añadir nombres claros y definiciones de las siglas", "PASA",
         "Diccionario único siglas.ts (TWA, STEL, EPP, LEL) y componente Sigla: «nombre simple (SIGLA)» subrayado con "
         "puntos y definición al pasar el mouse, con foco de teclado o al tocar. Aplicado en KPIs, gráficos, avisos, "
         "tablas y Configuración."],
        ["SIG-615<br/>HU-11-T02", "Agrupar los avisos de calidad del dato", "PASA",
         "avisos-calidad.ts ordena los avisos por gravedad; AvisosAgrupados deja dos a la vista y pliega el resto en "
         "«N observaciones de calidad del dato». Los motivos de calidad del backend entran en el mismo grupo."],
        ["SIG-616<br/>HU-11-T03", "Mostrar la norma y trasladar límites del equipo a Configuración", "PASA",
         "Lectura instantánea y Por hora dibujan solo Acción y Evacuación (Mínimo y Máximo en O₂). Se retiró el código "
         "que dibujaba los límites del equipo: solo se consultan en Configuración."],
        ["SIG-617<br/>HU-11-T04", "Verificar los criterios de aceptación y registrar evidencias", "No evaluada",
         "A cargo de otro compañero (QA). Esta nota y sus capturas sirven de insumo."],
    ], [1.0, 2.3, .9, 4.0], tag_cols=(2,))]

    s += [title("2. Criterios de aceptación"), table(["CA", "Criterio", "Evidencia", "Resultado"], [
        ["1", "Las siglas tienen nombre simple y definición al pasar el mouse, por ejemplo «Promedio de la jornada (TWA)»",
         "KPIs «Promedio de 15 minutos (STEL)» y «Promedio de la jornada (TWA)»; al pasar el mouse sobre el TWA se abre "
         "su definición y el término en inglés (captura de la sección 3).", "PASA"],
        ["2", "Se muestran como máximo dos avisos y los restantes se agrupan en «N observaciones de calidad del dato»",
         "O₂ con tres avisos: dos a la vista y «1 observación de calidad del dato»; al desplegarla aparece el tercero "
         "con su color (sección 4). 5 pruebas unitarias.", "PASA"],
        ["3", "El gráfico principal muestra solo la línea de la norma; los límites del equipo pasan a Configuración",
         "O₂: solo «Mínimo 19.5» y «Máximo 23.5». H₂S: la clave lista solo «Acción (norma)» y «Evacuación (norma)». "
         "Configuración › Límites del equipo los muestra por gas con su archivo (sección 5).", "PASA"],
    ], [.4, 2.8, 4.0, .8], tag_cols=(3,))]

    s += [title("3. SIG-614 · Siglas con nombre simple")]
    s += [table(["Sigla", "Nombre simple que se muestra", "Definición al pasar el mouse"], [
        ["TWA", "Promedio de la jornada (TWA)", "La concentración media que respiró el trabajador en su turno; se compara "
         "con un límite escrito para 8 h que baja si el turno fue más largo."],
        ["STEL", "Promedio de 15 minutos (STEL)", "El promedio más alto en 15 minutos seguidos: vigila los golpes cortos de gas."],
        ["EPP", "Equipo de protección personal (EPP)", "Lo que lleva el trabajador para protegerse; al nivel de evacuación "
         "sale quien no lo lleva."],
        ["LEL", "Límite inferior de explosividad (LEL)", "La menor cantidad de gas combustible con la que una chispa ya puede encenderlo."],
    ], [.8, 2.4, 4.8])]
    s += [Spacer(1, 4), table(["Dónde se aplicó", "Detalle"], [
        ["Indicadores (KPIs)", "Etiquetas de STEL y TWA con su ayuda; títulos del panel de ayuda del glosario."],
        ["Gráficos", "Títulos de las series, clave «¿Cómo leer este gráfico?», rótulos de exposición y aviso de tramos sin lecturas."],
        ["Avisos y tablas", "Muestreo irregular, «no aplica», TWA por jornada, lista de jornadas, chips de evacuación (EPP)."],
        ["Configuración", "Editor e historial de límites y encabezado «STEL / TWA Limit» de los límites del equipo."],
    ], [1.8, 6.2])]
    s += [Spacer(1, 6), captura("captura-sig614-sigla-twa.jpg",
                                "H₂S, 24/08/2026 (localhost, 18/11/2026): el mouse sobre «Promedio de la jornada (TWA)» abre su definición.",
                                .5)]

    s += [title("4. SIG-615 · Avisos agrupados")]
    s += [table(["Orden", "Aviso", "Tono", "Cuándo aparece"], [
        ["1", "Alarma del detector", "Alarma", "Hubo alarmas y ninguna hora fuera de límite (sin banner que la lleve)."],
        ["2", "Deriva del sensor", "Rojo", "Lecturas negativas; solo para quien puede configurar."],
        ["3", "Motivos de calidad", "Ámbar", "Los que envía el backend (antes, una lista dentro de la rejilla de KPIs)."],
        ["3", "Muestreo irregular", "Ámbar", "Menos del 50 % de los intervalos con lectura."],
        ["4", "No aplica TWA/STEL", "Informativo", "Gases que se evalúan por instantáneo (O₂, LEL)."],
    ], [.6, 1.8, 1.0, 4.6])]
    s += [p("A igual gravedad se respeta el orden de llegada. Los dos primeros quedan a la vista; el resto se pliega y "
            "no se pierde ninguno.", 7.8, GRAY), Spacer(1, 6)]
    s += [par_capturas("captura-sig615-avisos-plegados.jpg", "captura-sig615-avisos-desplegados.jpg",
                       "Dos avisos a la vista y «1 observación de calidad del dato».",
                       "Desplegado: el aviso de O₂ con su color y sus siglas.")]
    s += [p("Los datos locales solo producen un aviso a la vez: para la captura se añadieron dos motivos de prueba "
            "(«PRUEBA QA: …») a la respuesta del servidor, solo en el navegador. La base no se modificó.", 7.8, GRAY)]

    s += [title("5. SIG-616 · Solo la línea de la norma")]
    s += [table(["Raya del gráfico principal", "Origen", "Antes", "Ahora"], [
        ["Acción / Mínimo / Máximo", "Norma SSOst0026", "Sí", "Queda"],
        ["Evacuación", "Norma SSOst0026", "Sí", "Queda"],
        ["Aviso (margen previo)", "Margen propio, no normativo", "Sí", "Se quita"],
        ["STEL y TWA", "Límites de promedios, con gráfico propio debajo", "Sí (Por hora)", "Se quita"],
        ["Límites del equipo (export)", "Archivo del detector", "Código para dibujarlos", "Se quita"],
    ], [2.4, 2.8, 1.4, 1.0], tag_cols=(3,))]
    s += [p("Se retiraron serieConLimites, umbralDelEquipo, esDelEquipo y minimoDelEstandar con sus ramas en grafico, "
            "ClaveGrafico, GraficoExposicion y jornada-grafico (−218 líneas). Configuración conserva «Límites del equipo» y "
            "la pestaña «Los que trae el equipo»; la tabla hora a hora, los KPIs y el informe siguen evaluando con la norma.",
            7.8, GRAY), Spacer(1, 6)]
    s += [par_capturas("captura-sig616-grafico-principal.jpg", "captura-sig616-limites-equipo-configuracion.jpg",
                       "Gráfico principal de O₂: solo «Mínimo 19.5» y «Máximo 23.5».",
                       "Configuración › Límites del equipo: los del export, por gas y archivo.")]

    s += [title("6. Pruebas y comprobaciones"), table(["Ejecución", "Qué cubre", "Resultado"], [
        ["npm test (frontend)", "avisos-calidad.test.mjs: máximo dos visibles, más graves primero, sin pérdidas, orden "
         "estable y título en singular/plural", "15/15 pruebas (5 nuevas)"],
        ["tsc --noEmit", "Tipos de todo el frontend", "Sin errores"],
        ["eslint analisis-datos", "Módulo de gases", "Sin errores ni avisos"],
        ["Navegador (localhost)", "CA 1, 2 y 3 sobre el detector 3571044063 (H₂S y O₂, 24/08/2026) y Configuración",
         "Capturas en esta carpeta"],
    ], [2.0, 4.2, 1.8])]

    s += [title("7. Observaciones y alcance")]
    s += [recuadro("OBS-HU11-01 · Qué es «la línea de la norma» · Media · Decide: Product Owner · Abierta", [
        "La ficha no lo precisa. Se dejaron las alarmas de la norma (Acción y Evacuación; Mínimo y Máximo en O₂). Si el PO "
        "quiere una sola raya, o conservar STEL/TWA, se cambia en un único sitio: limitesNorma en grafico.ts.",
    ], "ambar"), Spacer(1, 5)]
    s += [recuadro("OBS-HU11-02 · Margen de aviso sin dibujar · Baja · Decide: Product Owner · Abierta", [
        "El margen de aviso configurable por gas ya no se ve en ningún gráfico (era su única visualización). Se sigue "
        "guardando y editando; el editor lo dice. Si se quiere visible, hay que decidir dónde.",
    ], "ambar"), Spacer(1, 5)]
    s += [recuadro("Alcance", [
        "Se agrupan los avisos de calidad del dato de la pestaña Resumen. Quedan fuera, a propósito, el banner rojo de "
        "«fuera de límite» (es el resultado de la jornada) y el aviso de tramos sin lecturas, pegado a su gráfico.",
        "Dentro del lienzo del gráfico los rótulos cortos («TWA jornada 0.0036 ppm») siguen con la sigla por espacio; el "
        "título de cada gráfico lleva el nombre completo.",
        "<b>Pendiente:</b> push de la rama jorge y PR; SIG-617 (QA) necesita una serie con tres o más avisos reales para el CA 2.",
    ], "gris")]

    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.6 * cm,
                            bottomMargin=1.6 * cm, title="Entrega de desarrollo HU-11", author=RESP)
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

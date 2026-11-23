"""Genera la nota de entrega de HT-09 · SIG-362 (T01), SIG-363 (T02), SIG-364 (T03) y SIG-365 (T04).
Mismo formato que las entregas de HT-43, HU-46 y HU-11. Uso, desde esta carpeta:
    py generar_entrega_HT-09.py
Las cifras salen de los anexos de esta carpeta (20/11/2026):
    HT-09_las-128-pruebas.json   las 128 pruebas de 58dd06e cruzadas con la corrida actual
    HT-09_jest-128-con-bd.json   la corrida de esos 7 archivos con PostgreSQL, en serie
    HT-09_contrato-endpoints.json  metadatos de los 29 endpoints antes y después
    HT-09_regresion.json         regresión de monitoreo, analisis-gases y configuracion-espacio
    HT-09_exposicion-unitarias.json  pruebas propias de exposicion.service y de paridad con el SQL
"""
import json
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
from reportlab.platypus import KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

HERE = Path(__file__).resolve().parent
DATE = "20/11/2026"
OUT = HERE / "Entrega_desarrollo_HT-09_2026-11-20.pdf"
RESP = "Jorge Luis Sacayco Rojas"
W = A4[0] - 3.2 * cm

BLUE = colors.HexColor("#1F3A5F")
GRAY = colors.HexColor("#5B6770")
LINE = colors.HexColor("#D5DBE1")
ALT = colors.HexColor("#F4F6F8")
TAGS = {
    "verde": ("#1E7B4A", "#E3F3EA"), "ambar": ("#9A5B00", "#FFF4DE"), "rojo": ("#8A2D2D", "#F8E7E7"),
    "gris": ("#4B5563", "#ECEEF1"),
}
TAG_DE = {"PASA": "verde", "Listo": "verde", "Igual": "verde", "NO PASA": "rojo", "Pendiente": "ambar"}

fonts = Path("C:/Windows/Fonts")
normal, bold, italic = "Helvetica", "Helvetica-Bold", "Helvetica-Oblique"
if (fonts / "segoeui.ttf").exists():
    normal, bold, italic = "Segoe", "SegoeBold", "SegoeItalic"
    for name, filename in [(normal, "segoeui.ttf"), (bold, "segoeuib.ttf"), (italic, "segoeuii.ttf")]:
        pdfmetrics.registerFont(TTFont(name, str(fonts / filename)))
    pdfmetrics.registerFontFamily(normal, normal=normal, bold=bold, italic=italic)


def cargar(nombre):
    return json.loads((HERE / nombre).read_text(encoding="utf-8"))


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
    canvas.drawRightString(w - 1.6 * cm, h - 18, "HT-09 · SIG-362, SIG-363, SIG-364 y SIG-365")
    canvas.setStrokeColor(LINE)
    canvas.line(1.6 * cm, 34, w - 1.6 * cm, 34)
    canvas.setFillColor(GRAY)
    canvas.drawString(1.6 * cm, 22, f"Entrega HT-09 · v1.0 · {DATE} · {RESP}")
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


def main():
    las128 = cargar("HT-09_las-128-pruebas.json")
    corrida128 = cargar("HT-09_jest-128-con-bd.json")
    contrato = cargar("HT-09_contrato-endpoints.json")
    regresion = cargar("HT-09_regresion.json")
    expo = cargar("HT-09_exposicion-unitarias.json")
    r128 = las128["resumen"]
    pasa128 = r128["verdes"] == r128["total"] == 128
    pasa_contrato = contrato["identicos"] and contrato["endpoints"] == 29
    unit = next(t for t in expo["testResults"] if t["name"].endswith("exposicion.service.spec.ts"))
    paridad = next(t for t in expo["testResults"] if t["name"].endswith("exposicion.paridad.spec.ts"))
    verdes = lambda t: sum(a["status"] == "passed" for a in t["assertionResults"])
    n_unit, n_unit_ok = len(unit["assertionResults"]), verdes(unit)
    n_par, n_par_ok = len(paridad["assertionResults"]), verdes(paridad)
    pasa_expo = n_unit == n_unit_ok and n_par == n_par_ok and n_par > 0

    s = [
        p("HT-09 · Separar los servicios del módulo de gases", 17, BLUE, True),
        p(f"Nota de entrega de SIG-362, SIG-363, SIG-364 y SIG-365 · Fecha {DATE} · Rama jorge (sin commit)", 8.2, GRAY),
        p("Padre SIG-74 (código anterior HT-SA87) · Estado auditado de origen: main 58dd06e, 30/09/2026", 8.2, GRAY),
        Spacer(1, 8),
    ]
    todo = pasa128 and pasa_contrato and pasa_expo
    vfg, vbg = TAGS["verde" if todo else "rojo"]
    vt = Table([[p("LAS 4 SUBTAREAS<br/>PASAN" if todo else "REVISAR<br/>CRITERIOS", 12, colors.white, True,
                   center=True, markup=True),
                 p("El análisis de gases sale de <b>monitoreo/</b> a su propio <b>AnalisisGasesModule</b>, con un "
                   "servicio por área: importación (un parser por marca), exposición, jornadas, umbrales, reporte y "
                   "asistente. <b>exposicion.service</b> calcula sin tocar la base y tiene pruebas propias "
                   f"({n_unit_ok}/{n_unit} unitarias, {n_par_ok}/{n_par} de paridad con el SQL anterior). Los "
                   f"<b>{contrato['endpoints']} endpoints</b> conservan su contrato y las <b>128 pruebas</b> del "
                   f"CSV de origen están en verde ({r128['verdes']}/{r128['total']}).", 8.8, markup=True)]],
               colWidths=[W * .26, W * .74])
    vt.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(vfg)),
                            ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(vbg)),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 9),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 9), ("LEFTPADDING", (1, 0), (1, 0), 9)]))
    s += [vt]

    s += [title("1. Subtareas: estado en Jira"), table(["Subtarea", "Nombre", "Pasa a", "Qué se entregó"], [
        ["SIG-362<br/>HT-09-T01", "Crear el módulo analisis-gases fuera de monitoreo/", "Listo",
         "backend/src/modules/analisis-gases con AnalisisGasesModule, registrado en app.module; MonitoreoModule ya "
         "no lo carga y ningún archivo de monitoreo/ lo importa. La ruta sigue siendo monitoreo/analisis-datos. Se "
         "actualizaron la ruta del contrato en el frontend (analisis-datos.api.ts) y el COPY del Dockerfile."],
        ["SIG-363<br/>HT-09-T02", "Separar importación con parser por marca, exposición, jornadas, umbrales, "
         "reporte y asistente", "Listo",
         "Carpetas importacion/ (parsers/ Blackline y Crowcon), exposicion/, jornadas/, umbrales/, reporte/ y "
         "asistente/ (ia/). Servicios ImportacionGasesService, JornadasGasesService y UmbralesGasesService. "
         "AnalisisDatosService queda como fachada: de 880 a 445 líneas."],
        ["SIG-364<br/>HT-09-T03", "Aislar el cálculo de exposición de la base de datos y añadir sus pruebas "
         "unitarias", "Listo",
         "exposicion.service es TypeScript puro: pico, mínimo, STEL, TWA por jornada, coberturas, ajuste del "
         "límite al turno, curvas y recorte de puntos. ExposicionRepositorio hace las lecturas. "
         f"{n_unit} pruebas unitarias y {n_par} de paridad."],
        ["SIG-365<br/>HT-09-T04", "Mantener el contrato de endpoints y ejecutar las 128 pruebas", "Listo",
         "Contrato comparado por metadatos (sección 3); las 128 pruebas de 58dd06e identificadas y ejecutadas "
         "(sección 4); regresión del módulo (sección 5)."],
    ], [1.0, 2.2, .7, 4.3], tag_cols=(2,))]

    s += [title("2. Criterios de aceptación del padre"), table(["CA", "Criterio", "Evidencia", "Resultado"], [
        ["1", "Módulo analisis-gases fuera de monitoreo/",
         "51 archivos de código y 51 de pruebas en backend/src/modules/analisis-gases. app.module importa "
         "AnalisisGasesModule; 0 archivos de monitoreo/ lo referencian. Nest resuelve el módulo con sus "
         "dependencias reales (prueba de arranque: fachada, cuatro servicios, repositorio y cálculo puro).", "PASA"],
        ["2", "exposicion.service sin acceso a la base y con pruebas unitarias propias",
         "El servicio no importa drizzle, el esquema ni el token DB y su constructor no recibe nada (lo comprueba "
         f"una de sus pruebas). exposicion.service.spec.ts: {n_unit_ok}/{n_unit}. exposicion.paridad.spec.ts: "
         f"{n_par_ok}/{n_par} contra PostgreSQL, lectura a lectura.", "PASA" if pasa_expo else "NO PASA"],
        ["3", "Los endpoints no cambian su contrato",
         f"{contrato['endpoints']} endpoints con ruta, verbo, código HTTP, guards, permisos, módulo requerido, "
         "parámetros, pipes y tipos idénticos a HEAD 3c3ee9b5. analisis-datos.contrato.ts y los 7 DTO se movieron "
         "sin cambios (0 líneas); el controlador solo cambió rutas de import; tsc del frontend sin errores.",
         "PASA" if pasa_contrato else "NO PASA"],
        ["4", "Las 128 pruebas existentes siguen en verde",
         f"Son las de los 7 archivos de pruebas del módulo en 58dd06e (128 exactas). Hoy: {r128['verdes']}/"
         f"{r128['total']} en verde; {r128['mismo_titulo']} con el mismo título y {r128['renombradas']} "
         "reescritas antes de HT-09, cruzadas con su sucesora (anexo CSV).", "PASA" if pasa128 else "NO PASA"],
    ], [.4, 2.2, 4.6, .8], tag_cols=(3,))]

    antes = {r["metodo"]: r for r in contrato["antes"]["rutas"]}
    despues = {r["metodo"]: r for r in contrato["despues"]["rutas"]}
    filas_contrato = []
    for m in sorted(antes, key=lambda k: (antes[k]["path"], antes[k]["verbo"])):
        a, d = antes[m], despues.get(m)
        permiso = next((json.loads(v) for k, v in a["otros"] if k == "permisos"), None)
        filas_contrato.append([
            f"{a['verbo']}", f"/monitoreo/analisis-datos/{escape(a['path'])}", escape(m),
            f"{permiso['modulo']}·{permiso['accion']}" if permiso else "de la clase",
            "Igual" if d is not None and json.dumps(a, sort_keys=True) == json.dumps(d, sort_keys=True) else "NO PASA",
        ])
    s += [PageBreak(), title("3. Contrato de los endpoints (antes = HEAD 3c3ee9b5, después = HT-09)"),
          p("Metadatos de Nest leídos del controlador en las dos versiones. Los identificadores aleatorios que Nest "
            "genera al cargar (@CurrentUser y el mixin de FileInterceptor) se normalizan antes de comparar. Clase: "
            "JwtAuthGuard + PermisosGuard, permiso campo·fichas_revisar y módulo analisis_datos en el espacio, en "
            "las dos versiones.", 8, GRAY), Spacer(1, 3),
          table(["Verbo", "Ruta", "Método", "Permiso propio", "Contrato"], filas_contrato,
                [.7, 3.2, 1.9, 1.7, .8], tag_cols=(4,), first_bold=False, size=7.4)]

    renombradas = [r for r in las128["pruebas"] if r.get("nota")]
    por_archivo = {}
    for r in las128["pruebas"]:
        x = por_archivo.setdefault(r["archivo"], [0, 0])
        x[0] += 1
        x[1] += r["resultado_actual"] == "passed"
    s += [title("4. Las 128 pruebas del CSV de origen"),
          p("El CSV de origen no está en el repositorio; su auditoría corresponde a main 58dd06e (30/09/2026), donde "
            "analisis-datos.service.ts tenía 3 392 líneas. En ese commit los 7 archivos de pruebas del módulo suman "
            "exactamente 128 pruebas (contadas en un worktree de 58dd06e, sin base: 46 pasan y 82 se omiten por "
            "necesitar PostgreSQL). Hoy esos mismos archivos se ejecutaron con PostgreSQL, en serie: "
            f"{corrida128['numPassedTests']}/{corrida128['numTotalTests']} en verde (hoy tienen más pruebas que "
            "entonces).", 8, GRAY), Spacer(1, 3),
          table(["Archivo", "Pruebas en 58dd06e", "En verde hoy", "Resultado"],
                [[a, str(t), str(v), "PASA" if t == v else "NO PASA"] for a, (t, v) in por_archivo.items()] +
                [["Total", str(r128["total"]), str(r128["verdes"]), "PASA" if pasa128 else "NO PASA"]],
                [3.2, 1.4, 1.4, 1], tag_cols=(3,)), Spacer(1, 6),
          p("Pruebas cuyo título cambió entre el 28/09 y el 23/10, antes de HT-09 (en HEAD 3c3ee9b5 ya tenían su "
            "título actual). Se toma su sucesora. En 12 de ellas solo cambió la redacción; CP-016 cambió de regla el "
            "21/10 (785b79e3, HU-02: dos cruces se separan si el gas vuelve a rango entre ellos) y sus sucesoras "
            "verifican la regla vigente, no la de septiembre:", 8, GRAY), Spacer(1, 3),
          table(["Archivo", "Título en 58dd06e", "Sucesora (hoy, en verde)"],
                [[r["archivo"], escape(r["prueba_58dd06e"]), escape(r["prueba_actual"])] for r in renombradas],
                [1.4, 3, 3.6], first_bold=False, size=7)]

    s += [title("5. Regresión y otras comprobaciones"), table(["Ejecución", "Resultado"], [
        ["Jest · los 7 archivos de las 128, con PostgreSQL y en serie",
         f"{corrida128['numPassedTests']}/{corrida128['numTotalTests']}"],
        ["Jest · monitoreo, analisis-gases y configuracion-espacio (--maxWorkers=2)",
         f"{regresion['numPassedTests']}/{regresion['numTotalTests']}"
         + (f" · {regresion['numFailedTests']} timeouts de BD" if regresion["numFailedTests"] else "")],
        ["Jest · qa-hu19-jornada sola y en serie (la de los timeouts en paralelo)",
         "{numPassedTests}/{numTotalTests}".format(**cargar("HT-09_regresion-hu19-en-serie.json"))],
        ["Jest · exposicion.service (unitarias, sin base)", f"{n_unit_ok}/{n_unit}"],
        ["Jest · paridad del cálculo TS con sqlExposicion / sqlTwaAcumulado", f"{n_par_ok}/{n_par}"],
        ["Arranque de Nest con DrizzleModule + AnalisisGasesModule (inyección real)", "Correcto"],
        ["tsc de backend y frontend; ESLint en lo nuevo", "Sin errores (2 specs ajenos ya fallaban en tsc)"],
    ], [6.2, 1.8], first_bold=False)]

    s += [KeepTogether([title("6. Observaciones y pendientes"), recuadro("Decisiones de diseño a revisar · Decide: Desarrolladores Core", [
        "<b>Dos implementaciones del cálculo:</b> sqlExposicion y sqlTwaAcumulado siguen vivos porque los usan el "
        "veredicto de jornadas (HU-08) y las pruebas QA CP-007…CP-014. exposicion.paridad.spec.ts falla si uno "
        "cambia sin el otro. Unificarlos haría que el veredicto también use el cálculo puro.",
        "<b>Rendimiento de serie():</b> ahora trae a memoria las lecturas crudas del rango en vez de agregarlas en "
        "PostgreSQL. No se midió con rangos largos; conviene repetir el escenario de estrés de la serie.",
        "<b>Fachada:</b> AnalisisDatosService crea los servicios sobre su propia conexión cuando no llegan inyectados, "
        "porque muchas pruebas la arman con Object.create(...) y solo db y programaId.",
    ], "ambar")]), Spacer(1, 5)]
    s += [recuadro("Pruebas ajustadas por el cambio de estructura", [
        "Llamaban a métodos privados de la fachada que ahora están en ImportacionGasesService, o leían archivos que "
        "cambiaron de carpeta: calidad-medicion, detectores, detectores-importacion, qa-cp-ejecucion, qa-cp-sprint2, "
        "qa-hu22-detectores y qa-ht03-acceso-espacio (este conserva los títulos de sus casos). En qa-cp-exposicion, "
        "CP-013 simulaba la fila de sqlExposicion; ahora entrega las mismas lecturas de la hoja de control. Ninguna "
        "aserción cambió.",
    ], "gris"), Spacer(1, 5)]
    s += [recuadro("Despliegue", [
        "Sin migraciones. El frontend compila el contrato del backend por ruta: la imagen Docker del frontend copia "
        "ahora backend/src/modules/analisis-gases/analisis-datos.contrato.ts.",
        "Los documentos de arquitectura de docs/ siguen citando las rutas de monitoreo/.",
        "<b>Pendiente:</b> commit, push de jorge y PR.",
    ], "gris")]

    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.6 * cm,
                            bottomMargin=1.6 * cm, title="Entrega de desarrollo HT-09", author=RESP)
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

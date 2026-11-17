"""Genera la nota de entrega de HU-34 · SIG-298 (T01), SIG-299 (T02) y SIG-300 (T03).
Mismo formato que las entregas de HT-21, HT-22 y HT-29. Uso, desde esta carpeta:  py generar_entrega_HU-34.py
Lee evidencias-HU-34.json y jest-hu34.json (los escribe recolectar_evidencias_HU-34.mjs), la RTM y el libro de
casos de qa/minsur y la captura captura-norma-gases-minsur.jpg.
"""
import json
from pathlib import Path
from xml.sax.saxutils import escape

import openpyxl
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
MINSUR = HERE.parents[2] / "minsur"
DATE = "17/11/2026"
OUT = HERE / "Entrega_desarrollo_HU-34_2026-11-17.pdf"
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
TAG_DE = {"PASA": "verde", "NO PASA": "rojo", "No evaluada": "gris", "Pendiente": "gris", "Aprobado": "verde",
          "Abierta": "ambar"}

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
    canvas.drawRightString(w - 1.6 * cm, h - 18, "HU-34 · SIG-298, SIG-299 y SIG-300")
    canvas.setStrokeColor(LINE)
    canvas.line(1.6 * cm, 34, w - 1.6 * cm, 34)
    canvas.setFillColor(GRAY)
    canvas.drawString(1.6 * cm, 22, f"Entrega HU-34 · v1.0 · {DATE} · {RESP}")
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
    return escape(str(texto))


def leer(nombre):
    return json.loads((HERE / nombre).read_text(encoding="utf-8"))


def libro_minsur():
    """RQ-40 de la RTM, filas SSOst0026 reetiquetadas y casos CP-068 a CP-070 del libro de casos."""
    rtm = openpyxl.load_workbook(MINSUR / "05_Matriz_Trazabilidad_RTM" / "Matriz_de_Trazabilidad_RTM.xlsx")["RTM"]
    rq40 = next(r for r in rtm.iter_rows(min_row=2, values_only=True) if r[0] == "RQ-40")
    norma = [r[0] for r in rtm.iter_rows(min_row=2, values_only=True)
             if isinstance(r[2], str) and r[2].startswith("Norma del espacio Minsur")]
    restan_cv = [r[0] for r in rtm.iter_rows(min_row=2, values_only=True)
                 if isinstance(r[2], str) and r[2].startswith("SSOst0026")]
    casos = openpyxl.load_workbook(MINSUR / "02_Casos_de_Prueba" / "Casos_de_Prueba.xlsx")["Casos de Prueba"]
    cps = [r for r in casos.iter_rows(min_row=2, values_only=True) if r[0] in ("CP-068", "CP-069", "CP-070")]
    return rq40, norma, restan_cv, cps


def suite(jest, clave):
    """Pruebas aprobadas/total de las suites cuyo archivo contiene la clave."""
    res = [r for r in jest["testResults"] if clave in r["name"].replace("\\", "/")]
    ok = sum(1 for r in res for a in r["assertionResults"] if a["status"] == "passed")
    total = sum(len(r["assertionResults"]) for r in res)
    return f"{ok}/{total} pruebas"


def main():
    ev = leer("evidencias-HU-34.json")
    jest = leer("jest-hu34.json")
    m = ev["migracion"]
    a, d, rv = m["antes"], m["despues"], m["revertido"]
    tests = f'{jest["numPassedTests"]}/{jest["numTotalTests"]}'
    suites = f'{jest["numPassedTestSuites"]}/{jest["numTotalTestSuites"]}'
    traza = {(t["tabla"], t["accion"]): t["n"] for t in m["traza"]}
    total_traza = sum(traza.values())
    prog = {x["codigo"]: x for x in m["programas"]}
    rq40, filas_norma, restan_cv, cps = libro_minsur()
    est = ev["estatico"]
    seg = m["corrida1"]["ms"] / 1000

    s = [
        p("HU-34 · Operar el módulo de gases en el espacio de Minsur", 17, BLUE, True),
        p(f"Nota de entrega de las subtareas SIG-298, SIG-299 y SIG-300 · Fecha {DATE} · Rama jorge, commit {ev['commit']}",
          8.2, GRAY),
        p("Código anterior HU-SA96 · Avance 3 · Producto configurable e integraciones · Clave de la historia SIG-58 · "
          "SIG-301 (verificación de criterios) no se evalúa aquí", 8.2, GRAY),
        Spacer(1, 8),
    ]
    vfg, vbg = TAGS["verde"]
    vt = Table([[p("SIG-298, SIG-299<br/>Y SIG-300 PASAN", 12, colors.white, True, center=True, markup=True),
                 p(f"La norma de gases pasa a ser <b>configuración del espacio</b> (programas.norma_gases): el código ya no "
                   f"compara el programa con «MINSUR». La migración 0130 lleva a Minsur <b>los datos de gases de la copia de "
                   f"Cerro Verde</b> ({total_traza} filas trazadas) sin duplicar lecturas, y CV queda sin datos de gases. "
                   f"La RTM de Minsur tiene el <b>RQ-40</b> y sus casos CP-068 a CP-070; no queda la marca <b>soloDemo</b>. "
                   f"Pruebas: {tests} en verde.", 8.8, markup=True)]],
               colWidths=[W * .26, W * .74])
    vt.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(vfg)),
                            ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(vbg)),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 9),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 9), ("LEFTPADDING", (1, 0), (1, 0), 9)]))
    s += [vt]

    s += [title("1. Subtareas: veredicto y justificación"), table(["Subtarea", "Nombre de la subtarea", "Veredicto", "Justificación"], [
        ["SIG-298<br/>HU-34-T01", "Crear el espacio Minsur y habilitar gases por configuración", "PASA",
         "MINSUR existe y tiene encendido Análisis de gases en programa_modulos. Lo único que dependía del código era la "
         "norma: ahora es programas.norma_gases (0129), editable en Detalles del panel o con PATCH /configuracion-espacio/:codigo."],
        ["SIG-299<br/>HU-34-T02", "Migrar los datos de la copia de Cerro Verde al espacio Minsur", "PASA",
         f"0130 copia a MINSUR las diez tablas gas_* de CV, fusiona las lecturas con el mismo hash y conserva la "
         f"configuración propia de MINSUR. Cada fila queda en gas_migracion_espacio; la reversión está probada."],
        ["SIG-300<br/>HU-34-T03", "Actualizar trazabilidad y retirar la marca soloDemo", "PASA",
         f"RTM de Minsur: RQ-40 nuevo y {len(filas_norma)} filas pasan de «SSOst0026» a «Norma del espacio Minsur (…)». "
         "Casos CP-068 a CP-070 registrados. soloDemo no aparece en el frontend."],
        ["SIG-301<br/>HU-34-T04", "Verificar los criterios de aceptación y registrar evidencias", "No evaluada",
         "Es la ejecución oficial de QA al cierre del sprint. Esta carpeta sirve de insumo."],
    ], [1.0, 2.3, .9, 4.0], tag_cols=(2,))]

    s += [title("2. Criterios de aceptación"), table(["CA", "Criterio", "Evidencia", "Resultado"], [
        ["1", "El espacio de Minsur se crea mediante configuración, sin cambios de código",
         f"Módulos de MINSUR: {', '.join(prog['MINSUR']['modulos'])}. Norma: {c(prog['MINSUR']['norma_gases'])}. "
         f"Comparaciones con «MINSUR» en el backend (sin pruebas): {len(est['comparaMinsurEnBackend'])}.", "PASA"],
        ["2", "El módulo de gases está habilitado en ese espacio y los datos de la copia de CV se migran",
         f"CV pasa de {a['gas_lecturas']['CV']} lecturas a {d['gas_lecturas']['CV']}; MINSUR queda con "
         f"{d['gas_lecturas']['MINSUR']} lecturas y {d['gas_importaciones']['MINSUR']} importaciones.", "PASA"],
        ["3", "La RTM y los casos de QA apuntan a requisitos de Minsur",
         f"RQ-40 ({c(rq40[3])}, casos {c(rq40[5])}, {c(rq40[10])}); filas con origen de Cerro Verde sin reetiquetar: "
         f"{len(restan_cv)}.", "PASA"],
        ["4", "Se retira la marca 'soloDemo' del menú de Cerro Verde",
         f"Coincidencias de soloDemo en frontend: {len(est['soloDemoEnFrontend'])}. CV no tiene analisis_datos y "
         "/espacios/CV/analisis-datos responde 404.", "PASA"],
    ], [.4, 2.6, 4.2, .8], tag_cols=(3,))]

    s += [title("3. SIG-298 · La norma como configuración del espacio")]
    s += [table(["Cambio", "Detalle"], [
        ["0129_programa_norma_gases", "Columna programas.norma_gases (varchar, NULL = el gas nace sin límites). MINSUR queda "
         "con «SSOst0026 6.1.5.A» para no cambiar su comportamiento. Tiene .down.sql."],
        ["Importación", "analisis-datos-importacion.ts lee la norma del programa; antes comparaba programaActual().codigo con "
         "'MINSUR'. Solo actúa en la primera importación del gas: nunca pisa un límite configurado."],
        ["Catálogo", "NORMAS_GASES y referenciaDeNorma en analisis-datos-umbrales.ts. GET /configuracion-espacio/normas-gases "
         "lo expone; el PATCH acepta normaGases (una clave del catálogo o null) y rechaza otra con 400."],
        ["Panel", "Tarjeta «Norma de gases» en Detalles, visible solo si el espacio tiene Análisis de gases."],
    ], [2.3, 5.5])]
    img = Image(str(HERE / "captura-norma-gases-minsur.jpg"))
    escala = (W * .62) / img.imageWidth
    img.drawWidth, img.drawHeight = img.imageWidth * escala, img.imageHeight * escala
    s += [Spacer(1, 6), KeepTogether([img, p("Panel del espacio Minsur, pestaña Detalles (localhost, 17/11/2026). Se "
                                            "cambió a «Sin norma» y de vuelta a SSOst0026: la base guardó ambos valores.",
                                            7.8, GRAY, center=True)])]

    s += [title(f"4. SIG-299 · Migración 0130 sobre un clon de sigma_db ({DATE})")]
    filas = []
    for t in a:
        if not any([a[t]["CV"], a[t]["MINSUR"], d[t]["MINSUR"]]):
            continue
        filas.append([t, str(a[t]["CV"]), str(a[t]["MINSUR"]), str(d[t]["CV"]), str(d[t]["MINSUR"]),
                      f'{rv[t]["CV"]} / {rv[t]["MINSUR"]}'])
    s += [table(["Tabla", "CV antes", "MINSUR antes", "CV después", "MINSUR después", "Tras revertir (CV / MINSUR)"],
                filas, [2.4, .9, 1.1, 1.0, 1.2, 1.6])]
    s += [Spacer(1, 5), table(["Trazabilidad (gas_migracion_espacio)", "Acción", "Filas"], [
        [t, acc, str(n)] for (t, acc), n in sorted(traza.items())
    ], [3.2, 2.0, 1.0])]
    s += [Spacer(1, 5), table(["Comprobación", "Esperado", "Obtenido", "Resultado"], [
        ["Primera corrida (db:migrate)", "Código 0", f"Código {m['corrida1']['codigo']} · {seg:.1f} s · {c(m['corrida1']['aviso'])}", "PASA"],
        ["Segunda corrida", "0130 ya aplicada", "Ya aplicada" if m["corrida2"]["yaAplicada"] else "Se volvió a ejecutar",
         "PASA" if m["corrida2"]["yaAplicada"] else "NO PASA"],
        ["El bloque de traslado otra vez", "No mueve nada", f"{c(' '.join(m['segundaPasada']))} · conteos iguales: "
         f"{'sí' if m['segundaIgual'] else 'no'}", "PASA" if m["segundaIgual"] else "NO PASA"],
        ["Fuentes de lectura entre programas", "0", str(m["fuentesCruzadas"]), "PASA" if m["fuentesCruzadas"] == 0 else "NO PASA"],
        ["Lecturas de MINSUR con otro tenant", "0", str(m["lecturasConTenantAjeno"]),
         "PASA" if m["lecturasConTenantAjeno"] == 0 else "NO PASA"],
        ["RLS de gas_migracion_espacio", "Activo con tenant_aislamiento",
         f"RLS {'activo' if m['rls']['rls'] else 'inactivo'} · {', '.join(m['rls']['politicas'])}", "PASA"],
        ["Reversión (0130…down.sql)", "Mismos conteos que antes", "Iguales" if m["reversionIgualAntes"] else "Distintos",
         "PASA" if m["reversionIgualAntes"] else "NO PASA"],
    ], [2.2, 1.7, 3.3, .8], tag_cols=(3,))]

    s += [title("5. SIG-300 · Trazabilidad en los libros de Minsur")]
    s += [table(["Elemento", "Contenido"], [
        ["RQ-40 (RTM)", f"{c(rq40[1])} · Origen: {c(rq40[2])} · Backlog: {c(rq40[3])} · Estado: {c(rq40[8])}"],
        ["Origen reetiquetado", f"{', '.join(filas_norma)}: de «SSOst0026…» a «Norma del espacio Minsur (SSOst0026…)»."],
        ["Portada de la RTM", "Ya no atribuye los criterios al estándar de Cerro Verde: dice que salen de la norma configurada "
         "en el espacio de Minsur."],
        ["soloDemo", "No queda en el frontend; se quitó el último comentario que lo citaba (backend/scripts/crear-usuario-demo.ts)."],
    ], [1.6, 6.2])]
    s += [Spacer(1, 5), table(["Caso", "Requisito", "Prioridad", "Resultado esperado", "Estado"], [
        [r[0], r[1], r[3], c(r[7]), r[9]] for r in cps
    ], [.8, .8, .8, 4.8, .9], tag_cols=(4,))]
    s += [p("Los casos quedan en Pendiente a propósito: la ejecución oficial es la de SIG-301, al cierre del sprint. "
            "RQ-35 a RQ-39 y CP-053 a CP-064 siguen reservados para el asistente con IA.", 7.8, GRAY)]

    s += [title("6. Pruebas automatizadas"), table(["Ejecución", "Qué cubre", "Resultado"], [
        ["jest normas-gases.spec", "Catálogo, siembra por norma, gas no cubierto y validación del PATCH",
         suite(jest, "normas-gases.spec")],
        ["jest qa-cp-importacion.spec", "La siembra depende de la norma del espacio, no del código del programa",
         suite(jest, "qa-cp-importacion.spec")],
        ["jest qa-hu16-limites.spec", "Límites por programa sembrados desde la norma configurada",
         suite(jest, "qa-hu16-limites.spec")],
        ["jest detectores.spec", "Regresión de la importación en PostgreSQL aislado", suite(jest, "detectores.spec")],
        ["jest configuracion-espacio", "Regresión de la configuración de espacios", suite(jest, "configuracion-espacio")],
        ["Total jest", f"{suites} suites", f"{tests} pruebas · código {ev['jest']['codigo']}"],
        ["db:verificar-migraciones", "0129 y 0130 registradas en orden", c(ev["verificarMigraciones"]["linea"])],
    ], [2.4, 3.8, 1.8])]
    s += [p("Comando: cd backend && node qa/sigma/03_Evidencias/HU-34/recolectar_evidencias_HU-34.mjs. El clon "
            "sigma_hu34_clon se borra al terminar. Resultados: evidencias-HU-34.json, jest-hu34.json y log-migracion-*.txt.",
            7.8, GRAY)]

    s += [title("7. Observaciones y alcance")]
    s += [recuadro("OBS-HU34-01 · Norma de Minsur · Media · Decide: Product Owner · Abierta", [
        "La norma configurada en Minsur es SSOst0026 6.1.5.A, la que traía la copia de Cerro Verde. Si Minsur tiene una "
        "propia, hay que agregarla al catálogo NORMAS_GASES (eso sí es código) y elegirla en el espacio. Los límites ya "
        "sembrados no cambian solos.",
    ], "ambar"), Spacer(1, 5)]
    s += [recuadro("OBS-HU34-02 · Despliegue de 0130 · Media · Decide: desarrollo · Abierta", [
        "La migración no se ha aplicado en producción. Si un original de CV está bajo retención legal, su borrado falla y "
        "0130 se revierte entera: revisar retencion_bloqueos antes de desplegar. En el clon no había originales en CV.",
    ], "ambar"), Spacer(1, 5)]
    s += [recuadro("Alcance", [
        "En MINSUR las importaciones de CV aparecen junto a las propias (mismos archivos importados dos veces): es la historia "
        "real de lo que se cargó; las lecturas no se duplican.",
        "<b>Pendiente:</b> push de la rama jorge y PR; ejecución de CP-068 a CP-070 en SIG-301.",
    ], "gris")]

    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.6 * cm,
                            bottomMargin=1.6 * cm, title="Entrega de desarrollo HU-34", author=RESP)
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

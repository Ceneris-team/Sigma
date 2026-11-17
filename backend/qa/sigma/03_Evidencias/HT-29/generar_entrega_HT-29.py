"""Genera la nota de entrega de HT-29 · SIG-234 (T01), SIG-235 (T02) y SIG-236 (T03).
Mismo formato que las entregas de HT-21 y HT-22. Uso, desde esta carpeta:  py generar_entrega_HT-29.py
Lee evidencias-HT-29.json y jest-ht29.json, que escribe recolectar_evidencias_HT-29.mjs.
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
DATE = "17/11/2026"
OUT = HERE / "Entrega_desarrollo_HT-29_2026-11-17.pdf"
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
          "Abierto": "rojo", "Abierta": "ambar"}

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
    canvas.drawRightString(w - 1.6 * cm, h - 18, "HT-29 · SIG-234, SIG-235 y SIG-236")
    canvas.setStrokeColor(LINE)
    canvas.line(1.6 * cm, 34, w - 1.6 * cm, 34)
    canvas.setFillColor(GRAY)
    canvas.drawString(1.6 * cm, 22, f"Entrega HT-29 · v1.0 · {DATE} · {RESP}, Aseguramiento de Calidad")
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
    ev = leer("evidencias-HT-29.json")
    jest = leer("jest-ht29.json")
    a, d = ev["sig234"]["antes"], ev["sig234"]["despues"]
    v1, v2 = ev["sig235"]["corrida1"], ev["sig235"]["corrida2"]
    ex = ev["existente"]
    verde, rojo = ev["sig236"]["verde"], ev["sig236"]["duplicadoForzado"]
    n_antes = len(a["repetidos"])
    n_despues = len(d["repetidos"])
    prefijos = ", ".join(r["prefijo"] for r in a["repetidos"])
    total_mig = d["migraciones"]
    tests = f'{jest["numPassedTests"]}/{jest["numTotalTests"]}'
    seg = v1["ms"] / 1000
    trasladados = ex["antes"]["viejos"] - ex["despues"]["viejos"]
    ejecutadas_ex = ", ".join(ex["ejecutadas"])
    linea_rojo = next(l for l in rojo["salida"].splitlines() if "repetido" in l).strip(" -")

    s = [
        p("HT-29 · Consolidar la numeración de migraciones", 17, BLUE, True),
        p(f"Nota de entrega de las subtareas SIG-234, SIG-235 y SIG-236 · Fecha {DATE} · Rama jorge, commit 1964aabc "
          "(corrección de la base pendiente de commit)", 8.2, GRAY),
        p("Código anterior HT-SA04 · Avance 2 · Plataforma segura y multi-cliente · SIG-237 (verificación de criterios) "
          "no se evalúa aquí", 8.2, GRAY),
        Spacer(1, 8),
    ]
    vfg, vbg = TAGS["verde"]
    vt = Table([[p("SIG-234, SIG-235<br/>Y SIG-236 PASAN", 12, colors.white, True, center=True, markup=True),
                 p(f"<b>backend/drizzle</b> pasa de <b>{n_antes} prefijos repetidos a {n_despues}</b> en {total_mig} "
                   f"migraciones, con un orden único en src/db/migraciones.ts. Una <b>base vacía migra de cero</b> "
                   f"({v1['ejecutadas']}/{total_mig} archivos, código {v1['codigo']}, {seg:.1f} s) y una base existente "
                   f"no re-ejecuta nada. <b>npm run db:verificar-migraciones</b> sale con código {rojo['codigo']} ante un "
                   "número repetido y corre en el CI de cada PR.", 8.8, markup=True)]],
               colWidths=[W * .26, W * .74])
    vt.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(vfg)),
                            ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(vbg)),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 9),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 9), ("LEFTPADDING", (1, 0), (1, 0), 9)]))
    s += [vt]

    s += [title("1. Subtareas: veredicto y justificación"), table(["Subtarea", "Nombre de la subtarea", "Veredicto", "Justificación"], [
        ["SIG-234<br/>HT-29-T01", "Identificar prefijos duplicados y definir el orden determinista de las migraciones", "PASA",
         f"Se identificaron {n_antes} prefijos repetidos (la auditoría contaba 15). El orden es el alfabético de los nombres y "
         "vive en una sola lista (src/db/migraciones.ts) que leen el runner y el CI."],
        ["SIG-235<br/>HT-29-T02", "Consolidar la numeración y validar la migración de una base vacía", "PASA",
         f"14 archivos renombrados con sufijo b y 9 sin uso movidos a drizzle/historico/. Una base vacía crea "
         f"{v1['ejecutadas']} migraciones sin errores y queda con el esquema de la app; una existente traslada sus registros "
         "sin re-ejecutar nada."],
        ["SIG-236<br/>HT-29-T03", "Añadir un control en CI que rechace nuevos prefijos repetidos", "PASA",
         "Nuevo paso «Numeración de migraciones» en ci.yml y un segundo paso que migra una base vacía. Verificado en local; "
         "la primera ejecución en GitHub llegará con el PR."],
        ["SIG-237<br/>HT-29-T04", "Verificar los criterios de aceptación y registrar evidencias", "No evaluada",
         "Corresponde a la verificación de QA. Las evidencias de esta carpeta sirven de insumo."],
    ], [1.0, 2.3, .9, 4.0], tag_cols=(2,))]

    s += [title("2. Verificación de cada subtarea"), table(["Subtarea", "Qué se verificó", "Esperado", "Obtenido", "Resultado"], [
        ["SIG-234", "Prefijos repetidos en backend/drizzle (CA 1)", "0",
         f"Antes {n_antes} (commit ca63aaaf); ahora {n_despues} en {total_mig} migraciones", "PASA"],
        ["SIG-234", "Orden determinista", "Lista = orden alfabético de los archivos", c(verde["salida"]), "PASA"],
        ["SIG-234", "Base existente con los nombres viejos", "Ninguna renombrada se re-ejecuta",
         f"{trasladados} registros trasladados; solo corren {len(ex['ejecutadas'])} que faltaban de verdad", "PASA"],
        ["SIG-235", "BD vacía migra de cero (CA 2)", "Código 0, sin errores",
         f"{v1['ejecutadas']}/{total_mig} archivos, código {v1['codigo']}, {len(v1['errores'])} errores", "PASA"],
        ["SIG-235", "Segunda corrida sobre la misma base", "No ejecuta nada",
         f"{v2['ejecutadas']} ejecutadas, {v2['yaAplicadas']} ya aplicadas", "PASA"],
        ["SIG-235", "Esquema resultante", "Tablas y columnas de src/db/schema",
         "Coincide; lo distinto es legado de la base local (sección 5)", "PASA"],
        ["SIG-236", "Número repetido forzado (CA 3)", "Código de salida 1",
         f"Código {rojo['codigo']}: {c(linea_rojo)}", "PASA"],
        ["SIG-236", "Pruebas automatizadas del control", "Todas pasan", f"{tests} (jest, 2 suites)", "PASA"],
    ], [.8, 2.2, 1.7, 3.2, .8], tag_cols=(4,))]

    s += [title("3. Qué se cambió")]
    s += [table(["Cambio", "Detalle"], [
        ["14 renombradas", "El segundo archivo de cada par, en el orden en que ya corría, recibe la letra b: "
         "0005b, 0006b, 0025b, 0029b, 0033b, 0049b, 0052b, 0063b, 0066b, 0067b, 0068b, 0116b, 0117b, 0121b."],
        ["9 a drizzle/historico/", "Archivos que ninguna cadena ejecutaba: 0002, 0004_tipo_ubicacion, 0006_overconfident, "
         "0007_shocking, 0015, 0027_catalogo, 0028_catalogo, 0111_renombrar (+ .down). Su README explica cada uno."],
        ["Esquema base", "0000 (antes comentado) + 0001 + 0003 solo corren en una base vacía, con las funciones, triggers y "
         "columnas que traían las bases con datos. En una base existente se registran sin ejecutarse."],
        ["db:migrate", "Lee la lista ordenada, traslada en _manual_migrations los nombres viejos al nuevo y falla si falta "
         "un archivo de la cadena."],
        ["CI y pruebas", "npm run db:verificar-migraciones, paso de base vacía en ci.yml y src/db/migraciones.spec.ts."],
    ], [1.3, 6.5])]

    s += [title(f"4. Ejecuciones ({DATE}, bases desechables sigma_ht29_*)"), table(["Ejecución", "Qué mide", "Resultado"], [
        ["Base vacía, 1.ª corrida", "Migración de cero", f"{v1['ejecutadas']} archivos · código {v1['codigo']} · {seg:.1f} s"],
        ["Base vacía, 2.ª corrida", "Idempotencia", f"{v2['ejecutadas']} ejecutadas · {v2['yaAplicadas']} ya aplicadas"],
        ["Clon de sigma_db", "Base existente", f"{trasladados} traslados · ejecutó {ejecutadas_ex}"],
        ["db:verificar-migraciones", "Directorio actual", f"código {verde['codigo']}"],
        ["db:verificar-migraciones", f"Con {rojo['archivo']}", f"código {rojo['codigo']}"],
        ["jest", "migraciones.spec y analisis-datos-migraciones.spec", f"{tests} pruebas"],
    ], [1.8, 2.6, 3.4])]
    s += [p("Comando: cd backend && node qa/sigma/03_Evidencias/HT-29/recolectar_evidencias_HT-29.mjs. Resultados en "
            "qa/sigma/03_Evidencias/HT-29 (evidencias-HT-29.json, jest-ht29.json, log-*.txt, diferencias-esquema.txt).",
            7.8, GRAY)]

    s += [title("5. Observaciones y alcance")]
    s += [recuadro("OBS-HT29-01 · CI · Baja · Decide: desarrollo · Abierta", [
        "Los dos pasos nuevos de ci.yml aún no corrieron en GitHub; se verán en el primer PR. El de base vacía usa psql "
        "del runner para crear la base sigma_migraciones.",
    ], "ambar"), Spacer(1, 5)]
    s += [recuadro("OBS-HT29-02 · Seguridad (HT-21) · Media · Decide: desarrollo · Abierta", [
        "En una base donde 0127_rls_tenant ya estaba aplicada antes de 0121b y 0124 (caso de la sigma_db local), "
        f"{c('plantillas_entregables')} e {c('invitaciones_organizacion')} quedan sin las políticas tenant_aislamiento "
        "y plataforma_total. En una base creada desde cero sí las tienen. No lo causa HT-29: lo hizo visible la comparación.",
    ], "ambar"), Spacer(1, 5)]
    s += [recuadro("Diferencias restantes con la base local (no son defectos)", [
        "Solo en sigma_db: la tabla metas_monitoreo, el índice idx_ausencias_ref_externa_rrhh y NOT NULL en "
        "equipos_historial_estado; nada de eso está en src/db/schema. El resto son nombres de constraints "
        "(alertas_vencimiento_new_*) y CHECK escritos de otra forma. Detalle en diferencias-esquema.txt.",
        "<b>Pendiente:</b> commit de la corrección de 0003 y de esta carpeta de evidencias; push de la rama jorge.",
    ], "gris")]

    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.6 * cm,
                            bottomMargin=1.6 * cm, title="Entrega de desarrollo HT-29", author=RESP)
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

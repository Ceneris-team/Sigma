"""Genera el informe de QA de HU-08 (SIG-77, subtarea SIG-377) desde resultado.json, la RTM y las capturas.

Uso, desde esta carpeta:  py -3 generar_informe_HU-08.py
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
EV = QA / "03_Evidencias/HU-08"
R2 = EV / "ronda2"
DATE = "13/11/2026"
OUT = HERE / "Informe_QA_HU-08_2026-11-13.pdf"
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
    "Listo": "verde", "Aprobado": "verde", "Cumple": "verde", "Cerrado": "verde", "Conforme": "verde",
    "En curso": "ambar", "PO": "ambar", "Parcial": "ambar", "Informativo": "ambar",
    "Fallido": "rojo", "Abierto": "rojo",
    # Estados esperados de una jornada: son resultados correctos, nunca rojo.
    "No conforme": "azul", "Con alarmas": "azul", "Incompleta": "azul",
    "Dev": "azul", "QA": "azul",
    "No aplica": "gris", "Por hacer": "gris", "Pendiente": "gris", "No probado": "gris",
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
    canvas.drawRightString(w - 1.6 * cm, h - 18, "HU-08 · Evidencia de SIG-377")
    canvas.setStrokeColor(LINE)
    canvas.line(1.6 * cm, 34, w - 1.6 * cm, 34)
    canvas.setFillColor(GRAY)
    canvas.drawString(1.6 * cm, 22, f"Informe QA HU-08 · v1.0 · {DATE} · {RESP}, Aseguramiento de Calidad (QA)")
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


def main():
    datos = json.loads((EV / "resultado.json").read_text(encoding="utf-8"))
    r2 = datos["ronda2"]
    reg1 = {r["nombre"]: r for r in datos["regresion"]}
    reg2 = {r["nombre"]: r for r in r2["regresion"]}
    rtm = openpyxl.load_workbook(QA / "05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx", read_only=True)
    reqs = [row for row in rtm["RTM"].values if row[3] == "SIG-77"]
    rtm.close()
    assert len(reqs) == 4
    req_ok = sum(r[9] == "Aprobado" for r in reqs)
    total, ok = datos["total"], datos["aprobados"]
    api_ok, api_n = datos["totales"]["API"]
    ui_ok, ui_n = datos["totales"]["UI"]
    s1, c1 = reg1["regresion-sin-bd"], reg1["regresion-con-bd"]
    s2, c2 = reg2["regresion-sin-bd"], reg2["regresion-con-bd"]
    m = datos["metricas"]
    assert ok == total and req_ok == 4 and s2["fallos"] == 0
    assert set(c2["archivos"]) == {"qa-cp-sprint2.spec.ts"}, c2["archivos"]
    casos_ca = {n: ", ".join(c["id"] for c in datos["casos"] if c["ca"] == n) for n in range(1, 5)}
    veredicto, tono_v = "APTO CON OBSERVACIONES", "verde"

    s = [
        p("HU-08 · Consultar el veredicto de cada jornada", 17, BLUE, True),
        p(f"Proyecto Plataforma San Martin (tablero SIG) · Local: sigma_db, espacio QA08A con 6 jornadas sintéticas, "
          f"rol líder de proyecto · Fecha {DATE}", 8.2, GRAY),
        p("Ramas revisadas: qa_jorge cee99109 (ronda 1) y qa/correcciones 1f9ad49b (ronda 2, corrección de QA); "
          "no integradas en develop · Revisa: Product Owner", 8.2, GRAY),
        Spacer(1, 8),
    ]
    vfg, vbg = TAGS[tono_v]
    vt = Table([[p("APTO CON<br/>OBSERVACIONES", 12, colors.white, True, center=True, markup=True),
                 p(f"Los 4 criterios se cumplen: {ok} de {total} casos aprobados en API y pantalla. "
                   "La regresión halló 1 defecto del producto (DEF-21: el CI quedaba en rojo por la ruta nueva), que QA "
                   f"corrigió y reprobó: {s2['ok']} aprobadas y 0 fallidas en la configuración del CI. "
                   "<b>4 observaciones necesitan decisión del PO</b> (OBS-61, OBS-62, OBS-66 y OBS-67); ninguna bloquea.",
                   8.8, markup=True)]],
               colWidths=[W * .26, W * .74])
    vt.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(vfg)),
                            ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(vbg)),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 9),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 9), ("LEFTPADDING", (1, 0), (1, 0), 9)]))
    s += [vt, Spacer(1, 7), kpis([
        (f"{ok} / {total}", "casos funcionales aprobados", "verde"),
        ("0 / 1", "defectos del producto abiertos / cerrados", "verde"),
        (f"{api_ok + ui_ok}", f"pruebas automatizadas aprobadas ({api_ok} Jest + {ui_ok} Playwright)", "verde"),
        (f"{req_ok} / 4", "requisitos aprobados (RTM)", "verde"),
        ("7", "observaciones (4 para el PO, 3 para Dev)", "ambar"),
    ])]

    s += [title("1. Subtareas y estado propuesto"), table(["Subtarea", "Tarea", "Estado", "Fundamento"], [
        ["SIG-374", "HU-08-T01 Mostrar los estados de conformidad por jornada", "Listo",
         f"{casos_ca[1]} aprobados; DEF-21 (conteo de endpoints del CI) cerrado en 1f9ad49b."],
        ["SIG-375", "HU-08-T02 Presentar el veredicto y abrir el detalle de jornada", "Listo",
         f"{casos_ca[2]}, {casos_ca[3]} aprobados: tarjeta, frase, detalle y KPI de TWA."],
        ["SIG-376", "HU-08-T03 Añadir filtros de fecha, equipo y trabajador", "Listo",
         f"{casos_ca[4]} aprobados, incluido el tope de 31 días con 400."],
        ["SIG-377", "Validar criterios, flujos y errores; registrar evidencias y defectos", "Listo",
         "QA terminó: pruebas ejecutadas, evidencias y defectos registrados, e informe adjunto en esta subtarea."],
    ], [.85, 2.45, .7, 3.2], tag_cols=(2,))]

    s += [Spacer(1, 8), recuadro("2. Fallos previos y cómo se resolvieron · 1 defecto del producto", [
        f"<b>Producto (DEF-21, SIG-374).</b> <i>Síntoma:</i> la regresión del CI fallaba 1 prueba ({s1['ok']} aprobadas y "
        f"{s1['fallos']} fallida). <i>Causa:</i> qa-cp-ejecucion.spec.ts › CP-036 esperaba 28 endpoints; 8c84d482 añadió el 29 "
        "(jornadas) sin actualizarlo. En la base 195adce1 pasaba 27 de 27. <i>Solución:</i> QA subió el conteo a 29 y nombró la ruta "
        "(1f9ad49b). La ruta ya estaba protegida: 401 sin sesión.",
        "<b>Pruebas (Playwright, ensayo).</b> <i>Síntoma:</i> 14 de 18 fallaban. <i>Causa:</i> la prueba esperaba «03/10/2026» y la "
        "pantalla escribe «03 oct. 2026». <i>Solución:</i> se corrigió la prueba, no el producto; corrida oficial 18 de 18.",
        f"<b>Entorno (regresión con sigma_db).</b> <i>Síntoma:</i> {c2['fallos']} fallos en qa-cp-sprint2.spec.ts (CP-049). <i>Causa:</i> "
        "sigma_db local no tiene las migraciones 0124 y 0125 de HU-18. Fallan igual en la base 195adce1. Es previo y ajeno a HU-08 (OBS-59).",
    ], "rojo")]

    s += [title("3. Cobertura por criterio de aceptación"), table(
        ["Criterio", "Requisito verificado", "Casos", "Resultado", "Obs."],
        [[f"CA-{i}", f"{r[0]} · {r[1]}", r[6], r[9],
          {1: "DEF-21 cerrado; OBS-61, OBS-62", 2: "OBS-61, OBS-65", 3: "—", 4: "OBS-63, OBS-64"}[i]]
         for i, r in enumerate(reqs, 1)] +
        [["Transversal", "Regresión del backend (dos configuraciones, dos rondas)", ", ".join(datos["rg"] + r2["rg"]),
          "Aprobado", "OBS-59 (con base)"],
         ["Transversal", f"Volumen informativo ({datos['nf']})", datos["nf"], "Informativo", "OBS-66"]],
        [.85, 3.4, 1.45, .85, 1.15], tag_cols=(3,), size=7.9)]

    s += [KeepTogether([title("4. Comportamiento esperado vs. obtenido: situación de la jornada × estado"),
          p("Cada fila es el <b>comportamiento esperado</b> según las reglas acordadas para HU-08 (pendientes de validar por el PO, OBS-61). "
            "«No conforme», «Con alarmas» o «Incompleta» son resultados correctos para esa jornada, no errores de la plataforma.",
            7.8, GRAY, markup=True), Spacer(1, 3),
          table(["Situación de la jornada", "Estado", "Gas crítico", "Por qué es lo esperado", "Casos", "Resultado"], [
              ["Sin alarmas y todos los gases con 60 min o más", "Conforme", "Tóxico más cerca de su límite",
               "CA-1; el O₂ solo si no hay otro gas", "CP-161, 162, 163, 170", "Aprobado"],
              ["Lectura que toca el punto de ajuste (10 ppm o 19,5 %vol)", "Con alarmas", "La alarma que más se pasó",
               "CA-1; tocar el límite ya es cruzarlo", "CP-161, 162, 170, 171", "Aprobado"],
              ["Lectura que toca la evacuación (15 ppm)", "No conforme", "La evacuación",
               "CA-1; la evacuación gana a todo", "CP-161, 162, 163, 171", "Aprobado"],
              ["TWA confiable sobre el límite ajustado, sin alarmas", "No conforme", "El TWA (6 frente a 5 ppm)",
               "CA-1; Brief & Scala, «>» estricto; igual al límite es conforme", "CP-161, 162, 171, 173", "Aprobado"],
              ["Sin alarmas y algún gas con menos de 60 min", "Incompleta", "Tóxico más cerca, con el gas incompleto",
               "CA-1; no hay datos para decidir", "CP-161, 162, 170, 171", "Aprobado"],
              ["Alarma de punto de ajuste y medición corta", "Con alarmas", "La alarma",
               "CA-1; la alarma es un hecho aunque falten minutos", "CP-162", "Aprobado"],
          ], [1.95, 1.15, 1.4, 1.95, 1.1, .8], tag_cols=(1, 5), size=7.5)])]

    s += [title("5. Herramientas y tipo de prueba"), table(["Herramienta", "¿Se usó?", "Tipo de prueba", "Por qué", "Resultado"], [
        ["Jest + PostgreSQL", "Sí", "API, reglas y bordes",
         "Consulta real en un esquema temporal; bordes de 10/15 ppm, 60 min y TWA; 4 mutaciones, las 4 detectadas.",
         f"{api_ok} aprobadas · {api_n - api_ok} fallidas"],
        ["Playwright 1.56 (Edge)", "Sí", "UI y HTTP real",
         "Lista, 6 tarjetas con su frase, detalle, KPI de TWA, filtros, 401 y 400.", f"{ui_ok} aprobadas · {ui_n - ui_ok} fallidas"],
        ["Jest (QA_HU08_VOLUMEN)", "Sí", "Volumen, informativo",
         f"{m['lecturas']:,} lecturas: 1 día {m['dia']['ms'] / 1000:.1f} s; 31 días {m['mes']['ms'] / 1000:.1f} s y "
         f"{m['mes']['bytes'] / 1e6:.1f} MB. Sin meta.".replace(",", " ").replace(".", ","), "Informativo"],
        ["Jest (npm run test:ci)", "Sí", "Regresión · por defecto", "Configuración del CI, sin DATABASE_URL.",
         f"R1 {s1['ok']} · {s1['fallos']} fallida; R2 {s2['ok']} · {s2['fallos']} fallidas"],
        ["Jest --runInBand", "Sí", "Regresión · con sigma_db", "DATABASE_URL de backend/.env, en serie.",
         f"R1 {c1['ok']} · {c1['fallos']} fallidas; R2 {c2['ok']} · {c2['fallos']} fallidas"],
        ["k6 / Locust", "No", "Carga", "La subtarea no pide carga; el volumen se midió como información.", "No aplica"],
    ], [1.35, .6, 1.2, 2.75, 1.45], tag_cols=(4,), size=7.9)]
    s += [p(f"Desglose de la regresión con sigma_db. Ronda 1: qa-cp-sprint2.spec.ts 3 (CP-049, OBS-59), qa-cp-ejecucion.spec.ts 1 (DEF-21), "
            f"exposicion-jornadas.spec.ts 1 (tiempo de espera por carga; sola pasa 8 de 8, OBS-43). Ronda 2: solo qa-cp-sprint2.spec.ts 3 (OBS-59), "
            f"previo a HU-08. Las {s2['omitidas']} omitidas por defecto necesitan DATABASE_URL. <b>El PO decide cuándo se migra sigma_db local (OBS-59).</b>",
            8, markup=True)]

    s += [title("6. Evidencias: captura del HTML que generó cada herramienta"),
          captura(f"<b>Jest</b> · <font color='#1E7B4A'><b>{api_ok} aprobadas · 0 fallidas</b></font> · tabla de casos CP-161 a CP-168",
                  EV / "EV-CP-161_captura-informe-jest.png", "EV-CP-161", "QA/03_Evidencias/HU-08/reporte-qa.html", ancho=.85, alto_max=200),
          captura(f"<b>Playwright</b> · <font color='#1E7B4A'><b>{ui_ok} aprobadas · 0 fallidas</b></font> · lista completa",
                  QA / "03_Evidencias/HU-08/EV-CP-169_captura-informe-playwright.png", "EV-CP-169",
                  "QA/03_Evidencias/HU-08/playwright/index.html", ancho=.72, alto_max=300),
          captura("<b>Pantalla</b> · tarjeta de la jornada no conforme por TWA (QA-0804, 03/10)",
                  EV / "EV-CP-171_tarjeta-no-conforme-twa.png", "EV-HU08-EV-CP-171_tarjeta-no-conforme-twa",
                  "QA/03_Evidencias/HU-08/playwright/index.html", ancho=.8),
          captura(f"<b>Jest · regresión por defecto, ronda 2</b> · {s2['ok']} aprobadas · 0 fallidas · resumen",
                  R2 / "captura-regresion-sin-bd.png", "EV-HU08-R2-regresion-sin-bd",
                  "QA/03_Evidencias/HU-08/ronda2/regresion-sin-bd.html", ancho=.62),
          captura(f"<b>Jest · regresión con sigma_db, ronda 2</b> · {c2['ok']} aprobadas · {c2['fallos']} fallidas (OBS-59) · resumen",
                  R2 / "captura-regresion-con-bd.png", "EV-HU08-R2-regresion-con-bd",
                  "QA/03_Evidencias/HU-08/ronda2/regresion-con-bd.html", ancho=.62)]

    obs = {o["id"]: o for o in datos["observaciones"]}
    filas_obs = [["DEF-21", "Cerrado. CP-036 esperaba 28 endpoints y /jornadas es el 29: CI en rojo (SIG-374). Corregido en 1f9ad49b.", "Dev"]]
    cortas = {
        "OBS-61": "Reglas de los 4 estados y del gas crítico acordadas entre Dev y QA; falta que el PO las valide.",
        "OBS-62": "Una subida que pasa el punto de ajuste y la evacuación cuenta como «2 alarmas». ¿Episodios o cruces de nivel?",
        "OBS-63": "Con más de 31 días aparece el error, pero la lista sigue mostrando el rango anterior.",
        "OBS-64": "Solo «desde» posterior a la última lectura: el 400 habla de una fecha de fin que nadie eligió.",
        "OBS-65": "En la tarjeta del TWA, el «120» queda separado de «% del límite».",
        "OBS-66": f"31 días de 160 detectores: {m['mes']['ms'] / 1000:.1f} s y {m['mes']['bytes'] / 1e6:.1f} MB, sin paginación ni meta.".replace(".", ",", 2),
        "OBS-67": "«Supervisor o cliente»: no existe rol cliente y solo_lectura recibe 403. ¿Qué rol usa el cliente?",
    }
    for i, t in cortas.items():
        filas_obs.append([i, t, obs[i]["decide"]])
    filas_obs += [
        ["OBS-59", "(Ya registrada en HU-18.) sigma_db local sin las migraciones 0124 y 0125: CP-049 falla 3 con base.", "Dev"],
        ["OBS-43", "(Ya registrada en HT-88.) Pruebas con base que pasan de 5 s con la base cargada; solas pasan.", "QA"],
    ]
    s += [title("7. Observaciones (no cambian el estado)"), table(["ID", "Observación", "Decide"], filas_obs,
                                                                   [.8, 5.7, .7], tag_cols=(2,), size=7.9)]

    s += [title("8. Conclusión y pendientes"),
          p(f"<b>{veredicto}.</b> Los 4 criterios se cumplen en API y pantalla, y las 4 subtareas pasan a Listo. "
            "DEF-21 está cerrado y el CI vuelve a verde.", 9, markup=True),
          Spacer(1, 4),
          table(["Tema", "Estado", "Qué significa"], [
              ["Criterios CA-1 a CA-4", "Cumple", f"{ok} de {total} casos; 49 pruebas automatizadas en verde."],
              ["Regresión por defecto (CI)", "Cumple", f"Ronda 2: {s2['ok']} aprobadas, 0 fallidas."],
              ["Regresión con sigma_db", "Parcial", f"Ronda 2: {c2['ok']} aprobadas, {c2['fallos']} fallidas, todas de CP-049 (OBS-59), previo a HU-08."],
              ["Reglas de estado", "Pendiente", "Acordadas sin el PO (OBS-61)."],
          ], [1.7, .8, 4.7], tag_cols=(1,), size=7.9),
          Spacer(1, 4),
          table(["No se probó", "Estado", "Por qué", "Qué falta"], [
              ["Roles distintos del líder en pantalla", "No probado", "El acceso por rol lo cubre HT-03 (todas las rutas)", "Definir el rol del cliente (OBS-67)"],
              ["Producción y otros navegadores", "No aplica", "La subtarea pide entorno local; solo Edge", "Probar al desplegar"],
              ["Carga concurrente", "No aplica", "No la pide la subtarea", "Meta del PO (OBS-66)"],
          ], [1.9, .95, 2.3, 2.05], tag_cols=(1,), size=7.9),
          p("Parcial: cumple con una excepción ajena a la HU. No probado: fuera del alcance acordado. No aplica: no lo pide la subtarea.", 7.8, GRAY),
          Spacer(1, 4),
          table(["#", "Pendiente", "Responsable", "¿Bloquea?"], [
              ["1", "Validar las reglas de estado y gas crítico y decidir OBS-62, OBS-66 y OBS-67.", "PO", "No"],
              ["2", "Decidir si se migra sigma_db local con 0124 y 0125 ahora o después (OBS-59).", "PO", "No"],
              ["3", "Revisar e integrar qa/correcciones (1f9ad49b) en qa_jorge y develop.", "Dev", "No"],
              ["4", "Corregir OBS-63, OBS-64 y OBS-65 (pantalla y mensajes).", "Dev", "No"],
              ["5", "Cambiar los estados de las subtareas en Jira según la sección 1.", "QA", "No"],
          ], [.35, 5.0, .95, .8], tag_cols=(2,), first_bold=False, size=7.9)]

    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.6 * cm,
                            bottomMargin=1.6 * cm, title="Informe QA HU-08", author=RESP)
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

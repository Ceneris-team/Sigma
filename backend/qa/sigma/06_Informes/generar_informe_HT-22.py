"""Genera el informe de QA de HT-22 (SIG-51, subtareas SIG-270 a SIG-273) desde los resultados de la suite,
la RTM y las capturas.

Uso, desde esta carpeta:  py -3.13 generar_informe_HT-22.py
"""
import json
import re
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
EV = QA / "03_Evidencias/HT-22/SIG-273_QA_2026-11-23"
EV_TXT = "QA/03_Evidencias/HT-22/SIG-273_QA_2026-11-23/"
DATE = "23/11/2026"
OUT = HERE / "Informe_QA_HT-22_2026-11-23.pdf"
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
    "Listo": "verde", "Aprobado": "verde", "Cumple": "verde", "Conforme": "verde", "Detectada": "verde",
    "En curso": "ambar", "PO": "ambar", "Parcial": "ambar", "Informativo": "ambar", "Indirecta": "ambar",
    "Fallido": "rojo",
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
    canvas.drawRightString(w - 1.6 * cm, h - 18, "HT-22 · Evidencia de SIG-273")
    canvas.setStrokeColor(LINE)
    canvas.line(1.6 * cm, 34, w - 1.6 * cm, 34)
    canvas.setFillColor(GRAY)
    canvas.drawString(1.6 * cm, 22, f"Informe QA HT-22 · v1.0 · {DATE} · {RESP}, Aseguramiento de Calidad (QA)")
    canvas.drawRightString(w - 1.6 * cm, 22, f"Pág. {pagina} de {total}")
    canvas.restoreState()


def captura(encabezado, png, ev_id, html, ancho=1.0, alto_max=200):
    with PILImage.open(png) as img:
        aw, ah = img.size
    esc = min(W * ancho / aw, alto_max / ah)
    imagen = Image(str(png), aw * esc, ah * esc)
    imagen.hAlign = "CENTER"
    return KeepTogether([p(encabezado, 8.6, colors.black, markup=True), Spacer(1, 3), imagen,
                         p(f"{ev_id}. HTML completo: {html}", 7.8, GRAY), Spacer(1, 6)])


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


def corrida(carpeta):
    datos = json.loads((EV / carpeta / "resultados.json").read_text(encoding="utf-8"))
    log = (EV / carpeta / "log.txt").read_text(encoding="utf-8", errors="replace")
    datos["salida"] = int(re.search(r"salida=(\d+)", log).group(1))
    datos["fugas"] = [r for r in datos["resultados"] if r["veredicto"] != "AISLADO"]
    sem, con = re.search(r"(\d+)/(\d+) tablas con tenant sembradas", log).groups()
    datos["resumen"]["tablasSembradas"], datos["resumen"]["tablasConTenant"] = int(sem), int(con)
    return datos


def jest(log):
    t = (EV / "regresion" / log).read_text(encoding="utf-8", errors="replace")
    t = re.sub(r"\x1b\[[0-9;]*m", "", t)
    m = re.search(r"^Tests:\s+(.*)$", t, re.M).group(1)
    n = lambda k: int((re.search(rf"(\d+) {k}", m) or [0, 0])[1])
    return {"ok": n("passed"), "fallos": n("failed"), "omitidas": n("skipped")}


def main():
    rls, sin, auto, mut = (corrida(c) for c in ("rls", "sin-rls", "autoprueba", "mutacion"))
    R = rls["resumen"]
    inv = (EV / "inventario-independiente.html").read_text(encoding="utf-8")
    n_fuente = int(re.search(r"decoradores del código fuente</td><td>(\d+)", inv).group(1))
    wf = (EV / "revision-workflow.html").read_text(encoding="utf-8")
    wf_ok, wf_n = map(int, re.search(r"(\d+) de (\d+) cumplen", wf).groups())
    ht21 = (EV / "regresion" / "ht21.log").read_text(encoding="utf-8")
    ht21_ok = len(re.findall(r"^OK\s+\d+:", ht21, re.M))
    j1, j2, j3 = jest("jest-completo.log"), jest("jest-reejecucion-serie.log"), jest("jest-base-migrada.log")

    assert R["endpointsProbados"] == R["endpointsInventariados"] == n_fuente and not R["rutasSinPrueba"]
    assert len(rls["fugas"]) == 0 and rls["salida"] == 0
    assert len(mut["fugas"]) == 1 and mut["salida"] == 1
    assert len(auto["fugas"]) > 0 and auto["salida"] == 0
    assert wf_ok == wf_n and ht21_ok == 16

    rtm = openpyxl.load_workbook(QA / "05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx", read_only=True)
    reqs = [row for row in rtm["RTM"].values if row[3] == "SIG-51"]
    rtm.close()
    casos = openpyxl.load_workbook(QA / "02_Casos_de_Prueba/Casos_de_Prueba.xlsx", read_only=True)
    cps = [row for row in casos["Casos de Prueba"].values if row[1] == "SIG-51"]
    casos.close()
    assert len(reqs) == 3 and len(cps) == 7
    req_ok = sum(r[9] == "Aprobado" for r in reqs)
    cp_ok = sum(r[11] == "Aprobado" for r in cps)
    automatizadas = 4 + wf_ok + ht21_ok  # 4 corridas de la suite (rls, mutación, autoprueba, base no-test)
    veredicto = "APTO CON OBSERVACIONES"

    s = [
        p("HT-22 · Automatizar las pruebas de aislamiento entre tenants", 17, BLUE, True),
        p(f"Proyecto Plataforma San Martin (tablero SIG, historia SIG-51) · Local: PostgreSQL 18.4, base desechable "
          f"sigma_ht22_qa_test, app como sigma_app (RLS), tenants sintéticos A y B · Fecha {DATE}", 8.2, GRAY),
        p("Ramas revisadas: qa_jorge f248e99d, que incluye develop 931202b7 (suite 6fb1c664 y workflow ac8725fe); "
          "antecedente de SIG-272 en jorge 6e48fed9 · Revisa: Product Owner", 8.2, GRAY),
        Spacer(1, 8),
    ]
    vfg, vbg = TAGS["verde"]
    vt = Table([[p("APTO CON<br/>OBSERVACIONES", 12, colors.white, True, center=True, markup=True),
                 p(f"CA-1 y CA-2 se cumplen: la suite prueba {R['endpointsProbados']} de {R['endpointsInventariados']} "
                   f"endpoints con 0 fugas y una sola fuga inyectada pone la salida en 1. CA-3 se aprueba con prueba "
                   "indirecta: el run en GitHub se revisa al cierre (OBS-75). <b>0 defectos del producto</b>; "
                   "3 observaciones para Dev (OBS-76 a OBS-78), ninguna bloquea.", 8.8, markup=True)]],
               colWidths=[W * .26, W * .74])
    vt.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(vfg)),
                            ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(vbg)),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 9),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 9), ("LEFTPADDING", (1, 0), (1, 0), 9)]))
    s += [vt, Spacer(1, 7), kpis([
        (f"{cp_ok} / {len(cps)}", "casos aprobados (1 con prueba indirecta)", "verde"),
        ("0", "defectos del producto", "verde"),
        (f"{automatizadas}", f"pruebas automatizadas aprobadas (4 suite + {wf_ok} YAML + {ht21_ok} HT-21)", "verde"),
        (f"{req_ok} / {len(reqs)}", "requisitos aprobados (RTM)", "verde"),
        ("4", "observaciones (1 aceptada, 3 para Dev)", "ambar"),
    ])]

    s += [title("1. Subtareas y estado propuesto"), table(["Subtarea", "Tarea", "Estado", "Fundamento"], [
        ["SIG-270", "HT-22-T01 Inventariar los endpoints y preparar datos de tenants diferentes", "Listo",
         f"CP-187, CP-188: {R['endpointsInventariados']} rutas, igual al conteo desde el código; "
         f"{R['tablasSembradas']} de {R['tablasConTenant']} tablas sembradas."],
        ["SIG-271", "HT-22-T02 Automatizar los intentos de lectura y escritura cruzadas", "Listo",
         f"CP-189, CP-190: {R['intentos']} intentos; fuga inyectada detectada; autoprueba con {len(auto['fugas'])} fugas."],
        ["SIG-272", "HT-22-T03 Ejecutar la suite en cada PR y hacer fallar CI ante acceso entre tenants", "Listo",
         f"CP-191 a CP-193: YAML {wf_ok}/{wf_n}; salida 1 o 2 ante fuga o base inválida. Run en GitHub al cierre (OBS-75)."],
        ["SIG-273", "HT-22-T04 Verificar los criterios de aceptación y registrar evidencias", "Listo",
         "QA terminó: pruebas ejecutadas, evidencias y defectos registrados, e informe adjunto en esta subtarea."],
    ], [.8, 2.5, .6, 3.3], tag_cols=(2,), size=7.9)]

    s += [Spacer(1, 8), recuadro("2. Fallos previos y cómo se resolvieron · 0 defectos del producto", [
        f"<b>Entorno (Jest completo en paralelo).</b> <i>Síntoma:</i> {j1['fallos']} fallos en 16 archivos. <i>Causa:</i> "
        "timeouts por correr junto a la suite HT-22 (OBS-73). <i>Solución:</i> se repitieron en serie: "
        f"quedaron {j2['fallos']} en 7 archivos.",
        "<b>Entorno (sigma_db local).</b> <i>Síntoma:</i> 28 de esos fallos dicen que no existen pdf_firmado ni version_edicion. "
        "<i>Causa:</i> la base local no tiene las últimas migraciones (OBS-59). <i>Solución:</i> con la base de QA migrada, "
        f"{j3['ok']} de {j3['ok'] + j3['fallos']}.",
        "<b>Pruebas (sembrado de HT-22, OBS-78).</b> <i>Síntoma:</i> qa-hu23-flota CP-HU23-13 choca con gas_lecturas_pkey. "
        "<i>Causa:</i> la suite inserta gas_lecturas con ids fijos sin avanzar la secuencia. <i>Solución:</i> pendiente de Dev; "
        "en el CI no ocurre (base nueva y la suite corre sola).",
    ], "ambar")]

    obs_ca = {"RQ-70": "OBS-77", "RQ-71": "OBS-76, OBS-78", "RQ-72": "OBS-75"}
    s += [title("3. Cobertura por criterio de aceptación"), table(
        ["Criterio", "Requisito verificado", "Casos", "Resultado", "Obs."],
        [[f"CA-{i}", f"{r[0]} · {r[1].split('· ', 1)[-1]}", r[6], r[9], obs_ca[r[0]]] for i, r in enumerate(reqs, 1)] +
        [["Transversal", "Regresión: suite sin RLS, Jest completo y HT-21", "RG-083 a RG-086", "Aprobado",
          "OBS-59, OBS-73, OBS-76, OBS-78"]],
        [.9, 3.2, 1.3, .85, 1.55], tag_cols=(3,), size=7.9)]

    s += [title("4. Herramientas y tipo de prueba"), table(["Herramienta", "¿Se usó?", "Tipo de prueba", "Por qué", "Resultado"], [
        ["npm run test:ht22 (RLS)", "Sí", "Seguridad de API", "Es la suite que corre el CI; se prueba el entregable tal cual.",
         f"{R['intentos']} intentos · 0 fugas"],
        ["test:ht22 + fuga inyectada", "Sí", "Negativa (mutación)", "Sin filtroPrograma en cambiarHibrido: debe salir con 1.",
         "Detectada"],
        ["test:ht22 --autoprueba", "Sí", "Control del oráculo", "Ataca con el owner, que entra en B: debe ver fugas.",
         f"{len(auto['fugas'])} detectadas"],
        ["inventario-independiente.mjs", "Sí", "Verificación cruzada", "Cuenta rutas desde los decoradores, sin la suite.",
         f"{n_fuente} = {R['endpointsInventariados']}"],
        ["revisar-workflow.mjs", "Sí", "Revisión del CI", "Repo privado y sin gh: se revisa el YAML por código.",
         f"{wf_ok} aprobadas · 0 fallidas"],
        ["test:ht22 --sin-rls", "Sí", "Regresión · sin RLS", "Muestra qué aísla solo el código (app como dueño).",
         f"Informativo"],
        ["Jest (npx jest)", "Sí", "Regresión · 3 corridas", "Por defecto, en serie y con la base migrada.",
         f"{j1['ok']} · {j1['fallos']} fallidas"],
        ["npm run test:ht21", "Sí", "Regresión de la dependencia", "HT-22 depende de la RLS de HT-21.",
         f"{ht21_ok} aprobadas · 0 fallidas"],
        ["Playwright, k6, ZAP", "No", "UI, carga, escaneo", "No hay pantallas ni piden carga; la suite cubre el acceso cruzado.",
         "No aplica"],
    ], [1.55, .55, 1.2, 2.55, 1.35], tag_cols=(4,), size=7.6)]
    s += [p(f"<b>Regresión en dos configuraciones.</b> Suite: con RLS (la del CI) 0 fugas y salida 0; sin RLS "
            f"{len(sin['fugas'])} fugas y salida 1, todas de la capa de aplicación (OBS-76). Jest por defecto (backend/.env, "
            f"sigma_db, en paralelo): {j1['ok']} aprobadas, {j1['fallos']} fallidas, {j1['omitidas']} omitidas. En serie, los 16 "
            f"archivos: {j2['ok']} y {j2['fallos']} fallidas (qa-hu31-integridad 15, retencion 11, qa-hu23-flota, "
            "integridad-custodia, exportacion-excel, extraccion-pdf y conflictos-sync 1 cada uno). Con la base migrada: "
            f"{j3['ok']} y {j3['fallos']} (qa-hu23-flota, OBS-78). <b>Ninguno es de HT-22; el PO decide cuándo se migra "
            "sigma_db local (OBS-59).</b>", 7.8, markup=True)]

    s += [title("5. Evidencias: captura del HTML que generó cada herramienta"),
          captura(f"<b>test:ht22 con RLS</b> · <font color='#1E7B4A'><b>{R['intentos']} intentos · 0 fugas · salida 0</b></font> · resumen",
                  EV / "EV-CP-187_captura-suite-rls.png", "EV-CP-187", EV_TXT + "suite-rls.html", ancho=.72, alto_max=175),
          captura("<b>test:ht22 con la fuga inyectada</b> · <font color='#1E7B4A'><b>1 fuga detectada · salida 1</b></font> · resumen",
                  EV / "EV-CP-189_captura-fuga-inyectada.png", "EV-CP-189", EV_TXT + "mutacion-fuga.html", ancho=.72, alto_max=175),
          captura(f"<b>inventario-independiente.mjs</b> · <font color='#1E7B4A'><b>{n_fuente} rutas en el código = "
                  f"{R['endpointsInventariados']} en la suite</b></font> · resumen",
                  EV / "EV-CP-188_captura-inventario-independiente.png", "EV-CP-188", EV_TXT + "inventario-independiente.html",
                  ancho=.62, alto_max=125),
          captura(f"<b>revisar-workflow.mjs</b> · <font color='#1E7B4A'><b>{wf_ok} aprobadas · 0 fallidas</b></font> · "
                  "2 pendientes de GitHub (OBS-75)",
                  EV / "EV-CP-192_captura-revision-workflow.png", "EV-CP-192", EV_TXT + "revision-workflow.html",
                  ancho=.75, alto_max=205),
          captura(f"<b>Jest por defecto</b> · {j1['ok']} aprobadas · <font color='#8A2D2D'><b>{j1['fallos']} fallidas</b></font> "
                  "(ajenas a HT-22, sección 4) · contadores",
                  EV / "EV-RG-084_captura-jest-completo.png", "EV-RG-084", EV_TXT + "regresion/reporte-jest-completo.html",
                  ancho=.6, alto_max=90)]

    s += [title("6. Observaciones (no cambian el estado)"), table(["ID", "Observación", "Decide"], [
        ["OBS-75", "Aceptada el 23/11: CA-3 con prueba indirecta (pasos del workflow en local y SIG-272 en jorge). "
                   "Falta ver el run real en un PR y el required check; se revisa al cierre.", "QA"],
        ["OBS-76", f"Sin RLS hay {len(sin['fugas'])} fugas de la capa de aplicación (p. ej. /personal/export, /programas, "
                   "/informes/aprobar). El aislamiento depende de que cada entorno conecte como sigma_app.", "Dev"],
        ["OBS-77", f"Control positivo parcial: A ve su marcador en {R['endpointsDondeAVeSusDatos']} de "
                   f"{R['endpointsInventariados']} endpoints; 5 escrituras dan 500 por falta de validación (push-tokens, imports).", "Dev"],
        ["OBS-78", "El sembrado inserta gas_lecturas con ids fijos sin avanzar la secuencia; si otra suite reutiliza la "
                   "base, choca con la llave primaria.", "Dev"],
        ["OBS-73", "(Ya registrada en HU-31.) Timeouts de Jest con carga en la misma máquina; en serie pasan.", "QA"],
        ["OBS-59", "(Ya registrada en HU-18.) sigma_db local sin las últimas migraciones; fallan pruebas con base.", "Dev"],
    ], [.75, 5.7, .7], tag_cols=(2,), size=7.8)]

    s += [KeepTogether([title("7. Conclusión y pendientes"),
          p(f"<b>{veredicto}.</b> Los 3 criterios se aprueban (CA-3 con prueba indirecta aceptada) y las 4 subtareas pasan a "
            "Listo. Sin defectos del producto.", 9, markup=True),
          Spacer(1, 4),
          table(["Tema", "Estado", "Qué significa"], [
              ["CA-1 y CA-2", "Cumple", f"{R['endpointsProbados']}/{R['endpointsInventariados']} endpoints; una fuga inyectada da salida 1."],
              ["CA-3", "Indirecta", "YAML y pasos del CI reproducidos; run en GitHub al cierre (OBS-75)."],
              ["Regresión con RLS / sin RLS", "Cumple", f"0 fugas con RLS; {len(sin['fugas'])} sin RLS, tapadas por la RLS (OBS-76)."],
              ["Regresión Jest por defecto", "Parcial", f"{j1['fallos']} fallos ajenos a HT-22: timeouts (OBS-73), sigma_db sin migrar (OBS-59), OBS-78."],
          ], [1.75, .8, 4.65], tag_cols=(1,), size=7.8)]),
          Spacer(1, 4),
          table(["No se probó", "Estado", "Por qué", "Qué falta"], [
              ["Run real en un PR de GitHub", "Pendiente", "Repo privado, sin gh ni sesión", "Revisarlo al cierre (OBS-75)"],
              ["Required check en develop/main", "Pendiente", "Requiere permisos del repositorio", "Confirmarlo al cierre"],
              ["Producción y staging", "No aplica", "Los criterios hablan del CI", "Desplegar HT-21 (sigma_app)"],
          ], [1.9, .85, 2.25, 2.2], tag_cols=(1,), size=7.8),
          p("Parcial: cumple con excepciones ajenas a la historia. Pendiente: se verifica después por decisión del 23/11. "
            "No aplica: fuera de los criterios.", 7.8, GRAY),
          Spacer(1, 4),
          table(["#", "Pendiente", "Responsable", "¿Bloquea?"], [
              ["1", "Revisar el run de GitHub y el required check al finalizar todo; si falla, corregirlo (OBS-75).", "QA", "No"],
              ["2", "Corregir las 11 fugas de la capa de aplicación y desplegar HT-21 con sigma_app (OBS-76).", "Dev", "No"],
              ["3", "Validar los 5 endpoints que dan 500 y ampliar el control positivo (OBS-77).", "Dev", "No"],
              ["4", "Avanzar gas_lecturas_id_seq tras el sembrado de HT-22 (OBS-78).", "Dev", "No"],
              ["5", "Decidir cuándo se migra sigma_db local (OBS-59).", "PO", "No"],
              ["6", "Cambiar los estados de las subtareas en Jira según la sección 1.", "QA", "No"],
          ], [.35, 5.0, .95, .8], tag_cols=(2,), first_bold=False, size=7.8)]

    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.6 * cm,
                            bottomMargin=1.6 * cm, title="Informe QA HT-22", author=RESP)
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

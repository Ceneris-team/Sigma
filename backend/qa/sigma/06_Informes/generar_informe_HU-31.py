"""Genera el informe de QA de HU-31 (SIG-92, subtarea SIG-437) desde los JSON de Jest, la RTM y las capturas.

Uso, desde esta carpeta:  py -3 generar_informe_HU-31.py
v1.2 (24/11/2026, con RG-094 y la atribución de OBS-80): ronda 2, reprueba de DEF-22. La v0.1 borrador del 20/11 queda como PDF aparte.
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
EV = QA / "03_Evidencias/HU-31"
R2 = EV / "reprueba_2026-11-24"
DATE = "24/11/2026"
VERSION = "v1.2"
OUT = HERE / "Informe_QA_HU-31_2026-11-24.pdf"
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
    "Listo": "verde", "Aprobado": "verde", "Cumple": "verde", "Cerrado": "verde", "Cerrada": "verde",
    "En curso": "ambar", "PO": "ambar", "Parcial": "ambar", "Informativo": "ambar", "Pendiente": "ambar", "Fallos ajenos": "ambar",
    "Fallido": "rojo", "Abierto": "rojo", "Sí": "rojo", "No cumple": "rojo",
    "Dev": "azul", "QA": "azul",
    "No aplica": "gris", "Por hacer": "gris", "No probado": "gris", "No": "gris",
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
    canvas.drawRightString(w - 1.6 * cm, h - 18, "HU-31 · Evidencia de SIG-437")
    canvas.setStrokeColor(LINE)
    canvas.line(1.6 * cm, 34, w - 1.6 * cm, 34)
    canvas.setFillColor(GRAY)
    canvas.drawString(1.6 * cm, 22, f"Informe QA HU-31 · {VERSION} · {DATE} · {RESP}, Aseguramiento de Calidad (QA)")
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


def resumen_jest(ruta):
    j = json.loads(ruta.read_text(encoding="utf-8"))
    por_archivo = {}
    for s in j["testResults"]:
        f = sum(a["status"] == "failed" for a in s["assertionResults"])
        if f:
            por_archivo[Path(s["name"].replace(chr(92), "/")).name] = f
    return {"ok": j["numPassedTests"], "fallos": j["numFailedTests"], "omitidas": j["numPendingTests"],
            "porhacer": j["numTodoTests"], "archivos": por_archivo}


def desglose(r, quitar=()):
    return ", ".join(f"{k.replace('.spec.ts', '')} {v}" for k, v in sorted(r["archivos"].items(), key=lambda x: -x[1]) if k not in quitar)


def main():
    def2, r2 = resumen_jest(R2 / "DEF-22_endpoints-publicos.json"), resumen_jest(R2 / "Reprueba_con-base.json")
    assert (def2["ok"], def2["fallos"], r2["ok"], r2["fallos"]) == (4, 0, 23, 0)
    sin = resumen_jest(R2 / "Regresion_sin-base.json")
    con = resumen_jest(R2 / "Regresion_con-base.json") if (R2 / "Regresion_con-base.json").exists() else None
    for r in (sin, con or {"archivos": {}}):
        assert "endpoints-publicos.spec.ts" not in r["archivos"], r
    hu31_sin = sin["archivos"].get("qa-hu31-integridad.spec.ts", 0)
    assert con is None or "qa-hu31-integridad.spec.ts" not in con["archivos"], con
    con_res = f"{con['ok']} aprobadas · {con['fallos']} fallidas" if con else "Pendiente"
    ajenos_sin = sin["fallos"] - hu31_sin
    pw_ok = 9  # ronda 1, EV-HU31-10: 9 de 9
    rtm = openpyxl.load_workbook(QA / "05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx", read_only=True)
    reqs = [row for row in rtm["RTM"].values if row[3] == "SIG-92"]
    rtm.close()
    assert len(reqs) == 4 and all(r[9] == "Aprobado" for r in reqs)

    s = [
        p("HU-31 · Firmar documentos y verificar su integridad", 17, BLUE, True),
        p("Proyecto Plataforma San Martin (tablero SIG) · Local: base sigma_qa_hu31 (aparte, migrada a 04b87280), Jest en serie · "
          f"Ronda 2, reprueba de DEF-22 · Fecha {DATE}", 8.2, GRAY),
        p("Rama revisada: qa_jorge 04b87280 (incluye origin/develop c01fcb88; corrección de DEF-22 en e3fc68cf, serujos 23/11). "
          "Ronda 1: 98f036fe, 20/11 · Revisa: Product Owner", 8.2, GRAY),
        Spacer(1, 8),
    ]
    vfg, vbg = TAGS["verde"]
    vt = Table([[p("APTO CON<br/>OBSERVACIONES", 12, colors.white, True, center=True, markup=True),
                 p("DEF-22 quedó <b>cerrado</b>: POST /verificar-documento/:token ya está en la lista blanca y endpoints-publicos.spec.ts pasa "
                   "4 de 4 sin DATABASE_URL y con base, y sin fallos en la regresión completa. Los 3 criterios siguen cumpliendo sobre el código "
                   f"integrado (23 de 23 con base). La regresión completa tiene {ajenos_sin} fallos ajenos a HU-31, todos introducidos por e3fc68cf (OBS-80). "
                   "<b>2 observaciones necesitan decisión del PO</b> (OBS-69, OBS-70).", 8.8, markup=True)]],
               colWidths=[W * .26, W * .74])
    vt.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(vfg)),
                            ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(vbg)),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 9),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 9), ("LEFTPADDING", (1, 0), (1, 0), 9)]))
    s += [vt, Spacer(1, 7), kpis([
        ("12 / 12", "casos funcionales aprobados", "verde"),
        ("0 / 1", "defectos del producto abiertos / cerrados (DEF-22)", "verde"),
        (f"{r2['ok']}", f"pruebas Jest aprobadas en la ronda 2 (+{pw_ok} Playwright de la ronda 1)", "verde"),
        ("4 / 4", "requisitos aprobados (RTM)", "verde"),
        ("10", "observaciones (3 PO, 4 Dev, 3 QA; OBS-79 cerrada)", "ambar"),
    ])]

    s += [title("1. Subtareas y estado propuesto"), table(["Subtarea", "Tarea", "Estado", "Fundamento"], [
        ["SIG-434", "HU-31-T01 Guardar el hash SHA-256 del PDF con su firma", "Listo",
         "CA-1: CP-175, CP-176 y CP-183 aprobados; sigue en verde sobre 04b87280 (RG-092)."],
        ["SIG-435", "HU-31-T02 Incluir el QR o enlace de verificación en el PDF", "Listo",
         "CA-2: CP-177, CP-178 y CP-183 aprobados. Enlace clicable e impreso; sin QR (OBS-69)."],
        ["SIG-436", "HU-31-T03 Publicar la consulta de integridad del documento", "Listo",
         "CA-3 cumple y DEF-22 está cerrado: RG-091 4 de 4 en las dos configuraciones (e3fc68cf)."],
        ["SIG-437", "Validar criterios, flujos y errores; registrar evidencias y defectos", "Listo",
         "QA terminó: pruebas ejecutadas, evidencias y defectos registrados, e informe adjunto en esta subtarea."],
    ], [.85, 2.45, .7, 3.2], tag_cols=(2,))]

    s += [Spacer(1, 8), recuadro("2. Fallos previos y cómo se resolvieron · 1 defecto del producto, cerrado", [
        "<b>Producto (DEF-22, SIG-436), cerrado.</b> <i>Síntoma:</i> el 20/11 la regresión fallaba 2 pruebas de endpoints-publicos.spec.ts; "
        "sobraba «POST /verificar-documento/:token». <i>Causa:</i> 98f036fe añadió el controlador con @Public() sin declararlo en LISTA_BLANCA. "
        "<i>Solución:</i> ac8725fe lo añadió, pero lo excluía con un filtro de la prueba de los públicos que escriben; e3fc68cf quitó el filtro y "
        "lo puso en el arreglo esperado. El decorador sigue @Public() (CA-3).",
        "<b>Pruebas (OBS-79), cerrada.</b> <i>Síntoma:</i> qa-hu31-integridad.spec.ts falló 15 de 19 sobre 04b87280 («this.db.select is not a "
        "function»). <i>Causa:</i> c01fcb88 añadió IdentidadService al constructor del servicio y la prueba de QA usaba el anterior. "
        "<i>Solución:</i> QA actualizó la prueba; 23 de 23. La marca de identidad se aplica antes del hash, así que CA-1 se mantiene.",
        "<b>Entorno (OBS-73, ronda 1).</b> 102 timeouts de 5 s por carga de la máquina; pasaban 189 de 189 en aislado.",
    ], "rojo")]

    s += [title("3. Cobertura por criterio de aceptación"), table(
        ["Criterio", "Requisito verificado", "Casos", "Resultado", "Obs."],
        [[f"CA-{i}" if i < 4 else "Transversal", f"{r[0]} · {r[1]}", r[6], r[9],
          {1: "OBS-70", 2: "OBS-69, OBS-72", 3: "DEF-22 cerrado; OBS-71", 4: "—"}[i]] for i, r in enumerate(reqs, 1)] +
        [["Transversal", "Reprueba de DEF-22 y de la suite de HU-31 sobre 04b87280", "RG-091, RG-092", "Aprobado", "OBS-79"],
         ["Transversal", "Regresión completa del backend: por defecto (RG-093)" + ("; con base (RG-094)" if con else "; con base en curso (RG-094)"),
          "RG-093, RG-094", "Fallos ajenos", "OBS-80"]],
        [.85, 3.4, 1.45, .95, 1.05], tag_cols=(3,), size=7.9)]

    s += [title("4. Herramientas y tipo de prueba"), table(["Herramienta", "¿Se usó?", "Tipo de prueba", "Por qué", "Resultado"], [
        ["Jest (lista blanca)", "Sí", "Reprueba · sin DATABASE_URL", "La configuración del CI, donde fallaba DEF-22 (RG-091).",
         f"{def2['ok']} aprobadas · {def2['fallos']} fallidas"],
        ["Jest + PostgreSQL", "Sí", "Reprueba · con base", "Lista blanca, suite de HU-31 e integridad de Josmer con sigma_qa_hu31 (RG-092).",
         f"{r2['ok']} aprobadas · {r2['fallos']} fallidas"],
        ["Jest --runInBand", "Sí", "Regresión · por defecto", "Sin DATABASE_URL en el shell; las suites que cargan .env usan sigma_db (RG-093).",
         f"{sin['ok']} aprobadas · {sin['fallos']} fallidas"],
        ["Jest --runInBand", "Sí" if con else "En curso", "Regresión · con base",
         "DATABASE_URL de sigma_qa_hu31, migrada a 04b87280 (RG-094)." + ("" if con else " Seguía corriendo al emitir este informe."),
         con_res],
        ["Playwright 1.56 (Edge)", "No", "UI y HTTP real", f"Ronda 1: {pw_ok} de {pw_ok}. La pantalla no cambió y DEF-22 era solo de la prueba.", "No aplica"],
        ["k6 / Locust / ZAP / axe", "No", "Carga, seguridad y accesibilidad",
         "Ningún criterio las pide; la falta de límite de peticiones queda como OBS-71.", "No aplica"],
    ], [1.35, .6, 1.3, 2.65, 1.45], tag_cols=(4,), size=7.9)]
    s += [p(f"Desglose de la regresión. <b>Por defecto</b> ({sin['omitidas']} omitidas): qa-hu31-integridad {hu31_sin} (la corrida empezó antes de "
            f"actualizar la prueba, OBS-79) y {ajenos_sin} ajenos a HU-31: {desglose(sin, ('qa-hu31-integridad.spec.ts',))}. "
            + (f"<b>Con base</b> ({con['omitidas']} omitidas): {desglose(con) or 'sin fallos'}. " if con else
               "<b>Con base</b>: en curso al emitir el informe; se registra como RG-094 al terminar. ") + "Ninguno toca cadenas-custodia ni la lista blanca "
            "(OBS-80). <b>Atribución:</b> los mismos 11 archivos aislados pasan sin fallos en 65d5f718 (285 aprobadas) y fallan 77 en 2d9d72d7 y en 04b87280: "
            "todos entran con e3fc68cf (serujos, 23/11); c01fcb88 no añade ninguno. qa-ht03 62 (la base de la prueba no tiene las tablas que HT-25 "
            "ahora lee), politica-modulos 6 (jsonb como objeto en la prueba), 4 integraciones (roles con guion contra el CHECK de roles_tenant, OBS-81), "
            "CP-HU16-01 y CP-048 (gas inexistente ya no da 404, OBS-82), CP-HU16-05 y CP-003 (texto nuevo de fuente_norma), CP-050 (2 crons nuevos de "
            "notificaciones). El timeout de qa-hu23 es de carga (OBS-73). <b>La regresión no queda en verde por fallos ajenos a HU-31; el PO decide si se corrigen ahora.</b>",
            8, markup=True)]

    s += [title("5. Evidencias: captura del HTML que generó cada herramienta"),
          captura(f"<b>Jest con sigma_qa_hu31</b> · <font color='#1E7B4A'><b>{r2['ok']} aprobadas · 0 fallidas</b></font> · resumen y primeras 10 filas",
                  R2 / "EV-HU31-14_captura-reprueba-con-base.png", "EV-HU31-14",
                  "QA/03_Evidencias/HU-31/reprueba_2026-11-24/Reprueba_con-base_reporte.html", ancho=.75, alto_max=330),
          captura(f"<b>Jest sin DATABASE_URL</b> · <font color='#1E7B4A'><b>{def2['ok']} aprobadas · 0 fallidas</b></font> · endpoints-publicos.spec.ts",
                  R2 / "EV-HU31-11_captura-reprueba-DEF-22.png", "EV-HU31-11",
                  "QA/03_Evidencias/HU-31/reprueba_2026-11-24/DEF-22_endpoints-publicos_reporte.html", ancho=.7, alto_max=230),
          captura(f"<b>Playwright (ronda 1, 20/11)</b> · <font color='#1E7B4A'><b>{pw_ok} aprobadas · 0 fallidas</b></font> · lista completa",
                  EV / "EV-HU31-10_captura-informe-playwright.png", "EV-HU31-10",
                  "QA/03_Evidencias/HU-31/playwright/index.html", ancho=.6, alto_max=250),
          p("Regresión completa: JSON de Jest en QA/03_Evidencias/HU-31/reprueba_2026-11-24/ (Regresion_sin-base.json, EV-HU31-18; "
            "Regresion_con-base.json, EV-HU31-19).", 7.8, GRAY)]

    filas_obs = [
        ["DEF-22", "Cerrado el 24/11. La lista blanca no incluía POST /verificar-documento/:token; corregido en e3fc68cf.", "Dev"],
        ["OBS-69", "El PDF trae enlace clicable e impreso, sin código QR. El criterio dice «QR o enlace»: cumple. ¿Basta o se quiere QR?", "PO"],
        ["OBS-70", "El «sello de tiempo» es la fecha de la base (firmado_en), no un sello de una autoridad externa. ¿Basta como prueba?", "PO"],
        ["OBS-71", "El endpoint público no lleva ThrottlerGuard, a diferencia de /auth/invitaciones/*. Limitar por IP.", "Dev"],
        ["OBS-72", "Sin APP_URL en producción firmar responde 503. Confirmar APP_URL al desplegar HU-31.", "Dev"],
        ["OBS-73", "(Ronda 1) Regresión con 102 timeouts de 5 s por carga de la máquina; 189 de 189 en aislado.", "QA"],
        ["OBS-74", "98f036fe y e3fc68cf no citan SIG-434 a SIG-437; la corrección de DEF-22 vino en un commit de SIG-274 a SIG-408.", "Dev"],
        ["OBS-79", "Cerrada. La prueba de QA usaba el constructor anterior a c01fcb88 (IdentidadService); QA la actualizó.", "QA"],
        ["OBS-80", "Atribuida: los 77 fallos ajenos de la regresión entran con e3fc68cf; pruebas desactualizadas o con datos que el esquema nuevo rechaza.", "QA"],
        ["OBS-81", "0143 copia los roles a roles_tenant, que exige nombres en minúscula sin guion; la tabla roles no tiene esa regla. Riesgo al crear organizaciones.", "Dev"],
        ["OBS-82", "Guardar el umbral de un gas inexistente ya no da 404: lo crea si trae unidad o da 400. Cambia CP-HU16-01 y CP-048. ¿Se acepta?", "PO"],
    ]
    s += [title("6. Observaciones (no cambian el estado)"),
          table(["ID", "Observación", "Decide"], filas_obs, [.8, 5.7, .7], tag_cols=(2,), size=7.9)]

    s += [title("7. Conclusión y pendientes"),
          p("<b>APTO CON OBSERVACIONES.</b> DEF-22 está cerrado y las 4 subtareas pasan a Listo. Quedan decisiones del PO (OBS-69, OBS-70, OBS-82) y "
            "fallos de regresión ajenos a HU-31 (OBS-80).", 9, markup=True),
          Spacer(1, 4),
          table(["Tema", "Estado", "Qué significa"], [
              ["Criterios CA-1 a CA-3", "Cumple", f"12 de 12 casos; {r2['ok']} pruebas Jest en verde sobre 04b87280."],
              ["DEF-22 (lista blanca)", "Cerrado", "4 de 4 sin DATABASE_URL y con base; 0 fallos de esa prueba en las dos regresiones completas."],
              ["Regresión por defecto", "Fallos ajenos", f"{sin['ok']} aprobadas, {sin['fallos']} fallidas: {hu31_sin} de OBS-79 (ya corregida) y {ajenos_sin} ajenas (OBS-80)."],
              ["Regresión con base", "Fallos ajenos" if con else "Pendiente",
               f"{con['ok']} aprobadas, {con['fallos']} fallidas, todas ajenas a HU-31 (OBS-80)." if con else "En curso al emitir el informe (RG-094); la reprueba acotada con base dio 23 de 23."],
              ["Decisiones de alcance", "Pendiente", "QR, sello de tiempo de terceros y gas inexistente (OBS-69, OBS-70, OBS-82)."],
          ], [1.7, .95, 4.55], tag_cols=(1,), size=7.9),
          Spacer(1, 4),
          table(["No se probó", "Estado", "Por qué", "Qué falta"], [
              *([["Regresión completa con base", "Pendiente", "Seguía corriendo al emitir el informe", "Registrar RG-094 y atribuir sus fallos"]] if not con else []),
              ["Playwright en la ronda 2", "No aplica", "La pantalla no cambió; DEF-22 era de la prueba de la lista blanca", "Repetir si cambia la página pública"],
              ["Producción y otros navegadores", "No aplica", "La subtarea pide entorno local; solo Edge", "Probar al desplegar con APP_URL (OBS-72)"],
              ["Carga sobre el endpoint público", "No aplica", "No la pide la subtarea", "Meta del PO si se quiere (OBS-71)"],
          ], [1.9, .95, 2.3, 2.05], tag_cols=(1,), size=7.9),
          p("No aplica: no lo pide la subtarea o no cambió desde la ronda anterior.", 7.8, GRAY),
          Spacer(1, 4),
          table(["#", "Pendiente", "Responsable", "¿Bloquea?"], [
              ["1", "Decidir OBS-69 (QR), OBS-70 (sello de tiempo) y OBS-82 (gas inexistente), y si los fallos de OBS-80 se corrigen ahora.", "PO", "No"],
              ["2", "Actualizar qa-ht03, qa-hu16, qa-hu05, qa-cp-importacion y qa-cp-sprint2 al código de e3fc68cf (OBS-80).", "QA", "No"],
              ["3", "Atender OBS-71, OBS-72, OBS-74 y OBS-81; corregir politica-modulos y las 4 integraciones (OBS-80).", "Dev", "No"],
              ["4", "Cambiar los estados de las subtareas en Jira según la sección 1.", "QA", "No"],
          ], [.35, 5.0, .95, .8], tag_cols=(2, 3), first_bold=False, size=7.9)]

    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.6 * cm,
                            bottomMargin=1.6 * cm, title="Informe QA HU-31", author=RESP)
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

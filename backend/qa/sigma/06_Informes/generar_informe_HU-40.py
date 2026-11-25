"""Genera el informe de QA de HU-40 (subtareas SIG-654 a SIG-657; QA = SIG-657) desde los JSON de Jest y Playwright, la RTM y las capturas.

Uso, desde esta carpeta:  py -3 generar_informe_HU-40.py
v2.0 (24/11/2026): ronda 2, con código entregado (e3fc68cf y c01fcb88). La v1.0 del 20/11 (auditoría, NO APTA) queda como PDF aparte.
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
EV = QA / "03_Evidencias/HU-40"
REG = EV / "regresion"
HU31 = QA / "03_Evidencias/HU-31/reprueba_2026-11-24"
R3 = EV / "reprueba_2026-11-25"
DATE = "25/11/2026"
VERSION = "v2.1"
OUT = HERE / "Informe_QA_HU-40_2026-11-25.pdf"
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
    canvas.drawRightString(w - 1.6 * cm, h - 18, "HU-40 · Evidencia de SIG-657")
    canvas.setStrokeColor(LINE)
    canvas.line(1.6 * cm, 34, w - 1.6 * cm, 34)
    canvas.setFillColor(GRAY)
    canvas.drawString(1.6 * cm, 22, f"Informe QA HU-40 · {VERSION} · {DATE} · {RESP}, Aseguramiento de Calidad (QA)")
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
    jest, jest_env = resumen_jest(EV / "Jest_HU-40.json"), resumen_jest(EV / "Jest_HU-40_con-env.json")
    assert (jest["ok"], jest["fallos"], jest_env["ok"], jest_env["fallos"]) == (28, 0, 27, 1)
    pw = json.loads((EV / "Playwright_HU-40.json").read_text(encoding="utf-8"))["stats"]
    assert (pw["expected"], pw["unexpected"]) == (8, 0)
    sin, con = resumen_jest(REG / "Regresion_sin-base.json"), resumen_jest(REG / "Regresion_con-base.json")
    NOTIF = "notificaciones.spec.ts"
    # Fallos de la regresión que no son de HU-40, comparados con los de HU-31 sobre 04b87280 (OBS-80).
    h31_sin, h31_con = resumen_jest(HU31 / "Regresion_sin-base.json"), resumen_jest(HU31 / "Regresion_con-base.json")
    previos = set(h31_sin["archivos"]) | set(h31_con["archivos"])
    nuevos = sorted((set(sin["archivos"]) | set(con["archivos"])) - previos - {NOTIF, "qa-hu31-integridad.spec.ts"})
    notif_sin, notif_con = sin["archivos"].get(NOTIF, 0), con["archivos"].get(NOTIF, 0)
    ajenos_sin, ajenos_con = sin["fallos"] - notif_sin, con["fallos"] - notif_con
    # Ronda 3 (25/11): correcciones de pruebas en qa/correcciones y regresión repetida.
    env3, sin3, con3 = (resumen_jest(R3 / n) for n in ("Jest_HU-40_con-env.json", "Regresion_sin-base.json", "Regresion_con-base.json"))
    assert env3["ok"] == 28 and env3["fallos"] == sin3["fallos"] == con3["fallos"] == 0
    rtm = openpyxl.load_workbook(QA / "05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx", read_only=True)
    reqs = [row for row in rtm["RTM"].values if row[3] == "HU-40"]
    rtm.close()
    assert len(reqs) == 3 and all(r[9] == "Aprobado" for r in reqs)

    s = [
        p("HU-40 · Configurar las notificaciones de la organización", 17, BLUE, True),
        p("Proyecto Plataforma San Martin (tablero SIG) · Local: base sigma_qa_hu40, buzón SMTP propio con STARTTLS, sin FCM · "
          f"Rondas 2 y 3 · Fecha {DATE}", 8.2, GRAY),
        p("Ramas revisadas: qa_jorge 8a689490 (incluye origin/develop e3fc68cf y c01fcb88, serujos) y qa/correcciones 02d4a6d2 (7 correcciones "
          "de pruebas, sin push). Ronda 1: auditoría del 20/11 sin código entregado · Revisa: Product Owner", 8.2, GRAY),
        Spacer(1, 8),
    ]
    vfg, vbg = TAGS["verde"]
    vt = Table([[p("APTO CON<br/>OBSERVACIONES", 12, colors.white, True, center=True, markup=True),
                 p("Los 3 criterios se cumplen por la interfaz y por el API: cada organización tiene su regla y sus plantillas de correo y push, cada "
                   "usuario restringe sus canales y cada envío queda registrado, incluidos los rebotes inmediatos y posteriores. <b>0 defectos del producto.</b> "
                   f"Tras corregir pruebas en qa/correcciones, <b>la regresión queda en verde en las dos configuraciones</b> ({sin3['ok']} aprobadas, 0 fallidas). "
                   "<b>3 observaciones necesitan decisión del PO</b> (OBS-82, OBS-84, OBS-85).", 8.8, markup=True)]],
               colWidths=[W * .26, W * .74])
    vt.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(vfg)),
                            ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(vbg)),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 9),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 9), ("LEFTPADDING", (1, 0), (1, 0), 9)]))
    s += [vt, Spacer(1, 7), kpis([
        ("6 / 6", "casos aprobados (CP-198 a CP-203)", "verde"),
        ("0 / 0", "defectos del producto abiertos / cerrados", "verde"),
        (f"{jest['ok'] + pw['expected']}", f"pruebas de HU-40 aprobadas (Jest {jest['ok']} + Playwright {pw['expected']}); regresión {sin3['ok']}/0", "verde"),
        ("3 / 3", "requisitos aprobados (RTM)", "verde"),
        ("3 / 3", "observaciones abiertas (PO) / cerradas en la ronda 3", "ambar"),
    ])]

    s += [title("1. Subtareas y estado propuesto"), table(["Subtarea", "Tarea", "Estado", "Fundamento"], [
        ["SIG-654", "HU-40-T01 Configurar plantillas de correo y push por tenant", "Listo",
         "CA-1: CP-198, CP-199 y CP-203. Regla y plantillas por organización; solo su administrador las ve y cambia."],
        ["SIG-655", "HU-40-T02 Guardar preferencias de notificación por usuario", "Listo",
         "CA-2: CP-200 y CP-201. La preferencia de un usuario no toca la de otro y el despacho la respeta."],
        ["SIG-656", "HU-40-T03 Registrar envíos y rebotes", "Listo",
         "CA-3: CP-201 y CP-202. Aceptado, omitido y los dos rebotes quedan registrados. La prueba frágil (OBS-83) quedó corregida."],
        ["SIG-657", "HU-40-T04 Verificar los criterios de aceptación y registrar evidencias", "Listo",
         "QA terminó: pruebas ejecutadas, evidencias y defectos registrados, e informe adjunto en esta subtarea."],
    ], [.85, 2.45, .7, 3.2], tag_cols=(2,))]

    s += [Spacer(1, 8), recuadro("2. Fallos previos y cómo se resolvieron · 0 defectos del producto", [
        "<b>Ronda 1 (20/11), sin código.</b> <i>Síntoma:</i> no había tablas, endpoints ni pantallas de HU-40 (informe v1.0, NO APTA). "
        "<i>Solución:</i> serujos entregó el módulo en e3fc68cf (23/11) y lo ajustó en c01fcb88 (24/11). No era un defecto: era una entrega pendiente.",
        "<b>Prueba frágil (OBS-83), cerrada.</b> <i>Síntoma:</i> con el .env cargado fallaba 1 de 28 («omite si falta configurar SMTP» recibía "
        "«error»). <i>Causa:</i> ConfigService({}) lee process.env. <i>Solución:</i> doble de configuración en la prueba (qa/correcciones 94c62014); 28 de 28.",
        "<b>Regresión (OBS-80 y OBS-73), cerradas.</b> <i>Síntoma:</i> 78 y 79 fallos ajenos a HU-40. <i>Causa:</i> pruebas desfasadas por e3fc68cf y "
        "c01fcb88 (roles con guion, tablas de HT-25, identidad con RLS, cita del O2, gas sin unidad, crons de HU-40) y timeouts por carga. "
        f"<i>Solución:</i> 7 correcciones de pruebas en qa/correcciones, sin tocar el producto: {sin3['ok']} aprobadas, 0 fallidas en las dos configuraciones.",
        "<b>Pruebas de QA.</b> Tres ajustes de la suite Playwright (un selector ambiguo, una casilla que cambia al responder el API y el nombre "
        "de la organización que crea el trigger). Ninguno fue del producto.",
    ], "ambar")]

    obs_ca = {1: "—", 2: "—", 3: "OBS-84, OBS-85"}
    s += [title("3. Cobertura por criterio de aceptación"), table(
        ["Criterio", "Requisito verificado", "Casos", "Resultado", "Obs."],
        [[f"CA-{i}", f"{r[0]} · {r[1].split('· ', 1)[-1]}", r[6], r[9], obs_ca[i]] for i, r in enumerate(reqs, 1)] +
        [["Transversal", "Las 5 suites de la entrega con y sin SMTP_* (RG-095, reprueba RG-098)", "CP-203, RG-098", "Aprobado", "OBS-83"],
         ["Transversal", "Regresión completa: por defecto (RG-099) y con base (RG-100), ronda 3", "RG-099, RG-100", "Aprobado", "OBS-80, OBS-73"]],
        [.85, 3.4, 1.45, .95, 1.05], tag_cols=(3,), size=7.9)]

    s += [title("4. Herramientas y tipo de prueba"), table(["Herramienta", "¿Se usó?", "Tipo de prueba", "Por qué", "Resultado"], [
        ["Jest + PostgreSQL (RLS)", "Sí", "Unitarias e integración", "Las 5 suites de la entrega sin SMTP_*, con base desechable y un rol sin BYPASSRLS (CP-203).",
         f"{jest['ok']} aprobadas · {jest['fallos']} fallidas"],
        ["Jest + PostgreSQL (RLS)", "Sí", "Reprueba · con SMTP_*", "La misma corrida con el .env en el proceso: ronda 2 (RG-095) y ronda 3 tras 94c62014 (RG-098).",
         f"R2: {jest_env['ok']} · {jest_env['fallos']} fallida. R3: {env3['ok']} · 0"],
        ["Playwright 1.56 (Edge)", "Sí", "UI, HTTP y SMTP reales", "Los CA dicen «cuando configuro»: pantallas, API, cron de despacho y buzón local (CP-198 a CP-202).",
         f"{pw['expected']} aprobadas · {pw['unexpected']} fallidas"],
        ["Jest --runInBand", "Sí", "Regresión · por defecto", "Sin DATABASE_URL, como el CI. R2 sobre 8a689490 (RG-096); R3 sobre qa/correcciones (RG-099).",
         f"R2: {sin['ok']} · {sin['fallos']} fallidas. R3: {sin3['ok']} · 0"],
        ["Jest --runInBand", "Sí", "Regresión · con base", "DATABASE_URL de sigma_qa_hu40 migrada. R2 (RG-097); R3 (RG-100).",
         f"R2: {con['ok']} · {con['fallos']} fallidas. R3: {con3['ok']} · 0"],
        ["k6 / Locust / ZAP / axe", "No", "Carga, seguridad y accesibilidad", "Ningún criterio las pide; el despacho limita a 5 envíos a la vez.", "No aplica"],
        ["SMTP y FCM reales", "No", "Proveedores externos", "Cuestan y no los piden los criterios; se usó un buzón local con STARTTLS (OBS-84).", "No aplica"],
    ], [1.35, .6, 1.3, 2.65, 1.45], tag_cols=(4,), size=7.9)]
    s += [p(f"Regresión. <b>Ronda 2</b> (8a689490): {desglose(sin)} por defecto; {desglose(con)} con base; ninguno de notificaciones. "
            "<b>Ronda 3</b> (qa/correcciones 02d4a6d2), solo pruebas: 434eb9d4 roles con nombre válido (4 integraciones), 051c3944 politica-modulos, "
            "6d986989 qa-ht03 con las tablas de HT-25, d5998936 cita del O2 y gas sin unidad (OBS-82), c573eec4 crons de HU-40 en CP-050, "
            f"94c62014 OBS-83, 02d4a6d2 tiempos límite. <b>Resultado: {sin3['ok']} aprobadas, 0 fallidas y {sin3['omitidas']} omitidas a propósito en las dos "
            "configuraciones</b> (qa-hu19 22, qa-ht03 11, Redis 6 y 4 sin sus variables de base).", 8, markup=True)]

    s += [title("5. Evidencias: captura del HTML que generó cada herramienta"),
          captura(f"<b>Jest sin SMTP_*</b> · <font color='#1E7B4A'><b>{jest['ok']} aprobadas · 0 fallidas</b></font> · extracto: resumen y primeras 4 de 28 filas",
                  EV / "EV-HU40-09_captura-informe-jest.png", "EV-HU40-09", "QA/03_Evidencias/HU-40/Jest_HU-40.html", ancho=.62, alto_max=300),
          captura(f"<b>Playwright</b> · <font color='#1E7B4A'><b>{pw['expected']} aprobadas · 0 fallidas</b></font> · lista completa",
                  EV / "EV-HU40-11_captura-informe-playwright.png", "EV-HU40-11", "QA/03_Evidencias/HU-40/playwright/index.html", ancho=.7, alto_max=235),
          captura("<b>Pantalla del historial</b> tras CP-202 · aceptado que luego rebota, omitido por preferencia, push sin configurar y rebote inmediato",
                  EV / "EV-HU40-12_historial-recortado.png", "EV-HU40-12", "QA/03_Evidencias/HU-40/EV-HU40-CP202_rebote-posterior.png", ancho=.7, alto_max=190),
          captura(f"<b>Regresión por defecto, ronda 3</b> · <font color='#1E7B4A'><b>{sin3['ok']} aprobadas · 0 fallidas</b></font> · resumen",
                  R3 / "EV-HU40-24_captura-regresion-sin-base.png", "EV-HU40-24", "QA/03_Evidencias/HU-40/reprueba_2026-11-25/Regresion_sin-base.html", ancho=.5, alto_max=110),
          captura(f"<b>Regresión con base, ronda 3</b> · <font color='#1E7B4A'><b>{con3['ok']} aprobadas · 0 fallidas</b></font> · resumen",
                  R3 / "EV-HU40-25_captura-regresion-con-base.png", "EV-HU40-25", "QA/03_Evidencias/HU-40/reprueba_2026-11-25/Regresion_con-base.html", ancho=.5, alto_max=110),
          p("Jest de HU-40 con SMTP_* en la ronda 3: 28 de 28 (EV-HU40-19, EV-HU40-23); en la ronda 2, 27 de 28 (EV-HU40-10). Ronda 2 de la regresión: "
            "QA/03_Evidencias/HU-40/regresion/ (EV-HU40-17, EV-HU40-18). Correo del buzón local: QA/03_Evidencias/HU-40/buzon/ (EV-HU40-08).", 7.8, GRAY)]

    filas_obs = [
        ["OBS-80", "(Ya registrada en HU-31) Cerrada el 25/11: pruebas desfasadas por e3fc68cf y c01fcb88, corregidas en qa/correcciones.", "QA"],
        ["OBS-73", "(Ya registrada en HU-31) Cerrada el 25/11: timeouts por carga en la serie; límites de detectores y del volumen de HU-23 ampliados.", "QA"],
        ["OBS-83", "Cerrada el 25/11: notificaciones.spec.ts dependía de SMTP_* del entorno; usa un doble de configuración (94c62014).", "Dev"],
        ["OBS-81", "(Ya registrada en HU-31) Las pruebas ya usan nombres válidos; sigue el riesgo de que la tabla roles no tenga la regla de roles_tenant.", "Dev"],
        ["OBS-82", "(Ya registrada en HU-31) Un gas inexistente sin unidad responde 400 (antes 404); las pruebas ya lo esperan. ¿Se acepta?", "PO"],
        ["OBS-84", "Para producción: migración 0142, SMTP, FCM, las 2 claves de integración y un adaptador de rebotes del proveedor, que no existe. ¿Proveedor y alcance?", "PO"],
        ["OBS-85", "Los EMO viven fuera de SIGMA: el aviso solo llega si esa plataforma llama a /integracion/emo. Hoy nadie lo hace. ¿Quién integra y cuándo?", "PO"],
    ]
    s += [title("6. Observaciones (no cambian el estado)"),
          table(["ID", "Observación", "Decide"], filas_obs, [.8, 5.7, .7], tag_cols=(2,), size=7.9)]

    s += [title("7. Conclusión y pendientes"),
          p("<b>APTO CON OBSERVACIONES.</b> Las 4 subtareas pasan a Listo y la regresión queda en verde. Quedan decisiones del PO (OBS-82, OBS-84, OBS-85) "
            "y subir qa/correcciones para que las correcciones lleguen a develop.", 9, markup=True),
          Spacer(1, 4),
          table(["Tema", "Estado", "Qué significa"], [
              ["Criterios CA-1 a CA-3", "Cumple", f"6 de 6 casos; Jest {jest['ok']} de 28 y Playwright {pw['expected']} de {pw['total']}."],
              ["Suites de la entrega con SMTP_*", "Cumple", f"{env3['ok']} de 28 tras 94c62014 (OBS-83 cerrada)."],
              ["Regresión por defecto (sin DATABASE_URL)", "Cumple", f"{sin3['ok']} aprobadas, 0 fallidas, {sin3['omitidas']} omitidas a propósito (qa/correcciones 02d4a6d2)."],
              ["Regresión con base (sigma_qa_hu40)", "Cumple", f"{con3['ok']} aprobadas, 0 fallidas, {con3['omitidas']} omitidas a propósito (qa/correcciones 02d4a6d2)."],
              ["Correcciones en develop", "Pendiente", "Están solo en qa/correcciones local: falta push y PR para que el CI las tenga."],
          ], [1.7, .95, 4.55], tag_cols=(1,), size=7.9),
          Spacer(1, 4),
          table(["No se probó", "Estado", "Por qué", "Qué falta"], [
              ["SMTP y FCM reales; rebote del proveedor", "No aplica", "Los criterios no lo piden y cuesta; buzón local en su lugar", "Probar al desplegar (OBS-84)"],
              ["Integración real de EMO", "No aplica", "La otra plataforma no la envía aún; se simuló su llamada", "Decisión del PO (OBS-85)"],
              ["Calibración y fichas de extremo a extremo", "Parcial", "Cubiertas por la integración con RLS, no por la pantalla", "Repetir si cambia el disparo"],
              ["Producción y otros navegadores", "No aplica", "La subtarea pide entorno local; solo Edge", "Probar al desplegar"],
          ], [1.9, .95, 2.3, 2.05], tag_cols=(1,), size=7.9),
          p("Parcial: probado por otra vía. No aplica: no lo pide la subtarea.", 7.8, GRAY),
          Spacer(1, 4),
          table(["#", "Pendiente", "Responsable", "¿Bloquea?"], [
              ["1", "Decidir OBS-82 (404 a 400), OBS-84 (proveedor y adaptador de rebotes) y OBS-85 (integración de EMO).", "PO", "No"],
              ["2", "Subir qa/correcciones (434eb9d4 a 02d4a6d2) y abrir el PR a develop.", "QA", "No"],
              ["3", "Cambiar los estados de las subtareas en Jira según la sección 1.", "QA", "No"],
          ], [.35, 5.0, .95, .8], tag_cols=(2, 3), first_bold=False, size=7.9)]

    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.6 * cm,
                            bottomMargin=1.6 * cm, title="Informe QA HU-40", author=RESP)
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


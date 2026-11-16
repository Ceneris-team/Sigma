"""Genera el informe de QA de HU-18 (SIG-78) desde resultado.json, la RTM y las capturas.

Uso, desde esta carpeta:  py generar_informe_HU-18.py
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
EV1 = QA / "03_Evidencias/HU-18"
EV = EV1 / "ronda2"
DATE = "13/11/2026"
OUT = HERE / "Informe_QA_HU-18_2026-11-13.pdf"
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
    "Listo": "verde", "Aprobado": "verde", "Aceptado": "verde", "Permitido": "verde", "Cumple": "verde",
    "En curso": "ambar", "PO": "ambar", "Parcial": "ambar",
    "Fallido": "rojo", "Abierto": "rojo",
    "Rechazado 400": "azul", "Rechazado 409": "azul", "Rechazado 403/404": "azul", "Dev": "azul", "QA": "azul",
    "Cerrado": "verde", "No aplica": "gris", "Por hacer": "gris", "Pendiente": "gris", "Bloqueado": "gris",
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
    canvas.drawRightString(w - 1.6 * cm, h - 18, "HU-18 · Evidencia de SIG-381")
    canvas.setStrokeColor(LINE)
    canvas.line(1.6 * cm, 34, w - 1.6 * cm, 34)
    canvas.setFillColor(GRAY)
    canvas.drawString(1.6 * cm, 22, f"Informe QA HU-18 · v1.0 · {DATE} · {RESP}, Aseguramiento de Calidad (QA)")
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
    filas = [[p(titulo, 9.5, colors.HexColor(fg), True)]] + [[p(l, 8.6, markup=True)] for l in lineas]
    t = Table(filas, colWidths=[W])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(bg)),
                           ("LINEBEFORE", (0, 0), (0, -1), 3, colors.HexColor(fg)),
                           ("LEFTPADDING", (0, 0), (-1, -1), 8), ("TOPPADDING", (0, 0), (-1, -1), 2),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
    return t


def main():
    datos = json.loads((EV1 / "resultado.json").read_text(encoding="utf-8"))
    r2 = datos["ronda2"]
    reg1 = {r["nombre"]: r for r in datos["regresion"]}
    reg2 = {r["nombre"]: r for r in r2["regresion"]}
    rtm = openpyxl.load_workbook(QA / "05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx", read_only=True)
    reqs = [row for row in rtm["RTM"].values if row[3] == "SIG-78"]
    rtm.close()
    assert len(reqs) == 4
    req_ok = sum(r[9] == "Aprobado" for r in reqs)
    total, ok = r2["total"], r2["aprobados"]
    api_ok = sum(c["estado"] == "Aprobado" for c in r2["casos"] if c["prueba"].startswith("test_"))
    ui_ok = ok - api_ok
    d_def, d_pg = reg2["regresion-default"], reg2["regresion-postgres"]
    obs_sigma, obs_bloqueo = r2["obs"]
    apto = ok == total and req_ok == 4 and not d_def["fallos"] and not d_pg["fallos"]
    veredicto = "APTO" if apto else "NO APTO"
    tono_v = "verde" if apto else "rojo"
    casos_ca = {n: ", ".join(c["id"] for c in datos["casos"] if c["ca"] == n) for n in range(1, 5)}

    s = [
        p("HU-18 · Invitar usuarios a la organización", 17, BLUE, True),
        p(f"Proyecto Plataforma San Martin (tablero SIG) · Local: PostgreSQL 18 desechable, buzón SMTP con STARTTLS, "
          f"cuentas sintéticas · Fecha {DATE}", 8.2, GRAY),
        p("Ramas revisadas: qa_jorge 3a3ce1a0 (ronda 1) y qa/correcciones b89c2fc4 (ronda 2, con las correcciones de QA); "
          "no integradas en develop · Revisa: Product Owner", 8.2, GRAY),
        Spacer(1, 8),
    ]
    vfg, vbg = TAGS[tono_v]
    vt = Table([[p(veredicto, 12, colors.white, True, center=True),
                 p(f"Los 4 criterios se cumplen tras la ronda 2: {ok} de {total} casos aprobados. "
                   "La ronda 1 halló 2 defectos del producto (DEF-19 y DEF-20), que QA corrigió y reprobó. "
                   f"Regresión sin fallos en las dos configuraciones ({d_def['ok']} y {d_pg['ok']} aprobadas). "
                   f"<b>Ninguna observación requiere decisión del PO.</b> Antes de desplegar hay que aplicar 0124 y 0125 ({obs_sigma}).",
                   8.8, markup=True)]],
               colWidths=[W * .26, W * .74])
    vt.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(vfg)),
                            ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(vbg)),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 9),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 9), ("LEFTPADDING", (1, 0), (1, 0), 9)]))
    s += [vt, Spacer(1, 7), kpis([
        (f"{ok} / {total}", "casos funcionales aprobados", "verde" if ok == total else "rojo"),
        ("0 / 2", "defectos del producto abiertos / cerrados", "verde"),
        (f"{ok}", f"pruebas automatizadas aprobadas ({api_ok} pytest + {ui_ok} Playwright)", "verde"),
        (f"{req_ok} / 4", "requisitos aprobados (RTM)", "verde" if req_ok == 4 else "rojo"),
        ("5", "observaciones (0 para el PO; 2 abiertas para Dev)", "ambar"),
    ])]

    s += [title("1. Subtareas y estado propuesto"), table(["Subtarea", "Tarea", "Estado", "Fundamento"], [
        ["SIG-378", "HU-18-T01 Emitir invitaciones de un solo uso con vencimiento", "Listo",
         f"{casos_ca[1]} aprobados en la ronda 2; DEF-19 (rol en el correo) cerrado en 90daf02a."],
        ["SIG-379", "HU-18-T02 Definir la contraseña al aceptar", "Listo",
         f"{casos_ca[2]} aprobados; DEF-20 (lista blanca del CI) cerrado en b89c2fc4."],
        ["SIG-380", "HU-18-T03 Reenviar o revocar y aplicar el límite del plan", "Listo",
         f"{casos_ca[3]}, {casos_ca[4]} aprobados, incluida la reserva concurrente del último cupo."],
        ["SIG-381", "Validar criterios, flujos y errores; registrar evidencias y defectos", "Listo",
         "QA terminó: pruebas ejecutadas, evidencias y defectos registrados, e informe adjunto en esta subtarea."],
    ], [.9, 2.4, .75, 3.2], tag_cols=(2,))]

    s += [Spacer(1, 8), recuadro("2. Fallos previos y cómo se resolvieron · 2 defectos del producto", [
        "<b>Producto (DEF-19, SIG-378).</b> <i>Síntoma:</i> el correo no indicaba el rol asignado. <i>Causa:</i> "
        "enviarInvitacion solo recibía correo, organización y token. <i>Solución:</i> el servicio pasa roles.etiqueta y el correo dice "
        "«Rol asignado: Analista de Gabinete.» (90daf02a).",
        "<b>Producto (DEF-20, SIG-379).</b> <i>Síntoma:</i> endpoints-publicos.spec.ts fallaba 2 de 4 y dejaba el CI en rojo. "
        "<i>Causa:</i> los dos endpoints @Public() de aceptación no estaban en la lista blanca. <i>Solución:</i> se declararon con su "
        "credencial, el token del enlace (b89c2fc4).",
        "<b>Entorno (Jest y Next).</b> <i>Síntoma:</i> 401 fallos de regresión con PostgreSQL y login 500 en el navegador. <i>Causa:</i> "
        "base creada con drizzle push sin el trigger HT-20, y build de Next con el API fijo en :3001. <i>Solución:</i> clon de sigma_db con "
        "0124 y 0125, y reenvío temporal :3001 → :30178 (OBS-56).",
        "<b>Entorno (clon de sigma_db).</b> <i>Síntoma:</i> 7 fallos con base (retención 1, bloqueo-login 6). <i>Causa:</i> pg_restore creó "
        "las FK fk_*_tenant antes que las simples, y el borrado de una ficha con notificación chocaba con la compuesta; además, el "
        "autovacuum tras restaurar retuvo la suite anterior a bloqueo-login. <i>Solución:</i> se recrearon las 91 fk_*_tenant en el "
        f"orden de sigma_db y la regresión pasó {d_pg['ok']} de {d_pg['ok']} (OBS-58 y {obs_bloqueo}, cerradas).",
    ], "rojo")]

    s += [title("3. Cobertura por criterio de aceptación"), table(
        ["Criterio", "Requisito verificado", "Casos", "Resultado", "Obs."],
        [[f"CA-{i:02d}", f"{r[0]} · {r[1]}", r[6], r[9], ("DEF-19 cerrado" if i == 1 else "DEF-20 cerrado" if i == 2 else "—")]
         for i, r in enumerate(reqs, 1)] +
        [["Transversal", "Regresión del backend (dos configuraciones)", ", ".join(r2["rg"]),
          "Fallido" if d_pg["fallos"] or d_def["fallos"] else "Aprobado", "—"]],
        [.9, 3.5, 1.35, .85, .95], tag_cols=(3,))]

    s += [title("4. Comportamiento esperado vs. obtenido: estado del enlace × acción"),
          p("Cada celda es el <b>comportamiento esperado</b> según los criterios de HU-18. <b>Aprobado</b> significa que el sistema hizo "
            "exactamente eso. Un «Rechazado» es un resultado correcto, no un error.", 7.8, GRAY, markup=True), Spacer(1, 3),
          table(["Acción", "Vigente", "Usado o reemplazado", "Vencido", "Revocado", "Por qué es lo esperado", "Casos", "Resultado"], [
              ["Consultar o aceptar el enlace", "Aceptado", "Rechazado 400", "Rechazado 400", "Rechazado 400",
               "CA-01 y CA-03: un solo uso, 72 h; el reenvío anula el anterior", "CP-152 a 154, 157, 158", "Aprobado"],
              ["Reenviar desde el panel", "Aceptado", "No aplica", "Aceptado", "Rechazado 409",
               "CA-03: solo pendientes o vencidas", "CP-154", "Aprobado"],
              ["Emitir con el cupo lleno", "Rechazado 409", "Rechazado 409", "Aceptado", "Aceptado",
               "CA-04: cuentan las vigentes; revocar o vencer libera", "CP-156, CP-159", "Aprobado"],
              ["Gestionar desde otra organización", "Rechazado 403/404", "Rechazado 403/404", "Rechazado 403/404", "Rechazado 403/404",
               "CA-03: aislamiento entre organizaciones", "CP-155, CP-160", "Aprobado"],
          ], [1.35, .85, .95, .85, .85, 1.75, 1.0, .8], tag_cols=(1, 2, 3, 4, 7), size=7.6),
          p("«Usado o reemplazado» y «Emitir con el cupo lleno» en esa columna: la cuenta aceptada sigue ocupando su cupo.", 7.8, GRAY)]

    s += [title("5. Herramientas y tipo de prueba"), table(["Herramienta", "¿Se usó?", "Tipo de prueba", "Por qué", "Resultado"], [
        ["pytest + pytest-html", "Sí", "API, permisos y concurrencia",
         "HTTP real, filas en PostgreSQL y correos del buzón STARTTLS; dos peticiones simultáneas con barrera.",
         f"{api_ok} aprobadas · {6 - api_ok} fallidas"],
        ["Playwright 1.56 (Edge)", "Sí", "UI de punta a punta",
         "Panel, correo, aceptación, sesión y avisos de enlace no válido o cupo agotado.", f"{ui_ok} aprobadas · {4 - ui_ok} fallidas"],
        ["Jest (npm run test:ci)", "Sí", "Regresión · por defecto", "Configuración del CI, sin DATABASE_URL.",
         f"{d_def['ok']} aprobadas · {d_def['fallos']} fallidas"],
        ["Jest (npm run test:ci)", "Sí", "Regresión · con base", "DATABASE_URL al clon fiel de sigma_db con 0124 y 0125.",
         f"{d_pg['ok']} aprobadas · {d_pg['fallos']} fallidas"],
        ["k6 / Locust", "No", "Carga", "Las simultáneas comprueban una regla de negocio, no rendimiento.", "No aplica"],
    ], [1.3, .6, 1.3, 2.7, 1.35], tag_cols=(), size=8)]
    s += [p(f"Ronda 1 (3a3ce1a0): pytest 5 de 6; regresión por defecto {reg1['regresion-default']['ok']} aprobadas y "
            f"{reg1['regresion-default']['fallos']} fallidas (endpoints-publicos.spec.ts 2, DEF-20); con base {reg1['regresion-postgres']['ok']} "
            f"y {reg1['regresion-postgres']['fallos']} (2 de DEF-20 y 1 de entorno, OBS-58). Ronda 2 por defecto: 0 fallidas. Ronda 2 con base, "
            f"clon fiel: 0 fallidas; retención en eefd08ef con el mismo clon, 11 de 11. "
            f"Control con backend/.env contra sigma_db local sin migrar: {r2['sigma_db']['ok']} aprobadas y "
            f"{r2['sigma_db']['fallos']} fallidas en qa-cp-sprint2.spec.ts, porque esa base no tiene 0124 ({obs_sigma}). "
            f"Las {d_def['omitidas']} omitidas por defecto necesitan DATABASE_URL.", 8.2)]

    s += [title("6. Evidencias: captura del HTML que generó cada herramienta"),
          captura(f"<b>pytest</b> · <font color='#1E7B4A'><b>{api_ok} aprobadas · {6 - api_ok} fallidas</b></font> · lista completa, ronda 2",
                  EV / "captura-api.png", "EV-HU18-R2-API", "QA/03_Evidencias/HU-18/ronda2/api.html", alto_max=210),
          captura(f"<b>Playwright</b> · <font color='#1E7B4A'><b>{ui_ok} aprobadas · {4 - ui_ok} fallidas</b></font> · lista completa, ronda 2",
                  EV / "captura-playwright.png", "EV-HU18-R2-UI", "QA/03_Evidencias/HU-18/ronda2/playwright/index.html", ancho=.78, alto_max=170),
          captura(f"<b>Jest · regresión por defecto</b> · {d_def['ok']} aprobadas · {d_def['fallos']} fallidas · extracto de las primeras filas",
                  EV / "captura-regresion-default.png", "EV-HU18-R2-regresion-default", "QA/03_Evidencias/HU-18/ronda2/regresion-default.html", alto_max=190),
          captura(f"<b>Jest · regresión con base</b> · {d_pg['ok']} aprobadas · {d_pg['fallos']} fallidas · extracto de las primeras filas",
                  EV / "captura-regresion-postgres.png", "EV-HU18-R2-regresion-postgres", "QA/03_Evidencias/HU-18/ronda2/regresion-postgres.html", alto_max=190)]

    s += [title("7. Observaciones (no cambian el estado)"), table(["ID", "Observación", "Decide"], [
        ["DEF-19", "Cerrado. El correo de invitación no indicaba el rol (SIG-378); corregido en 90daf02a.", "Dev"],
        ["DEF-20", "Cerrado. Endpoints públicos de invitación fuera de la lista blanca, CI en rojo (SIG-379); corregido en b89c2fc4.", "Dev"],
        ["OBS-56", "Entorno resuelto: la primera base de pruebas no tenía las migraciones SQL; la regresión se repitió con un clon de sigma_db.", "QA"],
        ["OBS-57", "sigma_db local tiene 234 filas huérfanas en gas_lectura_fuentes y 660 en regimenes_laborales. No es de HU-18.", "Dev"],
        ["OBS-58", "Cerrada (entorno). El fallo de retención venía del orden de FK del clon. Riesgo latente: una base restaurada con pg_restore puede bloquear borrados de fichas.", "Dev"],
        [obs_sigma, "Sin 0124 y 0125, usuarios.service falla («no existe invitaciones_organizacion»). Migrar antes de desplegar, también en producción.", "Dev"],
        [obs_bloqueo, "Cerrada (entorno). Los tiempos de espera de bloqueo-login venían del autovacuum del clon recién restaurado.", "QA"],
    ], [.8, 5.6, .7], tag_cols=(2,))]

    s += [title("8. Conclusión y pendientes"),
          p(f"<b>{veredicto}.</b> Los 4 criterios se cumplen: correo con rol y vigencia exacta de 72 h, aceptación de un solo uso, "
            "reenvío y revocación con aislamiento entre organizaciones, y cupo de 25 con reserva concurrente y liberación. Las cuatro "
            "subtareas pasan a Listo. <b>Alcance real:</b> SMTP local, no Gmail; solo Edge; solo plan estándar; sin producción.", 9, markup=True),
          Spacer(1, 5),
          table(["#", "Pendiente", "Responsable"], [
              ["1", "Revisar e integrar qa/correcciones (90daf02a, b89c2fc4) en jorge y develop.", "Dev"],
              ["2", f"Al desplegar, aplicar 0124 y 0125 ({obs_sigma}) y configurar APP_URL y SMTP.", "Dev"],
              ["3", "Revisar OBS-57 (huérfanos en sigma_db local) y valorar ON DELETE SET NULL en las fk_*_tenant (OBS-58).", "Dev"],
              ["4", "Cambiar los estados de las subtareas en Jira según la sección 1.", "QA"],
          ], [.35, 6.0, .9], tag_cols=(2,), first_bold=False)]

    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.6 * cm,
                            bottomMargin=1.6 * cm, title="Informe QA HU-18", author=RESP)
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

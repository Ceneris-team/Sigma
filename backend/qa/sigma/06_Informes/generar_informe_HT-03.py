"""Informe de QA de la ronda 2 de HT-03 (SIG-34, QA SIG-830) según 06_Informes/Plantilla_Informe_QA.pdf.

Uso: py generar_informe_HT-03.py
Las cifras de Jest y de las mutaciones se leen de los JSON de 03_Evidencias/HT-03.
"""
import json
from collections import Counter
from io import BytesIO
from pathlib import Path

from PIL import Image as PILImage
from reportlab import rl_config
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas as lienzo
from reportlab.platypus import BaseDocTemplate, Frame, Image, KeepTogether, PageBreak, PageTemplate, Paragraph, Spacer, Table, TableStyle

rl_config.useA85 = 0  # sin ASCII85: el visor de Jira falla con imágenes así codificadas
AQUI = Path(__file__).resolve().parent
EV = AQUI.parent / "03_Evidencias" / "HT-03"
SALIDA = AQUI / "Informe_QA_HT-03_2026-11-12.pdf"
FECHA = "12/11/2026"
VERSION = "v2.0"
PROYECTO = "PLATAFORMA SAN MARTIN"

F = Path("C:/Windows/Fonts")
pdfmetrics.registerFont(TTFont("Segoe", str(F / "segoeui.ttf")))
pdfmetrics.registerFont(TTFont("Segoe-B", str(F / "segoeuib.ttf")))
pdfmetrics.registerFont(TTFont("Segoe-I", str(F / "segoeuii.ttf")))
pdfmetrics.registerFont(TTFont("Segoe-BI", str(F / "segoeuiz.ttf")))
pdfmetrics.registerFontFamily("Segoe", normal="Segoe", bold="Segoe-B", italic="Segoe-I", boldItalic="Segoe-BI")

MARINO = colors.HexColor("#1F3A5F")
GRIS = colors.HexColor("#5B6770")
LINEA = colors.HexColor("#D5DBE1")
ALT = colors.HexColor("#F4F6F8")
TIPO = {
    "ok": ("#1E7B4A", "#E3F3EA"), "am": ("#9A5B00", "#FFF4DE"),
    "no": ("#8A2D2D", "#F8E7E7"), "az": ("#33536F", "#E6EEF5"), "gr": ("#4B5563", "#ECEEF1"),
}


def mil(n):
    return f"{n:,}".replace(",", " ")


def leer(nombre):
    return json.loads((EV / nombre).read_text(encoding="utf-8"))


def fallos_por_suite(r):
    """{suite: fallos}; una suite que no llegó a correr (hook con timeout) vale 0 y se rotula aparte."""
    c = Counter()
    for s in r["testResults"]:
        n = sum(1 for a in s["assertionResults"] if a["status"] == "failed")
        if n or s["status"] == "failed":
            nombre = Path(s["name"]).name.replace(".spec.ts", "").replace("qa-", "").replace("analisis-datos", "ad")
            c[nombre] = n
    return c


def desglose(c):
    return ", ".join(f"{k} {v}" if v else f"{k} (no corrió)" for k, v in c.most_common()) or "ninguno"




def E(nombre, **k):
    base = dict(fontName="Segoe", fontSize=9, leading=11.6, textColor=colors.HexColor("#1B2733"))
    base.update(k)
    return ParagraphStyle(nombre, **base)


TXT = E("t")
TIT = E("tit", fontName="Segoe-B", fontSize=17, leading=21, textColor=MARINO, spaceAfter=3)
SEC = E("sec", fontName="Segoe-B", fontSize=11.5, leading=14, textColor=MARINO, spaceBefore=7, spaceAfter=3, keepWithNext=1)
CEL = E("cel", fontSize=8.2, leading=10)
CELB = E("celb", fontSize=8.2, leading=10, fontName="Segoe-B")
ENC = E("enc", fontSize=8.2, leading=10, fontName="Segoe-B", textColor=colors.white)
NOT = E("not", fontSize=7.8, leading=9.6, textColor=GRIS)


def etiqueta(texto, tipo):
    color = TIPO[tipo][0]
    return Paragraph(f'<font color="{color}"><b>{texto}</b></font>', E("et", fontSize=8.2, leading=10, alignment=TA_CENTER))


def tabla(filas, anchos, marcas=None, negrita=(0,), despues=4):
    """filas[0] es el encabezado. marcas: {(fila, col): (texto, tipo)}."""
    marcas = marcas or {}
    datos = [[Paragraph(str(c), ENC) for c in filas[0]]]
    for i, f in enumerate(filas[1:], 1):
        fila = []
        for j, c in enumerate(f):
            if (i, j) in marcas:
                fila.append(etiqueta(*marcas[(i, j)]))
            else:
                fila.append(Paragraph(str(c), CELB if j in negrita else CEL))
        datos.append(fila)
    t = Table(datos, colWidths=[a * cm for a in anchos], repeatRows=1)
    est = [("BACKGROUND", (0, 0), (-1, 0), MARINO), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
           ("TOPPADDING", (0, 0), (-1, -1), 2.2), ("BOTTOMPADDING", (0, 0), (-1, -1), 2.6),
           ("LEFTPADDING", (0, 0), (-1, -1), 4), ("RIGHTPADDING", (0, 0), (-1, -1), 4),
           ("LINEBELOW", (0, 1), (-1, -1), 0.3, LINEA)]
    for i in range(2, len(datos), 2):
        est.append(("BACKGROUND", (0, i), (-1, i), ALT))
    for (i, j), (_, tipo) in marcas.items():
        est.append(("BACKGROUND", (j, i), (j, i), colors.HexColor(TIPO[tipo][1])))
    t.setStyle(TableStyle(est))
    t.spaceAfter = despues
    return t


class Numerado(lienzo.Canvas):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self._paginas = []

    def showPage(self):
        self._paginas.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        total = len(self._paginas)
        for p in self._paginas:
            self.__dict__.update(p)
            self.setFont("Segoe", 7.8)
            self.setFillColor(GRIS)
            self.drawRightString(A4[0] - 1.6 * cm, 0.95 * cm, f"Pág. {self._pageNumber} de {total}")
            super().showPage()
        super().save()


def marco(c, doc):
    an, al = A4
    c.setFillColor(MARINO)
    c.rect(0, al - 1.05 * cm, an, 1.05 * cm, stroke=0, fill=1)
    c.setFillColor(colors.white)
    c.setFont("Segoe-B", 9)
    c.drawString(1.6 * cm, al - 0.68 * cm, f"{PROYECTO}  ·  Informe de QA")
    c.setFont("Segoe", 8.5)
    c.drawRightString(an - 1.6 * cm, al - 0.68 * cm, "HT-03  ·  Evidencia de SIG-830")
    c.setStrokeColor(LINEA)
    c.line(1.6 * cm, 1.3 * cm, an - 1.6 * cm, 1.3 * cm)
    c.setFillColor(GRIS)
    c.setFont("Segoe", 7.8)
    c.drawString(1.6 * cm, 0.95 * cm, f"Informe QA HT-03  ·  {VERSION}  ·  {FECHA}  ·  JS, Aseguramiento de Calidad (QA)")


def indicador(num, texto, tipo):
    return [Paragraph(f'<font color="{TIPO[tipo][0]}"><b>{num}</b></font>', E("n", fontSize=20, leading=23, alignment=TA_CENTER)),
            Paragraph(texto, E("nt", fontSize=7.8, leading=9.4, alignment=TA_CENTER, textColor=GRIS))]


def imagen(nombre, ancho_cm):
    """La imagen original completa queda en la carpeta de evidencias."""
    img = PILImage.open(EV / nombre).convert("RGB")
    salida = BytesIO()
    img.save(salida, "JPEG", quality=88)
    salida.seek(0)
    return Image(salida, width=ancho_cm * cm, height=ancho_cm * cm * img.height / img.width)




# ------------------------------------------------------------------ datos de las corridas
COMP = leer("EV-HT03_jest-completo_2026-11-12.json")
SINF = leer("EV-HT03_jest-sin-frontend_2026-11-12.json")
MUT = {m: leer(f"EV-HT03_mutacion-{m}_2026-11-12.json") for m in ("M1-decorador", "M2-cv-fijo", "M3-proxy-abre", "M4-falla-abierto")}
C_OK, C_TOT = COMP["numPassedTests"], COMP["numTotalTests"]
F_OK, F_SKIP, F_FAIL = SINF["numPassedTests"], SINF["numPendingTests"], SINF["numFailedTests"]
assert C_OK == C_TOT and COMP["numFailedTests"] == 0, "la corrida completa no está en verde"
assert F_FAIL == 0, "la corrida como el CI tiene fallos"
POR_SUITE = {Path(s["name"]).name: sum(a["status"] == "passed" for a in s["assertionResults"]) for s in COMP["testResults"]}
M = {k: v["numFailedTests"] for k, v in MUT.items()}
assert all(M.values()), f"alguna mutación no se detectó: {M}"
RUTAS = sum(1 for s in COMP["testResults"] for a in s["assertionResults"] if a["ancestorTitles"][-1] == "espacio CV, sin el módulo")
SUITE_NOMBRE = {"qa-ht03-acceso-espacio.spec.ts": "qa-ht03", "modulo-activo.guard.spec.ts": "guard", "ht03-pagina-acceso.spec.ts": "página"}
DESGLOSE = " + ".join(f"{POR_SUITE[k]} {v}" for k, v in SUITE_NOMBRE.items())

A = []
A.append(Paragraph("HT-03 · Restringir el acceso al módulo de gases por espacio", TIT))
A.append(Paragraph("Proyecto Plataforma San Martin, SIGMA (tablero SIG, SIG-34; código anterior HT-SA79) · Local: PostgreSQL sigma_db, frontend instalado, identidad simulada por JWT · Fecha 12/11/2026", E("m", fontSize=8.4, leading=10.6, textColor=GRIS)))
A.append(Paragraph("Ronda 2. Rama revisada: jorge en 50becfd4; analisis-datos.controller.ts, modulo-activo.guard.ts y proxy.ts iguales a develop 1b4cf661 (la corrección c07b6b42 ya está en develop y main). Ronda 1: 22 y 23/10/2026 (5ac5dad7 y 8d760e25) · Revisa: Product Owner", E("m2", fontSize=8.4, leading=10.6, textColor=GRIS, spaceAfter=5)))
bloque = Table([[Paragraph('<font color="white"><b>APTO CON<br/>OBSERVACIONES</b></font>', E("v", fontSize=13, leading=16, alignment=TA_CENTER)),
                 Paragraph(f"Los 4 criterios siguen cumpliendo tras HU-12, HU-22 y HU-23: las {RUTAS} rutas actuales responden 403 en CV y SM, no queda el espacio 'CV' fijo, "
                           "la página de gases da 404 donde el módulo está apagado y ya no se abre si falla la comprobación (OBS-12 cerrada). <b>0 defectos del producto.</b> "
                           "Una decisión menor para el PO (OBS-53) y una cobertura pendiente en el CI (OBS-13).", E("r", fontSize=8.8, leading=11.2))]],
               colWidths=[4.6 * cm, 13.2 * cm])
bloque.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0])), ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(TIPO["ok"][1])),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
bloque.spaceAfter = 6
A.append(bloque)
ind = Table([[indicador("4 / 4", "casos funcionales<br/>aprobados", "ok"), indicador("0", "defectos<br/>(0 abiertos, 0 cerrados)", "ok"),
              indicador(f"{C_OK}", f"pruebas Jest aprobadas<br/>({DESGLOSE})", "ok"), indicador("4 / 4", "requisitos aprobados<br/>(RTM)", "ok"),
              indicador("3", "observaciones<br/>(1 PO, 1 QA, 1 cerrada)", "am")]], colWidths=[3.56 * cm] * 5)
ind.setStyle(TableStyle([("BOX", (i, 0), (i, 0), 0.5, LINEA) for i in range(5)] + [("BACKGROUND", (0, 0), (-1, -1), ALT), ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
ind.spaceAfter = 3
A.append(ind)

A.append(Paragraph("1. Subtareas y estado propuesto", SEC))
A.append(tabla([
    ["Subtarea", "Tarea", "Estado", "Fundamento"],
    ["SIG-202", "HT-03-T01 · Validar en la API si el espacio tiene el módulo y rechazar el acceso", "", f"Las {RUTAS} rutas dan 403 en CV y SM sin llegar al servicio; sin el decorador fallan {M['M1-decorador']} pruebas."],
    ["SIG-203", "HT-03-T02 · Eliminar la selección fija del espacio CV del servicio", "", f"Sin 'CV' ni codigoProgramaEfectivo; volver a caer a 'CV' hace fallar {M['M2-cv-fijo']}."],
    ["SIG-204", "HT-03-T03 · Validar en la página e integrar los flags por tenant", "", "404 en CV y SM por HTTP real; 503 si falla la comprobación; el flag y el rol deciden. OBS-53 es del PO."],
    ["SIG-205", "HT-03-T04 · Probar accesos a espacios habilitados y no habilitados", "", f"{C_OK} de {C_TOT}; como el CI {F_OK} aprobadas y {F_SKIP} omitidas (OBS-13), sin fallos."],
    ["SIG-830", "Validar criterios de aceptación, flujos y errores. Registrar evidencias y defectos", "", "QA terminó: pruebas ejecutadas, evidencias y defectos registrados, e informe adjunto en esta subtarea."],
], [1.5, 6.4, 1.6, 8.3], {(i, 2): ("Listo", "ok") for i in range(1, 6)}))

fallos = Table([[Paragraph(
    '<font color="#9A5B00"><b>2. Fallos previos y cómo se resolvieron · 0 defectos del producto</b></font><br/>'
    "<b>Producto, ronda 1 (23/10) · OBS-12.</b> <i>Síntoma:</i> si /navegacion no respondía, la página de gases se servía (200 a los 2,1 s). "
    "<i>Causa:</i> el proxy fallaba abierto. <i>Solución:</i> c07b6b42 (serujos) responde 503 no-store; hoy se comprobó con red caída, 500 y respuesta inválida, y la mutación M4 lo detecta. "
    "Era una observación, no un defecto: el API siempre respondió 403.<br/>"
    "<b>Pruebas de QA, 12/11.</b> <i>Síntoma:</i> la primera corrida «sin frontend» no arrancó (0 pruebas). <i>Causa:</i> el script que simula el CI estaba mal escapado. "
    "<i>Solución:</i> se corrigió y se repitió; no tocó el producto.",
    E("f", fontSize=8.4, leading=10.8))]], colWidths=[17.8 * cm])
fallos.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(TIPO["am"][1])), ("LINEBEFORE", (0, 0), (0, -1), 3, colors.HexColor(TIPO["am"][0])), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
A.append(Spacer(1, 3))
A.append(fallos)

A.append(Paragraph("3. Cobertura por criterio de aceptación", SEC))
A.append(tabla([
    ["Criterio", "Requisito verificado", "Casos", "Resultado", "Obs."],
    ["CA-01", "RQ-19 · El controlador valida el módulo del espacio y responde 403 si no está", "CP-023", "", "Ninguna"],
    ["CA-02", "RQ-20 · Se elimina el código de espacio fijo 'CV' en el servicio", "CP-024", "", "Ninguna"],
    ["CA-03", "RQ-21 · La página del frontend también valida el acceso, no solo el menú", "CP-025", "", "OBS-12, OBS-13, OBS-53"],
    ["CA-04", "RQ-22 · Con flags por tenant, la validación los usa", "CP-026", "", "Ninguna"],
], [1.5, 8.6, 1.8, 1.7, 4.2], {(i, 3): ("Aprobado", "ok") for i in range(1, 5)}))

A.append(Paragraph("4. Comportamiento esperado vs. obtenido", SEC))
A.append(Paragraph("Cada celda es el comportamiento <b>esperado</b> según los criterios; un 403, 404 o 503 es un resultado correcto: el módulo no se abre donde no debe.", NOT))
A.append(tabla([
    ["Acceso", "MINSUR (con módulo)", "CV y SM (sin módulo)", "Comprobación caída", "Por qué es lo esperado", "Casos", "Resultado"],
    ["API, 28 rutas", "", "", "", "CA-01: el API valida el módulo", "CP-023", ""],
    ["API sin espacio", "", "", "", "CA-02: nunca cae a 'CV'", "CP-024", ""],
    ["Página de gases", "", "", "", "CA-03 y OBS-12", "CP-025", ""],
    ["Rol con el módulo oculto", "", "", "", "CA-04: flags y rol", "CP-026", ""],
], [3.0, 2.3, 2.3, 2.3, 3.6, 1.4, 2.9],
    {**{(1, 1): ("Permitido", "ok"), (3, 1): ("Permitido 200", "ok")},
     **{(i, j): (v, "az") for (i, j, v) in [(1, 2, "Denegado 403"), (2, 1, "Denegado 403"), (2, 2, "Denegado 403"), (3, 2, "Denegado 404"), (3, 3, "Denegado 503"), (4, 1, "Denegado 403"), (4, 2, "Denegado 403")]},
     **{(i, 3): ("No aplica", "gr") for i in (1, 2, 4)},
     **{(i, 6): ("Aprobado", "ok") for i in range(1, 5)}}))

A.append(Paragraph("5. Herramientas y tipo de prueba", SEC))
A.append(tabla([
    ["Herramienta", "¿Se usó?", "Tipo de prueba", "Por qué se usó o no", "Resultado"],
    ["Jest con PostgreSQL y frontend", "Sí", "API, control de acceso y negativas", f"Suite existente; descubre las rutas por reflexión, así que cubre las {RUTAS} actuales. {DESGLOSE}.", ""],
    ["Jest como el CI", "Sí", "Regresión sin frontend/node_modules", f"El CI no instala el frontend: el bloque proxy.ts se omite ({F_SKIP}). Las demás pasan (OBS-13).", ""],
    ["Mutaciones (sed + git checkout)", "Sí", "Comprobar que la suite detecta fallos", f"M1 decorador {M['M1-decorador']}, M2 'CV' {M['M2-cv-fijo']}, M3 proxy {M['M3-proxy-abre']}, M4 sin 503 {M['M4-falla-abierto']} fallidas. EV-HT03-07.", ""],
    ["next dev + curl", "Sí", "Página por HTTP real", "El proxy real contra un backend simulado; 10 peticiones (EV-HT03-08).", ""],
    ["Playwright", "No", "Pantalla", "El 404 y el 503 salen del proxy antes de dibujar la página: curl ya lo demuestra.", ""],
    ["k6, ZAP y axe", "No", "Carga, seguridad y accesibilidad", "Ni los criterios ni SIG-830 los piden.", ""],
], [3.3, 1.1, 3.4, 7.0, 3.0], {(1, 4): (f"{C_OK} aprobadas · 0 fallidas", "ok"), (2, 4): (f"{F_OK} aprobadas · {F_SKIP} omitidas", "am"),
                               (3, 4): ("4 de 4 detectadas", "ok"), (4, 4): ("10 de 10 esperadas", "ok"), (5, 4): ("No aplica", "gr"), (6, 4): ("No aplica", "gr")}))
A.append(Paragraph(f"Regresión: con base y frontend, {C_OK} de {C_TOT}; con la configuración del CI, {F_OK} aprobadas, {F_SKIP} omitidas y 0 fallidas. Las {F_SKIP} omitidas son todas de qa-ht03-acceso-espacio.spec.ts › proxy.ts (OBS-13), ninguna falla.", NOT))

A.append(KeepTogether([
    Paragraph("6. Evidencias: captura del HTML que generó cada herramienta", SEC),
    Paragraph(f"<b>Jest completo · {C_OK} aprobadas · 0 fallidas · extracto: resumen y una fila por grupo (6 de {C_TOT})</b>", TXT), Spacer(1, 2),
    imagen("EV-HT03_captura-jest-completo.png", 9.6),
    Paragraph("EV-HT03-02. HTML completo: backend/qa/sigma/03_Evidencias/HT-03/EV-HT03_jest-completo_2026-11-12.html (EV-HT03-01)", NOT), Spacer(1, 3)]))
A.append(KeepTogether([
    Paragraph(f"<b>Jest como el CI · {F_OK} aprobadas · 0 fallidas · {F_SKIP} omitidas · extracto: resumen y 4 de las {F_SKIP} filas omitidas</b>", TXT), Spacer(1, 2),
    imagen("EV-HT03_captura-jest-sin-frontend.png", 9.6),
    Paragraph("EV-HT03-05. HTML completo: backend/qa/sigma/03_Evidencias/HT-03/EV-HT03_jest-sin-frontend_2026-11-12.html (EV-HT03-04)", NOT), Spacer(1, 3)]))
A.append(Paragraph("Sin HTML: mutaciones (EV-HT03-07, EV-HT03_mutaciones_2026-11-12.md y un .json por mutación) y página por HTTP real (EV-HT03-08, EV-HT03_pagina-http_2026-11-12.md), en 03_Evidencias/HT-03. Ronda 1: SIG-205_HT-03-T04_Evidencia_2026-10-22.pdf y SIG-830_HT-03_Evidencia_2026-10-23.pdf.", NOT))

A.append(Paragraph("7. Observaciones (no cambian el estado)", SEC))
o = [["ID", "Observación", "Decide"],
     ["OBS-12", "Cerrada. El proxy ya no falla abierto: si no puede comprobar el módulo responde 503 no-store (c07b6b42). Comprobado por HTTP real y con la mutación M4.", ""],
     ["OBS-13", f"El bloque proxy.ts de qa-ht03 no corre en GitHub Actions (sin frontend/node_modules): {F_SKIP} pruebas omitidas, incluidas las 3 del 503. Instalar el frontend en analisis-datos.yml o mover esas pruebas.", ""],
     ["OBS-53", "Nueva. El 503 es texto plano («No se pudo comprobar el acceso al módulo…»), sin el diseño de SIGMA ni botón de reintentar. No afecta a la seguridad.", ""]]
A.append(tabla(o, [1.6, 14.7, 1.5], {(1, 2): ("Dev", "az"), (2, 2): ("QA", "az"), (3, 2): ("PO", "am")}))

A.append(Paragraph("8. Conclusión y pendientes", SEC))
A.append(Paragraph("<b>Apto con observaciones:</b> 4 de 4 casos aprobados, sin fallidos, bloqueados ni pendientes; 0 defectos del producto.", TXT))
barra = Table([[""]], colWidths=[17.8 * cm], rowHeights=[0.22 * cm])
barra.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0]))]))
A.extend([Spacer(1, 3), barra, Spacer(1, 4)])
A.append(tabla([
    ["Tema", "Estado", "Qué significa"],
    ["API por espacio", "", f"Las {RUTAS} rutas del controlador, también las nuevas de HU-12, HU-22 y HU-23, rechazan CV y SM con 403."],
    ["Sin espacio fijo", "", "El servicio toma el espacio de la petición; sin espacio, el guard responde 403."],
    ["Página", "", "404 donde el módulo está apagado; 503 si no se puede comprobar (OBS-12 cerrada)."],
    ["Flags por tenant", "", "programa_modulos y la visibilidad por rol siguen decidiendo el acceso."],
    ["Regresión", "", f"Completa {C_OK} de {C_TOT}. Como el CI {F_OK} aprobadas y {F_SKIP} omitidas del proxy, 0 fallidas (OBS-13)."],
], [3.6, 1.8, 12.4], {(1, 1): ("Aprobado", "ok"), (2, 1): ("Aprobado", "ok"), (3, 1): ("Aprobado", "ok"), (4, 1): ("Aprobado", "ok"), (5, 1): ("Parcial", "am")}))
A.append(tabla([
    ["No se probó", "Estado", "Por qué", "Qué falta"],
    ["Bloque proxy.ts en el CI", "", f"GitHub Actions no instala el frontend ({F_SKIP} omitidas).", "Instalarlo en analisis-datos.yml (OBS-13)."],
    ["Clic en el navegador", "", "El proxy decide antes de dibujar; se probó por HTTP real.", "Recorrido en pantalla, si el PO lo pide."],
    ["Staging y producción", "", "Los criterios no los nombran.", "Humo al desplegar."],
], [4.0, 1.8, 6.4, 5.6], {(1, 1): ("Parcial", "am"), (2, 1): ("Parcial", "am"), (3, 1): ("No aplica", "gr")}, despues=2))
A.append(Paragraph("Parcial: cubierto solo en parte. Bloqueado: no se pudo ejecutar; no hay casos así. No aplica: fuera del alcance de esta HU.", NOT))
A.append(Paragraph("Pendientes", SEC))
A.append(tabla([
    ["#", "Pendiente", "Responsable", "¿Bloquea?"],
    ["1", "Decidir si el 503 en texto plano se acepta o se sirve con el diseño de la plataforma (OBS-53).", "PO", "No"],
    ["2", "Instalar el frontend en analisis-datos.yml para que el bloque proxy.ts de qa-ht03 corra en el CI (OBS-13).", "Dev / QA", "No"],
    ["3", "Cambiar los estados de las subtareas en Jira según la sección 1.", "QA", "No"],
], [0.8, 13.2, 2.1, 1.7], negrita=()))

doc = BaseDocTemplate(str(SALIDA), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.5 * cm, bottomMargin=1.55 * cm,
                      title="Informe QA HT-03", author="Aseguramiento de Calidad (QA)")
doc.addPageTemplates([PageTemplate(id="p", frames=[Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, 0, 0, 0, 0)], onPage=marco)])
doc.build(A, canvasmaker=Numerado)

# Normaliza el PDF para el visor de Jira: recomprime en Flate, limpia y subconjunta fuentes.
import pymupdf
tmp = SALIDA.with_suffix(".tmp.pdf")
SALIDA.replace(tmp)
d = pymupdf.open(tmp)
d.save(SALIDA, garbage=4, clean=True, deflate=True)
d.close()
tmp.unlink()
print(SALIDA)

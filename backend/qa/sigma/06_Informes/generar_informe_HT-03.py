"""Informe de QA de las rondas 2 y 3 de HT-03 (SIG-34, QA SIG-830) según 06_Informes/Plantilla_Informe_QA.pdf.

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
VERSION = "v2.1"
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
R3 = leer("EV-HT03_jest-ronda3_2026-11-12.json")
CANDADO = leer("EV-HT03_jest-candado-sin-frontend_2026-11-12.json")
MUT = {m: leer(f"EV-HT03_mutacion-{m}_2026-11-12.json") for m in ("M1-decorador", "M2-cv-fijo", "M3-proxy-abre", "M4-falla-abierto")}
C_OK, C_TOT = COMP["numPassedTests"], COMP["numTotalTests"]
R_OK, R_TOT = R3["numPassedTests"], R3["numTotalTests"]
assert C_OK == C_TOT and COMP["numFailedTests"] == 0, "la corrida de la ronda 2 no está en verde"
assert R_OK == R_TOT and R3["numPendingTests"] == 0, "la corrida de la ronda 3 no está en verde"
assert CANDADO["numFailedTestSuites"] == 1, "el candado de OBS-13 no hizo fallar qa-ht03"
K_OK = CANDADO["numPassedTests"]
POR_SUITE = {Path(s["name"]).name: sum(a["status"] == "passed" for a in s["assertionResults"]) for s in R3["testResults"]}
M = {k: v["numFailedTests"] for k, v in MUT.items()}
assert all(M.values()), f"alguna mutación no se detectó: {M}"
RUTAS = sum(1 for s in R3["testResults"] for a in s["assertionResults"] if a["ancestorTitles"][-1] == "espacio CV, sin el módulo")
SUITE_NOMBRE = {"qa-ht03-acceso-espacio.spec.ts": "qa-ht03", "modulo-activo.guard.spec.ts": "guard", "ht03-pagina-acceso.spec.ts": "página"}
DESGLOSE = " + ".join(f"{POR_SUITE[k]} {v}" for k, v in SUITE_NOMBRE.items())

A = []
A.append(Paragraph("HT-03 · Restringir el acceso al módulo de gases por espacio", TIT))
A.append(Paragraph("Proyecto Plataforma San Martin, SIGMA (tablero SIG, SIG-34; código anterior HT-SA79) · Local: PostgreSQL sigma_db, frontend instalado, identidad simulada por JWT · Fecha 12/11/2026", E("m", fontSize=8.4, leading=10.6, textColor=GRIS)))
A.append(Paragraph("Ronda 2: jorge en 50becfd4 (código de HT-03 igual a develop 1b4cf661; incluye c07b6b42). Ronda 3: correcciones de QA en qa/correcciones, 381c265f (OBS-13) y d0bcd3ba (OBS-53), pendientes de PR. Ronda 1: 22 y 23/10/2026 · Revisa: Product Owner", E("m2", fontSize=8.4, leading=10.6, textColor=GRIS, spaceAfter=5)))
bloque = Table([[Paragraph('<font color="white"><b>APTO</b></font>', E("v", fontSize=15, leading=18, alignment=TA_CENTER)),
                 Paragraph(f"Los 4 criterios cumplen: las {RUTAS} rutas actuales responden 403 en CV y SM, no queda el espacio 'CV' fijo, "
                           "la página de gases da 404 donde el módulo está apagado y 503 si no se puede comprobar, ahora con el diseño de SIGMA. "
                           "<b>0 defectos del producto.</b> Las tres observaciones (OBS-12, OBS-13 y OBS-53) quedaron cerradas; "
                           "solo falta ver la primera corrida del workflow en GitHub tras el push.", E("r", fontSize=8.8, leading=11.2))]],
               colWidths=[4.6 * cm, 13.2 * cm])
bloque.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0])), ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(TIPO["ok"][1])),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
bloque.spaceAfter = 6
A.append(bloque)
ind = Table([[indicador("4 / 4", "casos funcionales<br/>aprobados", "ok"), indicador("0", "defectos<br/>(0 abiertos, 0 cerrados)", "ok"),
              indicador(f"{R_OK}", f"pruebas Jest aprobadas<br/>({DESGLOSE})", "ok"), indicador("4 / 4", "requisitos aprobados<br/>(RTM)", "ok"),
              indicador("0", "observaciones abiertas<br/>(3 cerradas)", "ok")]], colWidths=[3.56 * cm] * 5)
ind.setStyle(TableStyle([("BOX", (i, 0), (i, 0), 0.5, LINEA) for i in range(5)] + [("BACKGROUND", (0, 0), (-1, -1), ALT), ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
ind.spaceAfter = 3
A.append(ind)

A.append(Paragraph("1. Subtareas y estado propuesto", SEC))
A.append(tabla([
    ["Subtarea", "Tarea", "Estado", "Fundamento"],
    ["SIG-202", "HT-03-T01 · Validar en la API si el espacio tiene el módulo y rechazar el acceso", "", f"Las {RUTAS} rutas dan 403 en CV y SM sin llegar al servicio; sin el decorador fallan {M['M1-decorador']} pruebas."],
    ["SIG-203", "HT-03-T02 · Eliminar la selección fija del espacio CV del servicio", "", f"Sin 'CV' ni codigoProgramaEfectivo; volver a caer a 'CV' hace fallar {M['M2-cv-fijo']}."],
    ["SIG-204", "HT-03-T03 · Validar en la página e integrar los flags por tenant", "", "404 y 503 con el diseño de SIGMA (OBS-53 corregida en d0bcd3ba); el flag y el rol deciden."],
    ["SIG-205", "HT-03-T04 · Probar accesos a espacios habilitados y no habilitados", "", f"{R_OK} de {R_TOT}; el bloque del proxy ya es obligatorio en el workflow (OBS-13 corregida en 381c265f)."],
    ["SIG-830", "Validar criterios de aceptación, flujos y errores. Registrar evidencias y defectos", "", "QA terminó: pruebas ejecutadas, evidencias y defectos registrados, e informe adjunto en esta subtarea."],
], [1.5, 6.4, 1.6, 8.3], {(i, 2): ("Listo", "ok") for i in range(1, 6)}))

fallos = Table([[Paragraph(
    '<font color="#9A5B00"><b>2. Fallos previos y cómo se resolvieron · 0 defectos del producto</b></font><br/>'
    "<b>OBS-12 (ronda 1).</b> <i>Síntoma:</i> si /navegacion no respondía, la página se servía (200). <i>Causa:</i> el proxy fallaba abierto. "
    "<i>Solución:</i> c07b6b42 (serujos) responde 503 no-store; la mutación M4 lo detecta.<br/>"
    "<b>OBS-13 (ronda 2).</b> <i>Síntoma:</i> las 8 pruebas del proxy se omitían en GitHub Actions. <i>Causa:</i> analisis-datos.yml no instalaba el frontend ni se disparaba con proxy.ts. "
    f"<i>Solución:</i> 381c265f instala el frontend y define QA_EXIGIR_FRONTEND; sin frontend, qa-ht03 ahora falla en vez de omitirse.<br/>"
    "<b>OBS-53 (ronda 2).</b> <i>Síntoma:</i> el 503 era una línea de texto plano y el 404 la página por defecto de Next. "
    "<i>Solución:</i> d0bcd3ba: página de SIGMA con Reintentar y Volver al inicio, texto escapado (M5 detectada), y app/not-found.tsx.<br/>"
    "Eran observaciones, no defectos: el API siempre respondió 403.",
    E("f", fontSize=8.4, leading=10.8))]], colWidths=[17.8 * cm])
fallos.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(TIPO["am"][1])), ("LINEBEFORE", (0, 0), (0, -1), 3, colors.HexColor(TIPO["am"][0])), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
A.append(Spacer(1, 3))
A.append(fallos)

A.append(Paragraph("3. Cobertura por criterio de aceptación", SEC))
A.append(tabla([
    ["Criterio", "Requisito verificado", "Casos", "Resultado", "Obs."],
    ["CA-01", "RQ-19 · El controlador valida el módulo del espacio y responde 403 si no está", "CP-023", "", "Ninguna"],
    ["CA-02", "RQ-20 · Se elimina el código de espacio fijo 'CV' en el servicio", "CP-024", "", "Ninguna"],
    ["CA-03", "RQ-21 · La página del frontend también valida el acceso, no solo el menú", "CP-025", "", "OBS-12, OBS-13, OBS-53 (cerradas)"],
    ["CA-04", "RQ-22 · Con flags por tenant, la validación los usa", "CP-026", "", "Ninguna"],
], [1.5, 8.6, 1.8, 1.7, 4.2], {(i, 3): ("Aprobado", "ok") for i in range(1, 5)}))

A.append(Paragraph("4. Comportamiento esperado vs. obtenido", SEC))
A.append(Paragraph("Cada celda es el comportamiento <b>esperado</b> según los criterios; un 403, 404 o 503 es un resultado correcto: el módulo no se abre donde no debe.", NOT))
A.append(tabla([
    ["Acceso", "MINSUR (con módulo)", "CV y SM (sin módulo)", "Comprobación caída", "Por qué es lo esperado", "Casos", "Resultado"],
    ["API, 28 rutas", "", "", "", "CA-01: el API valida el módulo", "CP-023", ""],
    ["API sin espacio", "", "", "", "CA-02: nunca cae a 'CV'", "CP-024", ""],
    ["Página de gases", "", "", "", "CA-03; 404 y 503 con diseño", "CP-025", ""],
    ["Rol con el módulo oculto", "", "", "", "CA-04: flags y rol", "CP-026", ""],
], [3.0, 2.3, 2.3, 2.3, 3.6, 1.4, 2.9],
    {**{(1, 1): ("Permitido", "ok"), (3, 1): ("Permitido 200", "ok")},
     **{(i, j): (v, "az") for (i, j, v) in [(1, 2, "Denegado 403"), (2, 1, "Denegado 403"), (2, 2, "Denegado 403"), (3, 2, "Denegado 404"), (3, 3, "Denegado 503"), (4, 1, "Denegado 403"), (4, 2, "Denegado 403")]},
     **{(i, 3): ("No aplica", "gr") for i in (1, 2, 4)},
     **{(i, 6): ("Aprobado", "ok") for i in range(1, 5)}}))

A.append(Paragraph("5. Herramientas y tipo de prueba", SEC))
A.append(tabla([
    ["Herramienta", "¿Se usó?", "Tipo de prueba", "Por qué se usó o no", "Resultado"],
    ["Jest con PostgreSQL y frontend", "Sí", "API, control de acceso y negativas", f"Con QA_EXIGIR_FRONTEND, como el workflow. Cubre las {RUTAS} rutas y 3 pruebas nuevas del 503. {DESGLOSE}.", ""],
    ["Jest, candado del CI", "Sí", "Regresión sin frontend/node_modules", f"Con la variable y sin frontend, qa-ht03 no arranca (OBS-13); las otras 2 suites {K_OK}/{K_OK}.", ""],
    ["Mutaciones (sed + git checkout)", "Sí", "Comprobar que la suite detecta fallos", f"M1 {M['M1-decorador']}, M2 {M['M2-cv-fijo']}, M3 {M['M3-proxy-abre']}, M4 {M['M4-falla-abierto']}, M5 sin escape 1 fallidas.", ""],
    ["next dev + curl + navegador", "Sí", "Página por HTTP real y visual", "Proxy real contra un backend simulado; capturas del 503 y del 404 (EV-HT03-14 y 15).", ""],
    ["Playwright", "No", "Pantalla", "El 404 y el 503 salen del proxy antes de dibujar: curl y el navegador ya lo muestran.", ""],
    ["k6, ZAP y axe", "No", "Carga, seguridad y accesibilidad", "Ni los criterios ni SIG-830 los piden.", ""],
], [3.3, 1.1, 3.4, 7.0, 3.0], {(1, 4): (f"{R_OK} aprobadas · 0 fallidas", "ok"), (2, 4): ("Falla como debe", "ok"),
                               (3, 4): ("5 de 5 detectadas", "ok"), (4, 4): ("Todo lo esperado", "ok"), (5, 4): ("No aplica", "gr"), (6, 4): ("No aplica", "gr")}))
A.append(Paragraph(f"Regresión: con QA_EXIGIR_FRONTEND y frontend, {R_OK} de {R_TOT} y 0 omitidas. Sin la variable (tu máquina sin frontend y ci.yml) se omite el bloque del proxy como antes; el workflow analisis-datos.yml ya no lo permite. La ronda 2 dio {C_OK} de {C_TOT}.", NOT))

A.append(KeepTogether([
    Paragraph("6. Evidencias: captura del HTML que generó cada herramienta", SEC),
    Paragraph(f"<b>Jest ronda 3 · {R_OK} aprobadas · 0 fallidas · 0 omitidas · extracto: resumen y 5 de {R_TOT} filas (incluye las 3 nuevas)</b>", TXT), Spacer(1, 2),
    imagen("EV-HT03_captura-jest-ronda3.png", 9.0),
    Paragraph("EV-HT03-10. HTML completo: backend/qa/sigma/03_Evidencias/HT-03/EV-HT03_jest-ronda3_2026-11-12.html (EV-HT03-09)", NOT), Spacer(1, 3)]))
A.append(KeepTogether([
    Paragraph("<b>Navegador · el 503 con el diseño de SIGMA (next dev contra el backend simulado)</b>", TXT), Spacer(1, 2),
    imagen("EV-HT03_navegador-503_2026-11-12.jpg", 9.0),
    Paragraph("EV-HT03-14. El 404 de CV con el mismo diseño: EV-HT03_navegador-404_2026-11-12.jpg (EV-HT03-15).", NOT), Spacer(1, 3)]))
A.append(Paragraph("Sin HTML: mutaciones (EV-HT03-07), página por HTTP real (EV-HT03-08), candado (EV-HT03-12) y registro de la ronda 3 (EV-HT03-13), en 03_Evidencias/HT-03. Ronda 2 completa: EV-HT03-01. Ronda 1: SIG-205_HT-03-T04_Evidencia_2026-10-22.pdf y SIG-830_HT-03_Evidencia_2026-10-23.pdf.", NOT))

A.append(Paragraph("7. Observaciones (no cambian el estado)", SEC))
o = [["ID", "Observación", "Decide"],
     ["OBS-12", "Cerrada. El proxy ya no falla abierto: si no puede comprobar el módulo responde 503 no-store (c07b6b42).", ""],
     ["OBS-13", "Cerrada. analisis-datos.yml instala el frontend, se dispara con proxy.ts y exige el bloque del proxy con QA_EXIGIR_FRONTEND (381c265f). Falta ver su primera corrida en GitHub.", ""],
     ["OBS-53", "Cerrada. El 503 y el 404 tienen el diseño de SIGMA, con Reintentar y Volver al inicio; el texto se escapa (d0bcd3ba).", ""]]
A.append(tabla(o, [1.6, 14.7, 1.5], {(1, 2): ("Dev", "az"), (2, 2): ("QA", "az"), (3, 2): ("QA", "az")}))

A.append(Paragraph("8. Conclusión y pendientes", SEC))
A.append(Paragraph("<b>Apto:</b> 4 de 4 casos aprobados, sin fallidos, bloqueados ni pendientes; 0 defectos del producto y 0 observaciones abiertas.", TXT))
barra = Table([[""]], colWidths=[17.8 * cm], rowHeights=[0.22 * cm])
barra.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0]))]))
A.extend([Spacer(1, 3), barra, Spacer(1, 4)])
A.append(tabla([
    ["Tema", "Estado", "Qué significa"],
    ["API por espacio", "", f"Las {RUTAS} rutas del controlador, también las nuevas de HU-12, HU-22 y HU-23, rechazan CV y SM con 403."],
    ["Sin espacio fijo", "", "El servicio toma el espacio de la petición; sin espacio, el guard responde 403."],
    ["Página", "", "404 donde el módulo está apagado y 503 si no se puede comprobar, los dos con el diseño de SIGMA."],
    ["Flags por tenant", "", "programa_modulos y la visibilidad por rol siguen decidiendo el acceso."],
    ["Regresión", "", f"{R_OK} de {R_TOT} con la configuración del workflow; el bloque del proxy ya no puede omitirse ahí."],
], [3.6, 1.8, 12.4], {(i, 1): ("Aprobado", "ok") for i in range(1, 6)}))
A.append(tabla([
    ["No se probó", "Estado", "Por qué", "Qué falta"],
    ["Corrida en GitHub Actions", "", "Las correcciones no están subidas.", "Ver el job «Análisis de datos» tras el push: 0 omitidas en qa-ht03."],
    ["Staging y producción", "", "Los criterios no los nombran.", "Humo al desplegar."],
], [4.0, 1.8, 6.4, 5.6], {(1, 1): ("Pendiente", "gr"), (2, 1): ("No aplica", "gr")}, despues=2))
A.append(Paragraph("Pendiente: se hará después de subir los cambios. Bloqueado: no se pudo ejecutar; no hay casos así. No aplica: fuera del alcance de esta HU.", NOT))
A.append(Paragraph("Pendientes", SEC))
A.append(tabla([
    ["#", "Pendiente", "Responsable", "¿Bloquea?"],
    ["1", "Subir qa/correcciones y abrir el PR a develop con serujos (proxy.ts) y matias1605 (workflows) como revisores.", "QA", "No"],
    ["2", "Comprobar la primera corrida de «Análisis de datos» en GitHub Actions: paso «Dependencias del frontend» y 0 omitidas en qa-ht03.", "QA", "No"],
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

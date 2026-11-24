"""Informe de QA de HU-23 según 06_Informes/Plantilla_Informe_QA.pdf. Uso: py generar_informe_HU-23.py"""
from pathlib import Path

from PIL import Image as PILImage
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas as lienzo
from reportlab.platypus import BaseDocTemplate, Frame, Image, KeepTogether, PageTemplate, Paragraph, Spacer, Table, TableStyle

AQUI = Path(__file__).resolve().parent
EV = AQUI.parent / "03_Evidencias" / "HU-23"
SALIDA = AQUI / "Informe_QA_HU-23_2026-11-24.pdf"
FECHA = "24/11/2026"
VERSION = "v1.0"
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
    c.drawRightString(an - 1.6 * cm, al - 0.68 * cm, "HU-23  ·  Evidencia de SIG-815")
    c.setStrokeColor(LINEA)
    c.line(1.6 * cm, 1.3 * cm, an - 1.6 * cm, 1.3 * cm)
    c.setFillColor(GRIS)
    c.setFont("Segoe", 7.8)
    c.drawString(1.6 * cm, 0.95 * cm, f"Informe QA HU-23  ·  {VERSION}  ·  {FECHA}  ·  JS, Aseguramiento de Calidad (QA)")

def indicador(num, texto, tipo):
    return [Paragraph(f'<font color="{TIPO[tipo][0]}"><b>{num}</b></font>', E("n", fontSize=20, leading=23, alignment=TA_CENTER)),
            Paragraph(texto, E("nt", fontSize=7.8, leading=9.4, alignment=TA_CENTER, textColor=GRIS))]

def captura(nombre, ancho_cm):
    ruta = EV / nombre
    w, h = PILImage.open(ruta).size
    return Image(str(ruta), width=ancho_cm * cm, height=ancho_cm * cm * h / w)

A = []
A.append(Paragraph("SIG-744 · HU-23 · Ver vista de flota con solo excepciones", TIT))
A.append(Paragraph("Proyecto Plataforma San Martin, SIGMA (tablero SIG) · Local, PostgreSQL sigma_db e identidad real por login · Ronda 1 06/11/2026 · Ronda 2 (reprueba de CP-040) 24/11/2026", E("m", fontSize=8.4, leading=10.6, textColor=GRIS)))
A.append(Paragraph("Ramas revisadas: qa_jorge en c0f4ea50 (ronda 1) y b3dffa50 (ronda 2); HU-23 entró por d92b70e4 y la corrección de SIG-804 por 98f036fe, las dos en develop · Revisa: Product Owner", E("m2", fontSize=8.4, leading=10.6, textColor=GRIS, spaceAfter=5)))
bloque = Table([[Paragraph('<font color="white"><b>APTO CON<br/>OBSERVACIONES</b></font>', E("v", fontSize=11, leading=14, alignment=TA_CENTER)),
                 Paragraph("Los tres criterios de aceptación se cumplen, sin defectos del producto. <b>Cuatro observaciones necesitan decisión del PO.</b> Los dos ajustes de calibración para desarrollo (OBS-16 y OBS-17) se corrigieron y la reprueba de CP-040 del 24/11 pasa. La regresión con base local tenía 18 fallos ajenos a esta HU (OBS-19).", E("r", fontSize=8.8, leading=11.2))]],
                colWidths=[4.6 * cm, 13.2 * cm])
bloque.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0])), ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(TIPO["ok"][1])),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
bloque.spaceAfter = 6
A.append(bloque)
ind = Table([[indicador("13 / 13", "casos funcionales<br/>aprobados", "ok"), indicador("0", "defectos abiertos<br/>0 cerrados", "ok"),
              indicador("61", "pruebas automatizadas<br/>aprobadas (47 Jest + 14 Playwright)", "ok"), indicador("4 / 4", "requisitos cubiertos<br/>(RTM)", "ok"),
              indicador("6", "observaciones<br/>(2 cerradas, 4 para el PO)", "am")]], colWidths=[3.56 * cm] * 5)
ind.setStyle(TableStyle([("BOX", (i, 0), (i, 0), 0.5, LINEA) for i in range(5)] + [("BACKGROUND", (0, 0), (-1, -1), ALT), ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
ind.spaceAfter = 3
A.append(ind)

A.append(Paragraph("1. Subtareas y estado propuesto", SEC))
A.append(tabla([
    ["Subtarea", "Tarea", "Estado", "Fundamento"],
    ["SIG-803", "Definir qué condiciones se consideran excepciones", "", "La regla funciona (CP-038). Figura Listo en Jira; la lista la sigue confirmando el PO (OBS-18), sin cambio de código previsto."],
    ["SIG-804", "Implementar la consulta y el filtro de detectores con excepciones", "", "CP-034 a CP-040 pasan. OBS-16 y OBS-17 corregidas en 98f036fe; la reprueba de CP-040 del 24/11 pasa (sección 7)."],
    ["SIG-805", "Mostrar la flota filtrada y el motivo de cada excepción", "", "Fila, motivos, vacíos y errores verificados en pantalla (CP-044, CP-045)."],
    ["SIG-806", "Probar flotas con excepciones, sin excepciones y con varias condiciones", "", "Las tres situaciones pasan sobre el esquema real (CP-038, CP-039)."],
    ["SIG-815", "Validar criterios de aceptación, flujos y errores. Registrar evidencias y defectos", "", "QA terminó: pruebas ejecutadas, evidencias y defectos registrados, e informe adjunto en esta subtarea."],
], [1.5, 6.4, 1.6, 8.3], {(1, 2): ("Listo", "ok"), (2, 2): ("Listo", "ok"), (3, 2): ("Listo", "ok"), (4, 2): ("Listo", "ok"), (5, 2): ("Listo", "ok")}))

fallos = Table([[Paragraph(
    '<font color="#9A5B00"><b>2. Fallos previos y cómo se resolvieron · 0 defectos del producto</b></font><br/>'
    "<b>Entorno (Playwright).</b> <i>Síntoma:</i> la suite no arrancaba. <i>Causa:</i> la versión 1.49.1 se cuelga en Node 24.15. <i>Solución:</i> usar 1.56.1.<br/>"
    "<b>Entorno (backend).</b> <i>Síntoma:</i> 500 y login sin entrar. <i>Causa:</i> nest --watch se reiniciaba al escribir salidas bajo backend/. <i>Solución:</i> escribirlas fuera y copiarlas al final.<br/>"
    "<b>Pruebas (QA).</b> <i>Síntoma:</i> fallos en las primeras corridas de Jest y Playwright. <i>Causa:</i> datos sin la cadencia real de 5 min, cálculo esperado sin la lectura de vuelta, espacio de prueba sin módulo visible y un selector amplio. <i>Solución:</i> corregir datos, cálculos y selector.",
    E("f", fontSize=8.4, leading=10.8))]], colWidths=[17.8 * cm])
fallos.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(TIPO["am"][1])), ("LINEBEFORE", (0, 0), (0, -1), 3, colors.HexColor(TIPO["am"][0])), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
A.append(Spacer(1, 3))
A.append(fallos)

A.append(Paragraph("3. Cobertura por criterio de aceptación", SEC))
A.append(tabla([
    ["Criterio", "Requisito verificado", "Casos", "Resultado", "Obs."],
    ["CA-01", "RQ-26 · Una fila por equipo con alarmas, horas, jornadas y calibración", "CP-034 a CP-037, CP-040, CP-046", "", "OBS-15, OBS-20"],
    ["CA-02", "RQ-27 · Con «Solo excepciones», un equipo sin excepciones no aparece", "CP-038, CP-039, CP-045", "", "OBS-18"],
    ["CA-03", "RQ-28 · El clic abre la serie con los filtros aplicados", "CP-044", "", "—"],
    ["Transversal", "RQ-29 · Sesión, permiso, módulo, espacio y entradas inválidas", "CP-041 a CP-043", "", "—"],
], [2.2, 7.1, 3.6, 1.7, 3.2], {(i, 3): ("Aprobado", "ok") for i in range(1, 5)}))

A.append(Paragraph("4. Comportamiento esperado vs. obtenido", SEC))
A.append(Paragraph("Cada celda es el <b>comportamiento esperado</b> según CA-02 y hu23-flota.md. Un «Oculto» es un resultado correcto, no un error.", NOT))
A.append(Spacer(1, 2))
m = {}
filas = [["Condición del detector", "Con filtro", "Sin filtro", "Por qué es lo esperado", "Casos", "Resultado"]]
for i, (c, ve, por, cp) in enumerate([
    ("Alarmas o tiempo fuera de límite", True, "CA-02: requiere atención", "CP-038"),
    ("Jornada sin registrar", True, "CA-02 y hu23-flota.md", "CP-038"),
    ("Calibración vencida", True, "Vence antes del último día", "CP-038, CP-040"),
    ("Sin certificado", True, "hu23-flota.md (OBS-18)", "CP-038"),
    ("Por vencer, sin otra condición", False, "No es excepción por sí sola", "CP-038"),
    ("Sin ninguna condición", False, "CA-02: no aparece", "CP-039, CP-045"),
], 1):
    filas.append([c, "", "", por, cp, ""])
    m[(i, 1)] = ("Aparece", "ok") if ve else ("Oculto", "az")
    m[(i, 2)] = ("Aparece", "ok")
    m[(i, 5)] = ("Aprobado", "ok")
A.append(tabla(filas, [5.2, 1.6, 1.6, 4.9, 2.8, 1.7], m, negrita=()))

A.append(Paragraph("5. Herramientas y tipo de prueba", SEC))
A.append(tabla([
    ["Herramienta", "¿Se usó?", "Tipo de prueba", "Por qué se usó o no", "Resultado"],
    ["Jest con PostgreSQL", "Sí", "API, reglas, negativas y volumen", "Es la herramienta del repo; corre sobre las tablas reales. 43 el 06/11; 47 en la reprueba del 24/11.", ""],
    ["Playwright 1.56.1", "Sí", "Pantalla, E2E y seguridad HTTP", "Comprueba el clic hasta la serie y los accesos con login real.", ""],
    ["Jest, regresión", "Sí", "Módulo monitoreo y guardias", "Con DATABASE_URL local: 823 aprobadas, 18 fallidas y 1 todo. Sin ella: 422 aprobadas, 419 omitidas, 0 fallidas y 1 todo.", ""],
    ["pytest y Locust", "No", "API y carga", "El proyecto es TypeScript.", ""],
    ["k6, ZAP y axe", "No", "Carga, seguridad y accesibilidad", "Ni los criterios ni SIG-815 las piden. El volumen se midió en Jest.", ""],
], [3, 1.1, 4, 6.8, 2.9], {(1, 4): ("47 aprobadas · 0 fallidas", "ok"), (2, 4): ("14 aprobadas · 0 fallidas", "ok"), (3, 4): ("823 aprobadas · 18 fallidas", "am"), (4, 4): ("No aplica", "gr"), (5, 4): ("No aplica", "gr")}))
A.append(Paragraph("Regresión con base local, fallos por módulo: qa-hu19-jornada 13, qa-cp-jornada 4 y qa-cp-importacion 1 (OBS-19). qa-cp-jornada y qa-cp-importacion pasan en d92b70e4, el commit de HU-23; qa-hu19-jornada no existe allí. Los fallos vienen de 27b1d2de, 0dcaefe7 y bb498d0c. Sin DATABASE_URL no fallan porque esas pruebas se omiten. El PO decide si se corrigen ahora o después.", E("n2", fontSize=9, leading=11.4)))

A.append(Paragraph("6. Evidencias: captura del HTML que generó cada herramienta", SEC))
A.append(KeepTogether([
    Paragraph("<b>Jest · 43 aprobadas · 0 fallidas · extracto: primeras 3 de 43 filas</b>", TXT), Spacer(1, 2),
    captura("EV-CP-034_captura-informe-jest.png", 17.8),
    Paragraph("EV-CP-034. HTML completo: backend/qa/sigma/03_Evidencias/HU-23/reporte-qa.html. Su encabezado fijo dice «Cerro Verde»: es texto del script, no el espacio probado.", NOT), Spacer(1, 5)]))
A.append(KeepTogether([
    Paragraph("<b>Playwright · 14 aprobadas · 0 fallidas · lista completa</b>", TXT), Spacer(1, 2),
    captura("EV-CP-043_captura-informe-playwright.png", 13.4),
    Paragraph("EV-CP-043. HTML completo: backend/qa/sigma/03_Evidencias/HU-23/playwright/index.html", NOT), Spacer(1, 3)]))

A.append(Paragraph("7. Reprueba de CP-040 (ronda 2, 24/11/2026)", SEC))
A.append(Paragraph("La corrección de SIG-804 llegó en 98f036fe (20/11, ya en develop); su mensaje no cita SIG-804. sqlFlota compara la serie del inventario con lower(btrim()), toma una sola fila por detector (LEFT JOIN LATERAL con LIMIT 1, primero la serie exacta) y, si hay fecha de próxima calibración, calcula el estado al último día del periodo. hu23-flota.md describe las dos reglas. Se ejecutó qa-hu23-flota.spec.ts con base: <b>47 de 47 aprobadas</b>.", E("r2", fontSize=9, leading=11.4)))
A.append(Spacer(1, 3))
A.append(tabla([
    ["Prueba (CP-HU23-07)", "Obs.", "Resultado"],
    ["La serie del inventario coincide sin distinguir mayúsculas ni espacios exteriores", "OBS-16", ""],
    ["Con varias coincidencias devuelve una sola fila y prioriza la serie exacta", "OBS-16", ""],
    ["La fecha renovada prevalece sobre el estado vencido guardado", "OBS-17", ""],
    ["Sin fecha en el inventario se conserva el estado guardado", "OBS-17", ""],
    ["Vencimiento 2026-10-31 (último día + 30): por vencer; 2026-11-01: vigente", "OBS-17", ""],
], [13.6, 1.8, 2.4], {(i, 2): ("Aprobado", "ok") for i in range(1, 6)}))
A.append(Paragraph("Las pruebas de OBS-16 y OBS-17 las reescribió el desarrollador en el mismo commit. Para confirmar que detectan un retroceso, QA revirtió cada parte de la corrección:", E("r3", fontSize=9, leading=11.4)))
A.append(Spacer(1, 2))
A.append(tabla([
    ["Mutación", "Qué se revirtió", "Pruebas que fallan", "Resultado"],
    ["M1", "El inventario vuelve a exigir la serie exacta", "1 (OBS-16, mayúsculas)", ""],
    ["M2", "El estado guardado vuelve a mandar sobre la fecha", "5 (bordes del último día y OBS-17)", ""],
    ["M3", "Se quita el LIMIT 1", "1 (OBS-16, varias coincidencias)", ""],
], [1.8, 7.2, 6.4, 2.4], {(i, 3): ("Detectada", "ok") for i in range(1, 4)}))
A.append(Paragraph("RG-087 y RG-088 · EV-HU23-05 a EV-HU23-09 en backend/qa/sigma/03_Evidencias/HU-23/reprueba_2026-11-24/. Playwright no se repitió: la corrección es solo de la consulta SQL.", NOT))

A.append(Paragraph("8. Observaciones (no cambian el estado)", SEC))
o = [["ID", "Observación", "Decide"],
     ["OBS-15", "La vista abre con «Solo excepciones» activado, pero CA-01 habla de una fila por equipo.", ""],
     ["OBS-16", "El inventario exigía la serie exacta: d-min frente a D-MIN salía «Sin certificado». Corregida en 98f036fe.", ""],
     ["OBS-17", "Un estado «vencida» guardado mandaba aunque la fecha ya estuviera renovada. Corregida en 98f036fe.", ""],
     ["OBS-18", "El documento dice que las excepciones fueron confirmadas, pero el repo no muestra quién lo hizo.", ""],
     ["OBS-19", "18 fallos de regresión ajenos a HU-23, solo visibles con base de datos. Decidir si se corrigen ahora.", ""],
     ["OBS-20", "No hay meta de tiempo. Con 714 240 lecturas, un día tardó 3,1 y 18,8 s, y 31 días 8,1 y 9,8 s, en una PC y sin ANALYZE.", ""]]
A.append(tabla(o, [1.6, 14.7, 1.5], {(1, 2): ("PO", "am"), (2, 2): ("Cerrada", "ok"), (3, 2): ("Cerrada", "ok"), (4, 2): ("PO", "am"), (5, 2): ("PO", "am"), (6, 2): ("PO", "am")}))

A.append(Paragraph("9. Conclusión y pendientes", SEC))
A.append(Paragraph("<b>Apto con observaciones:</b> 13 de 13 casos aprobados y ninguno fallido, bloqueado o pendiente. La reprueba de CP-040 del 24/11 pasa y cierra OBS-16 y OBS-17.", TXT))
barra = Table([[""]], colWidths=[17.8 * cm], rowHeights=[0.22 * cm])
barra.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(TIPO["ok"][0]))]))
A.extend([Spacer(1, 3), barra, Spacer(1, 4)])
A.append(tabla([
    ["Tema", "Estado", "Qué significa"],
    ["Criterios", "", "CA-01, CA-02 y CA-03 cumplen en API y pantalla."],
    ["Seguridad", "", "401 sin sesión; 403 sin permiso, sin módulo o con módulo oculto; sin cruce entre espacios."],
    ["Regresión", "", "Con base local 823 aprobadas y 18 fallidas: qa-hu19-jornada 13, qa-cp-jornada 4, qa-cp-importacion 1. Sin base 422 aprobadas y 419 omitidas. No son de HU-23."],
], [2.6, 1.8, 13.4], {(1, 1): ("Aprobado", "ok"), (2, 1): ("Aprobado", "ok"), (3, 1): ("Parcial", "am")}))
A.append(tabla([
    ["No se probó", "Estado", "Por qué", "Qué falta"],
    ["Staging y producción", "", "Los criterios no los nombran.", "Repetir humo RG-030 y RG-031 al desplegar."],
    ["Carga concurrente", "", "No se pidió y no hay meta.", "Que el PO fije una meta (OBS-20)."],
    ["Export real de 140 a 160 equipos", "", "Se usaron datos construidos.", "Validar con una jornada real."],
], [5, 1.8, 5, 6], {(1, 1): ("No aplica", "gr"), (2, 1): ("No aplica", "gr"), (3, 1): ("Parcial", "am")}, despues=2))
A.append(Paragraph("Parcial: cubierto solo en parte. Bloqueado: no se pudo ejecutar; no hay casos así. No aplica: fuera del alcance de esta HU.", NOT))
A.append(Paragraph("Pendientes", SEC))
A.append(tabla([
    ["#", "Pendiente", "Responsable", "¿Bloquea?"],
    ["1", "Confirmar la lista de excepciones (OBS-18). SIG-803 ya figura Listo en Jira.", "PO", "No"],
    ["2", "Mover SIG-804 en Jira con la reprueba; el commit 98f036fe no cita la clave.", "QA", "No"],
    ["3", "Decidir si la vista abre filtrada (OBS-15).", "PO", "No"],
    ["4", "Decidir OBS-19: corregir ahora o después, y asignar responsables.", "PO", "No"],
    ["5", "Acordar la meta de tiempo (OBS-20).", "PO", "No"],
    ["6", "Llevar 98f036fe a las ramas jorge y qa/correcciones, que conservan la consulta anterior.", "Dev", "No"],
], [0.8, 13.2, 2.1, 1.7], negrita=()))

doc = BaseDocTemplate(str(SALIDA), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.5 * cm, bottomMargin=1.55 * cm,
                      title="Informe QA HU-23", author="Aseguramiento de Calidad (QA)")
doc.addPageTemplates([PageTemplate(id="p", frames=[Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, 0, 0, 0, 0)], onPage=marco)])
doc.build(A, canvasmaker=Numerado)
print(SALIDA)

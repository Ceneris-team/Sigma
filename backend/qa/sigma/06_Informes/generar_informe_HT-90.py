"""Informe de QA de HT-90 según 06_Informes/Plantilla_Informe_QA.pdf. Uso: py generar_informe_HT-90.py"""
from io import BytesIO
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
EV = AQUI.parent / "03_Evidencias" / "HT-90"
SALIDA = AQUI / "Informe_QA_HT-90_2026-11-11.pdf"
FECHA = "11/11/2026"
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
    c.drawRightString(an - 1.6 * cm, al - 0.68 * cm, "HT-90  ·  Evidencia de SIG-828")
    c.setStrokeColor(LINEA)
    c.line(1.6 * cm, 1.3 * cm, an - 1.6 * cm, 1.3 * cm)
    c.setFillColor(GRIS)
    c.setFont("Segoe", 7.8)
    c.drawString(1.6 * cm, 0.95 * cm, f"Informe QA HT-90  ·  {VERSION}  ·  {FECHA}  ·  JS, Aseguramiento de Calidad (QA)")


def indicador(num, texto, tipo):
    return [Paragraph(f'<font color="{TIPO[tipo][0]}"><b>{num}</b></font>', E("n", fontSize=20, leading=23, alignment=TA_CENTER)),
            Paragraph(texto, E("nt", fontSize=7.8, leading=9.4, alignment=TA_CENTER, textColor=GRIS))]


def recorte(nombre, caja, ancho_cm):
    """La imagen original completa queda en la carpeta de evidencias."""
    img = PILImage.open(EV / nombre).crop(caja)
    salida = BytesIO()
    img.save(salida, "PNG")
    salida.seek(0)
    return Image(salida, width=ancho_cm * cm, height=ancho_cm * cm * img.height / img.width)


import json


def reg(nombre):
    r = json.loads((EV / nombre).read_text(encoding="utf-8"))
    return dict(t=r["numTotalTests"], ok=r["numPassedTests"], f=r["numFailedTests"], om=r["numPendingTests"], todo=r["numTodoTests"])


def mil(n):
    return f"{n:,}".replace(",", " ")


J, CON, SIN = reg("jest.json"), reg("regresion-total-con-bd.json"), reg("regresion-total-sin-bd.json")
REG_OK = CON["f"] == 0 and SIN["f"] == 0
REG_NOTA = (f"Regresión del backend en cfd66684. Sin base: {mil(SIN['ok'])} aprobadas, {mil(SIN['om'])} omitidas y {SIN['f']} fallidas. "
            f"Con base: {mil(CON['ok'])} de {mil(CON['t'])} aprobadas y <b>{CON['f']} fallida</b>: qa-hu23-flota.spec.ts 1 (CP-HU23-13, prueba de volumen de HU-23 con 714 240 lecturas, "
            "timeout de 240 s). Sola falla en 269 s; en 2d06fb1a, con el mismo código de producción, pasó en 235 s. Está al borde de su límite y depende de la carga "
            "de la base local: <b>no es de HT-90</b> (OBS-49). El PO decide si se corrige ahora o después.")

A = []
A.append(Paragraph("HT-90 · Privacidad en el asistente IA", TIT))
A.append(Paragraph("Proyecto Plataforma San Martin, SIGMA (tablero SIG; subtareas SIG-759 a SIG-762, QA SIG-828) · Local: Jest con proveedor de IA simulado que copia cada petición · Ronda 2 · Fecha 11/11/2026", E("m", fontSize=8.4, leading=10.6, textColor=GRIS)))
A.append(Paragraph("Rama revisada: jorge en cfd66684 (arreglos a0aa38a1 y 80c8e404 de Jareth, y 0dcaefe7); el código del asistente es idéntico en develop; main no incluye 0dcaefe7 · Revisa: Product Owner", E("m2", fontSize=8.4, leading=10.6, textColor=GRIS, spaceAfter=5)))
bloque = Table([[Paragraph('<font color="white"><b>APTO CON<br/>OBSERVACIONES</b></font>', E("v", fontSize=13, leading=16, alignment=TA_CENTER)),
                 Paragraph("Los dos criterios cumplen: <b>ningún nombre de persona llega al proveedor de IA</b>, ni en campos ni en textos libres ni en el historial, "
                           "y <b>un programa con la IA apagada usa solo el motor de reglas</b>. Los 5 defectos de la ronda 1 (DEF-08 a DEF-12) están cerrados. "
                           "El PO decide OBS-14 (autorización contractual), OBS-47 (alcance del chat) y OBS-49 (un timeout de volumen de HU-23 en la regresión, ajeno a HT-90).", E("r", fontSize=8.8, leading=11.2))]],
                colWidths=[4.6 * cm, 13.2 * cm])
bloque.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0])), ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(TIPO["ok"][1])),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
bloque.spaceAfter = 6
A.append(bloque)
ind = Table([[indicador("5 / 5", "casos aprobados<br/>(ronda 2)", "ok"), indicador("0", "defectos abiertos<br/>5 cerrados (DEF-08 a 12)", "ok"),
              indicador(f"{J['ok']}", f"pruebas Jest aprobadas<br/>de {J['t']} (sin it.failing)", "ok"), indicador("3 / 3", "requisitos aprobados<br/>(RTM)", "ok"),
              indicador("6", "observaciones<br/>(3 para el PO)", "am")]], colWidths=[3.56 * cm] * 5)
ind.setStyle(TableStyle([("BOX", (i, 0), (i, 0), 0.5, LINEA) for i in range(5)] + [("BACKGROUND", (0, 0), (-1, -1), ALT), ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
ind.spaceAfter = 3
A.append(ind)

A.append(Paragraph("1. Subtareas y estado propuesto", SEC))
A.append(tabla([
    ["Subtarea", "Tarea", "Estado", "Fundamento"],
    ["SIG-759", "HT-90 · Identificar los datos enviados al asistente y sus riesgos de privacidad", "", "Inventario cubierto: hechos con seudónimos; justificaciones, texto del evento y textos importados no salen (CP-029)."],
    ["SIG-760", "HT-90 · Aplicar anonimización o exclusión de datos sensibles", "", "Destinatario, monitorista y acompañante como PERSONA-n; justificaciones omitidas (CP-030, CP-031). DEF-08 a DEF-10 cerrados."],
    ["SIG-761", "HT-90 · Restringir el contexto consultado según los permisos del usuario", "", "Sin permiso sobre el registro de seguridad no se carga la jornada; el endpoint exige su permiso (qa-ht90-flujos)."],
    ["SIG-762", "HT-90 · Probar que no se expongan datos sensibles ni información no autorizada", "", f"Suites de QA en verde sin it.failing ({J['ok']} de {J['t']}); historial protegido (CP-033, DEF-12 cerrado)."],
    ["SIG-828", "HT-90 · Validar criterios de aceptación, flujos y errores. Registrar evidencias y defectos", "", "QA terminó: pruebas ejecutadas, evidencias y defectos registrados, e informe adjunto en esta subtarea."],
], [1.5, 6.4, 1.6, 8.3], {(i, 2): ("Listo", "ok") for i in range(1, 6)}))

fallos = Table([[Paragraph(
    '<font color="#8A2D2D"><b>2. Fallos previos y cómo se resolvieron · 5 defectos del producto (ronda 1, 23/10), todos cerrados</b></font><br/>'
    "<b>DEF-08 (Alta).</b> <i>Síntoma:</i> el nombre del monitorista o del acompañante salía si aparecía en una justificación o en la pregunta. "
    "<i>Causa:</i> esos campos viajaban vacíos, pero no se registraban como seudónimos. <i>Solución:</i> se registran como PERSONA-n y los textos libres ya no viajan.<br/>"
    "<b>DEF-09 (Media).</b> <i>Síntoma:</i> «juan pérez», «JUAN PÉREZ» o «Juan» salían tal cual. <i>Causa:</i> el reemplazo distinguía mayúsculas y solo veía el nombre completo. "
    "<i>Solución:</i> reconoce nombre completo o de pila sin distinguir mayúsculas (hoy sin uso en producción, OBS-45).<br/>"
    "<b>DEF-10 (Baja).</b> <i>Síntoma:</i> las justificaciones viajaban completas. <i>Solución:</i> se omiten enteras, más estricto que recortarlas.<br/>"
    "<b>DEF-11 (Alta).</b> <i>Síntoma:</i> no había forma de apagar la IA por programa. <i>Solución:</i> columna programas.ia_habilitada (migración 0114, apagada por defecto), "
    "interruptor en Detalles del espacio y consulta antes de llamar al proveedor; si la consulta falla, se toma como apagada.<br/>"
    "<b>DEF-12 (Media).</b> <i>Síntoma:</i> el historial del chat salía con nombres si fallaba la carga de los hechos. "
    "<i>Solución:</i> no se envía historial; si no se pueden leer los nombres del registro, no se envía nada.",
    E("f", fontSize=8.2, leading=10.5))]], colWidths=[17.8 * cm])
fallos.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(TIPO["no"][1])), ("LINEBEFORE", (0, 0), (0, -1), 3, colors.HexColor(TIPO["no"][0])), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
A.append(Spacer(1, 3))
A.append(fallos)

A.append(Paragraph("3. Cobertura por criterio de aceptación", SEC))
A.append(tabla([
    ["Criterio", "Requisito verificado", "Casos", "Resultado", "Obs."],
    ["CA-1", "RQ-23 · Ningún nombre de persona se envía al proveedor de IA", "CP-029, CP-030, CP-033", "", "OBS-45, OBS-47"],
    ["Procedimiento", "RQ-24 · Filtrar o recortar las justificaciones libres enviadas", "CP-031", "", "Ninguna"],
    ["CA-2", "RQ-25 · Un programa con la IA deshabilitada usa solo el motor de reglas", "CP-032", "", "OBS-46, OBS-48"],
    ["Transversal", "Autorización contractual para enviar datos del cliente a un tercero", "No verificable por código", "", "OBS-14"],
], [2.3, 7.0, 3.3, 1.7, 3.5], {(1, 3): ("Aprobado", "ok"), (2, 3): ("Aprobado", "ok"), (3, 3): ("Aprobado", "ok"), (4, 3): ("PO", "am")}))

A.append(Paragraph("4. Herramientas y tipo de prueba", SEC))


def etq(d):
    return (f"{mil(d['ok'])} aprobadas · {d['f']} fallidas", "ok" if d["f"] == 0 else "no")


A.append(tabla([
    ["Herramienta", "¿Se usó?", "Tipo de prueba", "Por qué se usó o no", "Resultado"],
    ["Jest (suites de HT-90)", "Sí", "Seguridad y reglas", "Un proveedor simulado guarda cada petición y se busca en ella cada nombre. Suites qa-ht90-privacidad-ia, qa-ht90-flujos y qa-cp-ia.", ""],
    ["Jest, regresión con base", "Sí", "Backend completo", f"DATABASE_URL local, en serie. {mil(CON['t'])} pruebas, {CON['todo']} todo.", ""],
    ["Jest, regresión sin base", "Sí", "Backend completo", f"DATABASE_URL vacía: {mil(SIN['om'])} omitidas porque necesitan base, {SIN['todo']} todo.", ""],
    ["Playwright", "No", "Pantalla", "Los criterios son del envío al proveedor, no de la pantalla. El interruptor de Detalles del espacio queda sin probar (OBS-48).", ""],
    ["pytest y Locust", "No", "API y carga", "El proyecto es TypeScript y la HT no pide carga.", ""],
    ["k6, ZAP y axe", "No", "Carga, seguridad y accesibilidad", "Ni los criterios ni SIG-828 las piden.", ""],
], [3.3, 1.1, 3.0, 7.5, 2.9], {(1, 4): etq(J), (2, 4): (f"{mil(CON['ok'])} aprobadas · {CON['f']} fallida (OBS-49)", "am") if CON["f"] else etq(CON), (3, 4): etq(SIN), (4, 4): ("No aplica", "gr"), (5, 4): ("No aplica", "gr"), (6, 4): ("No aplica", "gr")}))
A.append(Paragraph(
    (f"Regresión del backend en cfd66684: con base {mil(CON['ok'])} de {mil(CON['t'])} aprobadas y {CON['todo']} todo; sin base {mil(SIN['ok'])} aprobadas y {mil(SIN['om'])} omitidas. "
     "0 fallidas en las dos configuraciones.") if REG_OK else REG_NOTA,
    E("n2", fontSize=9, leading=11.4)))

A.append(KeepTogether([
    Paragraph("5. Evidencias: captura del HTML que generó cada herramienta", SEC),
    Paragraph(f"<b>Jest · {J['ok']} aprobadas · {J['f']} fallidas · extracto: resumen y primeras 8 de {J['t']} filas</b>", TXT), Spacer(1, 2),
    recorte("EV-CP-029_captura-informe-jest.png", (0, 0, 1800, 2218), 12.0),
    Paragraph("EV-CP-029 a EV-CP-033. HTML completo: backend/qa/sigma/03_Evidencias/HT-90/reporte-qa.html", NOT), Spacer(1, 3)]))
A.append(Paragraph("La regresión no genera HTML: regresion-total-con-bd.json, regresion-total-sin-bd.json y regresion-hu23-13-sola.json en la misma carpeta (EV-HT90-01 a EV-HT90-03).", NOT))

A.append(Paragraph("6. Observaciones (no cambian el estado)", SEC))
o = [["ID", "Observación", "Decide"],
     ["OBS-14", "(Ya registrada en la ronda 1.) ¿Está autorizado enviar datos del cliente a un tercero? Requiere confirmación contractual; no se valida por código. Mientras tanto salen cifras, horas y límites, con seudónimos.", ""],
     ["OBS-47", "El chat recibe solo un tema de una lista cerrada (pico, TWA, alarmas…), sin la pregunta ni el historial: no sigue el hilo de la conversación. Es el costo de no enviar texto libre.", ""],
     ["OBS-45", "Seudonimos.ocultar ya no lo usa producción; el comentario de seudonimizarHechos dice que sí (DEF-08) y no reconoce un nombre sin tilde (José / jose).", ""],
     ["OBS-46", "Sin clave de IA en el servidor, analisisGuardado lee la caché aunque el programa tenga la IA apagada: puede mostrar un análisis de IA anterior. No envía nada.", ""],
     ["OBS-49", "La prueba de volumen CP-HU23-13 de HU-23 está al borde de su límite de 240 s (235 s en 2d06fb1a, 269 s en cfd66684, mismo código). No es de HT-90. Decidir si se corrige ahora o después.", ""],
     ["OBS-48", "No se probó en pantalla el interruptor de IA ni producción: main no incluye 0dcaefe7. Al desplegar: migración 0114 y humo RG-006.", ""],
     ["DEF-08 a DEF-12", "Cerrados en la ronda 2 (detalle en la sección 2).", ""]]
A.append(tabla(o, [2.4, 13.9, 1.5], {(1, 2): ("PO", "am"), (2, 2): ("PO", "am"), (3, 2): ("Dev", "az"), (4, 2): ("Dev", "az"), (5, 2): ("PO", "am"), (6, 2): ("QA", "az"), (7, 2): ("Dev", "az")}))

A.append(Paragraph("7. Conclusión y pendientes", SEC))
A.append(Paragraph("<b>Apto con observaciones:</b> 5 de 5 casos aprobados, sin fallidos, bloqueados ni pendientes.", TXT))
barra = Table([[""]], colWidths=[17.8 * cm], rowHeights=[0.22 * cm])
barra.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0]))]))
A.extend([Spacer(1, 3), barra, Spacer(1, 4)])
A.append(tabla([
    ["Tema", "Estado", "Qué significa"],
    ["Nombres de personas", "", "Destinatario, monitorista y acompañante salen como PERSONA-n o no salen; textos libres e historial no se envían."],
    ["IA por programa", "", "Apagada por defecto; apagada, solo reglas, sin llamada y sin caché."],
    ["Permisos", "", "Sin permiso sobre el registro de seguridad, el asistente no recibe la jornada."],
    ["Regresión", "", f"Sin base {mil(SIN['ok'])} aprobadas y {mil(SIN['om'])} omitidas, {SIN['f']} fallidas. Con base {mil(CON['ok'])} de {mil(CON['t'])}: {CON['f']} fallida "
                      "en qa-hu23-flota.spec.ts (timeout de volumen de HU-23, OBS-49), no es de HT-90."],
], [3.2, 2.3, 12.3], {(1, 1): ("Aprobado", "ok"), (2, 1): ("Aprobado", "ok"), (3, 1): ("Aprobado", "ok"), (4, 1): ("Aprobado", "ok") if REG_OK else ("Observación", "am")}))
A.append(tabla([
    ["No se probó", "Estado", "Por qué", "Qué falta"],
    ["Interruptor en pantalla", "", "Los criterios son del envío al proveedor (OBS-48).", "Probarlo al desplegar."],
    ["Proveedor real (Gemini o Groq)", "", "Se usó un proveedor simulado: lo que se verifica es lo que sale del servidor.", "No hace falta para el criterio."],
    ["Producción", "", "main no incluye 0dcaefe7.", "Humo RG-006 al desplegar."],
], [4.0, 1.8, 6.4, 5.6], {(1, 1): ("No aplica", "gr"), (2, 1): ("No aplica", "gr"), (3, 1): ("No aplica", "gr")}, despues=2))
A.append(Paragraph("Parcial: cubierto solo en parte; no hay casos así. Bloqueado: no se pudo ejecutar; no hay casos así. No aplica: fuera del alcance de esta HT.", NOT))
A.append(Paragraph("Pendientes", SEC))
A.append(tabla([
    ["#", "Pendiente", "Responsable", "¿Bloquea?"],
    ["1", "Confirmar la autorización contractual para enviar datos del cliente al proveedor de IA (OBS-14); sin ella, mantener la IA apagada en ese programa.", "PO", "No"],
    ["2", "Aceptar o no el alcance reducido del chat (OBS-47).", "PO", "No"],
    ["3", "Decidir si el timeout de volumen de HU-23 se corrige ahora o después (OBS-49).", "PO", "No"],
    ["4", "Según esa decisión, subir el límite de CP-HU23-13 o reducir su volumen (OBS-49).", "QA", "No"],
    ["5", "Corregir el comentario de ocultar y la lectura de caché sin proveedor (OBS-45, OBS-46).", "Dev", "No"],
    ["6", "Cambiar los estados de las subtareas en Jira según la sección 1.", "QA", "No"],
], [0.8, 13.2, 2.1, 1.7], negrita=()))

doc = BaseDocTemplate(str(SALIDA), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.5 * cm, bottomMargin=1.55 * cm,
                      title="Informe QA HT-90", author="Aseguramiento de Calidad (QA)")
doc.addPageTemplates([PageTemplate(id="p", frames=[Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, 0, 0, 0, 0)], onPage=marco)])
doc.build(A, canvasmaker=Numerado)
print(SALIDA)


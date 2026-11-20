"""Informe de QA de HU-40 (auditoría de código, sin ejecución). Uso: py generar_informe_HU-40.py"""
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas as lienzo
from reportlab.platypus import BaseDocTemplate, Frame, PageTemplate, Paragraph, Spacer, Table, TableStyle

AQUI = Path(__file__).resolve().parent
SALIDA = AQUI / "Informe_QA_HU-40_2026-11-20.pdf"
FECHA = "20/11/2026"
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
SEC = E("sec", fontName="Segoe-B", fontSize=11.5, leading=14, textColor=MARINO, spaceBefore=8, spaceAfter=3, keepWithNext=1)
CEL = E("cel", fontSize=8.2, leading=10)
CELB = E("celb", fontSize=8.2, leading=10, fontName="Segoe-B")
ENC = E("enc", fontSize=8.2, leading=10, fontName="Segoe-B", textColor=colors.white)
NOT = E("not", fontSize=7.8, leading=9.6, textColor=GRIS)


def etiqueta(texto, tipo):
    return Paragraph(f'<font color="{TIPO[tipo][0]}"><b>{texto}</b></font>', E("et", fontSize=8.2, leading=10, alignment=TA_CENTER))


def tabla(filas, anchos, marcas=None, negrita=(0,), despues=4):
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
           ("TOPPADDING", (0, 0), (-1, -1), 2.4), ("BOTTOMPADDING", (0, 0), (-1, -1), 2.8),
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
    c.drawRightString(an - 1.6 * cm, al - 0.68 * cm, "HU-40  ·  Auditoría de código")
    c.setStrokeColor(LINEA)
    c.line(1.6 * cm, 1.3 * cm, an - 1.6 * cm, 1.3 * cm)
    c.setFillColor(GRIS)
    c.setFont("Segoe", 7.8)
    c.drawString(1.6 * cm, 0.95 * cm, f"Informe QA HU-40  ·  {VERSION}  ·  {FECHA}  ·  JS, Aseguramiento de Calidad (QA)")


def indicador(num, texto, tipo):
    return [Paragraph(f'<font color="{TIPO[tipo][0]}"><b>{num}</b></font>', E("n", fontSize=20, leading=23, alignment=TA_CENTER)),
            Paragraph(texto, E("nt", fontSize=7.8, leading=9.4, alignment=TA_CENTER, textColor=GRIS))]


A = []
A.append(Paragraph("HU-40 · Configurar las notificaciones de la organización", TIT))
A.append(Paragraph("Proyecto Plataforma San Martin, SIGMA (tablero SIG) · Subtareas SIG-654 a SIG-657 · Fecha 20/11/2026", E("m", fontSize=8.4, leading=10.6, textColor=GRIS)))
A.append(Paragraph("Ramas revisadas: origin/develop en eaee6cac y origin/jos en 3faad413 (ya incluida en develop, 0 commits propios) · Método: auditoría estática del código y de las migraciones, sin ejecución", E("m2", fontSize=8.4, leading=10.6, textColor=GRIS, spaceAfter=5)))

bloque = Table([[Paragraph('<font color="white"><b>NO IMPLEMENTADA<br/>NO APTA</b></font>', E("v", fontSize=11, leading=14, alignment=TA_CENTER)),
                 Paragraph("Ninguno de los tres criterios de aceptación se cumple en develop ni en la rama jos. Las cuatro subtareas (SIG-654 a SIG-657) <b>no tienen código entregado</b>; solo existen piezas previas e independientes (correo con texto fijo, push por FCM y avisos de ficha del panel). Por tanto <b>no hay nada que probar</b> y SIG-657 no puede cerrarse.", E("r", fontSize=8.8, leading=11.2))]],
                colWidths=[4.6 * cm, 13.2 * cm])
bloque.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["no"][0])), ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(TIPO["no"][1])),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
bloque.spaceAfter = 6
A.append(bloque)
ind = Table([[indicador("0 / 3", "criterios de aceptación<br/>cumplidos", "no"), indicador("0 / 4", "subtareas con<br/>código entregado", "no"),
              indicador("0", "commits con SIG-654<br/>a SIG-657 o HU-40", "no"), indicador("0", "tablas de preferencias,<br/>envíos o rebotes", "no"),
              indicador("0", "pruebas ejecutables<br/>sobre la HU", "gr")]], colWidths=[3.56 * cm] * 5)
ind.setStyle(TableStyle([("BOX", (i, 0), (i, 0), 0.5, LINEA) for i in range(5)] + [("BACKGROUND", (0, 0), (-1, -1), ALT), ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
ind.spaceAfter = 3
A.append(ind)

A.append(Paragraph("1. Subtareas y estado propuesto", SEC))
A.append(tabla([
    ["Subtarea", "Tarea", "Estado", "Fundamento"],
    ["SIG-654", "HU-40-T01 · Configurar plantillas de correo y push por tenant", "", "No hay tabla ni servicio de plantillas por tenant. El correo de ausencias arma asunto y texto fijos en el código."],
    ["SIG-655", "HU-40-T02 · Guardar preferencias de notificación por usuario", "", "No existe tabla ni endpoint de preferencias. Solo hay push_tokens, que guarda dispositivos y no preferencias."],
    ["SIG-656", "HU-40-T03 · Registrar envíos y rebotes", "", "No existe registro de envíos ni de rebotes. Un fallo de correo o push solo se escribe en el log del servidor."],
    ["SIG-657", "HU-40-T04 · Verificar los criterios de aceptación y registrar evidencias", "", "No se puede verificar lo que no existe. Queda bloqueada por SIG-654 a SIG-656."],
], [1.5, 6.4, 2.2, 7.7], {(1, 2): ("Por hacer", "no"), (2, 2): ("Por hacer", "no"), (3, 2): ("Por hacer", "no"), (4, 2): ("Bloqueada", "am")}))

A.append(Paragraph("2. Cobertura por criterio de aceptación", SEC))
A.append(tabla([
    ["Criterio", "Lo que exige", "Evidencia en develop / jos", "Resultado"],
    ["CA-01", "Plantillas de correo y push por tenant", "ausencias-email.service.ts arma asunto y texto en el código (líneas 90 a 105). push-notifications.service.ts envía el título y cuerpo recibidos. Ninguna tabla de plantillas de notificación (las plantillas existentes son de entregables y de extracción de PDF).", ""],
    ["CA-02", "Preferencias de notificación por usuario", "Sin tabla, sin endpoint y sin pantalla. La ruta admin/notificaciones y NotificacionesTab solo listan avisos y permiten «Marcar leída».", ""],
    ["CA-03", "Envíos y rebotes registrados", "Sin tabla de envíos ni lectura de rebotes. notificaciones_espacio (migración 0096) guarda avisos de ficha registrada para el panel, no los envíos por correo o push.", ""],
], [1.6, 3.6, 10.4, 2.2], {(1, 3): ("No cumple", "no"), (2, 3): ("No cumple", "no"), (3, 3): ("No cumple", "no")}))

A.append(Paragraph("3. Lo que sí existe (antecedentes, no es HU-40)", SEC))
A.append(tabla([
    ["Pieza", "Ubicación", "Alcance real", "Cubre HU-40"],
    ["Push por FCM y tabla push_tokens", "backend/src/modules/push-notifications", "Registra tokens por usuario y envía; sin FCM_API_KEY solo escribe en consola.", ""],
    ["Correo de ausencias de RRHH", "backend/src/modules/ausencias/ausencias-email.service.ts", "Texto fijo (HU-10), destinatarios y SMTP por configuración global.", ""],
    ["Correo de autenticación", "backend/src/modules/auth/auth-correo.service.ts", "Plantilla fija para recuperación de acceso.", ""],
    ["Avisos del panel del espacio", "migración 0096 · NotificacionesTab", "Aviso «Nueva ficha registrada» creado por trigger; leída es del espacio, no por usuario.", ""],
], [4.0, 5.2, 6.4, 2.2], {(i, 3): ("No", "gr") for i in range(1, 5)}))

A.append(Paragraph("4. Cómo se verificó", SEC))
A.append(tabla([
    ["Comprobación", "Resultado"],
    ["Búsqueda en origin/develop y origin/jos de tablas con nombre de preferencias, envíos, plantillas de notificación o rebotes en backend/src/db/schema", "Solo aparecen push_tokens, notificaciones_espacio, plantillas_extraccion_pdf y plantillas_entregables. Ninguna cumple los criterios."],
    ["Búsqueda de nodemailer, firebase y envío de correos en backend/src", "Tres servicios con texto fijo y sin registro persistente de envíos."],
    ["Búsqueda de «bounce», «rebote» y webhooks de correo", "Sin coincidencias relacionadas con correo."],
    ["Búsqueda de commits con SIG-654 a SIG-657 o HU-40 en develop y jos", "Sin commits."],
    ["Revisión de las demás ramas remotas por tablas de preferencias, envíos o plantillas de notificación", "Sin coincidencias."],
    ["Rama jos frente a develop", "0 commits propios: ya está incluida en develop, no aporta código adicional."],
], [9.4, 8.4], negrita=()))
A.append(Paragraph("Coincide con la auditoría previa de la HU (10 % de los criterios): el único avance es el push por FCM y el correo con texto fijo.", E("n2", fontSize=9, leading=11.4, spaceBefore=2)))

A.append(Paragraph("5. Conclusión y recomendación", SEC))
A.append(Paragraph("HU-40 queda <b>sin implementar</b>. Este informe respalda que no existe trabajo de desarrollo asociado a SIG-654, SIG-655 y SIG-656 en develop ni en jos a fecha 20/11/2026, y que SIG-657 no pudo ejecutarse por falta de código. Se recomienda reasignar o replanificar las tres subtareas de desarrollo; la HU depende de HT-34 (cola de trabajos). QA ejecutará SIG-657 cuando haya código entregado.", TXT))

doc = BaseDocTemplate(str(SALIDA), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.5 * cm, bottomMargin=1.7 * cm,
                      title="Informe QA HU-40", author="JS, Aseguramiento de Calidad (QA)")
doc.addPageTemplates([PageTemplate(id="p", frames=[Frame(1.6 * cm, 1.7 * cm, A4[0] - 3.2 * cm, A4[1] - 3.2 * cm, id="f", leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)], onPage=marco)])
doc.build(A, canvasmaker=Numerado)
print(SALIDA)

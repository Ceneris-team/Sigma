"""Informe de QA de HU-42 (auditoría de código, sin ejecución). Uso: py generar_informe_HU-42.py"""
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
SALIDA = AQUI / "Informe_QA_HU-42_2026-11-20.pdf"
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
    c.drawRightString(an - 1.6 * cm, al - 0.68 * cm, "HU-42  ·  Auditoría de código")
    c.setStrokeColor(LINEA)
    c.line(1.6 * cm, 1.3 * cm, an - 1.6 * cm, 1.3 * cm)
    c.setFillColor(GRIS)
    c.setFont("Segoe", 7.8)
    c.drawString(1.6 * cm, 0.95 * cm, f"Informe QA HU-42  ·  {VERSION}  ·  {FECHA}  ·  JS, Aseguramiento de Calidad (QA)")


def indicador(num, texto, tipo):
    return [Paragraph(f'<font color="{TIPO[tipo][0]}"><b>{num}</b></font>', E("n", fontSize=20, leading=23, alignment=TA_CENTER)),
            Paragraph(texto, E("nt", fontSize=7.8, leading=9.4, alignment=TA_CENTER, textColor=GRIS))]


A = []
A.append(Paragraph("HU-42 · Configurar límites y recibir alertas de excedencia", TIT))
A.append(Paragraph("Proyecto Plataforma San Martin, SIGMA (tablero SIG) · HU SIG-148 · Subtareas SIG-658 a SIG-661 · Fecha 20/11/2026", E("m", fontSize=8.4, leading=10.6, textColor=GRIS)))
A.append(Paragraph("Ramas revisadas: origin/develop en eaee6cac y origin/jos en 3faad413 (0 commits por delante de develop) · Método: auditoría estática del código y las migraciones, sin ejecución", E("m2", fontSize=8.4, leading=10.6, textColor=GRIS, spaceAfter=5)))

bloque = Table([[Paragraph('<font color="white"><b>NO COMPLETADA<br/>NO APTA</b></font>', E("v", fontSize=11, leading=14, alignment=TA_CENTER)),
                 Paragraph("QA <b>no pudo completar la HU-42</b>: ninguna de sus tres subtareas de desarrollo (SIG-658, SIG-659, SIG-660) tiene código entregado en develop ni en jos, así que SIG-661 (verificar criterios) <b>no tiene qué probar</b>. No es un defecto del producto: es una <b>entrega pendiente</b>. Solo existe el 30 % previo (campo de límite por ficha y resaltado en el PDF).", E("r", fontSize=8.8, leading=11.2))]],
                colWidths=[4.6 * cm, 13.2 * cm])
bloque.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["no"][0])), ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(TIPO["no"][1])),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
bloque.spaceAfter = 6
A.append(bloque)
ind = Table([[indicador("0 / 3", "criterios de aceptación<br/>cumplidos", "no"), indicador("0 / 4", "subtareas con<br/>código entregado", "no"),
              indicador("0", "commits con SIG-658<br/>a SIG-661 o HU-42", "no"), indicador("0", "defectos del producto<br/>(entrega pendiente)", "gr"),
              indicador("0", "pruebas ejecutables<br/>sobre la HU", "gr")]], colWidths=[3.56 * cm] * 5)
ind.setStyle(TableStyle([("BOX", (i, 0), (i, 0), 0.5, LINEA) for i in range(5)] + [("BACKGROUND", (0, 0), (-1, -1), ALT), ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
ind.spaceAfter = 3
A.append(ind)

A.append(Paragraph("1. Subtareas y estado propuesto: por qué no se completó cada una", SEC))
A.append(tabla([
    ["Subtarea", "Tarea", "Estado", "Fundamento"],
    ["SIG-658", "HU-42-T01 · Configurar LMP por agente desde la normativa global", "", "No hay catálogo global de LMP ni tabla de normativa. Solo existe fichas_monitoreo.limite_permisible, un número que se digita en cada ficha."],
    ["SIG-659", "HU-42-T02 · Generar alertas al aprobar fichas con excedencias", "", "aprobarFicha (monitoreo.service.ts:3528) solo cambia el estado a aprobada y escribe el historial. No evalúa supera_limite ni notifica."],
    ["SIG-660", "HU-42-T03 · Implementar la consulta del reporte de excedencias", "", "No hay endpoint ni pantalla de excedencias de fichas. Lo que aparece con ese nombre es del módulo de análisis de gases (Blackline), otra funcionalidad."],
    ["SIG-661", "HU-42-T04 · Verificar los criterios de aceptación y registrar evidencias", "", "No se puede verificar lo que no existe. Bloqueada por SIG-658 a SIG-660."],
], [1.5, 6.4, 2.2, 7.7], {(1, 2): ("Por hacer", "no"), (2, 2): ("Por hacer", "no"), (3, 2): ("Por hacer", "no"), (4, 2): ("Bloqueada", "am")}))
A.append(Paragraph("Causa común: entrega pendiente de desarrollo (sin commits con SIG-658 a SIG-661 ni HU-42). No es un defecto del producto.", NOT))

A.append(Paragraph("2. Cobertura por criterio de aceptación", SEC))
A.append(tabla([
    ["Criterio", "Lo que exige", "Evidencia en develop / jos", "Resultado"],
    ["CA-01", "Cada agente dispone de LMP basados en la normativa global", "Sin catálogo ni tabla de normativa en backend/src/db/schema. Cada ficha guarda su propio limite_permisible (monitoreo.ts:41 y 461), digitado o tomado de datos.lmp.", ""],
    ["CA-02", "La alerta se genera al aprobar la ficha", "aprobarFicha (monitoreo.service.ts:3528 a 3553) hace update de estado e insert en historial_ficha. La única notificación es el trigger de la migración 0096, al insertar una ficha (AFTER INSERT) y sin mirar supera_limite.", ""],
    ["CA-03", "Se puede consultar el reporte de excedencias", "Sin endpoint, servicio ni pantalla. supera_limite solo alimenta el resaltado del PDF (pdf-generator.service.ts) y el listado del informe.", ""],
], [1.6, 3.6, 10.4, 2.2], {(1, 3): ("No cumple", "no"), (2, 3): ("No cumple", "no"), (3, 3): ("No cumple", "no")}))

A.append(Paragraph("3. Lo que sí existe (el 30 % previo, no completa la HU)", SEC))
A.append(tabla([
    ["Pieza", "Ubicación", "Alcance real", "Cubre HU-42"],
    ["Campos limite_permisible y supera_limite", "backend/src/db/schema/monitoreo.ts:41-42 y 461-462", "Por ficha; supera_limite arranca en false.", ""],
    ["Cálculo de superación", "monitoreo-dosimetria.service.ts:456-465; polvo e iluminación", "Compara TWA o máximo con el límite de la ficha. Gases lo toma del DTO; biológicos, disergonómicos y estrés térmico lo fijan en false.", ""],
    ["Resaltado en informes", "informes.service.ts y pdf-generator.service.ts", "Marca la fila que supera el límite en el PDF.", ""],
    ["Aviso «Nueva ficha registrada»", "migración 0096 · notificaciones_espacio", "Se dispara al registrar, no al aprobar, y no depende de excedencias.", ""],
], [4.0, 5.2, 6.4, 2.2], {(i, 3): ("No", "gr") for i in range(1, 5)}))

A.append(Paragraph("4. Cómo se verificó", SEC))
A.append(tabla([
    ["Comprobación", "Resultado"],
    ["Commits en develop y jos con SIG-658 a SIG-661, HU-42, LMP, excedencia o límite permisible", "Solo coinciden commits del análisis de gases (Blackline) y de la ficha de dosimetría, ajenos a la HU."],
    ["Búsqueda de catálogo de límites o normativa en backend/src/db/schema y backend/drizzle", "Sin coincidencias."],
    ["Lectura de aprobarFicha en develop", "Sin evaluación de límites ni notificación."],
    ["Rama jos frente a develop", "0 commits por delante (último commit 30/06/2026): no aporta código."],
    ["Otras ramas remotas con nombre de HU-42, LMP, límite o excedencia", "Solo fix/analisis-datos-cruce-en-el-limite (25/09), del análisis de gases."],
], [9.4, 8.4], negrita=()))
A.append(Paragraph("Coincide con la auditoría previa de la HU: 30 % de los criterios (campos de la ficha y resaltado en el PDF); falta lo que piden las tres subtareas.", E("n2", fontSize=9, leading=11.4, spaceBefore=2)))

A.append(Paragraph("5. Observaciones", SEC))
A.append(tabla([
    ["ID", "Observación", "Decide"],
    ["PEN-42-01", "SIG-658, SIG-659 y SIG-660 sin código en develop ni en jos. No es un defecto.", "Dev"],
    ["PEN-42-02", "La HU depende de HT-48 y HU-40. HU-40 tampoco está implementada (informe QA del 20/11): sin canal de notificación configurable, las alertas dependen de esa HU.", "PO"],
    ["PEN-42-03", "Falta definir la fuente de la normativa global (por ejemplo DS 015-2005-SA) y qué valores iniciales se cargan por agente.", "PO"],
], [2.4, 13.2, 2.2], {(1, 2): ("Dev", "az"), (2, 2): ("PO", "am"), (3, 2): ("PO", "am")}, negrita=(0,)))

A.append(Paragraph("6. Conclusión y pendientes", SEC))
A.append(tabla([
    ["#", "Pendiente", "Responsable", "¿Bloquea?"],
    ["1", "Entregar SIG-658, SIG-659 y SIG-660 con commits que lleven su código de subtarea (PEN-42-01).", "Desarrollo", "Sí"],
    ["2", "Decidir el orden frente a HU-40 y HT-48 (PEN-42-02) y la fuente de la normativa (PEN-42-03).", "Product Owner", "Sí"],
    ["3", "Ejecutar SIG-661 cuando haya código: casos de CA-01 a CA-03, evidencias HTML y regresión.", "QA", "No"],
    ["4", "Mantener las cuatro subtareas en Por hacer en Jira.", "QA", "No"],
], [0.8, 11.6, 3.2, 2.2], {(1, 3): ("Sí", "no"), (2, 3): ("Sí", "no"), (3, 3): ("No", "gr"), (4, 3): ("No", "gr")}, negrita=()))
A.append(Paragraph("No se probó: nada en ejecución, porque no hay funcionalidad entregada. No se corrió regresión ni se actualizaron los cinco libros de QA.", NOT))

doc = BaseDocTemplate(str(SALIDA), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.5 * cm, bottomMargin=1.7 * cm,
                      title="Informe QA HU-42", author="JS, Aseguramiento de Calidad (QA)")
doc.addPageTemplates([PageTemplate(id="p", frames=[Frame(1.6 * cm, 1.7 * cm, A4[0] - 3.2 * cm, A4[1] - 3.2 * cm, id="f", leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)], onPage=marco)])
doc.build(A, canvasmaker=Numerado)
print(SALIDA)

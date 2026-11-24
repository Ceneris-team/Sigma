"""Informe de QA de HT-16, ronda 2 (SIG-181), según 06_Informes/Plantilla_Informe_QA.pdf. Uso: py generar_informe_HT-16.py"""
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
EV = AQUI.parent / "03_Evidencias" / "HT-16" / "ronda2_2026-11-24"
SALIDA = AQUI / "Informe_QA_HT-16_2026-11-24.pdf"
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
    c.drawRightString(an - 1.6 * cm, al - 0.68 * cm, "HT-16  ·  Evidencia de SIG-181")
    c.setStrokeColor(LINEA)
    c.line(1.6 * cm, 1.3 * cm, an - 1.6 * cm, 1.3 * cm)
    c.setFillColor(GRIS)
    c.setFont("Segoe", 7.8)
    c.drawString(1.6 * cm, 0.95 * cm, f"Informe QA HT-16 (ronda 2)  ·  {VERSION}  ·  {FECHA}  ·  JS, Aseguramiento de Calidad (QA)")


def indicador(num, texto, tipo):
    return [Paragraph(f'<font color="{TIPO[tipo][0]}"><b>{num}</b></font>', E("n", fontSize=20, leading=23, alignment=TA_CENTER)),
            Paragraph(texto, E("nt", fontSize=7.8, leading=9.4, alignment=TA_CENTER, textColor=GRIS))]


def captura(nombre, ancho_cm):
    ruta = EV / nombre
    w, h = PILImage.open(ruta).size
    return Image(str(ruta), width=ancho_cm * cm, height=ancho_cm * cm * h / w)


A = []
A.append(Paragraph("HT-16 · Gestionar secretos y rotar credenciales", TIT))
A.append(Paragraph("Proyecto Plataforma San Martin, SIGMA (tablero SIG, historia SIG-28) · Producción en AWS Lightsail con AWS Secrets Manager (no hay staging) y local para Jest y el arranque · Ronda 1 22/10/2026 · Ronda 2 (reprueba de SIG-180 y DEF-HT16-01) 24/11/2026", E("m", fontSize=8.4, leading=10.6, textColor=GRIS)))
A.append(Paragraph("Revisado: develop y main con los PR 137 (931d3b70), 138 (85761931) y 139; qa_jorge en 22082be8 para las pruebas locales; rama matias en 886f6f43 · Revisa: Product Owner", E("m2", fontSize=8.4, leading=10.6, textColor=GRIS, spaceAfter=5)))
bloque = Table([[Paragraph('<font color="white"><b>APTO CON<br/>OBSERVACIONES</b></font>', E("v", fontSize=11, leading=14, alignment=TA_CENTER)),
                 Paragraph("Los tres criterios se cumplen. <b>DEF-HT16-01 queda cerrado:</b> las filas 1, 2, 5 y 6 se rotaron el 12/11 y las 8 filas del checklist tienen fecha y prueba de que el valor viejo ya no sirve. OBS-HT16-02 a 06 quedan corregidas. Siguen abiertas dos observaciones que no bloquean: la aceptación del PO de que no hay staging (OBS-HT16-01) y la rama matias desactualizada (OBS-HT16-07).", E("r", fontSize=8.8, leading=11.2))]],
                colWidths=[4.6 * cm, 13.2 * cm])
bloque.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0])), ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(TIPO["ok"][1])),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
bloque.spaceAfter = 6
A.append(bloque)
ind = Table([[indicador("8 / 8", "filas del checklist<br/>rotadas y verificadas", "ok"), indicador("0", "defectos abiertos<br/>1 cerrado", "ok"),
              indicador("33", "pruebas aprobadas en la ronda 2 (32 Jest + 1 arranque)", "ok"), indicador("3 / 3", "criterios de<br/>aceptación cumplidos", "ok"),
              indicador("3", "observaciones abiertas<br/>(1 para el PO)", "am")]], colWidths=[3.56 * cm] * 5)
ind.setStyle(TableStyle([("BOX", (i, 0), (i, 0), 0.5, LINEA) for i in range(5)] + [("BACKGROUND", (0, 0), (-1, -1), ALT), ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
ind.spaceAfter = 3
A.append(ind)

A.append(Paragraph("1. Subtareas y estado propuesto", SEC))
A.append(tabla([
    ["Subtarea", "Tarea", "Estado", "Fundamento"],
    ["SIG-178", "HT-16-T01 · Inventariar las credenciales de JWT, BD, SMTP y proveedor de EMOs", "", "Aprobada en la ronda 1. OBS-HT16-04 cerrada: el inventario ya incluye REPORTE_DB_URL, SEED_ADMIN_PASSWORD y QA_PASSWORD."],
    ["SIG-179", "HT-16-T02 · Configurar su lectura desde el gestor de secretos en staging y producción", "", "Producción lee sigma/prod/backend y no arranca sin él. OBS-HT16-05 cerrada. Falta solo la aceptación del PO de OBS-HT16-01."],
    ["SIG-180", "HT-16-T03 · Rotar las credenciales existentes y activar el escaneo de secretos", "", "DEF-HT16-01 cerrado: las 8 filas rotadas (sección 5). El escaneo gitleaks sigue en develop y main."],
    ["SIG-181", "Validar criterios de aceptación, flujos y errores. Registrar evidencias y defectos", "", "QA terminó: pruebas ejecutadas, evidencias y defectos registrados, e informe adjunto en esta subtarea."],
], [1.5, 6.4, 1.6, 8.3], {(i, 2): ("Listo", "ok") for i in range(1, 5)}))

fallos = Table([[Paragraph(
    '<font color="#1E7B4A"><b>2. Fallos previos y cómo se resolvieron · 1 defecto del producto, cerrado</b></font><br/>'
    "<b>DEF-HT16-01, producto (Alta).</b> <i>Síntoma:</i> el 22/10 y el 12/11, 4 de las 8 filas del checklist seguían sin rotar: la URL de la BD de Render, la contraseña de aplicación de Gmail, las claves de admin y liliana, y el token y la llave SSH del servidor, con credenciales reales en el historial de git. <i>Causa:</i> se difirieron por decisión del responsable DevSecOps. <i>Solución:</i> rotadas el 12/11 en producción y documentadas en la sección 5 del inventario (PR 137). Cerrado el 24/11.<br/>"
    "<b>OBS-HT16-02 a 06 (ronda 1).</b> Se corrigieron en el PR 138: el webhook de RRHH ya no responde 500 sin SMTP, el API sale con una línea y código 1 ante un JWT inválido, las 9 cookies de k6 están redactadas y el inventario lista las variables que faltaban. OBS-HT16-03 se cerró porque producción corre main (078b5c6c).",
    E("f", fontSize=8.4, leading=10.8))]], colWidths=[17.8 * cm])
fallos.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(TIPO["ok"][1])), ("LINEBEFORE", (0, 0), (0, -1), 3, colors.HexColor(TIPO["ok"][0])), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
A.append(Spacer(1, 3))
A.append(fallos)

A.append(Paragraph("3. Cobertura por criterio de aceptación", SEC))
A.append(tabla([
    ["Criterio", "Requisito verificado", "Casos", "Resultado", "Obs."],
    ["CA-01", "RQ-73 · Los secretos se leen de sigma/prod/backend; sin él el API no arranca", "CP-194, CP-195", "", "OBS-HT16-01"],
    ["CA-02", "RQ-74 · Las 8 filas del checklist rotadas, con fecha y prueba contra el valor viejo", "CP-196 (reprueba RG-089)", "", "DEF-HT16-01 cerrado"],
    ["CA-03", "RQ-75 · gitleaks (secretos.yml) en cada push y PR, sobre todo el historial", "CP-197", "", "—"],
], [1.7, 7.6, 3.9, 1.7, 2.9], {(i, 3): ("Aprobado", "ok") for i in range(1, 4)}))
A.append(Paragraph("La ronda 1 (22/10) se registró en SIG-181_HT-16_Evidencia_2026-10-22.md y se llevó a los libros de qa/sigma el 24/11 como CP-194 a CP-197, RQ-73 a RQ-75, RG-089 y RG-090. CP-197 se apoya en la ronda 1 y en el CI de HT-18.", NOT))

A.append(Paragraph("4. Herramientas y tipo de prueba", SEC))
A.append(tabla([
    ["Herramienta", "¿Se usó?", "Tipo de prueba", "Por qué se usó o no", "Resultado"],
    ["Jest", "Sí", "Unitarias de config y ausencias", "Son las suites que toca el PR 138 (OBS-HT16-02 y 05): src/config y src/modules/ausencias, en qa_jorge 22082be8 con el .env local.", ""],
    ["Arranque con ts-node", "Sí", "Error esperado (OBS-HT16-05)", "NODE_ENV=production y JWT_SECRET de 5 caracteres: debe salir con una línea y código 1, sin el stack de Nest.", ""],
    ["Revisión del inventario y de la evidencia", "Sí", "Verificación documental (CA-02)", "QA no tiene acceso a producción, AWS, Google ni GitHub de la organización: las rotaciones se verifican con la sección 5 y la evidencia del desarrollador.", ""],
    ["Regresión completa de Jest", "No", "Suite completa", "La corrección solo toca config, ausencias, docs y JSON de k6, y sus suites se corrieron completas.", ""],
    ["gitleaks local", "No", "Escaneo de secretos", "No está instalado; el CA-03 se verificó en la ronda 1 y en el CI de HT-18.", ""],
    ["Playwright, k6 y ZAP", "No", "Pantalla, carga y seguridad", "HT-16 no tiene pantallas y los criterios no piden carga. Playwright solo se usó para la captura.", ""],
], [3.4, 1.1, 3.3, 7.1, 2.9], {(1, 4): ("32 aprobadas · 0 fallidas", "ok"), (2, 4): ("1 aprobada · 0 fallidas", "ok"), (3, 4): ("8 de 8 filas", "ok"), (4, 4): ("No aplica", "gr"), (5, 4): ("No aplica", "gr"), (6, 4): ("No aplica", "gr")}))
A.append(Paragraph("No se corrió la regresión completa en esta ronda, ni con base de datos ni sin ella. Las 32 pruebas de Jest se corrieron una vez, con el .env local de qa_jorge.", E("n2", fontSize=9, leading=11.4)))

A.append(KeepTogether([
    Paragraph("5. Reprueba de DEF-HT16-01 (ronda 2, 24/11/2026)", SEC),
    Paragraph("Fuentes: sección 5 de docs/seguridad/inventario-secretos.md en develop y main (931d3b70) y la evidencia del desarrollador del 13/11 (EV-HT16-R2-03). Es una <b>prueba indirecta</b>: QA no repitió las comprobaciones en producción porque no tiene acceso. Se aceptó porque cada fila trae la prueba contra el valor viejo, sin mostrar claves.", E("r2", fontSize=9, leading=11.4)),
    Spacer(1, 3),
    tabla([
        ["Fila", "Credencial", "Qué se hizo (12/11)", "Prueba de que el valor viejo ya no funciona", "Resultado"],
        ["1", "CENERIS_DB_URL", "Render cancelado; rol sigma_lector de solo lectura en la BD de v2; la URL nueva solo está en el secreto", "La URL del historial da «Connection terminated unexpectedly»; un DELETE da «permission denied»", ""],
        ["2", "Contraseña de aplicación de Gmail", "Borrada «AlertaEMO» en Google; las otras 4 no se tocaron", "El inicio de sesión SMTP con el valor del historial pasa de válido a rechazado; captura antes y después", ""],
        ["5", "Claves de admin y liliana", "Claves aleatorias nuevas (bcrypt 12), desbloqueadas como resetearContrasena", "Inicio de sesión con las claves del historial: 200 antes, 401 después", ""],
        ["6", "Token de git-credentials y llave SSH", "Deploy key de solo lectura; token borrado del servidor; 2 tokens clásicos borrados en GitHub", "push --dry-run rechazado; sin tokens guardados; los 5 tokens restantes están vencidos", ""],
    ], [0.9, 2.9, 5.3, 6.1, 2.6], {(i, 4): ("Aprobado", "ok") for i in range(1, 5)}),
]))
A.append(Paragraph("Las filas 0, 3, 4 y 7 ya estaban rotadas desde el 22/10 (ronda 1). Al cierre también se borraron con shred los respaldos con valores viejos de ~/respaldos-sigma.", NOT))

A.append(KeepTogether([
    Paragraph("6. Evidencias", SEC),
    Paragraph("<b>Jest · 32 aprobadas · 0 fallidas · extracto: primeras 4 de 32 filas</b>", TXT), Spacer(1, 2),
    captura("EV-HT16-R2-01_captura-informe-jest.png", 11),
    Paragraph("EV-HT16-R2-01. HTML completo: backend/qa/sigma/03_Evidencias/HT-16/ronda2_2026-11-24/EV-HT16-R2-01_jest-config-ausencias.html. Arranque con JWT inválido: EV-HT16-R2-02_arranque-jwt-invalido.txt (una línea y exit=1).", NOT), Spacer(1, 5)]))
A.append(KeepTogether([
    Paragraph("<b>Fila 2 · Google · «AlertaEMO» antes y después de revocarla; las demás contraseñas de aplicación quedan intactas</b>", TXT), Spacer(1, 2),
    captura("EV-HT16-R2-04_gmail-antes-despues.png", 17.8),
    Paragraph("EV-HT16-R2-04, tomada de la página 3 de EV-HT16-R2-03_evidencia-desarrollo-13-11.pdf.", NOT), Spacer(1, 5)]))
A.append(KeepTogether([
    Paragraph("<b>Fila 5 · inicio de sesión con las claves del historial: 200 antes, 401 después</b>", TXT), Spacer(1, 2),
    captura("EV-HT16-R2-07_login-200-401.png", 13),
    Paragraph("EV-HT16-R2-07, página 3 de la evidencia del desarrollador.", NOT), Spacer(1, 5)]))
A.append(KeepTogether([
    Paragraph("<b>Fila 6 · GitHub · la deploy key de Ceneris-team/Sigma es de solo lectura</b>", TXT), Spacer(1, 2),
    captura("EV-HT16-R2-05_deploy-key-solo-lectura.png", 8),
    Paragraph("EV-HT16-R2-05, página 4. Fila 1 · Secrets Manager actualizado: EV-HT16-R2-06. Todo en backend/qa/sigma/03_Evidencias/HT-16/ronda2_2026-11-24/.", NOT), Spacer(1, 3)]))

A.append(Paragraph("7. Observaciones", SEC))
o = [["ID", "Observación", "Decide"],
     ["DEF-HT16-01", "CA-02 incompleto: 4 de 8 filas sin rotar. Cerrado el 24/11 (sección 5).", ""],
     ["OBS-HT16-01", "No hay staging: producción hace de staging. El CA-01 pide los dos; el PO debe aceptarlo por escrito en Jira.", ""],
     ["OBS-HT16-02", "Sin SMTP el webhook de RRHH respondía 500 con la ausencia ya guardada. Corregida en el PR 138.", ""],
     ["OBS-HT16-03", "HT-16 estaba solo en develop y producción corría matias-deploy. Cerrada: producción corre main.", ""],
     ["OBS-HT16-04", "Variables de scripts fuera del inventario. Corregida en el PR 138.", ""],
     ["OBS-HT16-05", "Con un JWT inválido el API mostraba el stack de Nest. Corregida: una línea y exit=1 (EV-HT16-R2-02).", ""],
     ["OBS-HT16-06", "Cookies de sesión de k6 en el árbol. Corregida: las 9 aparecen redactadas.", ""],
     ["OBS-HT16-07", "La evidencia dice que la rama matias quedó igual a develop, pero su merge (886f6f43) es anterior al PR 137: sigue con las filas 1, 5 y 6 en «Diferida» y 4 commits fuera de develop. Hay que mergear develop o borrar la rama.", ""],
     ["OBS-HT16-08", "Fuera de SIGMA: Proy_Monitoreo y CERVEMANT siguen usando la llave SSH personal de DEV-Ceneris, y proyecto-eter tiene un token en la URL del remoto. No bloquea HT-16.", ""]]
A.append(tabla(o, [2.2, 14.1, 1.5], {(1, 2): ("Cerrado", "ok"), (2, 2): ("PO", "am"), (3, 2): ("Cerrada", "ok"), (4, 2): ("Cerrada", "ok"), (5, 2): ("Cerrada", "ok"), (6, 2): ("Cerrada", "ok"), (7, 2): ("Cerrada", "ok"), (8, 2): ("Dev", "az"), (9, 2): ("Dev", "az")}))

A.append(Paragraph("8. Conclusión y pendientes", SEC))
A.append(Paragraph("<b>Apto con observaciones:</b> CA-01, CA-02 y CA-03 cumplen; 8 de 8 filas rotadas y verificadas; 33 pruebas de la ronda 2 aprobadas y ninguna fallida.", TXT))
barra = Table([[""]], colWidths=[17.8 * cm], rowHeights=[0.22 * cm])
barra.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(TIPO["ok"][0]))]))
A.extend([Spacer(1, 3), barra, Spacer(1, 4)])
A.append(tabla([
    ["Tema", "Estado", "Qué significa"],
    ["Criterios", "", "Los tres cumplen. El CA-01 cumple en producción, a la espera de que el PO acepte OBS-HT16-01."],
    ["Rotación", "", "Las 8 filas están rotadas, con fecha y verificación. La prueba es indirecta, con la evidencia del desarrollador."],
    ["Regresión", "", "No se corrió completa en esta ronda; solo config y ausencias: 32 de 32 con el .env local."],
], [2.6, 1.8, 13.4], {(1, 1): ("Aprobado", "ok"), (2, 1): ("Aprobado", "ok"), (3, 1): ("Parcial", "am")}))
A.append(tabla([
    ["No se probó", "Estado", "Por qué", "Qué falta"],
    ["Rotaciones en producción por QA", "", "QA no tiene acceso a AWS, Google ni GitHub de la organización.", "Nada, si el PO acepta la evidencia del desarrollador."],
    ["PR 138 en producción", "", "Está en main desde el 13/11, sin desplegar.", "Repetir OBS-HT16-05 en el servidor tras el despliegue."],
    ["Regresión completa", "", "Fuera del alcance del cambio.", "Se cubre en la regresión de cierre de sprint."],
], [4.4, 1.8, 6.1, 5.5], {(1, 1): ("Parcial", "am"), (2, 1): ("Parcial", "am"), (3, 1): ("No aplica", "gr")}, despues=2))
A.append(Paragraph("Parcial: cubierto solo en parte. Bloqueado: no se pudo ejecutar; no hay casos así. No aplica: fuera del alcance de esta ronda.", NOT))
A.append(Paragraph("Pendientes", SEC))
A.append(tabla([
    ["#", "Pendiente", "Responsable", "¿Bloquea?"],
    ["1", "Cambiar los estados de las subtareas en Jira según la sección 1.", "QA", "No"],
    ["2", "Aceptar por escrito en Jira que no hay staging (OBS-HT16-01).", "PO", "No"],
    ["3", "Mergear develop en matias o borrar la rama (OBS-HT16-07).", "Dev", "No"],
    ["4", "Desplegar main con el PR 138; QA repite OBS-HT16-05 en el servidor.", "Dev", "No"],
    ["5", "Dar deploy keys propias a Proy_Monitoreo y CERVEMANT, y limpiar el remoto de proyecto-eter (OBS-HT16-08).", "Dev", "No"],
], [0.8, 13.2, 2.1, 1.7], negrita=()))

doc = BaseDocTemplate(str(SALIDA), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.5 * cm, bottomMargin=1.55 * cm,
                      title="Informe QA HT-16 ronda 2", author="Aseguramiento de Calidad (QA)")
doc.addPageTemplates([PageTemplate(id="p", frames=[Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, 0, 0, 0, 0)], onPage=marco)])
doc.build(A, canvasmaker=Numerado)
print(SALIDA)

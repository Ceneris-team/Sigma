"""Genera la nota de entrega de desarrollo de SIG-47 (HT-14) para QA (SIG-844).

Mismo formato que la entrega de SIG-746. Uso, desde esta carpeta:  py generar_entrega_SIG-47.py
Lee jest-ht14.json y verificacion-0126.json de esta misma carpeta.
"""
import json
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfgen import canvas as canvas_mod
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

HERE = Path(__file__).resolve().parent
EV = HERE
DATE = "16/11/2026"
OUT = HERE / "Entrega_desarrollo_SIG-47_2026-11-16.pdf"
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
TAG_DE = {"Desarrollado": "azul", "Corregido": "verde", "Por probar": "gris", "Abierta": "ambar"}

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
                celdas.append(p(v, size, colors.black, first_bold and c == 0, markup=True))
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
    canvas.drawString(1.6 * cm, h - 18, "PLATAFORMA SAN MARTIN · Entrega de desarrollo")
    canvas.setFont(normal, 8.2)
    canvas.drawRightString(w - 1.6 * cm, h - 18, "SIG-47 · Para QA (SIG-844)")
    canvas.setStrokeColor(LINE)
    canvas.line(1.6 * cm, 34, w - 1.6 * cm, 34)
    canvas.setFillColor(GRAY)
    canvas.drawString(1.6 * cm, 22, f"Entrega SIG-47 · v1.0 · {DATE} · {RESP}, desarrollo")
    canvas.drawRightString(w - 1.6 * cm, 22, f"Pág. {pagina} de {total}")
    canvas.restoreState()


def recuadro(titulo, lineas, tono):
    fg, bg = TAGS[tono]
    filas = [[p(titulo, 9.5, colors.HexColor(fg), True)]] + [[p(l, 8.6, markup=True)] for l in lineas]
    t = Table(filas, colWidths=[W])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(bg)),
                           ("LINEBEFORE", (0, 0), (0, -1), 3, colors.HexColor(fg)),
                           ("LEFTPADDING", (0, 0), (-1, -1), 8), ("TOPPADDING", (0, 0), (-1, -1), 2),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
    return t


def c(texto):
    """Código o ruta dentro de una celda."""
    return escape(texto)


def main():
    jest = json.loads((EV / "jest-ht14.json").read_text(encoding="utf-8"))
    por = {Path(r["name"]).name: (sum(a["status"] == "passed" for a in r["assertionResults"]), len(r["assertionResults"]))
           for r in jest["testResults"]}
    total, aprob = jest["numTotalTests"], jest["numPassedTests"]
    mig = json.loads((EV / "verificacion-0126.json").read_text(encoding="utf-8"))
    filas_mig = sum(t["filas"] for t in mig["tablas"].values())
    nulos_mig = sum(t["nulos"] for t in mig["tablas"].values())
    triggers = sum(t["trigger_ht20"] for t in mig["tablas"].values())

    def r(nombre):
        ok, tot = por[nombre]
        return f"{ok} de {tot}"

    s = [
        p("SIG-47 · HT-14 · Documentar el modelo conceptual, integraciones y seguridad", 17, BLUE, True),
        p(f"Nota de entrega de desarrollo para QA · Fecha {DATE} · Rama jorge, commit 1d6d2034 (subido a origin)",
          8.2, GRAY),
        p("Código anterior HU-DOC15 · Avance 2 · Plataforma segura y multi-cliente · QA: Geampi (SIG-844)", 8.2, GRAY),
        Spacer(1, 8),
    ]
    vfg, vbg = TAGS["azul"]
    vt = Table([[p("LISTO PARA QA", 12, colors.white, True, center=True),
                 p("SIG-254 a SIG-257 están desarrolladas: cuatro documentos en <b>docs/arquitectura</b> y tres correcciones "
                   "de código que salieron de ellos. <b>Esto no es un informe de QA:</b> son las pruebas del desarrollador "
                   f"({aprob} de {total} en verde) y lo necesario para que QA ejecute SIG-844. Queda una observación abierta "
                   "(OBS-HT14-01) y la migración 0126 falta en producción.", 8.8, markup=True)]],
               colWidths=[W * .26, W * .74])
    vt.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(vfg)),
                            ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(vbg)),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 9),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 9), ("LEFTPADDING", (1, 0), (1, 0), 9)]))
    s += [vt]

    s += [title("1. Subtareas"), table(["Subtarea", "Tarea", "Estado", "Qué se entrega"], [
        ["SIG-254", "Elaborar el modelo conceptual multi-tenant con Organización como raíz", "Desarrollado",
         f"{c('SIGMA_ModeloConceptual_v1.0.md')}: Organización raíz, 71 tablas con tenant_id, datos sensibles por entidad."],
        ["SIG-255", "Registrar las integraciones, protocolo, frecuencia y responsable", "Desarrollado",
         f"{c('SIGMA_MapaIntegraciones_v1.0.md')}: 12 integraciones (INT-01 a INT-12) con responsable por rol."],
        ["SIG-256", "Documentar autenticación y autorización: JWT, refresh, SSO, roles y RLS", "Desarrollado",
         f"{c('SIGMA_ModeloAuthNAuthZ_v1.0.md')}: JWT, refresh, guards y roles; SSO y RLS como «propuesto»."],
        ["SIG-257", "Elaborar el DFD y señalar los flujos y controles de datos sensibles", "Desarrollado",
         f"{c('SIGMA_DFDDatosSensibles_v1.0.md')}: DFD nivel 0 y 1 con salud y firmas; flujos F-01 a F-12."],
        ["SIG-844", "Validar criterios de aceptación, flujos y errores; registrar evidencias y defectos", "Por probar",
         "A cargo de Geampi. Ver secciones 3 a 5."],
    ], [.8, 2.4, .9, 3.2], tag_cols=(2,))]

    s += [title("2. Correcciones de código que salieron de los documentos"),
          table(["Hallazgo", "Qué cambia", "Estado", "Dónde"], [
        ["I-01 · Webhook RRHH", f"{c('POST /ausencias/sync')} buscaba el DNI sin filtrar por organización. Ahora acepta "
         f"{c('programaCodigo')}; sin él, un DNI en dos organizaciones responde 409. {c('idExternoRrhh')} se busca solo "
         "en las ausencias del trabajador.", "Corregido", c("ausencias-sync.service.ts, .logic.ts, dto")],
        ["B-02 · Tenant", f"Migración 0126: tenant_id NOT NULL, FK, claves compuestas y trigger en "
         f"{c('gas_archivos_originales')} y las 5 {c('retencion_*')}. Con .down.sql.", "Corregido",
         c("drizzle/0126_*.sql, schema, tenant-manifest")],
        ["F-10 · Salud", f"{c('/uploads/ausencias/*')} y {c('/uploads/habilitaciones/*')} (certificados médicos y de "
         f"aptitud) exigen {c('personal:editar')} y la organización activa. Antes daban siempre 404.", "Corregido",
         c("upload-download.service.ts")],
    ], [1.1, 3.6, .9, 1.7], tag_cols=(2,), size=8)]

    s += [title("3. Qué debe validar QA por criterio"), table(["Criterio", "Cómo probarlo", "Resultado esperado"], [
        ["CA-01", f"Abrir el modelo conceptual. Sumar {c('TABLAS_NEGOCIO')} + {c('TABLAS_TENANT_POSTERIORES_A_0117')} en "
         f"{c('tenant-manifest.ts')}. En BD, contar tenant_id nulos en las 6 tablas de 0126.",
         "Organización es la raíz; 61 + 10 = 71 tablas; el diagrama se renderiza; 0 nulos."],
        ["CA-02", "Abrir el mapa de integraciones. Revisar INT-01 a INT-12 y cotejar 3 con el archivo de «Evidencia».",
         "Protocolo, frecuencia y responsable completos; el código confirma lo descrito."],
        ["CA-03", f"Abrir AuthN/AuthZ (secciones 1.2, 1.3, 2.2, 2.3). Cotejar sesión, bcrypt y límite por IP con "
         f"{c('sesiones.ts')}, {c('auth.service.ts')}, {c('limite-login.ts')}.",
         "Los cinco temas presentes; SSO y RLS dicen «propuesto»; 15 min, 7 y 30 días, bcrypt 12, 30 intentos/60 s."],
        ["CA-04", "Abrir el DFD. Revisar niveles 0 y 1 y la tabla F-01 a F-12. Cruzar entidades con las otras vistas.",
         "Datos de salud y firmas marcados; cada flujo con su control; las tres vistas coinciden."],
        ["CA-05", "Revisar nombres, carpeta y la plantilla citada en cada documento.",
         "Convención SIGMA_TipoDocumento_vX.Y cumplida, con la observación OBS-HT14-01."],
        ["Errores", f"Webhook: DNI en dos organizaciones sin {c('programaCodigo')}; código inexistente; {c('personalId')} "
         "de SM con código CV; sin x-api-key; código de más de 20 caracteres.",
         "409 / 404 / 404 / 401 / 400 con el motivo. Ninguna ausencia nueva."],
        ["Flujos", "Webhook con código SM y luego CV, con el mismo idExternoRrhh. Descargar un certificado como "
         "administrador, como gabinete y desde otra organización. Importar un exporte de gases y ejecutar la retención.",
         "Cada ausencia en su organización, la de SM intacta. Descarga 200 / 404 / 404. Original y ejecución con tenant_id."],
    ], [.8, 3.4, 3.1], size=8)]
    s += [p("Ejemplo de datos: DNI ficticio 99999901 creado en SM y CV (personal con programa_origen_id; el trigger pone el "
            "tenant). Sin programaCodigo responde 409; con «SM», 200 y la ausencia queda en SM. Borrar al terminar. "
            "Para el webhook local hace falta RRHH_SYNC_API_KEY de prueba en backend/.env; nunca la de producción.", 8.2, GRAY)]

    s += [title("4. Pruebas del desarrollador (no sustituyen a QA)"), table(["Archivo", "Tipo", "Resultado"], [
        ["ausencias-sync.logic.spec.ts", "Unitaria: DNI único, ausente y en dos organizaciones", r("ausencias-sync.logic.spec.ts")],
        ["upload-download.spec.ts", "HTTP: descargas privadas y certificados de salud", r("upload-download.spec.ts")],
        ["retencion.spec / .http / .integration", "Regresión de retención con tenant_id",
         f"{sum(por[n][0] for n in ('retencion.spec.ts', 'retencion.http.spec.ts', 'retencion.integration.spec.ts'))} de "
         f"{sum(por[n][1] for n in ('retencion.spec.ts', 'retencion.http.spec.ts', 'retencion.integration.spec.ts'))}"],
        ["detectores.spec.ts, archivo-original.integration.spec.ts", "Regresión de importación de gases y original",
         f"{por['detectores.spec.ts'][0] + por['archivo-original.integration.spec.ts'][0]} de "
         f"{por['detectores.spec.ts'][1] + por['archivo-original.integration.spec.ts'][1]}"],
        ["verificacion-0126.json", "Migración en sigma_db local, escrituras con rollback",
         f"{filas_mig} filas, {nulos_mig} nulos, {triggers}/6 triggers, cruce {mig['cruce_rechazado']}"],
    ], [3.0, 3.0, 1.3], size=8)]
    s += [p("Comando: cd backend && npx jest --runInBand ausencias-sync.logic upload-download retencion detectores.spec "
            "archivo-original (necesita DATABASE_URL local). Resultados en qa/sigma/03_Evidencias/SIG-47/jest-ht14.json y "
            "verificacion-0126.json. Sin probar por el desarrollador: 0126 en producción, el webhook con el emisor real de "
            "RRHH y la descarga desde una pantalla (no existe; es por URL). Antes de probar en local: aplicar 0124, 0125 y "
            "0126 (npm run db:migrate -- &lt;archivo&gt;); sin 0124/0125 falla CP-049 por una causa ajena a HT-14.",
            8.2, GRAY, markup=True)]

    s += [title("5. Observaciones y alcance"), recuadro("OBS-HT14-01 · Documental · Baja · Decide: Equipo / PO · Abierta", [
        "<b>Observación.</b> No se recibieron el CSV del catálogo de entregables ni la plantilla oficial de "
        "01_Plantillas_y_Estandares. Los números #63 a #66, la carpeta docs/arquitectura y el prefijo SIGMA son "
        "organización local; la plantilla usada es SIGMA_PlantillaArquitectura_v1.0.md.",
        "<b>Sugerencia.</b> Cuando el equipo entregue el catálogo, cotejar números, carpeta y plantilla y mover los "
        "documentos conservando los enlaces.",
        "<b>Estado actual.</b> CA-05 se da por cumplido con esta observación; no bloquea la revisión del contenido.",
    ], "ambar"), Spacer(1, 6), recuadro("Fuera de alcance de HT-14 (registrar como observación, no como defecto)", [
        "<b>SSO</b> (RF-72 / SIG-143) y <b>RLS</b> (ADR-001 / RNF-19) no están implementados: CA-03 pide documentarlos y "
        "figuran como «propuesto».",
        "<b>Carga</b> de certificados de ausencias y habilitaciones: el módulo se retiró en 0103 y no hay pantalla; solo se "
        "corrigió la descarga. <b>Llave por organización</b> del webhook: queda para RF-85.",
    ], "gris")]

    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.6 * cm,
                            bottomMargin=1.6 * cm, title="Entrega de desarrollo SIG-47", author=RESP)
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

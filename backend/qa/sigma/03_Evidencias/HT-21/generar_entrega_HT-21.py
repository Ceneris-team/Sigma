"""Genera la nota de entrega de desarrollo de HT-21 (SIG-258 a SIG-261) para QA (SIG-845).

Mismo formato que la entrega de SIG-47. Uso, desde esta carpeta:  py generar_entrega_HT-21.py
Lee jest-ht21.json y test-ht21.log de esta misma carpeta.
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
OUT = HERE / "Entrega_desarrollo_HT-21_2026-11-16.pdf"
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
    canvas.drawRightString(w - 1.6 * cm, h - 18, "HT-21 · Para QA (SIG-845)")
    canvas.setStrokeColor(LINE)
    canvas.line(1.6 * cm, 34, w - 1.6 * cm, 34)
    canvas.setFillColor(GRAY)
    canvas.drawString(1.6 * cm, 22, f"Entrega HT-21 · v1.0 · {DATE} · {RESP}, desarrollo")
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
    jest = json.loads((EV / "jest-ht21.json").read_text(encoding="utf-8"))
    por = {Path(r["name"]).name: (sum(a["status"] == "passed" for a in r["assertionResults"]), len(r["assertionResults"]))
           for r in jest["testResults"]}
    aprob, omit, fall = jest["numPassedTests"], jest["numPendingTests"], jest["numFailedTests"]
    suites = jest["numPassedTestSuites"]
    log = (EV / "test-ht21.log").read_text(encoding="utf-8").splitlines()
    oks = sum(1 for l in log if l.startswith("OK"))
    final = next(l for l in log if l.startswith("HT-21"))
    filas = final.split(" de ")[-1].split()[0]
    tablas = next(l for l in log if "RLS y políticas" in l).split("las ")[1].split()[0]

    def r(nombre):
        ok, tot = por[nombre]
        return f"{ok} de {tot}"

    s = [
        p("HT-21 · Implementar el aislamiento por filas en PostgreSQL", 17, BLUE, True),
        p(f"Nota de entrega de desarrollo para QA · Fecha {DATE} · Rama jorge, commit f3f85583 (subido a origin)",
          8.2, GRAY),
        p("Código anterior HT-SA12 · Avance 2 · Plataforma segura y multi-cliente · Depende de HT-20 · QA: Geampi (SIG-845)",
          8.2, GRAY),
        Spacer(1, 8),
    ]
    vfg, vbg = TAGS["azul"]
    vt = Table([[p("LISTO PARA QA", 12, colors.white, True, center=True),
                 p("SIG-258 a SIG-261 están desarrolladas: PostgreSQL aplica el aislamiento por organización con RLS, el "
                   "backend conecta con un rol <b>sin BYPASSRLS</b> y fija el tenant en cada conexión, y la decisión queda "
                   f"en el <b>ADR-006</b>. Sin contexto de tenant, la app ve 0 de {filas} filas. <b>Esto no es un informe "
                   f"de QA:</b> son las pruebas del desarrollador ({aprob} tests y {oks} comprobaciones de RLS en verde) y lo "
                   "necesario para que QA ejecute SIG-845. <b>Falta desplegar en producción.</b>", 8.8, markup=True)]],
               colWidths=[W * .26, W * .74])
    vt.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), colors.HexColor(vfg)),
                            ("BACKGROUND", (1, 0), (1, 0), colors.HexColor(vbg)),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 9),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 9), ("LEFTPADDING", (1, 0), (1, 0), 9)]))
    s += [vt]

    s += [title("1. Subtareas"), table(["Subtarea", "Tarea", "Estado", "Qué se entrega"], [
        ["SIG-258", "Crear políticas RLS en todas las tablas con tenant_id", "Desarrollado",
         f"{c('0127_rls_tenant.sql')} (+ .down): RLS y política {c('tenant_aislamiento')} en {tablas} tablas; sin "
         f"{c('app.tenant_id')}, 0 filas."],
        ["SIG-259", "Configurar SET app.tenant_id por solicitud y una conexión de aplicación sin BYPASSRLS",
         "Desarrollado",
         f"{c('0128_rol_aplicacion_rls.sql')}: roles {c('sigma_app')} y {c('sigma_plataforma')}. "
         f"{c('pools-rls.ts')} fija el tenant en los dos pools; {c('comoPlataforma')} para login, owner y crons."],
        ["SIG-260", "Verificar que una consulta sin contexto no devuelva filas", "Desarrollado",
         f"{c('npm run test:ht21')}: {oks} comprobaciones, también en el workflow de CI."],
        ["SIG-261", "Registrar la decisión en un ADR", "Desarrollado",
         f"{c('SIGMA_ADR006RLSTenant_v1.0.md')}: sustituye la propuesta ADR-001; índice y deuda técnica al día."],
        ["SIG-845", "Validar criterios de aceptación, flujos y errores; registrar evidencias y defectos", "Por probar",
         "A cargo de Geampi. Ver secciones 3 a 5."],
    ], [.8, 2.4, .9, 3.2], tag_cols=(2,))]

    s += [title("2. Fugas entre organizaciones que corta RLS"),
          table(["Endpoint", "Qué pasaba antes", "Estado", "Con RLS"], [
        [c("GET /personal/export"), "Exportaba el personal de todas las organizaciones.", "Corregido",
         "Solo la organización del usuario."],
        [c("GET /personal/proyectos-asignables"), "Un usuario de CV veía 14 proyectos.", "Corregido", "Ve sus 3."],
        [c("GET /monitoreo/fichas/revisadas-mias"), "Usuarios de CV y MINSUR recibían una ficha de SM.", "Corregido",
         "0 fichas."],
        [c("GET /programas"), "Cualquier usuario recibía los 5 espacios.", "Corregido",
         "El suyo; el owner, todos."],
    ], [2.2, 2.6, .9, 1.6], tag_cols=(2,), size=8)]
    s += [p("Hallado al comparar la API como superusuario contra la misma API como sigma_app (648 GET, 6 sesiones, base "
            "local). La corrección ocurre en la base de datos: se activa en producción al conectar como sigma_app.",
            8.2, GRAY)]

    s += [title("3. Qué debe validar QA por criterio"), table(["Criterio", "Cómo probarlo", "Resultado esperado"], [
        ["CA-01", "Contar las tablas con columna tenant_id y las que tienen la política tenant_aislamiento "
         f"({c('pg_policies')}). Correr {c('npm run db:verificar:organizaciones')}.",
         f"Mismo número (local {tablas}; base completa 71). El verificador no lista ninguna tabla «RLS desactivado» ni "
         "«falta la política»."],
        ["CA-02", f"Consultar {c('pg_roles')} para sigma_app y los objetos de los que es dueño. Correr "
         f"{c('npm run db:rol-app')}.", "rolsuper = false, rolbypassrls = false, 0 objetos propios; el script termina "
         "con «HT-21 OK»."],
        ["CA-03", f"Correr {c('npm run test:ht21')}. A mano: conectar como sigma_app y contar {c('proyectos')}; luego "
         f"{c('SET app.tenant_id')} con el id de SM y volver a contar.",
         f"{oks} OK y «0 de N filas». A mano: 0 filas; con el tenant, solo las de SM."],
        ["CA-04", f"Abrir {c('docs/adr/SIGMA_ADR006RLSTenant_v1.0.md')}, el índice de ADR y ADR-001.",
         "Contexto, opciones, decisión, consecuencias y evidencia; ADR-001 marcado como sustituido."],
        ["Errores", f"Como sigma_app: {c('app.tenant_id')} que no es UUID; INSERT de otra organización con tenant "
         "fijado; INSERT, UPDATE y DELETE sin contexto.",
         "Error 22P02 / error 42501 / INSERT rechazado y 0 filas afectadas. Ninguna fila nueva."],
        ["Flujos", "Backend como sigma_app: login de usuarios de SM, CV y MINSUR y del owner; selector de espacios del "
         "owner; los 4 endpoints de la sección 2; crear y borrar un cliente.",
         "Login igual que antes; el owner ve todos los espacios; cada usuario solo su organización; el cliente queda "
         "en su tenant."],
    ], [.8, 3.4, 3.1], size=8)]
    s += [p("Preparación local: aplicar 0127 y 0128 (npm run db:migrate -- &lt;archivo&gt;), poner SIGMA_APP_DB_PASSWORD de "
            "prueba en backend/.env (nunca la de producción) y correr npm run db:rol-app. Para los flujos, levantar el "
            "backend con DATABASE_URL apuntando a sigma_app y DATABASE_URL_ADMIN al usuario anterior. Con DATABASE_URL de "
            "superusuario RLS no se aplica y las pruebas de flujo no son válidas.", 8.2, GRAY, markup=True)]

    s += [title("4. Pruebas del desarrollador (no sustituyen a QA)"), table(["Prueba", "Tipo", "Resultado"], [
        ["test:ht21 (qa-ht21-rls.ts)", "Integración como sigma_app: 0 filas sin contexto por 3 caminos, controles "
         "positivos y de escritura", f"{oks} de {oks}; 0 de {filas} filas"],
        ["contexto-rls.spec.ts", "Unitaria: alcance de tenant y plataforma", r("contexto-rls.spec.ts")],
        ["Regresión jest", "Auth, ausencias, usuarios, retención, programas, configuración, exportación",
         f"{aprob} aprobados, {fall} fallidos ({suites} suites)"],
        ["Comparación API (A/B)", "648 GET como superusuario frente a sigma_app", "15 diferencias, todas explicadas"],
        ["Concurrencia", "300 peticiones simultáneas de 3 organizaciones", "0 con datos de otra"],
        ["Prueba de mutación", "Política alterada para dejar pasar todo", "test:ht21 la detecta"],
        ["Workflow de CI simulado", "Esquema vacío, test:ht20, 0127/0128, test:ht21, verificador", "Todo en verde"],
    ], [2.2, 3.4, 1.7], size=8)]
    s += [p("Comando: cd backend && npm run test:ht21; y npx jest --runInBand src/db src/common src/modules/auth "
            "src/modules/ausencias src/modules/usuarios src/modules/retencion src/modules/programas "
            "src/modules/configuracion-espacio src/modules/monitoreo/exportacion-excel. Resultados en qa/sigma/03_Evidencias/HT-21/test-ht21.log y jest-ht21.json. "
            f"Los {omit} tests omitidos son de qa-hu19-sesion.spec.ts, que se omite sin su configuración. Las pruebas A/B, "
            "de concurrencia y de mutación se ejecutaron a mano el 16/11 con scripts no versionados. Sin probar por el "
            "desarrollador: producción, crons y webhook de RRHH en ejecución real, y la aceptación de invitaciones (la "
            "base local no tiene 0124).", 8.2, GRAY, markup=True)]

    s += [title("5. Observaciones y alcance"), recuadro("OBS-HT21-01 · Funcional · Baja · Decide: Equipo / PO · Abierta", [
        "<b>Observación.</b> Si el owner cambia de espacio solo con la cabecera X-Programa, sin "
        "<i>cambiar-programa</i>, GET /usuarios/invitaciones responde 404: resolverOrganizacion prioriza el programa "
        "del JWT. Antes de RLS ese caso mostraba en silencio las invitaciones de otro programa.",
        "<b>Sugerencia.</b> Que resolverOrganizacion use el programa de la petición para el owner.",
        "<b>Estado actual.</b> El frontend alinea el JWT al entrar a un espacio, así que no ocurre desde la app.",
    ], "ambar"), Spacer(1, 6), recuadro("Fuera de alcance de HT-21 (registrar como observación, no como defecto)", [
        "<b>Despliegue en producción</b>: aplicar 0127 y 0128, correr db:rol-app y pasar DATABASE_URL a sigma_app. "
        "Hasta entonces, producción sigue conectando como antes y RLS no se aplica.",
        "<b>Datos locales previos</b>: db:verificar:organizaciones lista regimenes_laborales (696) y gas_lectura_fuentes "
        "(234) sin organización válida. Ya estaba antes de HT-21; no es un fallo de RLS.",
        "<b>Documento AuthN/AuthZ</b> de HT-14: todavía dice RLS «no implementado»; se actualiza en su próxima versión.",
    ], "gris")]

    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.6 * cm,
                            bottomMargin=1.6 * cm, title="Entrega de desarrollo HT-21", author=RESP)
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

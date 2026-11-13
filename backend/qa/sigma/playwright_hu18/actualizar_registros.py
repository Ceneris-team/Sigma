"""Actualiza los registros compartidos de SIGMA con la ejecución de HU-18 (SIG-78).

Uso, desde esta carpeta:  py actualizar_registros.py
Lee api.xml, playwright.json y las dos regresiones de 03_Evidencias/HU-18.
"""
import hashlib
import json
import re
import xml.etree.ElementTree as ET
from copy import copy
from pathlib import Path

import openpyxl
from docx import Document
from openpyxl.formula.translate import Translator

QA = Path(__file__).resolve().parents[1]
EV = QA / "03_Evidencias" / "HU-18"
HISTORIA = "SIG-78"
FECHA = "13/11/2026"
COMMIT = "3a3ce1a0"
QA_RESP = "Jorge Luis Sacayco Rojas"
TITULO = "Invitar usuarios a la organización"
VERSION = "2.7"

CRITERIOS = [
    "Envío de la invitación por correo con el rol, enlace de un solo uso y vencimiento exacto de 72 horas.",
    "Aceptación con contraseña elegida, inicio de sesión, rol y organización correctos.",
    "Reenvío con enlace nuevo e invalidación del anterior, revocación y permisos entre organizaciones.",
    "Límite de 25 cupos del plan estándar contando invitaciones vigentes, último cupo con solicitudes simultáneas y liberación al revocar o vencer.",
]
SUBTAREA = {1: "SIG-378", 2: "SIG-379", 3: "SIG-380", 4: "SIG-380"}

# (prueba, CA, herramienta, título del caso, resultado esperado)
CASOS = [
    ("test_sig378_correo_con_rol_y_starttls", 1, "API",
     "El correo llega por STARTTLS con organización, enlace, 72 horas, un solo uso y rol asignado",
     "Correo con TLS, organización, enlace con token, «72 horas», «una vez» y el rol Gabinete"),
    ("test_sig378_vigencia_exacta_y_vencimiento", 1, "API",
     "La vigencia persistida es de 259 200 s y el enlace vencido se rechaza",
     "expira_en − emitida_en = 259 200 s; al vencer, consultar y aceptar responden 400 y no se crea la cuenta"),
    ("test_sig379_acepta_clave_inicia_sesion_una_vez", 2, "API",
     "Aceptar con contraseña elegida, una sola vez, e iniciar sesión con el rol y la organización",
     "Clave débil 400; dos aceptaciones simultáneas 204 y 400; reuso 400; login con la clave elegida; /auth/me gabinete en su organización"),
    ("test_sig380_reenvio_y_revocacion", 3, "API",
     "El reenvío emite un enlace nuevo e invalida el anterior; la revocación invalida el vigente",
     "Reenviar 204 con token distinto y 72 h renovadas; anterior 400; revocar 204; revocado 400; reenviar una revocada 409"),
    ("test_sig380_permisos_entre_organizaciones", 3, "API",
     "Un administrador de otra organización, un rol sin permiso o un anónimo no gestionan invitaciones ajenas",
     "Otra organización 403 al emitir y 404 al listar, reenviar o revocar; rol gabinete 403; sin sesión 401; rol owner 400"),
    ("test_sig380_cupo_25_concurrente_revocacion_y_vencimiento", 4, "API",
     "El último cupo se reserva una sola vez y se libera al revocar o vencer",
     "Con 24 ocupados, dos emisiones simultáneas 201 y 409; lleno 409; revocar o vencer libera el cupo (201)"),
    ("SIG-378/379 · emitir en el panel, aceptar, iniciar sesión y rechazar el enlace usado", 2, "UI",
     "Recorrido completo en el navegador: emitir, aceptar con contraseña, entrar y rechazar el enlace usado",
     "Aviso de envío; pantalla «Invitación aceptada»; sesión gabinete en QA18UI sin acceso al panel (403); enlace usado con aviso de no válido"),
    ("SIG-380 · reenviar y revocar desde el panel", 3, "UI",
     "Reenviar y revocar desde el panel invalida los enlaces en el navegador",
     "Aviso de reenvío; enlace anterior no válido; la fila pasa a «Revocada» y el enlace nuevo deja de servir"),
    ("SIG-380 · cupo agotado, rechazo del enlace vencido y liberación de la reserva", 4, "UI",
     "El panel avisa del cupo agotado, rechaza el enlace vencido y libera el cupo",
     "409 con aviso «Se alcanzó el límite de usuarios»; enlace vencido no válido; el reintento responde 201"),
    ("SIG-380 · un administrador no puede abrir el panel de otra organización", 3, "UI",
     "El administrador no abre el panel de usuarios de otra organización",
     "Redirige a /espacios/QA18UI/inicio y no muestra «Invitar usuario»"),
]


def ultima(ws):
    return max(c.row for c in ws["A"] if c.value is not None)


def id_siguiente(ws, prefijo):
    patron = re.compile(re.escape(prefijo) + r"(\d+)$")
    return max((int(m[1]) for c in ws["A"] if (m := patron.fullmatch(str(c.value)))), default=0) + 1


def agregar(ws, valores):
    anterior = ultima(ws)
    fila = anterior + 1
    for col, valor in enumerate(valores, 1):
        c = ws.cell(fila, col)
        base = ws.cell(anterior, col)
        c._style = copy(base._style)
        c.value = (Translator(base.value, origin=base.coordinate).translate_formula(c.coordinate)
                   if valor is None and base.data_type == "f" else valor)
    ws.row_dimensions[fila].height = ws.row_dimensions[anterior].height
    return fila


def guardar(wb, ruta):
    p = wb["Portada"]
    p["B7"] = VERSION
    if "SIG-78" not in str(p["B8"].value):
        p["B8"] = f"{p['B8'].value} · HU-18 invitaciones (SIG-78)"
    wb.calculation.fullCalcOnLoad = True
    wb.save(ruta)


def resultado_resumen(ws, referencia, estado, detalle):
    row = ultima(ws) + 2
    ws.cell(row, 1, f"Resultado por historia · actualización v{VERSION}")
    ws.cell(row + 1, 1, HISTORIA)
    ws.cell(row + 1, 2, f"=COUNTIF({referencia},{ws.cell(row + 1, 1).coordinate})")
    ws.cell(row + 1, 3, estado)
    ws.cell(row + 1, 4, detalle)


def resultados():
    estado = {}
    for tc in ET.parse(EV / "api.xml").getroot().iter("testcase"):
        estado[tc.get("name")] = "Fallido" if tc.find("failure") is not None or tc.find("error") is not None else "Aprobado"
    ui = json.loads((EV / "playwright.json").read_text(encoding="utf-8"))

    def recorrer(s):
        for spec in s.get("specs", []):
            estado[spec["title"]] = "Aprobado" if spec["ok"] else "Fallido"
        for hija in s.get("suites", []):
            recorrer(hija)
    for s in ui["suites"]:
        recorrer(s)
    return estado


def regresion(nombre, config):
    r = json.loads((EV / f"{nombre}.json").read_text(encoding="utf-8"))
    por_archivo = {}
    for s in r["testResults"]:
        n = sum(t["status"] == "failed" for t in s["assertionResults"])
        if n or s["status"] == "failed":
            por_archivo[Path(s["name"]).name] = n
    detalle = ", ".join(f"{k} {v}" for k, v in por_archivo.items()) or "ninguno"
    return {
        "nombre": nombre, "config": config, "ok": r["numPassedTests"], "fallos": r["numFailedTests"],
        "omitidas": r["numPendingTests"], "todo": r["numTodoTests"], "archivos": por_archivo,
        "resumen": (f"{config}: {r['numPassedTests']} aprobadas, {r['numFailedTests']} fallidas, "
                    f"{r['numPendingTests']} omitidas y {r['numTodoTests']} por hacer. Fallos: {detalle}."),
    }


def main():
    estado = resultados()
    faltan = [c[0] for c in CASOS if c[0] not in estado]
    assert not faltan, faltan
    regs = [
        regresion("regresion-default", "Configuración por defecto (sin DATABASE_URL)"),
        regresion("regresion-postgres", "DATABASE_URL=clon de sigma_db con 0124 y 0125"),
    ]
    paths = {
        "casos": QA / "02_Casos_de_Prueba/Casos_de_Prueba.xlsx",
        "evidencias": QA / "03_Evidencias/Registro_de_Evidencias.xlsx",
        "defectos": QA / "04_Defectos/Registro_de_Defectos.xlsx",
        "rtm": QA / "05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx",
    }
    libros = {k: openpyxl.load_workbook(p) for k, p in paths.items()}
    assert not any(c.value == HISTORIA for c in libros["rtm"]["Historias"]["A"]), "HU-18 ya registrada"
    casos = libros["casos"]["Casos de Prueba"]
    hoja_rg = libros["casos"]["Regresión"]
    ev = libros["evidencias"]["Registro"]
    defectos = libros["defectos"]["Defectos"]
    obs = libros["defectos"]["Observaciones"]
    historial = libros["defectos"]["Historial de rondas"]
    rtm = libros["rtm"]["RTM"]
    historias = libros["rtm"]["Historias"]
    cp = max(id_siguiente(casos, "CP-"), id_siguiente(libros["rtm"]["Fuente casos"], "CP-"))
    rq = id_siguiente(rtm, "RQ-")
    rg = id_siguiente(hoja_rg, "RG-")
    oid = id_siguiente(obs, "OBS-")
    did = id_siguiente(defectos, "DEF-")
    req = {n: f"RQ-{rq + n - 1:02d}" for n in range(1, 5)}
    rg_ids = [f"RG-{rg + i:03d}" for i in range(len(regs))]
    def_correo, def_lista = f"DEF-{did:02d}", f"DEF-{did + 1:02d}"
    obs_entorno, obs_huerfanos = f"OBS-{oid:02d}", f"OBS-{oid + 1:02d}"
    por_ca = {n: [] for n in req}
    informes = {"API": "api.html", "UI": "playwright/index.html"}
    herramienta_txt = {"API": "pytest + requests (HTTP real, PostgreSQL y SMTP)", "UI": "Playwright 1.56.1 · Edge"}

    def evidencia(ident, caso, nombre, descripcion, resultado="Aprobado", commit=COMMIT):
        p = EV / nombre
        assert p.is_file() and p.stat().st_size, p
        agregar(ev, [ident, caso, HISTORIA, "Captura" if p.suffix == ".png" else "Informe",
                     descripcion, p.name, p.parent.relative_to(QA).as_posix() + "/",
                     QA_RESP, FECHA, round(p.stat().st_size / 1024, 1),
                     hashlib.sha256(p.read_bytes()).hexdigest(), commit, "Adjuntada", resultado,
                     "Ver diagnóstico del informe" if resultado == "Fallido" else "No aplica"])

    fila_caso = {}
    for i, (prueba, n, herr, titulo, esperado) in enumerate(CASOS, cp):
        ident, e = f"CP-{i:03d}", f"EV-CP-{i:03d}"
        por_ca[n].append(ident)
        fila_caso[prueba] = ident
        res = estado[prueba]
        obtenido = ("El correo no menciona el rol: solo organización, enlace, 72 horas y un solo uso."
                    if res == "Fallido" else "Aserciones verificadas en el informe")
        archivo = "test_hu18.py" if herr == "API" else "hu18.spec.cjs"
        agregar(casos, [ident, HISTORIA, req[n], "Funcional", "Alta",
                        "Administrador e invitado sintéticos", "Migraciones 0124 y 0125; buzón SMTP local con STARTTLS",
                        titulo, "Organizaciones QA18API1-8, QA18UI y QA18OTRA (plan estándar)", esperado, obtenido,
                        res, def_correo if res == "Fallido" else "Ninguno",
                        f"{e}, 03_Evidencias/HU-18/{informes[herr]}", QA_RESP, FECHA,
                        f"{archivo}::{prueba}" if herr == "API" else f"{archivo} · {prueba}",
                        "Local · PostgreSQL 18 desechable · " + herramienta_txt[herr], COMMIT])
        evidencia(e, ident, informes[herr], f"{SUBTAREA[n]} · {titulo}", res)

    cp_correo = fila_caso["test_sig378_correo_con_rol_y_starttls"]
    agregar(defectos, [
        def_correo, "El correo de invitación no indica el rol asignado", HISTORIA, req[1], cp_correo,
        "Alta", "Alta", "Local · PostgreSQL 18 desechable · buzón SMTP con STARTTLS",
        "1. Iniciar sesión como administrador de una organización del plan estándar.\n"
        "2. POST /usuarios/invitaciones con {programa, email, rol: \"gabinete\"} (o «Invitar usuario» en el panel).\n"
        "3. Abrir el mensaje recibido en el buzón SMTP.",
        "El correo indica el rol con el que se invita (Gabinete), además de la organización, el enlace, las 72 horas y el uso único.",
        "Texto: «Te invitaron a unirte a QA18API1 en SIGMA. Abre este enlace para aceptar. Vence en 72 horas y solo se puede usar una vez.» Sin rol; html vacío. La API sí devuelve rol=gabinete y la cuenta se crea con ese rol.",
        f"03_Evidencias/HU-18/api.html · {cp_correo}", QA_RESP, FECHA, "Elliot (SIG-378)", "Abierto", None,
        "Causa: InvitacionesService.emitir llama a AuthCorreoService.enviarInvitacion({ email, organizacion, token }) sin el rol, y la plantilla no lo menciona. "
        "Solución propuesta: pasar la etiqueta del rol y añadirla al texto. Si el PO lee el CA como «la invitación lleva el rol» (verificado), baja a observación.",
        "Reprueba test_sig378_correo_con_rol_y_starttls"])
    agregar(defectos, [
        def_lista, "La regresión del CI falla: los endpoints públicos de invitación no están en la lista blanca",
        HISTORIA, req[2], fila_caso["test_sig379_acepta_clave_inicia_sesion_una_vez"],
        "Media", "Alta", "Local · npm run test:ci (configuración por defecto, la del CI)",
        "1. git checkout qa_jorge (3a3ce1a0).\n2. cd backend && npx jest src/modules/auth/endpoints-publicos.spec.ts.",
        "4 de 4 aprobadas: todo endpoint @Public() nuevo se declara en LISTA_BLANCA y en la lista de escrituras con su credencial.",
        "2 fallidas: aparecen POST /auth/invitaciones/aceptar y POST /auth/invitaciones/consultar sin declarar. En la base eefd08ef pasa 4 de 4.",
        "03_Evidencias/HU-18/regresion-default.html", QA_RESP, FECHA, "Elliot (SIG-379)", "Abierto", None,
        "Causa: ec894260 añadió AceptarInvitacionController con @Public() sin actualizar endpoints-publicos.spec.ts. "
        "Los endpoints sí se autentican con el token del enlace y tienen ThrottlerGuard, así que no es un hueco de seguridad, pero ci.yml (npm run test:ci) queda en rojo. "
        "Solución: añadir ambos endpoints a LISTA_BLANCA y a la lista de escrituras con el comentario «HU-18: su credencial es el token del enlace de invitación».",
        f"Reprueba {rg_ids[0]}"])

    agregar(obs, [obs_entorno, "Regresión", HISTORIA,
                  "La primera regresión con PostgreSQL usó una base creada con drizzle push cuyo migrador se detuvo en 0011: sin el trigger ht20_organizacion de 0117 fallaron 401 pruebas (INSERT INTO programas sin tenant_id), igual que en la base eefd08ef.",
                  "Repetir sobre un clon de sigma_db con 0124 y 0125. Las cifras viejas quedan en 03_Evidencias/HU-18/previa-hu18db/.",
                  QA_RESP, FECHA, "Aceptada", "Entorno", "Menor", "QA", FECHA, FECHA,
                  f"Reemplazada por {rg_ids[1]}. No es un defecto del producto."])
    agregar(obs, [obs_huerfanos, "Regresión", "Transversal",
                  "sigma_db local tiene 234 filas de gas_lectura_fuentes y 660 de regimenes_laborales que violan sus propias FK (al restaurar un volcado las 6 FK no se pueden crear). No es de HU-18.",
                  "Revisar cómo se insertaron (¿session_replication_role=replica?) y limpiar la base local; comprobar que producción no tenga huérfanos.",
                  QA_RESP, FECHA, "Abierta", "Entorno", "Menor", "Dev", None, None,
                  "En el clon de QA se borraron esos huérfanos y se recrearon las 6 FK para dejar el esquema idéntico."])
    obs_retencion = f"OBS-{oid + 2:02d}"
    agregar(obs, [obs_retencion, "Regresión", "Transversal",
                  "retencion.integration.spec.ts › «no permite que la regla de fichas elimine fotos con otra retención; procesa primero las dependencias» falla con base de datos (esperado 2, recibido 1, línea 86). Falla igual en la base eefd08ef, anterior a HU-18 (base-retencion.html).",
                  "Que el PO decida si se corrige ahora o después; el responsable de HU-SA65 revisa si depende de los datos de sigma_db.",
                  QA_RESP, FECHA, "Abierta", "Regresión previa", "Menor", "PO", None, None,
                  "No es de HU-18: reproducido 2 de 2 veces en eefd08ef y en 3a3ce1a0 con el mismo clon."])

    for i, r in enumerate(regs):
        if r["nombre"] == "regresion-default":
            obs_rg = def_lista if r["fallos"] else "Ninguno"
        else:
            obs_rg = f"{def_lista}, {obs_retencion}" if r["fallos"] else "Ninguno"
        agregar(hoja_rg, [rg_ids[i], "Regresión", "Transversal", HISTORIA, "CA-01 a CA-04", "Alta",
                          r["config"], "Usuarios, autenticación, acceso y superficie pública ya cubiertos",
                          "Cierre de SIG-381", obs_rg, "npm run test:ci", "No aplica",
                          "Fallido" if r["fallos"] else "Aprobado", FECHA, QA_RESP, r["resumen"], "Sprint 2",
                          f"03_Evidencias/HU-18/{r['nombre']}.html", obs_entorno if i == 1 else "Ninguna"])
        evidencia(f"EV-HU18-{r['nombre']}", rg_ids[i], f"{r['nombre']}.html", r["resumen"],
                  "Fallido" if r["fallos"] else "Aprobado")
    for nombre, desc in [("captura-api.png", "Extracto de api.html"), ("captura-playwright.png", "Extracto de playwright/index.html"),
                         ("captura-regresion-default.png", regs[0]["resumen"]), ("captura-regresion-postgres.png", regs[1]["resumen"])]:
        evidencia(f"EV-HU18-{nombre[:-4]}", "Varios", nombre, desc,
                  "Fallido" if ("api" in nombre or "regresion" in nombre) and ("Fallos: ninguno" not in desc) else "Aprobado")

    total = len(CASOS)
    aprobados = sum(estado[c[0]] == "Aprobado" for c in CASOS)
    evidencia("EV-HU18-base-retencion", rg_ids[1], "base-retencion.html",
              "Base eefd08ef, retencion.integration.spec.ts: 10 aprobadas, 1 fallida (fallo previo a HU-18)", "Fallido", "eefd08ef")
    agregar(historial, ["Ronda 1", HISTORIA, FECHA, COMMIT, total, aprobados, total - aprobados, 0, 2, 0, 3,
                         "03_Evidencias/HU-18/", f"Primera ejecución. {def_correo}, {def_lista}, {obs_entorno}, {obs_huerfanos}, {obs_retencion}"])
    for n, criterio in enumerate(CRITERIOS, 1):
        ids = por_ca[n]
        fallidos = [c for c in ids if c == cp_correo]
        estado_rq = "Fallido" if fallidos else "Aprobado"
        agregar(rtm, [req[n], criterio, f"HU-18 · CA-{n:02d}", HISTORIA, SUBTAREA[n], "Alta",
                      ", ".join(ids), None, None, estado_rq,
                      def_correo if fallidos else (def_lista if n == 2 else "Ninguno"),
                      "Ninguna", ", ".join(rg_ids)])
    agregar(historias, [HISTORIA, "HU-18", TITULO, "Plataforma segura y multi-cliente", "En curso",
                        "SIG-378 Por hacer (DEF-19), SIG-379 En curso (DEF-20), SIG-380 Listo",
                        "SIG-381 Listo", ", ".join(req.values()), *([None] * 8),
                        f"{def_correo} (SIG-378): el correo no indica el rol; {def_lista} (SIG-379): endpoints-publicos.spec.ts falla en el CI. "
                        + regs[0]["resumen"] + " " + regs[1]["resumen"],
                        "qa_jorge 3a3ce1a0 (jorge); no está en develop ni en origin/develop."])
    for c in CASOS:
        agregar(libros["rtm"]["Fuente casos"], [fila_caso[c[0]], HISTORIA, estado[c[0]]])
    for d in (def_correo, def_lista):
        agregar(libros["rtm"]["Fuente defectos"], [d, HISTORIA, "Abierto"])
    resultado_resumen(libros["casos"]["Resumen"], "'Casos de Prueba'!B:B", "Fallido" if aprobados < total else "Aprobado",
                      f"{aprobados} de {total}")
    resultado_resumen(libros["defectos"]["Resumen"], "Defectos!C:C", "2 abiertos",
                      f"{def_correo} Alta, {def_lista} Media; {obs_entorno} entorno resuelta, {obs_huerfanos} entorno abierta, {obs_retencion} regresión previa")
    for k, wb in libros.items():
        guardar(wb, paths[k])
        verificado = openpyxl.load_workbook(paths[k])
        assert verificado.calculation.fullCalcOnLoad
        marcadores = re.compile(r"\[(?:Proyecto|CLAVE|ID|dd/mm/aaaa|Historia \d+)\]", re.I)
        for ws in verificado:
            nuevos = (str(c.value) for row in ws for c in row if c.value and HISTORIA in str(c.value))
            assert not any(marcadores.search(t) for t in nuevos), ws.title
            for parte in (ws.oddHeader, ws.oddFooter):
                for lado in (parte.left, parte.center, parte.right):
                    assert not marcadores.search(lado.text or ""), ws.title
        verificado.close()

    plan = QA / "01_Plan_de_Pruebas"
    d = Document(plan / "SIGMA_PlanDePruebas_v2.1.docx")
    for row in d.tables[0].rows:
        k = row.cells[0].text
        if k == "Versión":
            row.cells[1].paragraphs[0].runs[0].text = "2.2"
        if k == "Fecha":
            row.cells[1].paragraphs[0].runs[0].text = f"{FECHA} · HU-18 invitaciones (SIG-78) y alcance consolidado anterior"
    for section in d.sections:
        for part in (section.header, section.footer, section.first_page_footer):
            for p in part.paragraphs:
                for run in p.runs:
                    nuevo = run.text.replace("v2.1", "v2.2").replace("SIG-229 · Página", "SIG-229, SIG-78 · Página")
                    if nuevo != run.text:
                        run.text = nuevo
    api_ok = sum(estado[c[0]] == "Aprobado" for c in CASOS if c[2] == "API")
    ui_ok = sum(estado[c[0]] == "Aprobado" for c in CASOS if c[2] == "UI")
    for valores in [
        ("HU-18 / SIG-78", "Funcional API y concurrencia", "pytest", "Local, PostgreSQL 18 y SMTP STARTTLS", f"{api_ok} de 6", "Fallido" if api_ok < 6 else "Aprobado"),
        ("HU-18 / SIG-78", "Flujos UI", "Playwright", "Edge, Next :30078, API :30178", f"{ui_ok} de 4", "Aprobado" if ui_ok == 4 else "Fallido"),
        ("HU-18 / SIG-78", "Regresión", "Jest", "Por defecto y clon de sigma_db", "2 corridas", f"{regs[0]['fallos']} y {regs[1]['fallos']} fallos"),
    ]:
        for celda, valor in zip(d.tables[1].add_row().cells, valores):
            celda.text = valor
    d.add_heading("Alcance HU 18 Invitar usuarios a la organización", level=1)
    d.add_paragraph("SIG-378 a SIG-381 · Plataforma San Martin · Ejecución local en qa_jorge, commit 3a3ce1a0.")
    d.add_heading("Entra en este plan", level=2)
    for c in CRITERIOS:
        d.add_paragraph(c)
    d.add_heading("Cobertura agregada por QA", level=2)
    d.add_paragraph("pytest verifica HTTP real, filas en PostgreSQL y correos capturados por un buzón SMTP local con STARTTLS, "
                    "incluidas dos aceptaciones y dos emisiones simultáneas sobre el último cupo. Playwright recorre panel, correo y aceptación.")
    for r in regs:
        d.add_paragraph(r["resumen"])
    d.add_heading("Queda fuera", level=2)
    d.add_paragraph("Entrega en Gmail real, producción, planes distintos del estándar, navegadores distintos de Edge y carga.")
    d.add_paragraph(f"Trazabilidad: {', '.join(req.values())}. Defectos: {def_correo}, {def_lista}. Observaciones: {obs_entorno}, {obs_huerfanos}, {obs_retencion}.")
    destino = plan / "SIGMA_PlanDePruebas_v2.2.docx"
    d.save(destino)
    doc = Document(destino)
    assert sum(row.cells[0].text == "HU-18 / SIG-78" for row in doc.tables[1].rows) == 3
    salida = {"cp": [f"CP-{i:03d}" for i in range(cp, cp + total)], "rq": req, "rg": rg_ids,
              "def": [def_correo, def_lista], "obs": [obs_entorno, obs_huerfanos, obs_retencion],
              "aprobados": aprobados, "total": total, "regresion": regs,
              "casos": [{"id": fila_caso[c[0]], "prueba": c[0], "ca": c[1], "herramienta": c[2], "titulo": c[3], "estado": estado[c[0]]} for c in CASOS]}
    (EV / "resultado.json").write_text(json.dumps(salida, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in salida.items() if k not in ("casos", "regresion")}, ensure_ascii=False))


if __name__ == "__main__":
    main()

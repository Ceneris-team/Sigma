"""Actualiza los registros compartidos de SIGMA con la ejecución de SIG-229."""
import hashlib
import json
import re
from copy import copy
from pathlib import Path

import openpyxl
from docx import Document
from openpyxl.formula.translate import Translator

QA = Path(__file__).resolve().parents[1]
EV = QA / "03_Evidencias" / "SIG-229"
HISTORIA = "SIG-229"
FECHA = "13/11/2026"
COMMIT = "90ea5cbe"
QA_RESP = "Jorge Luis Sacayco Rojas"
TITULO = "Gestionar la seguridad de contraseña y sesión"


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
        c.value = Translator(base.value, origin=base.coordinate).translate_formula(c.coordinate) if valor is None and base.data_type == "f" else valor
    ws.row_dimensions[fila].height = ws.row_dimensions[anterior].height
    return fila


def guardar(wb, ruta):
    p = wb["Portada"]
    p["A2"] = "Plataforma San Martin · tablero SIG"
    p["B7"] = "2.6"
    p["B8"] = f"{FECHA} · {p['B8'].value.split(' · ', 1)[-1]} · HU-19 seguridad de sesión (SIG-229)"
    wb.calculation.fullCalcOnLoad = True
    wb.save(ruta)


def resultado_resumen(ws, referencia, estado_col, detalle):
    # Anexo a la tabla histórica sin desplazar referencias de los otros bloques.
    row = ultima(ws) + 2
    ws.cell(row, 1, "Resultado por historia · actualización v2.6")
    ws.cell(row + 1, 1, HISTORIA)
    ws.cell(row + 1, 2, f'=COUNTIF({referencia},{ws.cell(row+1,1).coordinate})')
    ws.cell(row + 1, 3, estado_col)
    ws.cell(row + 1, 4, detalle)


def main():
    datos = json.loads((EV / "resultado.json").read_text(encoding="utf-8"))
    assert len(datos["casos"]) == 28 and all(c["estado"] == "Aprobado" for c in datos["casos"])
    paths = {
        "casos": QA / "02_Casos_de_Prueba/Casos_de_Prueba.xlsx",
        "evidencias": QA / "03_Evidencias/Registro_de_Evidencias.xlsx",
        "defectos": QA / "04_Defectos/Registro_de_Defectos.xlsx",
        "rtm": QA / "05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx",
    }
    libros = {k: openpyxl.load_workbook(p) for k, p in paths.items()}
    assert not any(c.value == HISTORIA for c in libros["rtm"]["Historias"]["A"])
    casos = libros["casos"]["Casos de Prueba"]
    regresion = libros["casos"]["Regresión"]
    ev = libros["evidencias"]["Registro"]
    obs = libros["defectos"]["Observaciones"]
    historial = libros["defectos"]["Historial de rondas"]
    rtm = libros["rtm"]["RTM"]
    historias = libros["rtm"]["Historias"]
    cp, rq, rg, oid = (id_siguiente(ws, p) for ws, p in (
        (casos, "CP-"), (rtm, "RQ-"), (regresion, "RG-"), (obs, "OBS-")))
    req = {n: f"RQ-{rq+n-1:02d}" for n in range(1, 5)}
    por_ca = {n: [] for n in req}
    capturas = {"API": "EV-SIG229_captura-api.png", "UI": "EV-SIG229_captura-playwright.png"}
    informes = {"API": "EV-SIG229_jest-api.html", "UI": "playwright/index.html"}

    def evidencia(ident, caso, nombre, descripcion, estado="Aprobado", commit=COMMIT):
        p = EV / nombre
        assert p.is_file() and p.stat().st_size
        agregar(ev, [ident, caso, HISTORIA, "Captura" if p.suffix == ".png" else "Informe",
                     descripcion, p.name, p.parent.relative_to(QA).as_posix() + "/",
                     QA_RESP, FECHA, round(p.stat().st_size / 1024, 1),
                     hashlib.sha256(p.read_bytes()).hexdigest(), commit, "Adjuntada", estado,
                     "Ver diagnóstico del informe" if estado == "Fallido" else "No aplica"])

    for i, c in enumerate(datos["casos"], cp):
        ident = f"CP-{i:03d}"
        e = f"EV-CP-{i:03d}"
        n = c["ca"]
        por_ca[n].append(ident)
        herramienta = c["herramienta"]
        agregar(casos, [ident, HISTORIA, req[n], "Funcional", "Alta", "Usuario de prueba",
                        "Migración 0123 y servicios QA locales", c["titulo"], "Identidad sintética",
                        c["titulo"], "Aserciones verificadas en el informe", c["estado"], "Ninguno",
                        f"{e}, 03_Evidencias/SIG-229/{informes[herramienta]}", QA_RESP, FECHA,
                        f"{c['archivo']} · {c['id']}", "Local · sigma_db", COMMIT])
        evidencia(e, ident, informes[herramienta], f"{c['id']} · {c['titulo']}")

    obs_id = f"OBS-{oid:02d}"
    agregar(obs, [obs_id, ", ".join(por_ca[4][-2:]), HISTORIA,
                  "Playwright agotó la espera por alertas genéricas y por el evento load al abrir el espacio.",
                  "Acotar las alertas al formulario y verificar navegación y sesión HTTP.", QA_RESP, FECHA,
                  "Aceptada", "Automatización QA", "Menor", "QA", FECHA, FECHA,
                  "Corregida en 90ea5cbe. CP-SIG229-23 y CP-SIG229-24 aprobados en la reprueba."])
    obs_api = f"OBS-{oid+1:02d}"
    agregar(obs, [obs_api, por_ca[1][0], HISTORIA,
                  "El alta de usuarios esperó un bloqueo de PostgreSQL durante la siembra de gases. En la siguiente corrida, el buzón conservaba mensajes de una corrida anterior.",
                  "Ejecutar en serie y filtrar el buzón por inicio de ejecución.", QA_RESP, FECHA,
                  "Aceptada", "Entorno y automatización QA", "Menor", "QA", FECHA, FECHA,
                  "Repetición en serie con filtro de correos: 22 de 22 casos API aprobados."])
    datos["obs_api"] = obs_api
    (EV / "resultado.json").write_text(json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    rg_ids = []
    for i, r in enumerate(datos["regresion"], rg):
        ident = f"RG-{i:03d}"
        rg_ids.append(ident)
        estado = "Fallido" if r["fallos"] else "Aprobado"
        archivo = f"EV-SIG229_regresion-{r['modo']}.html"
        agregar(regresion, [ident, "Regresión", "Transversal", HISTORIA, "CA-01 a CA-04", "Alta",
                           r["config"], "Estrategia JWT, login y clientes existentes", "Cierre de SIG-229",
                           "Ninguno de la HU", "npm run test:ci", "No aplica", estado, FECHA,
                           QA_RESP, r["resumen"], "Sprint 2", f"03_Evidencias/SIG-229/{archivo}",
                           r.get("observacion", "Ninguno")])
        evidencia(f"EV-SIG229-{r['modo']}", ident, archivo, r["resumen"], estado)
    for k, nombre in capturas.items():
        evidencia(f"EV-SIG229-{k}", "Varios", nombre, f"Extracto del informe {informes[k]}")
    for r in datos["regresion"]:
        evidencia(f"EV-SIG229-captura-{r['modo']}", "Transversal", f"EV-SIG229_captura-regresion-{r['modo']}.png", r["resumen"], "Fallido" if r["fallos"] else "Aprobado")
    evidencia("EV-SIG229-base", "Transversal", "EV-SIG229_regresion-base.html", datos["nota_base"],
              "Fallido" if "Se reprodujo" in datos["nota_base"] else "Aprobado", "e4055ce6")
    evidencia("EV-SIG229-captura-base", "Transversal", "EV-SIG229_captura-regresion-base.png", datos["nota_base"],
              "Fallido" if "Se reprodujo" in datos["nota_base"] else "Aprobado", "e4055ce6")
    agregar(historial, ["Reprueba", HISTORIA, FECHA, COMMIT, 28, 28, 0, 0, 0, 0, 2,
                         "03_Evidencias/SIG-229/", f"Reprueba y consolidación. {obs_id}, {obs_api}"])
    for n, criterio in enumerate(datos["criterios"], 1):
        agregar(rtm, [req[n], criterio, f"HU-19 · CA-{n:02d}", HISTORIA, HISTORIA, "Alta",
                      ", ".join(por_ca[n]), None, None, "Aprobado", "Ninguno",
                      obs_id if n == 4 else "Ninguna", ", ".join(rg_ids)])
    agregar(historias, [HISTORIA, "HU-19", TITULO, "Plataforma segura y multi-cliente",
                       "Listo (propuesto)", "SIG-226, SIG-227 y SIG-228 Listo",
                       "SIG-229 Listo (propuesto)", ", ".join(req.values()), *([None]*8),
                       "Criterios aprobados. " + datos["nota_regresion"] + " " + datos["nota_base"],
                       "qa/correcciones 90ea5cbe y jorge f5f88633. Pendiente de integración en develop."])
    for i in range(cp, cp + 28):
        agregar(libros["rtm"]["Fuente casos"], [f"CP-{i:03d}", HISTORIA, "Aprobado"])
    resultado_resumen(libros["casos"]["Resumen"], "'Casos de Prueba'!B:B", "Aprobado", "28 de 28")
    resultado_resumen(libros["defectos"]["Resumen"], "Defectos!C:C", "0 abiertos", "2 observaciones de QA resueltas")
    for k, wb in libros.items():
        guardar(wb, paths[k])
        verificado = openpyxl.load_workbook(paths[k])
        assert verificado.calculation.fullCalcOnLoad
        for ws in verificado:
            assert ws.max_row > 0
            marcadores = re.compile(r"\[(?:Proyecto|CLAVE|ID|dd/mm/aaaa|Historia \d+)\]", re.I)
            nuevos = (str(c.value) for row in ws for c in row if c.value and HISTORIA in str(c.value))
            assert not any(marcadores.search(t) for t in nuevos), ws.title
            for parte in (ws.oddHeader, ws.oddFooter):
                for lado in (parte.left, parte.center, parte.right):
                    assert not marcadores.search(lado.text or ""), ws.title
        verificado.close()

    plan = QA / "01_Plan_de_Pruebas"
    d = Document(plan / "SIGMA_PlanDePruebas_v2.0.docx")
    for row in d.tables[0].rows:
        k = row.cells[0].text
        if k == "Versión":
            row.cells[1].paragraphs[0].runs[0].text = "2.1"
        if k == "Fecha":
            row.cells[1].paragraphs[0].runs[0].text = f"{FECHA} · HU-19 seguridad de sesión (SIG-229) y alcance consolidado anterior"
    for section in d.sections:
        for part in (section.header, section.footer, section.first_page_footer):
            for p in part.paragraphs:
                for run in p.runs:
                    anterior = run.text
                    nuevo = anterior.replace("SIGMA · Plan", "Plataforma San Martin · Plan").replace("v2.0", "v2.1").replace("SIG-34 · Página", "SIG-34, SIG-229 · Página")
                    if nuevo != anterior:
                        run.text = nuevo
    for valores in [
        ("HU-19 / SIG-229", "Funcional API", "Jest", "Local, sigma_db", "22 de 22", "Aprobado"),
        ("HU-19 / SIG-229", "Flujos UI", "Playwright", "Edge y SMTP local", "6 de 6", "Aprobado"),
        ("HU-19 / SIG-229", "Regresión", "Jest", "Por defecto y perfil QA", "2 corridas", datos["nota_regresion"]),
    ]:
        for celda, valor in zip(d.tables[1].add_row().cells, valores):
            celda.text = valor
    d.add_heading("Alcance HU 19 Seguridad de contraseña y sesión", level=1)
    d.add_paragraph("SIG-226 a SIG-229 · Plataforma San Martin · Ejecución local en qa/correcciones, commit 90ea5cbe.")
    d.add_heading("Entra en este plan", level=2)
    for c in datos["criterios"]:
        d.add_paragraph(c)
    d.add_heading("Cobertura agregada por QA", level=2)
    d.add_paragraph("Jest verifica HTTP real y control de acceso. Playwright recorre recuperación, renovación y cierre global. El buzón local captura el correo mediante STARTTLS.")
    for r in datos["regresion"]:
        d.add_paragraph(r["resumen"])
    d.add_paragraph(datos["nota_base"])
    d.add_heading("Queda fuera", level=2)
    d.add_paragraph("Entrega en Gmail, producción, navegadores distintos de Edge y rendimiento bajo carga.")
    d.add_paragraph(f"Trazabilidad: {', '.join(req.values())}. Observación de automatización resuelta: {obs_id}.")
    destino = plan / "SIGMA_PlanDePruebas_v2.1.docx"
    d.save(destino)
    doc = Document(destino)
    assert sum(row.cells[0].text == "HU-19 / SIG-229" for row in doc.tables[1].rows) == 3
    assert "SIG-229" in doc.sections[0].footer.paragraphs[0].text
    print("Registros actualizados", f"CP-{cp:03d} a CP-{cp+27:03d}", req, obs_id, rg_ids)


if __name__ == "__main__":
    main()

"""Registra la ronda 3 de HU-40 (25/11/2026): correcciones en qa/correcciones y regresión en verde.

Uso, desde esta carpeta:  py -3 registrar_reprueba_HU-40.py
Es idempotente: si un ID ya existe, reescribe su fila. Reutiliza las funciones de registrar_HU-40.py.
"""
import hashlib
import json
from copy import copy
from pathlib import Path

import openpyxl

QA = Path(__file__).resolve().parent.parent
R3 = QA / "03_Evidencias/HU-40/reprueba_2026-11-25"
F, RESP, H = "25/11/2026", "Jorge Luis Sacayco Rojas", "HU-40"
C = "02d4a6d2"
RAMA = "qa/correcciones 02d4a6d2 (qa_jorge 8a689490 integrada en 7853bb6f + 7 correcciones)"
COMMITS = ("434eb9d4 roles de prueba, 051c3944 politica-modulos, 6d986989 qa-ht03, d5998936 cita del O2 y gas sin unidad, "
           "c573eec4 crons de HU-40 en CP-050, 94c62014 OBS-83, 02d4a6d2 tiempos límite")


def resumen(ruta):
    j = json.loads(ruta.read_text(encoding="utf-8"))
    return {"ok": j["numPassedTests"], "fallos": j["numFailedTests"], "omitidas": j["numPendingTests"], "suites": j["numFailedTestSuites"]}


def ultima(ws):
    r = ws.max_row
    while r > 1 and all(c.value is None for c in ws[r]):
        r -= 1
    return r


def fila(ws, clave):
    for row in ws.iter_rows(min_row=2):
        if row[0].value == clave:
            return row[0].row
    raise KeyError(clave)


def agregar(ws, valores):
    try:
        r = fila(ws, valores[0])
    except KeyError:
        r = ultima(ws) + 1
    for i, v in enumerate(valores, 1):
        c = ws.cell(r, i, v)
        if ws.cell(r - 1, i).has_style:
            c._style = copy(ws.cell(r - 1, i)._style)
    return r


def portada(ws, version, texto):
    for row in ws.iter_rows():
        if row[0].value == "Versión":
            row[1].value = version
        if row[0].value == "Fecha de elaboración":
            row[1].value = f"{F} · {texto}"


def guardar(wb, ruta):
    wb.calculation.fullCalcOnLoad = True
    wb.save(ruta)
    print("ok", ruta.name)


sin, con, env = (resumen(R3 / n) for n in ("Regresion_sin-base.json", "Regresion_con-base.json", "Jest_HU-40_con-env.json"))
assert sin["fallos"] == con["fallos"] == env["fallos"] == 0 and env["ok"] == 28, (sin, con, env)
OMIT = (f"{sin['omitidas']} omitidas a propósito: qa-hu19-sesion 22, qa-ht03 11 (ya omitidas en aislado), cola-trabajos.redis 6 (sin REDIS_URL) "
        "y 1 en qa-hu08, qa-hu02, lmp, identidad y notificaciones (sin sus variables de base desechable).")

# ───────────────────────── 02 Casos de prueba
ruta = QA / "02_Casos_de_Prueba/Casos_de_Prueba.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["Casos de Prueba"]
r = fila(ws, "CP-203")
ws.cell(r, 11, "Ronda 2 (24/11): 28 de 28 sin SMTP_* y 27 de 28 con ellos (OBS-83). Ronda 3 (25/11, qa/correcciones 94c62014): la prueba usa un "
               "doble de configuración y da 28 de 28 también con SMTP_* del .env.")
ws.cell(r, 13, "Ninguno (OBS-83 cerrada)")
ws.cell(r, 16, F)
ws.cell(r, 19, f"8a689490 (ronda 2); {RAMA} (ronda 3)")
ws = wb["Regresión"]
agregar(ws, ["RG-098", "Reprueba", "CP-203", H, "RQ-76 a RQ-78", "Media",
             "Las 5 suites de HU-40 en una sola ejecución de Jest con SMTP_* del .env en el proceso (la configuración que fallaba en RG-095).",
             "Cierra OBS-83.", "Tras cambios en notificaciones-organizacion.", "OBS-83",
             "node qa/sigma/scripts_hu40/jest-hu40.mjs (sin QA_HU40_SIN_SMTP)", "Aprobado con observación", "Aprobado", F, RESP,
             f"{env['ok']} de 28 con SMTP_*; notificaciones.spec.ts también 15 de 15 con SMTP ficticio y sin SMTP (94c62014).",
             "Sprint 3", "EV-HU40-19, EV-HU40-20, EV-HU40-23", "Ninguno"])
for rg, que, cual, ev, res in [
    ("RG-099", f"Jest completo sin DATABASE_URL en el shell, en serie, sobre {RAMA}", "Repite RG-096 tras corregir OBS-80, OBS-83 y los timeouts.", "EV-HU40-21", sin),
    ("RG-100", f"Jest completo con DATABASE_URL=sigma_qa_hu40 (migrada a 02d4a6d2), en serie, sobre {RAMA}", "Repite RG-097 tras las mismas correcciones.", "EV-HU40-22", con),
]:
    agregar(ws, [rg, "Regresión", "Transversal", H, "CA-01 a CA-03", "Alta",
                 f"{que}: {res['ok']} aprobadas, {res['fallos']} fallidas, {res['omitidas']} omitidas.", cual, "Al cierre de sprint.",
                 "OBS-73, OBS-80, OBS-83", "npx jest --ci --runInBand", "Aprobado con fallos ajenos", "Aprobado", F, RESP,
                 f"0 fallos y 0 suites caídas. {OMIT} Correcciones: {COMMITS}.", "Sprint 3", ev, "Ninguno"])
rs = wb["Resumen"]
rs.cell(fila(rs, H), 4, "6 de 6 (CP-198 a CP-203); regresión en verde el 25/11 en las dos configuraciones (RG-099, RG-100); OBS-84 y OBS-85 no bloquean")
portada(wb["Portada"], "3.6", "HU-40 ronda 3: RG-098 a RG-100, regresión en verde")
guardar(wb, ruta)

# ───────────────────────── 03 Evidencias
ruta = QA / "03_Evidencias/Registro_de_Evidencias.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["Registro"]
for ev, caso, tipo, que, archivo in [
    ("EV-HU40-19", "RG-098", "Informe", "Reporte HTML de Jest de las 5 suites de HU-40 con SMTP_* del .env: 28 de 28.", "Jest_HU-40_con-env.html"),
    ("EV-HU40-20", "RG-098", "Log", "Salida JSON de la misma corrida, 28 de 28.", "Jest_HU-40_con-env.json"),
    ("EV-HU40-21", "RG-099", "Log", f"Regresión completa sin DATABASE_URL sobre qa/correcciones: {sin['ok']} aprobadas, 0 fallidas.", "Regresion_sin-base.json"),
    ("EV-HU40-22", "RG-100", "Log", f"Regresión completa con sigma_qa_hu40 sobre qa/correcciones: {con['ok']} aprobadas, 0 fallidas.", "Regresion_con-base.json"),
    ("EV-HU40-23", "RG-098", "Captura", "Resumen del reporte de Jest de HU-40 con SMTP_*: 28 de 28.", "EV-HU40-23_captura-jest-con-env.png"),
    ("EV-HU40-24", "RG-099", "Captura", "Resumen de la regresión por defecto: 1914 aprobadas, 0 fallidas, 43 omitidas.", "EV-HU40-24_captura-regresion-sin-base.png"),
    ("EV-HU40-25", "RG-100", "Captura", "Resumen de la regresión con base: 1914 aprobadas, 0 fallidas, 43 omitidas.", "EV-HU40-25_captura-regresion-con-base.png"),
]:
    b = (R3 / archivo).read_bytes()
    agregar(ws, [ev, caso, H, tipo, que, archivo, "03_Evidencias/HU-40/reprueba_2026-11-25/", RESP, F, f"{len(b) / 1024:.1f}",
                 hashlib.sha256(b).hexdigest(), C, "Adjuntada", "Aprobado", "No aplica: el caso aprobó."])
portada(wb["Portada"], "3.3", "HU-40 ronda 3: EV-HU40-19 a EV-HU40-25")
guardar(wb, ruta)

# ───────────────────────── 04 Defectos
ruta = QA / "04_Defectos/Registro_de_Defectos.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["Observaciones"]


def obs(clave, estado, resolucion, cierre=True):
    r = fila(ws, clave)
    ws.cell(r, 8, estado)
    if cierre:
        ws.cell(r, 13, F)
    ws.cell(r, 14, resolucion)


obs("OBS-80", "Cerrada", f"Corregida el 25/11 en qa/correcciones: {COMMITS}. Todo fue de las pruebas, no del producto. Regresión "
    f"{sin['ok']}/0 por defecto y {con['ok']}/0 con base (RG-099, RG-100).")
obs("OBS-73", "Cerrada", "25/11: detectores.spec.ts con 30 s por hook y CP-HU23-13 con 600 s (02d4a6d2). La regresión en serie ya no da timeouts.")
obs("OBS-83", "Cerrada", "Corregida el 25/11 en qa/correcciones 94c62014: la prueba usa un doble de configuración. 28 de 28 con SMTP_* (RG-098).")
obs("OBS-81", "Abierta", "25/11: las 4 integraciones usan nombres válidos (434eb9d4) y pasan. Sigue el riesgo del producto: la tabla roles no tiene "
    "la regla de roles_tenant, aunque hoy ningún código de producto crea roles fuera de ROLES_BASE.", cierre=False)
obs("OBS-82", "Abierta", "25/11: CP-HU16-01 y CP-048 ahora esperan 400 sin unidad y siguen exigiendo que no se escriba nada (d5998936). Falta que el PO "
    "confirme el cambio de 404 a 400.", cierre=False)
hr = wb["Historial de rondas"]
r = next((x[0].row for x in hr.iter_rows(min_row=2) if x[0].value == "Ronda 3" and x[1].value == H), ultima(hr) + 1)
for i, v in enumerate(["Ronda 3", H, F, RAMA, "1", "1", "0", "0", "0", "0", "0", "EV-HU40-19 a EV-HU40-25",
                       f"Correcciones de pruebas en qa/correcciones (OBS-80, OBS-83, OBS-73). Jest de HU-40 28/28 con SMTP_*; regresión "
                       f"{sin['ok']}/0 por defecto y {con['ok']}/0 con base, {sin['omitidas']} omitidas a propósito."], 1):
    hr.cell(r, i, v)._style = copy(hr.cell(2, i)._style)
rs = wb["Resumen"]
rs.cell(fila(rs, H), 4, "Sin defectos del producto; OBS-83 cerrada (94c62014); OBS-84 y OBS-85 (PO) abiertas, no bloquean")
portada(wb["Portada"], "3.5", "HU-40 ronda 3: OBS-73, OBS-80 y OBS-83 cerradas")
guardar(wb, ruta)

# ───────────────────────── 05 RTM
ruta = QA / "05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["RTM"]
for rq in ("RQ-76", "RQ-77", "RQ-78"):
    ws.cell(fila(ws, rq), 13, "RG-095 a RG-100")
ws = wb["Historias"]
r = fila(ws, H)
ws.cell(r, 17, f"No aplica: la historia pasa (6 de 6 casos, 0 defectos). Regresión en verde el 25/11 en las dos configuraciones ({sin['ok']}/0) "
               "tras las correcciones de qa/correcciones (OBS-73, OBS-80 y OBS-83 cerradas). OBS-84 y OBS-85 (PO) abiertas, no bloquean.")
ws.cell(r, 18, "Sí: e3fc68cf y c01fcb88 en origin/develop. Correcciones de pruebas en qa/correcciones 434eb9d4..02d4a6d2, sin push.")
portada(wb["Portada"], "3.5", "HU-40 ronda 3: regresión en verde")
guardar(wb, ruta)
print("sin", sin, "con", con, "env", env)

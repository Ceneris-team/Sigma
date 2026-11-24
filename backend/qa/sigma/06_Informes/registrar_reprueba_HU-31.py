"""Registra la ronda 2 de HU-31 (reprueba de DEF-22, 24/11/2026) en los libros de QA.

Uso, desde esta carpeta:  py -3 registrar_reprueba_HU-31.py
Es idempotente: si un ID ya existe, reescribe su fila.
"""
import hashlib
import json
from copy import copy
from pathlib import Path

import openpyxl

QA = Path(__file__).resolve().parent.parent
R2 = QA / "03_Evidencias/HU-31/reprueba_2026-11-24"
F, C, RESP = "24/11/2026", "04b87280", "Jorge Luis Sacayco Rojas"


def resumen(nombre):
    j = json.loads((R2 / nombre).read_text(encoding="utf-8"))
    por = {}
    for s in j["testResults"]:
        n = sum(a["status"] == "failed" for a in s["assertionResults"])
        if n:
            por[Path(s["name"].replace(chr(92), "/")).name] = n
    return {"ok": j["numPassedTests"], "fallos": j["numFailedTests"], "omitidas": j["numPendingTests"], "archivos": por}


def desglose(r):
    return ", ".join(f"{k.replace('.spec.ts', '')} {v}" for k, v in sorted(r["archivos"].items(), key=lambda x: -x[1]))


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


def agregar(ws, valores, modelo=None):
    try:
        r = fila(ws, valores[0])
    except KeyError:
        r = ultima(ws) + 1
    m = modelo or r - 1
    for i, v in enumerate(valores, 1):
        c = ws.cell(r, i, v)
        if ws.cell(m, i).has_style:
            c._style = copy(ws.cell(m, i)._style)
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


jd, jc = resumen("DEF-22_endpoints-publicos.json"), resumen("Reprueba_con-base.json")
assert (jd["ok"], jd["fallos"], jc["ok"], jc["fallos"]) == (4, 0, 23, 0), (jd, jc)
sin = resumen("Regresion_sin-base.json")
assert "endpoints-publicos.spec.ts" not in sin["archivos"], sin
con = resumen("Regresion_con-base.json") if (R2 / "Regresion_con-base.json").exists() else None
if con:
    assert "endpoints-publicos.spec.ts" not in con["archivos"], con
ajenos_sin = {k: v for k, v in sin["archivos"].items() if k != "qa-hu31-integridad.spec.ts"}

# 02 Casos de prueba
ruta = QA / "02_Casos_de_Prueba/Casos_de_Prueba.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["Regresión"]
agregar(ws, ["RG-091", "Reprueba", "Transversal", "SIG-92", "RQ-68", "Media",
             "Las 2 pruebas de endpoints-publicos.spec.ts que fallaban en RG-080 y RG-081: POST /verificar-documento/:token está en "
             "LISTA_BLANCA y en el arreglo de los públicos que escriben.",
             "Cierra DEF-22 (el CI quedaba en rojo el 20/11).", "Tras cada endpoint @Public() nuevo y al cierre de sprint.", "DEF-22",
             "npx jest --runTestsByPath src/modules/auth/endpoints-publicos.spec.ts", "Fallido", "Aprobado", F, RESP,
             "Corregido en e3fc68cf (serujos). 4 de 4 sin DATABASE_URL (configuración del CI) y 4 de 4 con sigma_qa_hu31. "
             "El decorador sigue @Public() (CA-3).", "Sprint 3", "EV-HU31-11, EV-HU31-12, EV-HU31-13", "Ninguno"])
agregar(ws, ["RG-092", "Reprueba", "CP-175 a CP-186", "SIG-92", "RQ-66 a RQ-69", "Alta",
             "Suite de HU-31 (qa-hu31-integridad.spec.ts), la de Josmer (integridad-custodia.integration.spec.ts) y la lista blanca, "
             "con sigma_qa_hu31, sobre el código integrado.",
             "El servicio de HU-31 cambió después de 98f036fe: c01fcb88 le añadió IdentidadService y la marca de identidad al PDF.",
             "Tras cambios en cadenas-custodia y al cierre de sprint.", "OBS-79",
             "npx jest --runInBand --runTestsByPath (endpoints-publicos, qa-hu31-integridad, integridad-custodia)", "Aprobado", "Aprobado",
             F, RESP,
             "23 de 23 con sigma_qa_hu31. Antes, 15 de 19 fallaron en qa-hu31-integridad.spec.ts porque la prueba usaba el constructor "
             "anterior (OBS-79); QA la actualizó. La identidad se aplica antes del hash: CA-1 sigue cumpliendo.",
             "Sprint 3", "EV-HU31-14 a EV-HU31-17", "Ninguno"])
agregar(ws, ["RG-093", "Regresión", "Transversal", "SIG-92", "CA-01 a CA-03", "Alta",
             f"Jest completo sin DATABASE_URL en el shell (las suites que cargan backend/.env usan sigma_db), en serie: {sin['ok']} "
             f"aprobadas, {sin['fallos']} fallidas, {sin['omitidas']} omitidas.",
             "Repite RG-080 sobre el código integrado (04b87280).", "Al cierre de sprint.", "OBS-79, OBS-80",
             "npx jest --ci --runInBand", "Fallido", "Aprobado con fallos ajenos", F, RESP,
             f"endpoints-publicos 0 fallos (DEF-22 cerrado). qa-hu31-integridad {sin['archivos'].get('qa-hu31-integridad.spec.ts', 0)}: "
             f"la corrida empezó antes de actualizar la prueba (OBS-79; 23 de 23 después, RG-092). Ajenos a HU-31 (OBS-80): {desglose({'archivos': ajenos_sin})}.",
             "Sprint 3", "EV-HU31-18", "OBS-59 (sigma_db sin migrar), OBS-80"])
if con:
    agregar(ws, ["RG-094", "Regresión", "Transversal", "SIG-92", "CA-01 a CA-03", "Alta",
                 f"Jest completo con DATABASE_URL=sigma_qa_hu31 (migrada a 04b87280), en serie: {con['ok']} aprobadas, {con['fallos']} "
                 f"fallidas, {con['omitidas']} omitidas.",
                 "Repite RG-081 sobre el código integrado (04b87280).", "Al cierre de sprint.", "OBS-80",
                 "npx jest --ci --runInBand", "Fallido",
                 "Aprobado" if not con["fallos"] else "Aprobado con fallos ajenos", F, RESP,
                 "endpoints-publicos y qa-hu31-integridad sin fallos." + (f" Ajenos a HU-31 (OBS-80): {desglose(con)}." if con["fallos"] else ""),
                 "Sprint 3", "EV-HU31-19", "OBS-80" if con["fallos"] else "Ninguno"])
wb["Resumen"].cell(fila(wb["Resumen"], "SIG-92"), 4, "12 de 12; DEF-22 cerrado el 24/11 (RG-091 a RG-094)")
portada(wb["Portada"], "3.4", "HU-31 (SIG-92) ronda 2: RG-091 a RG-094 cierran DEF-22")
guardar(wb, ruta)

# 03 Evidencias
ruta = QA / "03_Evidencias/Registro_de_Evidencias.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["Registro"]
evs = [
    ("EV-HU31-11", "RG-091", "Captura", "Reporte de la reprueba de DEF-22 sin DATABASE_URL: endpoints-publicos.spec.ts 4 de 4.",
     "EV-HU31-11_captura-reprueba-DEF-22.png"),
    ("EV-HU31-12", "RG-091", "Informe", "Reporte HTML de Jest de endpoints-publicos.spec.ts sin DATABASE_URL, 4 de 4.",
     "DEF-22_endpoints-publicos_reporte.html"),
    ("EV-HU31-13", "RG-091", "Log", "Salida JSON de Jest de endpoints-publicos.spec.ts sin DATABASE_URL, 4 de 4.", "DEF-22_endpoints-publicos.json"),
    ("EV-HU31-14", "RG-092", "Captura", "Reprueba con sigma_qa_hu31: 23 de 23 (resumen y primeras 10 filas).", "EV-HU31-14_captura-reprueba-con-base.png"),
    ("EV-HU31-15", "RG-092", "Informe", "Reporte HTML de Jest con sigma_qa_hu31: lista blanca, integridad y HU-31, 23 de 23.", "Reprueba_con-base_reporte.html"),
    ("EV-HU31-16", "RG-092", "Log", "Salida JSON de Jest con sigma_qa_hu31 en serie, 23 de 23.", "Reprueba_con-base.json"),
    ("EV-HU31-17", "RG-092", "Log", "Salida de consola de la corrida con sigma_qa_hu31 (incluye la corrida previa con 15 fallos, OBS-79).", "Reprueba_con-base.log"),
    ("EV-HU31-18", "RG-093", "Log", f"Regresión completa sin DATABASE_URL: JSON de Jest ({sin['ok']} aprobadas, {sin['fallos']} fallidas).",
     "Regresion_sin-base.json"),
]
if con:
    evs.append(("EV-HU31-19", "RG-094", "Log", f"Regresión completa con sigma_qa_hu31: JSON de Jest ({con['ok']} aprobadas, {con['fallos']} fallidas).",
                "Regresion_con-base.json"))
for ev, caso, tipo, que, archivo in evs:
    b = (R2 / archivo).read_bytes()
    falla = caso in ("RG-093", "RG-094") and "fallidas" in que and not que.endswith(" 0 fallidas).")
    agregar(ws, [ev, caso, "SIG-92", tipo, que, archivo, "03_Evidencias/HU-31/reprueba_2026-11-24/", RESP, F, f"{len(b) / 1024:.1f}",
                 hashlib.sha256(b).hexdigest(), C, "Adjuntada", "Aprobado",
                 "Fallos ajenos a HU-31 (OBS-80) y la prueba desactualizada (OBS-79)." if falla else "No aplica: el caso aprobó."])
portada(wb["Portada"], "3.1", f"HU-31 (SIG-92) ronda 2: EV-HU31-11 a {evs[-1][0]}")
guardar(wb, ruta)

# 04 Defectos
ruta = QA / "04_Defectos/Registro_de_Defectos.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["Defectos"]
r = fila(ws, "DEF-22")
ws.cell(r, 16, "Cerrado")
ws.cell(r, 17, F)
ws.cell(r, 18, "Causa: 98f036fe añadió VerificarDocumentoController con @Public() y no lo declaró en LISTA_BLANCA de "
               "backend/src/modules/auth/endpoints-publicos.spec.ts (mismo patrón de DEF-20). Corrección: ac8725fe (SIG-273, 20/11) lo añadió a "
               "LISTA_BLANCA, pero lo excluyó con un filtro de la prueba de los públicos que escriben; e3fc68cf (serujos, 23/11) quitó el filtro "
               "y lo puso en el arreglo esperado. El endpoint sigue @Public() (CA-3). Ronda 2 (24/11, 04b87280): 4 de 4 sin DATABASE_URL y con "
               "sigma_qa_hu31, y 0 fallos de endpoints-publicos en la regresión completa. Ningún commit cita SIG-436 (OBS-74).")
ws.cell(r, 19, "RG-080, RG-081; reprueba RG-091 a RG-094")
ws = wb["Observaciones"]
m = fila(ws, "OBS-74")
ws.cell(m, 14, "No bloquea el cierre de HU-31. 24/11: la corrección de DEF-22 llegó en e3fc68cf, cuyo mensaje cita SIG-274 a SIG-276 y "
               "SIG-406 a SIG-408, no SIG-436.")
agregar(ws, ["OBS-79", "CP-175", "SIG-92",
             "c01fcb88 añadió IdentidadService como primer parámetro de CadenasCustodiaService y la marca de identidad al PDF de la cadena. "
             "qa-hu31-integridad.spec.ts seguía con el constructor anterior y fallaba 15 de 19 («this.db.select is not a function»). "
             "No es un defecto del producto.",
             "Cuando cambie un constructor, actualizar también las suites de QA que lo instancian (Josmer lo hizo en integridad-custodia).",
             RESP, F, "Cerrada", "Prueba desactualizada", "Baja", "QA", None, F,
             "QA actualizó el constructor en qa_jorge: 23 de 23 con sigma_qa_hu31 (RG-092). La identidad se aplica antes del hash: CA-1 se mantiene."],
        modelo=m)
texto_80 = f"Por defecto: {desglose({'archivos': ajenos_sin})}."
if con:
    texto_80 += f" Con sigma_qa_hu31: {desglose(con) or 'sin fallos'}."
agregar(ws, ["OBS-80", "RG-093", "SIG-92",
             "La regresión completa sobre 04b87280 tiene fallos en archivos ajenos a HU-31 (no tocan cadenas-custodia ni la lista blanca). " + texto_80,
             "Atribuirlos: los insert en programas apuntan a sigma_db sin migrar (OBS-59); el resto, a e3fc68cf y c01fcb88 o a la carga (OBS-73). "
             "Que el PO decida si se corrigen ahora.",
             RESP, F, "Abierta", "Entorno", "Media", "QA", None, None, "No bloquea el cierre de HU-31."],
        modelo=m)
agregar(wb["Historial de rondas"], [
    "Ronda 2", "SIG-92", F, "04b87280 (corrección en e3fc68cf)", "4", "4", "0", "0", "0", "1", "2", f"EV-HU31-11 a {evs[-1][0]}",
    "Reprueba de DEF-22: RG-091 4 de 4 en las dos configuraciones; RG-092 23 de 23 con base tras actualizar la prueba de QA (OBS-79); "
    f"regresión completa {sin['ok']}/{sin['fallos']} por defecto" + (f" y {con['ok']}/{con['fallos']} con base" if con else "")
    + ", fallos ajenos a HU-31 (OBS-80). Playwright no se repitió: la pantalla no cambió."])
rs = wb["Resumen"]
r = fila(rs, "SIG-92")
rs.cell(r, 3, "0 abiertos")
rs.cell(r, 4, "DEF-22 cerrado el 24/11 (e3fc68cf); OBS-69 a OBS-74 y OBS-80 abiertas, no bloquean; OBS-79 cerrada")
portada(wb["Portada"], "3.3", "HU-31 (SIG-92) ronda 2: DEF-22 cerrado; OBS-79 y OBS-80")
guardar(wb, ruta)

# 05 RTM
ruta = QA / "05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["RTM"]
for rq in ("RQ-66", "RQ-67", "RQ-68", "RQ-69"):
    ws.cell(fila(ws, rq), 13, "RG-080 a RG-082, RG-091 a RG-094" if con else "RG-080 a RG-082, RG-091 a RG-093")
r = fila(ws, "RQ-68")
ws.cell(r, 11, "DEF-22 (cerrado 24/11)")
ws.cell(r, 12, "Funciona sin sesión; DEF-22 cerrado (RG-091: lista blanca 4 de 4 en las dos configuraciones); sin límite de peticiones (OBS-71).")
ws = wb["Historias"]
r = fila(ws, "SIG-92")
ws.cell(r, 5, "Listo (propuesto)")
ws.cell(r, 6, "SIG-434, SIG-435 y SIG-436 Listo")
ws.cell(r, 7, "SIG-437 Listo")
ws.cell(r, 17, "Pasa. Los 3 criterios cumplen (12 de 12 casos) y DEF-22 quedó cerrado el 24/11 (e3fc68cf): RG-091 4 de 4 en las dos "
                "configuraciones; RG-092 23 de 23 con sigma_qa_hu31. La regresión completa tiene fallos ajenos a HU-31 (OBS-80). "
                "OBS-69 a OBS-74 abiertas, no bloquean.")
ws.cell(r, 18, "qa_jorge 04b87280 (incluye origin/develop c01fcb88; corrección en e3fc68cf, serujos 23/11/2026).")
wb["Fuente defectos"].cell(fila(wb["Fuente defectos"], "DEF-22"), 3, "Cerrado")
portada(wb["Portada"], "3.3", "HU-31 (SIG-92) ronda 2: DEF-22 cerrado; RQ-66 a RQ-69 aprobados")
guardar(wb, ruta)
print("sin base:", sin["ok"], sin["fallos"], sin["omitidas"], desglose(sin))
if con:
    print("con base:", con["ok"], con["fallos"], con["omitidas"], desglose(con))

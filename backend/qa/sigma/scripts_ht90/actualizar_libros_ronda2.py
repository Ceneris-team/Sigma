"""Ronda 2 de HT-90 (SIG-828) en los libros de QA de sigma. Uso: py actualizar_libros_ronda2.py

Reprueba CP-029 a CP-033 sobre jorge (cfd66684), cierra DEF-08 a DEF-12, suma
OBS-45 a OBS-48, EV-CP-029 a EV-CP-033 y EV-HT90-01/02, y la ronda en el historial.
"""
import hashlib
import json
from copy import copy
from pathlib import Path

import openpyxl

QA = Path(__file__).resolve().parent.parent
EVD = QA / "03_Evidencias" / "HT-90"
FECHA = "11/11/2026"
COMMIT = "cfd66684"
QUIEN = "Jorge Luis Sacayco Rojas"
SUITES = "qa-ht90-privacidad-ia.spec.ts; qa-ht90-flujos.spec.ts; qa-cp-ia.spec.ts"
EVID = "03_Evidencias/HT-90/reporte-qa.html; 03_Evidencias/HT-90/jest.json"


def reg(nombre):
    r = json.loads((EVD / nombre).read_text(encoding="utf-8"))
    return r["numTotalTests"], r["numPassedTests"], r["numFailedTests"], r["numPendingTests"], r["numTodoTests"]


def miles(n):
    return f"{n:,}".replace(",", " ")


CT, CP_, CF, CPE, CTD = reg("regresion-total-con-bd.json")
ST, SP, SF, SPE, STD = reg("regresion-total-sin-bd.json")
JT, JP, JF, _, _ = reg("jest.json")
REG_TXT = (f"Regresión del backend con base: {miles(CP_)} de {miles(CT)} aprobadas, {CF} fallida{'s' if CF != 1 else ''}"
           + (" (qa-hu23-flota.spec.ts: 1, timeout de la prueba de volumen CP-HU23-13; no es de HT-90, OBS-49)" if CF else "")
           + f", {CTD} todo; sin base: {miles(SP)} aprobadas, {miles(SPE)} omitidas, {SF} fallidas.")


def kb(p):
    return round(p.stat().st_size / 1024, 1)


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def guardar(wb, ruta):
    wb.calculation.fullCalcOnLoad = True
    wb.save(ruta)
    print("guardado", ruta.relative_to(QA))


def fila_de(ws, ident):
    for row in ws.iter_rows(min_col=1, max_col=1):
        if row[0].value == ident:
            return row[0].row
    raise KeyError(ident)


def primera_vacia(ws):
    r = ws.max_row
    while r > 1 and all(ws.cell(r, c).value in (None, "") for c in range(1, 4)):
        r -= 1
    return r + 1


def copiar_estilo(ws, desde, hasta):
    for c in range(1, ws.max_column + 1):
        o, d = ws.cell(desde, c), ws.cell(hasta, c)
        if o.has_style:
            d._style = copy(o._style)


def poner(ws, fila, cab, valores):
    hdr = {ws.cell(cab, c).value: c for c in range(1, ws.max_column + 1)}
    for k, v in valores.items():
        ws.cell(fila, hdr[k]).value = v


def portada(wb):
    ws = wb["Portada"]
    b8 = ws["B8"].value or ""
    if "HT-90" not in b8:
        ws["B8"].value = b8.replace("HT-92 y HT-88", "HT-92, HT-88 y HT-90 (ronda 2)")


# ── Casos de prueba ─────────────────────────────────────────────────────────
ruta = QA / "02_Casos_de_Prueba" / "Casos_de_Prueba.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["Casos de Prueba"]
obtenidos = {
    "CP-029": ("No sale ningún nombre ni el número de equipo; PERSONA-1 estable; la respuesta vuelve con los nombres reales. Ronda 2: 4 pruebas en verde.", "Ninguno"),
    "CP-030": ("Ronda 2: ningún nombre sale. Monitorista y acompañante se registran como PERSONA-n; las justificaciones no viajan y la pregunta del chat se reduce a un tema de una lista cerrada. 6 pruebas en verde, sin it.failing.", "DEF-08, DEF-09 (cerrados)"),
    "CP-031": ("Ronda 2: la justificación no viaja (se omite entera, más estricto que recortarla). 1 prueba en verde, sin it.failing.", "DEF-10 (cerrado)"),
    "CP-032": ("Ronda 2: existe programas.ia_habilitada (migración 0114, por defecto false). Con la IA apagada no hay llamada, responde el motor de reglas y no se lee ni escribe la caché. 5 pruebas en verde.", "DEF-11 (cerrado)"),
    "CP-033": ("Ronda 2: el historial no se envía; si no se pueden leer los nombres del registro no se envía nada. 2 pruebas en verde, sin it.failing.", "DEF-12 (cerrado)"),
}
for cp, (obt, dfc) in obtenidos.items():
    poner(ws, fila_de(ws, cp), 1, {
        "Resultado obtenido": obt, "Estado": "Aprobado", "Defecto": dfc, "Evidencia": EVID,
        "Ejecutado por": QUIEN, "Fecha": FECHA, "Test automatizado": SUITES, "Entorno": "Local", "Commit probado": COMMIT,
    })
ws = wb["Regresión"]
for rg, dfc in {"RG-006": None, "RG-011": "DEF-08, DEF-09", "RG-012": "DEF-10", "RG-013": "DEF-11", "RG-014": "DEF-12"}.items():
    f = fila_de(ws, rg)
    v = {"Resultado regresión": "Aprobado", "Fecha": FECHA, "Ejecutado por": QUIEN, "Sprint": "Sprint 2",
         "Evidencia": "03_Evidencias/HT-90/reporte-qa.html",
         "Fallos de entorno": "Regresión con base: 1 timeout de volumen de HU-23 (CP-HU23-13, OBS-49); no afecta a este caso." if CF else "Ninguno",
         "Script (qa/automatizacion)": SUITES,
         "Observación": f"Ronda 2, {COMMIT}: {JP} de {JT} pruebas de HT-90 en verde, sin it.failing"
                        + (f"; {dfc} cerrado." if dfc else ".") + " " + REG_TXT}
    if dfc:
        v["Resultado previo 07/10/2026"] = "Fallido"
    poner(ws, f, 1, v)
portada(wb)
guardar(wb, ruta)

# ── Defectos y observaciones ────────────────────────────────────────────────
ruta = QA / "04_Defectos" / "Registro_de_Defectos.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["Defectos"]
cierres = {
    "DEF-08": "Causa: monitorista y acompañante viajaban en null pero no se registraban como seudónimos. Solución: 80c8e404 y 0dcaefe7 los registran como PERSONA-n, y las justificaciones y la pregunta libre ya no viajan.",
    "DEF-09": "Causa: ocultar() usaba split(real). Solución: 0dcaefe7 reconoce el nombre completo, el de pila y el apellido sin distinguir mayúsculas. Hoy ningún texto libre usa ocultar() (OBS-45).",
    "DEF-10": "Solución: las justificaciones se omiten enteras antes de enviar (más estricto que recortarlas), igual que el texto del evento de alarma.",
    "DEF-11": "Solución: a0aa38a1 agrega programas.ia_habilitada (migración 0114, por defecto false), el interruptor en Detalles del espacio y la consulta antes de llamar al proveedor; si la consulta falla, se toma como apagada.",
    "DEF-12": "Solución: 0dcaefe7 registra los nombres del registro antes de preguntar, no envía historial y, si no puede leer los nombres, no envía nada.",
}
for d, txt in cierres.items():
    poner(ws, fila_de(ws, d), 1, {"Estado": "Cerrado", "Fecha cierre": FECHA,
                                  "Asignado a": "Jareth (a0aa38a1, 80c8e404); 0dcaefe7",
                                  "Comentarios / resolución": txt + f" Reprueba ronda 2 ({COMMIT}): en verde."})
ws = wb["Observaciones"]
nuevas = [
    ["OBS-45", "CP-030", "SIG-828", "Seudonimos.ocultar() ya no lo usa ningún código de producción: la protección real es no enviar texto libre. El comentario de seudonimizarHechos dice que ocultar «los cambia (DEF-08)» y ocultar no reconoce un nombre escrito sin tilde (José / jose).",
     "Corregir el comentario y, si ocultar se vuelve a usar, normalizar tildes o retirarlo.", QUIEN, FECHA, "Abierta", "Mejora", "Baja", "Dev"],
    ["OBS-46", "CP-032", "SIG-828", "Sin clave de IA en el servidor, analisisGuardado lee la caché aunque el programa tenga la IA apagada: puede mostrar un análisis de IA anterior. No envía nada al proveedor.",
     "Comprobar ia_habilitada también sin proveedor, o mostrar solo análisis por reglas.", QUIEN, FECHA, "Abierta", "Mejora", "Baja", "Dev"],
    ["OBS-47", "CP-030", "SIG-828", "El chat recibe solo un tema de una lista cerrada (pico, TWA, alarmas…), sin la pregunta ni el historial: no sigue el hilo ni entiende preguntas fuera de la lista. Es el costo de no enviar texto libre.",
     "Que el PO confirme que acepta esa limitación del chat.", QUIEN, FECHA, "Abierta", "Decisión del PO", "Media", "PO"],
    ["OBS-48", "CP-032", "SIG-828", "No se probó en pantalla el interruptor de IA de Detalles del espacio ni su efecto en producción: main no incluye 0dcaefe7 (develop sí).",
     "Al desplegar, aplicar la migración 0114 y correr el humo RG-006 con la IA encendida y apagada.", QUIEN, FECHA, "Abierta", "Confirmación", "Baja", "QA"],
    ["OBS-49", "Regresión", "HU-23", "La prueba de volumen CP-HU23-13 (qa-hu23-flota.spec.ts, 714 240 lecturas) está al borde de su límite de 240 s: en cfd66684 falló en la regresión y sola (269 s); en 2d06fb1a, con el mismo código de producción, pasó en 235 s. Depende de la carga de la base local; no es de HT-90.",
     "Que el PO decida si se corrige ahora o después: subir el límite de la prueba o reducir su volumen, y medir el tiempo de flota por separado.", QUIEN, FECHA, "Abierta", "Decisión del PO", "Baja", "PO"],
]
hdr_obs = [ws.cell(1, c).value for c in range(1, ws.max_column + 1)]
existentes = {ws.cell(r, 1).value for r in range(2, ws.max_row + 1)}
for o in nuevas:
    if o[0] in existentes:
        continue
    r = primera_vacia(ws)
    copiar_estilo(ws, r - 1, r)
    for c, v in enumerate(o, 1):
        ws.cell(r, c).value = v
ws = wb["Historial de rondas"]
if not any(ws.cell(r, 2).value == "SIG-828" and ws.cell(r, 1).value == "Ronda 2" for r in range(2, ws.max_row + 1)):
    r = primera_vacia(ws)
    copiar_estilo(ws, r - 1, r)
    for c, v in enumerate(["Ronda 2", "SIG-828", FECHA, COMMIT, 5, 5, 0, 0, 0, 5, 5,
                           "EV-CP-029 a EV-CP-033, EV-HT90-01 a EV-HT90-03",
                           f"Reprueba de HT-90 sobre jorge (a0aa38a1, 80c8e404 y 0dcaefe7). DEF-08 a DEF-12 cerrados. {REG_TXT}"], 1):
        ws.cell(r, c).value = v
portada(wb)
guardar(wb, ruta)

# ── Evidencias ──────────────────────────────────────────────────────────────
ruta = QA / "03_Evidencias" / "Registro_de_Evidencias.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["Registro"]
html, js, png = EVD / "reporte-qa.html", EVD / "jest.json", EVD / "EV-CP-029_captura-informe-jest.png"
con, sin = EVD / "regresion-total-con-bd.json", EVD / "regresion-total-sin-bd.json"
sola = EVD / "regresion-hu23-13-sola.json"
filas = [
    ["EV-CP-029", "CP-029", "SIG-828", "Informe HTML", f"Ronda 2: {JP} de {JT} pruebas de HT-90 en verde (flujo normal sin nombres). Captura: {png.name}.", f"{html.name}; {png.name}", "03_Evidencias/HT-90/", kb(html), sha(html)],
    ["EV-CP-030", "CP-030", "SIG-828", "Informe HTML", "Ronda 2: nombres en textos libres y en la pregunta no salen (DEF-08, DEF-09 cerrados).", html.name, "03_Evidencias/HT-90/", kb(html), sha(html)],
    ["EV-CP-031", "CP-031", "SIG-828", "Informe HTML", "Ronda 2: la justificación de 2000 caracteres no viaja (DEF-10 cerrado).", html.name, "03_Evidencias/HT-90/", kb(html), sha(html)],
    ["EV-CP-032", "CP-032", "SIG-828", "Log", "Ronda 2: con ia_habilitada en false no hay llamada, responde reglas y no se usa la caché (DEF-11 cerrado).", js.name, "03_Evidencias/HT-90/", kb(js), sha(js)],
    ["EV-CP-033", "CP-033", "SIG-828", "Informe HTML", "Ronda 2: el historial no se envía aunque falle la carga del registro (DEF-12 cerrado).", html.name, "03_Evidencias/HT-90/", kb(html), sha(html)],
    ["EV-HT90-01", "Regresión", "SIG-828", "Log", f"Backend completo con base, en serie: {miles(CP_)} de {miles(CT)}, {CF} fallida{"s" if CF != 1 else ""} (OBS-49), {CTD} todo.", con.name, "03_Evidencias/HT-90/", kb(con), sha(con)],
    ["EV-HT90-02", "Regresión", "SIG-828", "Log", f"Backend completo sin base: {miles(SP)} aprobadas, {miles(SPE)} omitidas, {SF} fallidas.", sin.name, "03_Evidencias/HT-90/", kb(sin), sha(sin)],
    ["EV-HT90-03", "Regresión", "SIG-828", "Log", "CP-HU23-13 sola en cfd66684: falla por timeout (269 s contra 240 s). En 2d06fb1a pasó en 235 s (OBS-49).", sola.name, "03_Evidencias/HT-90/", kb(sola), sha(sola)],
]
existentes = {ws.cell(r, 1).value for r in range(2, ws.max_row + 1)}
for f in filas:
    if f[0] in existentes:
        continue
    r = primera_vacia(ws)
    copiar_estilo(ws, r - 1, r)
    regresion = f[1] == "Regresión"
    falla = regresion and (CF or SF)
    vals = f[:7] + [QUIEN, f"{FECHA} 16:10", f[7], f[8], COMMIT, "Adjuntada",
                    "No aplica" if regresion else "Aprobado",
                    ("Timeout de la prueba de volumen CP-HU23-13 (HU-23), por carga de la base local; no es de HT-90 (OBS-49)." if (falla and f[0] != "EV-HT90-02") else "No aplica: la regresión pasa.") if regresion else "No aplica: el caso aprobó."]
    for c, v in enumerate(vals, 1):
        ws.cell(r, c).value = v
portada(wb)
guardar(wb, ruta)

# ── RTM ─────────────────────────────────────────────────────────────────────
ruta = QA / "05_Matriz_Trazabilidad_RTM" / "Matriz_de_Trazabilidad_RTM.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["RTM"]
rtm = {
    "RQ-23": ("DEF-08, DEF-09, DEF-12 (cerrados)", "Ronda 2: ningún nombre sale, tampoco en textos libres ni en el historial (no se envían). OBS-45."),
    "RQ-24": ("DEF-10 (cerrado)", "Ronda 2: las justificaciones se omiten enteras, más estricto que recortarlas."),
    "RQ-25": ("DEF-11 (cerrado)", "Ronda 2: programas.ia_habilitada (0114); con la IA apagada, solo reglas y sin caché. OBS-46, OBS-48."),
}
for rq, (dfc, obs) in rtm.items():
    poner(ws, fila_de(ws, rq), 1, {"Estado de ejecución": "Aprobado", "Defectos": dfc, "Observación": obs})
ws = wb["Historias"]
poner(ws, fila_de(ws, "SIG-828"), 1, {
    "Épica": "Por confirmar", "Estado en tablero": "En revisión",
    "Subtarea: casos": "SIG-759 a SIG-762: Listo", "Subtarea: ejecución": "SIG-828: Listo",
    "Por qué no pasa": "Sin defectos abiertos (DEF-08 a DEF-12 cerrados en la ronda 2). Esperan al PO: OBS-14 (autorización contractual), OBS-47 y OBS-49 (timeout de volumen de HU-23 en la regresión, no es de HT-90).",
    "Código en dev": "Sí: a0aa38a1, 80c8e404 y 0dcaefe7 en develop; main no incluye 0dcaefe7",
})
portada(wb)
guardar(wb, ruta)
print(REG_TXT)

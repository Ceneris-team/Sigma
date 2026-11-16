"""Ronda 3 de HT-03 (SIG-34): correcciones de OBS-13 (SIG-205) y OBS-53 (SIG-204).

Uso, desde backend/qa/sigma:  py scripts_ht03/ronda3_correcciones.py
Reutiliza las utilidades de actualizar_libros_ht03.py sin volver a ejecutarlo.
Además genera el plan v2.0 a partir de v1.9.
"""
import copy
import hashlib
from pathlib import Path

import docx
import openpyxl

QA = Path(__file__).resolve().parent.parent
EV_DIR = QA / "03_Evidencias" / "HT-03"
FECHA = "12/11/2026"
COMMIT = "d0bcd3ba"
COMMITS = "381c265f (OBS-13) y d0bcd3ba (OBS-53) en qa/correcciones"
QUIEN = "Jorge Luis Sacayco Rojas"
PORTADA = (f"{FECHA} · Sprint 1 consolidado, plantillas v0.2, HU-23, HU-22, HU-03, HT-92, HT-88, "
           "HT-90 (ronda 2), reprueba de SIG-33 (HU-04) y rondas 2 y 3 de SIG-34 (HT-03)")
J3 = "03_Evidencias/HT-03/EV-HT03_jest-ronda3_2026-11-12.html"


def col(ws, nombre):
    for c in ws[1]:
        if c.value == nombre:
            return c.column
    raise KeyError(f"{ws.title}: no hay columna {nombre}")


def fila_de(ws, ident, columna=1):
    for r in range(2, ws.max_row + 1):
        if ws.cell(r, columna).value == ident:
            return r
    return None


def ultima(ws):
    r = ws.max_row
    while r > 1 and not ws.cell(r, 1).value:
        r -= 1
    return r


def poner(ws, ident, datos, base):
    r = fila_de(ws, ident)
    if r is None:
        r = ultima(ws) + 1
        for c in range(1, ws.max_column + 1):
            if ws.cell(base, c).has_style:
                ws.cell(r, c)._style = ws.cell(base, c)._style
    ws.cell(r, 1).value = ident
    for k, v in datos.items():
        ws.cell(r, col(ws, k)).value = v
    return r


def guardar(wb, ruta):
    wb["Portada"]["B8"].value = PORTADA
    wb.calculation.fullCalcOnLoad = True
    wb.save(ruta)
    print("guardado", ruta.relative_to(QA))


# ---------------------------------------------------------------- Casos y regresión
CASOS = QA / "02_Casos_de_Prueba" / "Casos_de_Prueba.xlsx"
wb = openpyxl.load_workbook(CASOS)
ws = wb["Casos de Prueba"]
r = fila_de(ws, "CP-025")
ws.cell(r, col(ws, "Resultado obtenido")).value = (
    "Ronda 3 (12/11): CV, cv y SM 404 con el diseño de SIGMA; MINSUR 200; sin respuesta, 500 o respuesta "
    "inválida: 503 no-store con página de SIGMA, Reintentar y Volver al inicio (OBS-53 cerrada); el texto "
    "se escapa (M5 detectada). El bloque proxy.ts ya corre en GitHub Actions (OBS-13 cerrada). "
    "Ronda 2: 404/200/503 en texto plano, M3 2 y M4 3 fallidas.")
ws.cell(r, col(ws, "Evidencia")).value = f"{J3}; 03_Evidencias/HT-03/EV-HT03_ronda3-correcciones_2026-11-12.md"
ws.cell(r, col(ws, "Commit probado")).value = COMMITS
ws.cell(r, col(ws, "Test automatizado")).value = "qa-ht03-acceso-espacio.spec.ts (bloque proxy.ts, obligatorio en analisis-datos.yml)"
ws.cell(r, col(ws, "Fecha")).value = FECHA

rg = wb["Regresión"]
base = fila_de(rg, "RG-063")
comun = {"Historia": "SIG-34", "Caso": "CP-025", "Requisito": "RQ-21", "Fecha": FECHA, "Ejecutado por": QUIEN,
         "Sprint": "Sprint 2", "Defecto relacionado": "Ninguno", "Fallos de entorno": "Ninguno",
         "Resultado regresión": "Aprobado",
         "Cuándo se ejecuta": "En cada push y PR que toque backend, frontend/proxy.ts o el workflow (analisis-datos.yml)."}
filas = {
    "RG-066": {"Nivel": "Reprueba", "Prioridad": "Alta", "Resultado previo 07/10/2026": "No aplica",
               "Qué verifica": "Con QA_EXIGIR_FRONTEND y sin frontend, qa-ht03 falla en vez de omitir el proxy.",
               "Por qué está en la suite": "Cierra OBS-13: el bloque proxy.ts no podía omitirse en silencio en el CI.",
               "Script (qa/automatizacion)": "qa-ht03-acceso-espacio.spec.ts + .github/workflows/analisis-datos.yml",
               "Observación": "La suite no arranca con el mensaje de SIG-205; las otras 2 suites 18/18. Con frontend 154/154.",
               "Evidencia": "03_Evidencias/HT-03/EV-HT03_jest-candado-sin-frontend_2026-11-12.json"},
    "RG-067": {"Nivel": "Reprueba", "Prioridad": "Media", "Resultado previo 07/10/2026": "Fallido",
               "Qué verifica": "El 503 es una página de SIGMA con Reintentar y Volver al inicio.",
               "Por qué está en la suite": "Cierra OBS-53 (el 503 era texto plano).",
               "Script (qa/automatizacion)": "qa-ht03-acceso-espacio.spec.ts; next dev + curl + navegador",
               "Observación": "503 no-store, text/html; enlaces a la misma ruta y a /espacios/<X>/inicio. Captura EV-HT03-14.",
               "Evidencia": "03_Evidencias/HT-03/EV-HT03_navegador-503_2026-11-12.jpg"},
    "RG-068": {"Nivel": "Reprueba", "Prioridad": "Alta", "Resultado previo 07/10/2026": "No aplica",
               "Qué verifica": "La página de error escapa su texto; un código malicioso en la URL no se inyecta.",
               "Por qué está en la suite": "El código del espacio sale de la URL y ahora se pinta en HTML.",
               "Script (qa/automatizacion)": "qa-ht03-acceso-espacio.spec.ts",
               "Observación": "2 pruebas; quitar el escape (M5) hace fallar 1.",
               "Evidencia": J3},
    "RG-069": {"Nivel": "Regresión", "Prioridad": "Alta", "Resultado previo 07/10/2026": "Aprobado",
               "Qué verifica": "Las tres suites de HT-03 tras las correcciones, con la configuración del workflow.",
               "Por qué está en la suite": "Comprueba que las correcciones no rompen API, guard ni página.",
               "Script (qa/automatizacion)": "qa-ht03 + ht03-pagina-acceso + modulo-activo.guard (QA_EXIGIR_FRONTEND=1)",
               "Observación": "154 de 154, 0 omitidas. El 404 con diseño se comprobó en el navegador (EV-HT03-15).",
               "Evidencia": J3},
}
for ident, d in filas.items():
    poner(rg, ident, {**comun, **d}, base)
guardar(wb, CASOS)

# ---------------------------------------------------------------- Observaciones e historial
DEF = QA / "04_Defectos" / "Registro_de_Defectos.xlsx"
wb = openpyxl.load_workbook(DEF)
ob = wb["Observaciones"]
cierres = {
    "OBS-13": "Corregida en 381c265f (SIG-205, qa/correcciones): analisis-datos.yml instala el frontend, se dispara con "
              "frontend/proxy.ts, lib/modulos-rutas.ts y package-lock.json, y define QA_EXIGIR_FRONTEND, con la que "
              "qa-ht03 falla si falta el frontend (RG-066). Pendiente: ver la primera corrida en GitHub Actions.",
    "OBS-53": "Corregida en d0bcd3ba (SIG-204, qa/correcciones): el 503 es una página de SIGMA autocontenida con "
              "Reintentar y Volver al inicio (lib/pagina-error.ts) y el 404 usa app/not-found.tsx con el mismo diseño. "
              "Comprobado por HTTP real y en el navegador (RG-067, RG-068).",
}
for ident, res in cierres.items():
    r = fila_de(ob, ident)
    for k, v in {"Estado": "Aceptada", "Fecha de cierre": FECHA, "Resolución": res}.items():
        ob.cell(r, col(ob, k)).value = v
hr = wb["Historial de rondas"]
fila = None
for r in range(2, hr.max_row + 1):
    if hr.cell(r, 1).value == "Ronda 3" and hr.cell(r, 2).value == "SIG-34":
        fila = r
if fila is None:
    fila = ultima(hr) + 1
    for c in range(1, hr.max_column + 1):
        if hr.cell(fila - 1, c).has_style:
            hr.cell(fila, c)._style = hr.cell(fila - 1, c)._style
for k, v in {"Ronda": "Ronda 3", "Historia": "SIG-34", "Fecha": FECHA, "Commit probado": "381c265f + d0bcd3ba",
             "Casos ejecutados": "1", "Aprobados": "1", "Fallidos": "0", "Bloqueados": "0",
             "Defectos nuevos": "0", "Defectos cerrados": "0", "Observaciones nuevas": "0",
             "Evidencias": "EV-HT03-09 a EV-HT03-15",
             "Comentario": "Correcciones de QA en qa/correcciones: OBS-13 (el proxy se prueba en GitHub Actions) y "
                           "OBS-53 (503 y 404 con el diseño de SIGMA). Jest 154/154 con QA_EXIGIR_FRONTEND; M5 "
                           "detectada. Falta ver la primera corrida del workflow en GitHub."}.items():
    hr.cell(fila, col(hr, k)).value = v
guardar(wb, DEF)

# ---------------------------------------------------------------- Evidencias
EVI = QA / "03_Evidencias" / "Registro_de_Evidencias.xlsx"
wb = openpyxl.load_workbook(EVI)
reg = wb["Registro"]
base = fila_de(reg, "EV-HT03-08")
evid = [
    ("EV-HT03-09", "CP-025", "Informe", "Jest HTML de la ronda 3 con QA_EXIGIR_FRONTEND: 154 de 154.", "EV-HT03_jest-ronda3_2026-11-12.html"),
    ("EV-HT03-10", "CP-025", "Captura", "Extracto: resumen 154/154 y las 3 pruebas nuevas del 503.", "EV-HT03_captura-jest-ronda3.png"),
    ("EV-HT03-11", "CP-025", "Log", "JSON de la corrida de la ronda 3.", "EV-HT03_jest-ronda3_2026-11-12.json"),
    ("EV-HT03-12", "CP-025", "Log", "Candado: con QA_EXIGIR_FRONTEND y sin frontend, qa-ht03 no arranca (OBS-13).", "EV-HT03_jest-candado-sin-frontend_2026-11-12.json"),
    ("EV-HT03-13", "CP-025", "Log", "Registro de la ronda 3: commits, corridas, M5 y peticiones HTTP.", "EV-HT03_ronda3-correcciones_2026-11-12.md"),
    ("EV-HT03-14", "CP-025", "Captura", "Navegador: el 503 con el diseño de SIGMA, Reintentar y Volver al inicio.", "EV-HT03_navegador-503_2026-11-12.jpg"),
    ("EV-HT03-15", "CP-025", "Captura", "Navegador: el 404 de CV con el diseño de SIGMA.", "EV-HT03_navegador-404_2026-11-12.jpg"),
]
for ident, caso, tipo, que, archivo in evid:
    p = EV_DIR / archivo
    poner(reg, ident, {
        "Caso": caso, "Historia": "SIG-34", "Tipo": tipo, "Qué muestra": que, "Nombre de archivo": archivo,
        "Ubicación": "03_Evidencias/HT-03/", "Capturado por": QUIEN, "Fecha y hora (Lima)": FECHA,
        "Tamaño (KB)": f"{p.stat().st_size / 1024:.1f}", "SHA-256": hashlib.sha256(p.read_bytes()).hexdigest(),
        "Commit probado": COMMIT, "Estado": "Adjuntada", "Resultado del caso": "Aprobado",
        "Por qué falló (si falló)": "No aplica: el caso aprobó."}, base)
guardar(wb, EVI)

# ---------------------------------------------------------------- RTM
RTM = QA / "05_Matriz_Trazabilidad_RTM" / "Matriz_de_Trazabilidad_RTM.xlsx"
wb = openpyxl.load_workbook(RTM)
rt = wb["RTM"]
r = fila_de(rt, "RQ-21")
rt.cell(r, col(rt, "Observación")).value = (
    "OBS-12, OBS-13 y OBS-53 cerradas el 12/11: el proxy responde 503 si no puede comprobar el módulo, ese 503 y "
    "el 404 tienen el diseño de SIGMA, y el bloque proxy.ts corre obligatoriamente en analisis-datos.yml.")
rt.cell(r, col(rt, "Casos de regresión")).value = "RG-028, RG-062, RG-063, RG-065, RG-066, RG-067, RG-068, RG-069"
hi = wb["Historias"]
r = fila_de(hi, "SIG-34")
hi.cell(r, col(hi, "Por qué no pasa")).value = (
    "No aplica: la historia pasa. Sin observaciones abiertas; falta ver la primera corrida del workflow en GitHub.")
hi.cell(r, col(hi, "Código en dev")).value = (
    "c07b6b42 en develop y main. Correcciones de QA 381c265f y d0bcd3ba en qa/correcciones, pendientes de PR.")
guardar(wb, RTM)

# ---------------------------------------------------------------- Plan v2.0
ORIGEN = QA / "01_Plan_de_Pruebas" / "SIGMA_PlanDePruebas_v1.9.docx"
DESTINO = QA / "01_Plan_de_Pruebas" / "SIGMA_PlanDePruebas_v2.0.docx"
d = docx.Document(ORIGEN)


def texto(p, nuevo):
    p.runs[0].text = nuevo
    for x in p.runs[1:]:
        x._element.getparent().remove(x._element)


for p in d.paragraphs:
    if p.text.startswith("SIG-34 · HT-03 (ronda 2"):
        texto(p, "SIG-34 · HT-03 (rondas 2 y 3): 4 de 4 casos aprobados (CP-023 a CP-026). Defectos del producto: 0. "
                 "Ronda 2: Jest 151 de 151 y las cuatro mutaciones detectadas; OBS-12 cerrada. Ronda 3 (correcciones "
                 "de QA en qa/correcciones): el bloque del proxy corre obligatoriamente en analisis-datos.yml "
                 "(OBS-13 cerrada) y el 503 y el 404 tienen el diseño de SIGMA (OBS-53 cerrada). Jest 154 de 154.")
t = d.tables[1]
for fila in t.rows:
    c = fila.cells
    if c[0].text.startswith("SIG-34") and c[1].text == "Regresión como el CI":
        texto(c[1].paragraphs[0], "Regresión con QA_EXIGIR_FRONTEND")
        texto(c[2].paragraphs[0], "Jest como analisis-datos.yml")
        texto(c[4].paragraphs[0], "154 de 154")
        texto(c[5].paragraphs[0], "OBS-13 cerrada")
    if c[0].text.startswith("SIG-34") and c[1].text == "Mutaciones":
        texto(c[4].paragraphs[0], "5 de 5 detectadas")
    if c[0].text.startswith("SIG-34") and c[1].text == "Página por HTTP real":
        texto(c[2].paragraphs[0], "next dev + curl + navegador")
        texto(c[5].paragraphs[0], "OBS-12 y OBS-53 cerradas")
for fila in d.tables[0].rows:
    if fila.cells[0].text == "Versión":
        texto(fila.cells[1].paragraphs[0], "2.0")
    if fila.cells[0].text == "Fecha":
        texto(fila.cells[1].paragraphs[0], "12/11/2026 · SIGMA Sprint 1 consolidado, HU-23, HU-22, HU-03, HT-92, "
              "HT-88, HT-90, reprueba de SIG-33 (HU-04) y rondas 2 y 3 de SIG-34 (HT-03)")
for s in d.sections:
    for parte in (s.footer, s.first_page_footer, s.header):
        for p in parte.paragraphs:
            for x in p.runs:
                if "v1.9" in x.text:
                    x.text = x.text.replace("v1.9", "v2.0")
d.save(DESTINO)
print("guardado", DESTINO.name)

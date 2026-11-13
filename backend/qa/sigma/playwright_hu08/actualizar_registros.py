"""Actualiza los registros compartidos de SIGMA con la QA de HU-08 (SIG-77, subtarea SIG-377).

Uso, desde esta carpeta:  py -3 actualizar_registros.py
Lee jest.json, playwright.json, hu08-metricas.json y las dos regresiones de 03_Evidencias/HU-08.
"""
import hashlib
import json
import re
from copy import copy
from pathlib import Path

import openpyxl
from docx import Document
from openpyxl.formula.translate import Translator

QA = Path(__file__).resolve().parents[1]
EV = QA / "03_Evidencias" / "HU-08"
HISTORIA = "SIG-77"
FECHA = "13/11/2026"
COMMIT = "cee99109"
QA_RESP = "Jorge Luis Sacayco Rojas"
TITULO = "Consultar el veredicto de cada jornada"
VERSION = "2.8"
PLAN_ANTES, PLAN_NUEVO = "2.2", "2.3"

CRITERIOS = [
    "La lista muestra los estados conforme, con alarmas, no conforme e incompleta.",
    "La tarjeta de veredicto muestra el gas crítico, el valor frente al límite y la frase del asistente.",
    "Seleccionar una jornada abre su detalle.",
    "Hay filtros por fecha, equipo y trabajador.",
]
SUBTAREA = {1: "SIG-374", 2: "SIG-375", 3: "SIG-375", 4: "SIG-376"}

# (CP, CA, herramienta, título, resultado esperado)
CASOS = [
    ("CP-161", 1, "API", "Las 6 jornadas de la siembra de QA salen con su estado, gas crítico y trabajador",
     "Orden fecha desc.; 2 no conforme (evacuación 17,8 ≥ 15 y TWA 6 > 5), 2 con alarmas (H₂S 12,5 y O₂ 19,3), 1 incompleta (H₂S 30 min), 1 conforme"),
    ("CP-162", 1, "API", "Bordes y precedencia del estado",
     "10 = alarma, 9,9 no; 15 = no conforme; 60 min completa, 55 incompleta; alarma gana a medición corta; TWA igual al límite conforme, 5,01 > 5 no conforme; TWA no confiable no cuenta"),
    ("CP-163", 2, "API", "Gas crítico y valor frente al límite",
     "Sin alarmas gana el tóxico aunque el O₂ esté más cerca; solo O₂ → su mínimo; entre evacuaciones gana la mayor; gas sin umbral sin límite ni %"),
    ("CP-164", 2, "API", "Trabajador y su origen",
     "Registro gana al export; registro en blanco o nulo cae al export; sin ninguno, nulo; no usa registros de otro día ni de otro espacio"),
    ("CP-165", 4, "API", "Filtros de equipo y trabajador contra la base",
     "Equipo exacto; trabajador sin mayúsculas ni espacios; opciones calculadas sobre el rango, no vaciadas por el filtro"),
    ("CP-166", 4, "API", "Rango de fechas y errores 400",
     "Sin fechas, 31 días hasta la última lectura; 31 días se aceptan, 32 dan 400 «La lista de jornadas admite hasta 31 días.»; fecha inválida, invertida o parámetro repetido dan 400"),
    ("CP-167", 1, "API", "Alarma que cruza la medianoche",
     "Cuenta en el día en que empezó; el día siguiente queda conforme"),
    ("CP-168", 1, "API", "Aislamiento por espacio y lecturas de prueba",
     "No mezcla jornadas, alarmas ni trabajadores de otro espacio ni lecturas es_prueba"),
    ("CP-169", 4, "UI", "Endpoint por HTTP real con la sesión del login",
     "Sin sesión 401; cuatro entradas inválidas 400 con su mensaje; 6 jornadas y rango 03/09–03/10; X-Programa de otro espacio no entrega jornadas ajenas"),
    ("CP-170", 1, "UI", "La lista muestra los cuatro estados",
     "6 filas, leyenda No conforme 2 · Con alarmas 2 · Incompleta 1 · Conforme 1, «según el export» solo en los trabajadores del export"),
    ("CP-171", 2, "UI", "Tarjeta de veredicto de cada jornada",
     "Estado, gas crítico, valor frente al límite y frase exacta en las 6 jornadas; elegir jornadas no llama a la IA"),
    ("CP-172", 3, "UI", "Elegir una jornada abre su detalle",
     "URL con equipo, gas crítico y día; botón con aria-current; la página baja a #detalle-jornada; el clic en la fila y la recarga funcionan"),
    ("CP-173", 3, "UI", "El KPI de TWA coincide con el veredicto",
     "QA-0804 03/10: KPI 6 ppm en rojo (supera el límite ajustado de 5 ppm)"),
    ("CP-174", 4, "UI", "Filtros por fecha, equipo y trabajador en pantalla",
     "Cada filtro reduce la lista, las opciones no se vacían, «Quitar filtros» restablece; más de 31 días muestra el error del backend"),
]

OBS = [
    ("CP-161", "Las reglas de los cuatro estados y la prioridad del gas crítico (evacuación > TWA > punto de ajuste; O₂ solo si no hay otro gas) las acordaron Dev y QA el 13/11; el PO aún no las validó.",
     "Que el PO confirme las reglas. Si cambia alguna, QA reprueba CP-161 a CP-163.", "Alcance", "PO"),
    ("CP-170", "Una sola subida de H₂S que pasa el punto de ajuste y la evacuación cuenta como 2 alarmas: QA-0801 02/10 muestra «2 alarmas» y la frase dice «Hubo 2 alarmas en la jornada, 1 de evacuación».",
     "Que el PO decida si se cuentan episodios (1) o cruces de nivel (2), como hoy.", "Funcional", "PO"),
    ("CP-174", "Con un rango de más de 31 días aparece el error, pero la lista de abajo sigue con el rango anterior (03 set.–03 oct.) mientras «Desde» dice 01/08/2026.",
     "Vaciar o atenuar la lista mientras el rango pedido no es válido.", "Usabilidad", "Dev"),
    ("CP-166", "Si se pide solo «desde» posterior a la última lectura, el 400 dice «La fecha de fin debe ser igual o posterior al inicio», aunque el usuario no eligió fecha de fin. En pantalla el selector limita la fecha, pero se puede teclear.",
     "Mensaje propio, por ejemplo «No hay lecturas desde esa fecha».", "Usabilidad", "Dev"),
    ("CP-171", "En la tarjeta del TWA, el porcentaje «120» queda al final de la línea y «% del límite · TWA de la jornada» pasa a la siguiente.",
     "Mantener número y unidad juntos (whitespace-nowrap) o poner el porcentaje en su propia línea.", "Usabilidad", "Dev"),
    ("NF-13", "Volumen: con 160 detectores y 2 gases, 31 días (1 428 480 lecturas) tardan 16,0 s y devuelven 2,1 MB; un día, 0,9 s. No hay meta acordada ni paginación.",
     "Que el PO fije una meta; si 16 s no sirve, paginar o resumir en el backend. Relacionada con OBS-20 (flota).", "Rendimiento", "PO"),
    ("CP-169", "La HU habla de «supervisor o cliente». El endpoint exige campo.fichas_revisar (administrador, líder, gabinete y supervisor). No existe un rol «cliente», y solo_lectura recibe 403. QA probó con el líder.",
     "Que el PO diga qué rol usa el cliente; si es solo_lectura, darle el permiso de lectura del panel.", "Alcance", "PO"),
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
    if HISTORIA not in str(p["B8"].value):
        p["B8"] = f"{p['B8'].value} · HU-08 veredicto por jornada ({HISTORIA})"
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
    """Estado por CP: Aprobado si todas sus pruebas pasaron; y el detalle por herramienta."""
    pruebas = {}
    jest = json.loads((EV / "jest.json").read_text(encoding="utf-8"))
    for s in jest["testResults"]:
        for t in s["assertionResults"]:
            if t["status"] == "pending":
                continue
            m = re.search(r"CP-\d{3}", " ".join(t["ancestorTitles"]))
            pruebas.setdefault(m[0], []).append(("API", t["status"] == "passed"))
    ui = json.loads((EV / "playwright.json").read_text(encoding="utf-8"))

    def recorrer(s, padre=""):
        for spec in s.get("specs", []):
            m = re.search(r"CP-\d{3}", s["title"] + " " + padre)
            pruebas.setdefault(m[0], []).append(("UI", spec["ok"]))
        for hija in s.get("suites", []):
            recorrer(hija, s["title"])
    for s in ui["suites"]:
        recorrer(s)
    estado = {cp: "Aprobado" if all(ok for _, ok in v) else "Fallido" for cp, v in pruebas.items()}
    totales = {
        "API": (sum(ok for v in pruebas.values() for h, ok in v if h == "API"), sum(h == "API" for v in pruebas.values() for h, _ in v)),
        "UI": (sum(ok for v in pruebas.values() for h, ok in v if h == "UI"), sum(h == "UI" for v in pruebas.values() for h, _ in v)),
    }
    return estado, {cp: len(v) for cp, v in pruebas.items()}, totales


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
    estado, n_pruebas, totales = resultados()
    faltan = [c[0] for c in CASOS if c[0] not in estado]
    assert not faltan, faltan
    metricas = json.loads((EV / "hu08-metricas.json").read_text(encoding="utf-8"))
    regs = [
        regresion("regresion-sin-bd", "Configuración por defecto (sin DATABASE_URL, la del CI)"),
        regresion("regresion-con-bd", "DATABASE_URL=sigma_db local, en serie (--runInBand)"),
    ]
    paths = {
        "casos": QA / "02_Casos_de_Prueba/Casos_de_Prueba.xlsx",
        "evidencias": QA / "03_Evidencias/Registro_de_Evidencias.xlsx",
        "defectos": QA / "04_Defectos/Registro_de_Defectos.xlsx",
        "rtm": QA / "05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx",
    }
    libros = {k: openpyxl.load_workbook(p) for k, p in paths.items()}
    assert not any(c.value == HISTORIA for c in libros["rtm"]["Historias"]["A"]), "HU-08 ya registrada"
    casos = libros["casos"]["Casos de Prueba"]
    hoja_rg = libros["casos"]["Regresión"]
    hoja_nf = libros["casos"]["Pruebas No Funcionales"]
    ev = libros["evidencias"]["Registro"]
    obs = libros["defectos"]["Observaciones"]
    historial = libros["defectos"]["Historial de rondas"]
    rtm = libros["rtm"]["RTM"]
    historias = libros["rtm"]["Historias"]
    assert id_siguiente(casos, "CP-") == 161, id_siguiente(casos, "CP-")
    rq = id_siguiente(rtm, "RQ-")
    rg = id_siguiente(hoja_rg, "RG-")
    oid = id_siguiente(obs, "OBS-")
    defectos = libros["defectos"]["Defectos"]
    def_ci = f"DEF-{id_siguiente(defectos, 'DEF-'):02d}"
    nf = f"NF-{id_siguiente(hoja_nf, 'NF-'):02d}"
    req = {n: f"RQ-{rq + n - 1:02d}" for n in range(1, 5)}
    rg_ids = [f"RG-{rg + i:03d}" for i in range(len(regs))]
    obs_ids = [f"OBS-{oid + i:02d}" for i in range(len(OBS))]
    por_ca = {n: [] for n in req}
    informes = {"API": "reporte-qa.html", "UI": "playwright/index.html"}
    herramienta_txt = {"API": "Jest + PostgreSQL (esquema temporal)", "UI": "Playwright 1.56.1 · Edge · Next :3000, API :3001"}

    def evidencia(ident, caso, nombre, descripcion, resultado="Aprobado", commit=COMMIT):
        p = EV / nombre
        assert p.is_file() and p.stat().st_size, p
        agregar(ev, [ident, caso, HISTORIA, "Captura" if p.suffix == ".png" else "Informe",
                     descripcion, p.name, p.parent.relative_to(QA).as_posix() + "/",
                     QA_RESP, FECHA, round(p.stat().st_size / 1024, 1),
                     hashlib.sha256(p.read_bytes()).hexdigest(), commit, "Adjuntada", resultado,
                     "Ver diagnóstico del informe" if resultado == "Fallido" else "No aplica"])

    for ident, n, herr, titulo, esperado in CASOS:
        e = f"EV-{ident}"
        por_ca[n].append(ident)
        res = estado[ident]
        archivo = "qa-hu08-veredicto.spec.ts" if herr == "API" else "hu08.spec.js"
        agregar(casos, [ident, HISTORIA, req[n], "Funcional", "Alta",
                        "Líder de proyecto (lider.a@qa08.test)" if herr == "UI" else "Servicio con programa sintético",
                        "Siembra sembrar.cjs (espacio QA08A)" if herr == "UI" else "Esquema temporal de PostgreSQL",
                        titulo, "6 jornadas de QA08A del 01 al 03/10/2026" if herr == "UI" else "Lecturas cada 5 min generadas por el test",
                        esperado, f"{n_pruebas[ident]} de {n_pruebas[ident]} pruebas aprobadas" if res == "Aprobado" else "Ver informe",
                        res, "Ninguno", f"{e}, 03_Evidencias/HU-08/{informes[herr]}", QA_RESP, FECHA,
                        f"{archivo} · {ident}", "Local · sigma_db · " + herramienta_txt[herr], COMMIT])
    capturas = {
        "CP-161": ("reporte-qa.html", "Informe Jest de qa-hu08-veredicto.spec.ts"),
        "CP-169": ("playwright/index.html", "Informe Playwright de hu08.spec.js"),
        "CP-170": ("EV-CP-170_lista-cuatro-estados.png", "Lista con los cuatro estados y la leyenda"),
        "CP-171": ("EV-CP-171_tarjeta-no-conforme-twa.png", "Tarjeta de la jornada no conforme por TWA"),
        "CP-172": ("EV-CP-172_detalle-abierto.png", "Detalle de QA-0804 abierto desde la lista"),
        "CP-173": ("EV-CP-173_kpi-twa.png", "KPI de TWA en rojo, 6 ppm"),
        "CP-174": ("EV-CP-174_sin-coincidencias.png", "Filtros sin coincidencias"),
    }
    for ident, (nombre, desc) in capturas.items():
        evidencia(f"EV-{ident}", ident, nombre, f"{SUBTAREA[next(c[1] for c in CASOS if c[0] == ident)]} · {desc}")
    for ident in [c[0] for c in CASOS if c[0] not in capturas]:
        evidencia(f"EV-{ident}", ident, "reporte-qa.html", f"Informe Jest, bloque {ident}")
    for nombre, desc in [
        ("EV-CP-171_tarjeta-conforme.png", "Tarjeta conforme"),
        ("EV-CP-171_tarjeta-con-alarmas-h2s.png", "Tarjeta con alarmas, H₂S"),
        ("EV-CP-171_tarjeta-con-alarmas-o2.png", "Tarjeta con alarmas, O₂"),
        ("EV-CP-171_tarjeta-incompleta.png", "Tarjeta incompleta"),
        ("EV-CP-171_tarjeta-no-conforme-evacuacion.png", "Tarjeta no conforme por evacuación"),
        ("EV-CP-174_filtro-fecha.png", "Filtro de un día"),
        ("EV-CP-174_rango-31-dias.png", "Error de más de 31 días (" + obs_ids[2] + ")"),
        ("EV-CP-161_captura-informe-jest.png", "Extracto de reporte-qa.html"),
        ("EV-CP-169_captura-informe-playwright.png", "Extracto de playwright/index.html"),
        ("mutaciones.json", "4 mutaciones del veredicto, las 4 detectadas"),
        ("captura-regresion-sin-bd.png", "Resumen de la regresión por defecto: 861 aprobadas, 1 fallida (DEF-21)"),
        ("captura-regresion-con-bd.png", "Resumen de la regresión con sigma_db: 1485 aprobadas, 5 fallidas (DEF-21, OBS-59, OBS-43)"),
    ]:
        evidencia(f"EV-HU08-{Path(nombre).stem}", "Varios", nombre, desc)

    for i, (caso, texto, sugerencia, tipo, resp) in enumerate(OBS):
        agregar(obs, [obs_ids[i], nf if caso == "NF-13" else caso, HISTORIA, texto, sugerencia, QA_RESP, FECHA,
                      "Abierta", tipo, "Menor", resp, None, None, "No bloquea el cierre de HU-08."])

    agregar(hoja_nf, [nf, "Volumen", HISTORIA, "Lista de jornadas de una flota de 160 detectores",
                      f"160 detectores × 2 gases × 144 lecturas × 31 días ({metricas['lecturas']:,} lecturas)".replace(",", " "),
                      "Tiempo de consultarJornadas y tamaño de la respuesta, con ANALYZE", "Sin meta acordada",
                      "Jest + PostgreSQL local (QA_HU08_VOLUMEN)",
                      f"Un día {metricas['dia']['ms'] / 1000:.1f} s ({metricas['dia']['jornadas']} jornadas); "
                      f"31 días {metricas['mes']['ms'] / 1000:.1f} s ({metricas['mes']['jornadas']} jornadas, "
                      f"{metricas['mes']['bytes'] / 1_000_000:.1f} MB)".replace(".", ","),
                      "Informativo", f"Una corrida, una PC. Ver {obs_ids[5]}."])
    evidencia(f"EV-HU08-{nf}", nf, "hu08-metricas.json", "Medición de volumen de /jornadas")

    for i, r in enumerate(regs):
        agregar(hoja_rg, [rg_ids[i], "Regresión", "Transversal", HISTORIA, "CA-01 a CA-04", "Alta",
                          r["config"], "Cambios de SIG-374/375/376 y del KPI de TWA (cee99109)",
                          "Cierre de SIG-377", def_ci if i == 0 else f"{def_ci}, OBS-59, OBS-43", "npx jest --runInBand", "No aplica",
                          "Fallido" if r["fallos"] else "Aprobado", FECHA, QA_RESP, r["resumen"], "Sprint 2",
                          f"03_Evidencias/HU-08/{r['nombre']}.html", "Ninguna" if i == 0 else "OBS-59 (sigma_db sin 0124/0125, 3), OBS-43 (tiempo de espera por carga, 1)"])
        evidencia(f"EV-HU08-{r['nombre']}", rg_ids[i], f"{r['nombre']}.html", r["resumen"],
                  "Fallido" if r["fallos"] else "Aprobado")

    agregar(defectos, [
        def_ci, "La regresión del CI falla: CP-036 sigue esperando 28 endpoints y /jornadas es el 29", HISTORIA, req[1], rg_ids[0],
        "Media", "Alta", "Local · npx jest --runInBand (configuración por defecto, la del CI: npm run test:ci)",
        "1. git checkout qa_jorge (cee99109).\n2. cd backend && npx jest src/modules/monitoreo/qa-cp-ejecucion.spec.ts.",
        "27 de 27 aprobadas: el conteo de rutas del controlador se actualiza al añadir un endpoint, como hizo HU-12 (8f6e9a8c).",
        "1 fallida: «CP-036 · sin sesión ningún endpoint del módulo queda abierto › los 28 endpoints…»: Expected 28, Received 29 (la ruta nueva es jornadas). En la base 195adce1 pasa 27 de 27.",
        "03_Evidencias/HU-08/regresion-sin-bd.html · base-195adce1.json", QA_RESP, FECHA, "Elliot (SIG-374)", "Abierto", None,
        "Causa: 8c84d482 añadió GET /monitoreo/analisis-datos/jornadas sin actualizar qa-cp-ejecucion.spec.ts. El resto de CP-036 pasa: "
        "jornadas tiene JwtAuthGuard, PermisosGuard y campo.fichas_revisar, y Playwright confirma 401 sin sesión, así que no es un hueco de seguridad, "
        "pero ci.yml (npm run test:ci) queda en rojo. Solución: subir el conteo a 29 y nombrar «veredicto por jornada (HU-08)» en el título del test.",
        f"Reprueba {', '.join(rg_ids)}"])
    evidencia("EV-HU08-base-195adce1", rg_ids[1], "base-195adce1.json",
              "Base 195adce1 (antes de HU-08): qa-cp-ejecucion 27/27, exposicion-jornadas 8/8, qa-cp-sprint2 7/10 (CP-049, OBS-59)",
              "Fallido", "195adce1")

    total = len(CASOS)
    aprobados = sum(estado[c[0]] == "Aprobado" for c in CASOS)
    agregar(historial, ["Ronda 1", HISTORIA, FECHA, COMMIT, total, aprobados, total - aprobados, 0, 1, 0, len(OBS),
                         "03_Evidencias/HU-08/",
                         f"Primera ejecución. Jest {totales['API'][0]}/{totales['API'][1]}, Playwright {totales['UI'][0]}/{totales['UI'][1]}, "
                         f"4 de 4 mutaciones detectadas. {def_ci} (CI: CP-036). {obs_ids[0]} a {obs_ids[-1]} abiertas, no bloquean."])
    obs_por_ca = {1: [obs_ids[0], obs_ids[1]], 2: [obs_ids[0], obs_ids[4]], 3: [], 4: [obs_ids[2], obs_ids[3]]}
    notas = {
        1: "Cuatro estados en API y pantalla; bordes de 10, 15, 60 min y TWA.",
        2: "Gas crítico, valor frente al límite y frase de reglas (sin IA) en las 6 jornadas.",
        3: "URL con equipo, gas y día; baja a #detalle-jornada; KPI de TWA coherente.",
        4: "Fecha, equipo y trabajador; 31 días máximo con 400.",
    }
    for n, criterio in enumerate(CRITERIOS, 1):
        ids = por_ca[n]
        fallidos = [c for c in ids if estado[c] != "Aprobado"]
        agregar(rtm, [req[n], criterio, f"HU-08 · CA-{n} (Jira SIG-77)", HISTORIA, SUBTAREA[n], "Alta",
                      ", ".join(ids), None, None, "Fallido" if fallidos else "Aprobado", f"{def_ci} (regresión del CI)" if n == 1 else "Ninguno",
                      notas[n] + (f" Observaciones: {', '.join(obs_por_ca[n])}." if obs_por_ca[n] else ""),
                      ", ".join(rg_ids)])
    agregar(historias, [HISTORIA, "HU-08", TITULO, "Análisis de datos", "En curso",
                        f"SIG-374 En curso ({def_ci}); SIG-375 y SIG-376 Listo", "SIG-377 Listo", ", ".join(req.values()), *([None] * 8),
                        f"Los 4 criterios pasan (14 de 14 casos), pero {def_ci} (SIG-374): CP-036 de qa-cp-ejecucion.spec.ts falla en el CI por la ruta nueva. Observaciones abiertas: "
                        f"{', '.join(obs_ids)}. " + regs[0]["resumen"] + " " + regs[1]["resumen"],
                        "qa_jorge cee99109 (en origin/qa_jorge); no está en develop ni en main."])
    agregar(libros["rtm"]["Fuente defectos"], [def_ci, HISTORIA, "Abierto"])
    for c in CASOS:
        agregar(libros["rtm"]["Fuente casos"], [c[0], HISTORIA, estado[c[0]]])
    resultado_resumen(libros["casos"]["Resumen"], "'Casos de Prueba'!B:B", "Aprobado" if aprobados == total else "Fallido",
                      f"{aprobados} de {total}")
    resultado_resumen(libros["defectos"]["Resumen"], "Defectos!C:C", "1 abierto",
                      f"{def_ci} Media (CI, SIG-374); {obs_ids[0]} a {obs_ids[-1]} abiertas (PO y Dev), no bloquean")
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
    d = Document(plan / f"SIGMA_PlanDePruebas_v{PLAN_ANTES}.docx")
    for row in d.tables[0].rows:
        k = row.cells[0].text
        if k == "Versión":
            row.cells[1].paragraphs[0].runs[0].text = PLAN_NUEVO
        if k == "Fecha":
            row.cells[1].paragraphs[0].runs[0].text = f"{FECHA} · HU-08 veredicto por jornada ({HISTORIA}) y alcance consolidado anterior"
    for section in d.sections:
        for part in (section.header, section.footer, section.first_page_footer):
            for p in part.paragraphs:
                for run in p.runs:
                    nuevo = run.text.replace(f"v{PLAN_ANTES}", f"v{PLAN_NUEVO}").replace("SIG-78 · Página", f"SIG-78, {HISTORIA} · Página")
                    if nuevo != run.text:
                        run.text = nuevo
    for valores in [
        ("HU-08 / SIG-77", "Funcional API, reglas y bordes", "Jest", "Local, PostgreSQL esquema temporal", f"{totales['API'][0]} de {totales['API'][1]}", "Aprobado"),
        ("HU-08 / SIG-77", "Flujos UI y HTTP real", "Playwright", "Edge, Next :3000, API :3001", f"{totales['UI'][0]} de {totales['UI'][1]}", "Aprobado"),
        ("HU-08 / SIG-77", "Volumen (informativo)", "Jest", "PostgreSQL local", nf, "Informativo"),
        ("HU-08 / SIG-77", "Regresión", "Jest", "Por defecto y con sigma_db", "2 corridas", f"{regs[0]['fallos']} y {regs[1]['fallos']} fallos"),
    ]:
        for celda, valor in zip(d.tables[1].add_row().cells, valores):
            celda.text = valor
    d.add_heading("Alcance HU 08 Consultar el veredicto de cada jornada", level=1)
    d.add_paragraph(f"SIG-374 a SIG-377 · Plataforma San Martin · Ejecución local en qa_jorge, commit {COMMIT}.")
    d.add_heading("Entra en este plan", level=2)
    for c in CRITERIOS:
        d.add_paragraph(c)
    d.add_heading("Cobertura agregada por QA", level=2)
    d.add_paragraph("Jest contra la consulta real en un esquema temporal de PostgreSQL: bordes de 10 y 15 ppm, 60 min medidos, "
                    "TWA igual al límite, alarma que cruza la medianoche, aislamiento por espacio y 4 mutaciones del veredicto. "
                    "Playwright recorre la lista, las 6 tarjetas con su frase, la apertura del detalle, el KPI de TWA y los filtros.")
    for r in regs:
        d.add_paragraph(r["resumen"])
    d.add_heading("Queda fuera", level=2)
    d.add_paragraph("Producción, roles distintos del líder en pantalla, navegadores distintos de Edge y carga concurrente. "
                    f"El volumen se midió como información ({nf}), sin meta.")
    d.add_paragraph(f"Trazabilidad: {', '.join(req.values())}. Defectos: {def_ci}. Observaciones: {', '.join(obs_ids)}.")
    destino = plan / f"SIGMA_PlanDePruebas_v{PLAN_NUEVO}.docx"
    d.save(destino)
    doc = Document(destino)
    assert sum(row.cells[0].text == "HU-08 / SIG-77" for row in doc.tables[1].rows) == 4
    salida = {"cp": [c[0] for c in CASOS], "rq": req, "rg": rg_ids, "nf": nf, "def": [def_ci], "obs": obs_ids,
              "aprobados": aprobados, "total": total, "totales": totales, "regresion": regs, "metricas": metricas,
              "casos": [{"id": c[0], "ca": c[1], "herramienta": c[2], "titulo": c[3], "pruebas": n_pruebas[c[0]], "estado": estado[c[0]]} for c in CASOS],
              "observaciones": [{"id": obs_ids[i], "caso": o[0], "texto": o[1], "sugerencia": o[2], "decide": o[4]} for i, o in enumerate(OBS)]}
    (EV / "resultado.json").write_text(json.dumps(salida, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in salida.items() if k not in ("casos", "regresion", "observaciones")}, ensure_ascii=False))


if __name__ == "__main__":
    main()

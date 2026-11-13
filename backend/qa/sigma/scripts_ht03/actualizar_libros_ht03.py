"""Ronda 2 de HT-03 (SIG-34, QA SIG-830) en los libros de QA de SIGMA.

Uso, desde backend/qa/sigma:  py scripts_ht03/actualizar_libros_ht03.py
Amplía (no reemplaza) Casos, Regresión, Observaciones, Historial, Evidencias y RTM.
Es idempotente: si una fila nueva ya existe por su ID, la sobrescribe.
"""
import hashlib
from pathlib import Path

import openpyxl

QA = Path(__file__).resolve().parent.parent
EV_DIR = QA / "03_Evidencias" / "HT-03"
FECHA = "12/11/2026"
COMMIT = "50becfd4"
QUIEN = "Jorge Luis Sacayco Rojas"
PORTADA = (f"{FECHA} · Sprint 1 consolidado, plantillas v0.2, HU-23, HU-22, HU-03, HT-92, HT-88, "
           "HT-90 (ronda 2), reprueba de SIG-33 (HU-04) y ronda 2 de SIG-34 (HT-03)")
J_COMPLETO = "03_Evidencias/HT-03/EV-HT03_jest-completo_2026-11-12.html"


def col(ws, nombre):
    for c in ws[1]:
        if c.value == nombre:
            return c.column
    raise KeyError(f"{ws.title}: no hay columna {nombre}")


def fila_de(ws, ident):
    for r in range(2, ws.max_row + 1):
        if ws.cell(r, 1).value == ident:
            return r
    return None


def ultima(ws):
    r = ws.max_row
    while r > 1 and not ws.cell(r, 1).value:
        r -= 1
    return r


def poner(ws, ident, datos, copiar_estilo_de=None):
    """Escribe una fila por ID (nueva al final si no existe)."""
    r = fila_de(ws, ident)
    if r is None:
        r = ultima(ws) + 1
        base = copiar_estilo_de or (r - 1)
        for c in range(1, ws.max_column + 1):
            o, d = ws.cell(base, c), ws.cell(r, c)
            if o.has_style:
                d._style = o._style
    ws.cell(r, 1).value = ident
    for k, v in datos.items():
        ws.cell(r, col(ws, k)).value = v
    return r


def portada(wb):
    ws = wb["Portada"]
    ws["B8"].value = PORTADA


def guardar(wb, ruta):
    wb.calculation.fullCalcOnLoad = True
    wb.save(ruta)
    print("guardado", ruta.relative_to(QA))


# ---------------------------------------------------------------- Casos
CASOS = QA / "02_Casos_de_Prueba" / "Casos_de_Prueba.xlsx"
wb = openpyxl.load_workbook(CASOS)
portada(wb)
ws = wb["Casos de Prueba"]
comun = {"Fecha": FECHA, "Ejecutado por": QUIEN, "Entorno": "Local (sigma_db y frontend instalados)",
         "Commit probado": f"{COMMIT} (jorge; HT-03 igual a develop 1b4cf661)"}
casos = {
    "CP-023": {
        "Pasos": "1. Pedir las 28 rutas de monitoreo/analisis-datos en CV y SM (módulo apagado o sin fila).\n"
                 "2. Repetir como owner dentro de CV.\n3. Pedir las mismas rutas en MINSUR.\n"
                 "4. Quitar el decorador @RequiereModuloEnEspacio del controlador (mutación M1) y repetir.",
        "Resultado obtenido": "Ronda 2 (12/11): las 28 rutas × CV y SM responden 403 sin llegar al servicio; MINSUR "
                              "sin 403; sin espacio, 403. Con M1 fallan 88. Ronda 1 (23/10): 19 rutas, 106/106.",
        "Evidencia": f"{J_COMPLETO}; 03_Evidencias/HT-03/EV-HT03_mutaciones_2026-11-12.md",
        "Test automatizado": "qa-ht03-acceso-espacio.spec.ts; modulo-activo.guard.spec.ts",
    },
    "CP-024": {
        "Resultado obtenido": "Ronda 2 (12/11): ningún 'CV' ni codigoProgramaEfectivo en analisis-datos*.ts; "
                              "programaId() sin espacio rechaza con 404. Con M2 (caer a 'CV') fallan 2.",
        "Evidencia": f"{J_COMPLETO}; 03_Evidencias/HT-03/EV-HT03_mutaciones_2026-11-12.md",
        "Test automatizado": "qa-ht03-acceso-espacio.spec.ts",
    },
    "CP-025": {
        "Pasos": "1. Con next dev y un backend simulado, pedir /espacios/CV, /espacios/cv y /espacios/SM + "
                 "/analisis-datos con sesión.\n2. Pedir /espacios/MINSUR/analisis-datos y /espacios/CV/inicio.\n"
                 "3. Pedir la ruta sin sesión y con la barra final.\n4. Dejar /navegacion sin responder, con 500 "
                 "y con respuesta inválida.\n5. Mutar proxy.ts (M3: servir siempre; M4: quitar el 503).",
        "Resultado esperado": "CV y SM: 404; MINSUR: 200; sin sesión: login; si la comprobación falla, la página "
                              "de gases no se sirve (503); el menú y los accesos de Inicio solo muestran los "
                              "módulos encendidos",
        "Resultado obtenido": "Ronda 2 (12/11): CV, cv y SM 404 (también con barra final); MINSUR 200; /inicio "
                              "200; sin sesión 307 a /login; sin respuesta, 500 o respuesta inválida: 503 no-store "
                              "(OBS-12 cerrada). M3 hace fallar 2 y M4 hace fallar 3.",
        "Evidencia": f"{J_COMPLETO}; 03_Evidencias/HT-03/EV-HT03_pagina-http_2026-11-12.md",
        "Test automatizado": "qa-ht03-acceso-espacio.spec.ts (bloque proxy.ts, solo con frontend/node_modules)",
    },
    "CP-026": {
        "Resultado obtenido": "Ronda 2 (12/11): el flag de CV pasa de 403 a 200 y vuelve a 403; el rol con el "
                              "módulo oculto recibe 403 moduloNoPermitido; ModuloActivoGuard 13/13 y "
                              "ht03-pagina-acceso 5/5.",
        "Evidencia": J_COMPLETO,
        "Test automatizado": "qa-ht03-acceso-espacio.spec.ts; modulo-activo.guard.spec.ts; ht03-pagina-acceso.spec.ts",
    },
}
for ident, datos in casos.items():
    r = fila_de(ws, ident)
    assert r, ident
    for k, v in {**comun, **datos, "Estado": "Aprobado", "Defecto": "Ninguno"}.items():
        ws.cell(r, col(ws, k)).value = v

rg = wb["Regresión"]
base_rg = fila_de(rg, "RG-058")
reg_comun = {"Historia": "SIG-34", "Fecha": FECHA, "Ejecutado por": QUIEN, "Sprint": "Sprint 2",
             "Defecto relacionado": "Ninguno", "Fallos de entorno": "Ninguno",
             "Cuándo se ejecuta": "Al cierre de cada sprint y tras cambios en analisis-datos.controller.ts o proxy.ts.",
             "Resultado previo 07/10/2026": "Aprobado", "Resultado regresión": "Aprobado"}
regresion = {
    "RG-060": dict(Nivel="Reprueba", Caso="CP-023", Requisito="RQ-19", Prioridad="Crítica",
                   **{"Qué verifica": "Las 28 rutas actuales del controlador responden 403 en CV y SM.",
                      "Por qué está en la suite": "HU-12, HU-22 y HU-23 añadieron 9 rutas desde la ronda 1.",
                      "Script (qa/automatizacion)": "qa-ht03-acceso-espacio.spec.ts",
                      "Observación": "28 × CV y 28 × SM en 403; M1 (sin decorador) hace fallar 88.",
                      "Evidencia": J_COMPLETO}),
    "RG-061": dict(Nivel="Reprueba", Caso="CP-024", Requisito="RQ-20", Prioridad="Alta",
                   **{"Qué verifica": "El servicio no vuelve a caer al espacio 'CV'.",
                      "Por qué está en la suite": "Regresión del criterio 2 tras el refactor HT-88.",
                      "Script (qa/automatizacion)": "qa-ht03-acceso-espacio.spec.ts",
                      "Observación": "grep sin coincidencias; M2 hace fallar 2.",
                      "Evidencia": "03_Evidencias/HT-03/EV-HT03_mutaciones_2026-11-12.md"}),
    "RG-062": dict(Nivel="Reprueba", Caso="CP-025", Requisito="RQ-21", Prioridad="Alta",
                   **{"Qué verifica": "La página de gases responde 404 en CV y SM por HTTP real.",
                      "Por qué está en la suite": "El criterio 3 solo tiene guardia local en CI (OBS-13).",
                      "Script (qa/automatizacion)": "next dev + backend simulado (curl)",
                      "Observación": "CV, cv, SM 404; MINSUR 200; sin sesión 307; M3 hace fallar 2.",
                      "Evidencia": "03_Evidencias/HT-03/EV-HT03_pagina-http_2026-11-12.md"}),
    "RG-063": dict(Nivel="Reprueba", Caso="CP-025", Requisito="RQ-21", Prioridad="Media",
                   **{"Qué verifica": "Si la comprobación de módulos falla, la página de gases no se sirve (503).",
                      "Por qué está en la suite": "Cierra OBS-12 (el proxy fallaba abierto el 23/10).",
                      "Script (qa/automatizacion)": "qa-ht03-acceso-espacio.spec.ts; next dev + curl",
                      "Resultado previo 07/10/2026": "No aplica",
                      "Observación": "Red, 500 y respuesta inválida: 503 no-store; M4 hace fallar 3.",
                      "Evidencia": "03_Evidencias/HT-03/EV-HT03_pagina-http_2026-11-12.md"}),
    "RG-064": dict(Nivel="Reprueba", Caso="CP-026", Requisito="RQ-22", Prioridad="Alta",
                   **{"Qué verifica": "El flag programa_modulos y la visibilidad por rol siguen decidiendo el acceso.",
                      "Por qué está en la suite": "El decorador cambió a @RequiereModuloEnEspacio.",
                      "Script (qa/automatizacion)": "modulo-activo.guard.spec.ts; qa-ht03-acceso-espacio.spec.ts",
                      "Observación": "Guard 13/13; flag 403 → 200 → 403; rol oculto 403.",
                      "Evidencia": J_COMPLETO}),
    "RG-065": dict(Nivel="Regresión", Caso="CP-025", Requisito="RQ-21", Prioridad="Media",
                   **{"Qué verifica": "Las tres suites de HT-03 con la configuración del CI (sin frontend).",
                      "Por qué está en la suite": "Muestra qué deja de vigilar GitHub Actions (OBS-13).",
                      "Script (qa/automatizacion)": "las 3 suites con fs.existsSync de next/server.js en false",
                      "Resultado previo 07/10/2026": "No aplica",
                      "Observación": "143 aprobadas y 8 omitidas (todo el bloque proxy.ts); 0 fallidas.",
                      "Evidencia": "03_Evidencias/HT-03/EV-HT03_jest-sin-frontend_2026-11-12.html"}),
}
for ident, d in regresion.items():
    poner(rg, ident, {**reg_comun, **d}, base_rg)
guardar(wb, CASOS)

# ---------------------------------------------------------------- Defectos / observaciones
DEF = QA / "04_Defectos" / "Registro_de_Defectos.xlsx"
wb = openpyxl.load_workbook(DEF)
portada(wb)
ob = wb["Observaciones"]
r = fila_de(ob, "OBS-12")
for k, v in {"Estado": "Aceptada", "Fecha de cierre": FECHA,
             "Resolución": "Corregida por c07b6b42 (serujos, ya en develop y main): si /navegacion no responde, "
                           "da 500 o un cuerpo inválido, el proxy responde 503 no-store y no sirve la página. "
                           "Comprobado el 12/11 por HTTP real y con la mutación M4 (RG-063)."}.items():
    ob.cell(r, col(ob, k)).value = v
r = fila_de(ob, "OBS-13")
ob.cell(r, col(ob, "Observación")).value = (
    "El bloque del proxy de qa-ht03 no corre en GitHub Actions (no hay frontend/node_modules): el criterio 3 "
    "solo tiene guardia local. 12/11: con la configuración del CI, 143 aprobadas y 8 omitidas, las 8 del "
    "proxy (incluidas las 3 del 503). La caché del guard del API es de 30 s y la del proxy de 5 s.")
poner(ob, "OBS-53", {
    "Caso": "CP-025", "Historia": "SIG-34",
    "Observación": "Cuando falla la comprobación de módulos, el 503 de /espacios/<X>/analisis-datos es texto plano "
                   "(«No se pudo comprobar el acceso al módulo. Intenta nuevamente.»), sin el diseño de SIGMA ni "
                   "un botón para reintentar.",
    "Sugerencia": "Aceptarlo como está o servir una página de error con el diseño de la plataforma. No afecta a "
                  "la seguridad: la página no se abre.",
    "Reportado por": QUIEN, "Fecha": FECHA, "Estado": "Abierta", "Tipo": "Decisión del PO",
    "Severidad": "Baja", "Responsable": "PO"})
hr = wb["Historial de rondas"]
fila = ultima(hr) + 1
for c in range(1, hr.max_column + 1):
    if hr.cell(fila - 1, c).has_style:
        hr.cell(fila, c)._style = hr.cell(fila - 1, c)._style
existe = [r for r in range(2, fila) if hr.cell(r, 2).value == "SIG-34" and hr.cell(r, 3).value == FECHA]
fila = existe[0] if existe else fila
for k, v in {"Ronda": "Ronda 2", "Historia": "SIG-34", "Fecha": FECHA, "Commit probado": COMMIT,
             "Casos ejecutados": "4", "Aprobados": "4", "Fallidos": "0", "Bloqueados": "0",
             "Defectos nuevos": "0", "Defectos cerrados": "0", "Observaciones nuevas": "1",
             "Evidencias": "EV-HT03-01 a EV-HT03-08",
             "Comentario": "Reprueba tras HU-12, HU-22 y HU-23 (controlador de 19 a 28 rutas). Ronda 1 (22–23/10) "
                           "en los PDF SIG-205 y SIG-830. OBS-12 cerrada (c07b6b42), OBS-13 sigue, OBS-53 nueva. "
                           "Jest 151/151 completo; 143 + 8 omitidas como el CI."}.items():
    hr.cell(fila, col(hr, k)).value = v
guardar(wb, DEF)

# ---------------------------------------------------------------- Evidencias
EVI = QA / "03_Evidencias" / "Registro_de_Evidencias.xlsx"
wb = openpyxl.load_workbook(EVI)
portada(wb)
rg_ev = wb["Registro"]
evid = [
    ("EV-HT03-01", "CP-023 a CP-026", "Informe", "Jest HTML completo (base y frontend): 151 de 151.", "EV-HT03_jest-completo_2026-11-12.html"),
    ("EV-HT03-02", "CP-023 a CP-026", "Captura", "Extracto del HTML: resumen 151/151 y una fila por grupo (rutas, CV, SM, MINSUR, 404, 503).", "EV-HT03_captura-jest-completo.png"),
    ("EV-HT03-03", "CP-023 a CP-026", "Log", "JSON de la misma corrida completa.", "EV-HT03_jest-completo_2026-11-12.json"),
    ("EV-HT03-04", "CP-025", "Informe", "Jest HTML como el CI (sin frontend): 143 aprobadas, 8 omitidas (OBS-13).", "EV-HT03_jest-sin-frontend_2026-11-12.html"),
    ("EV-HT03-05", "CP-025", "Captura", "Extracto: resumen 143 + 8 omitidas y 4 de las 8 filas omitidas del proxy.", "EV-HT03_captura-jest-sin-frontend.png"),
    ("EV-HT03-06", "CP-025", "Log", "JSON de la corrida sin frontend.", "EV-HT03_jest-sin-frontend_2026-11-12.json"),
    ("EV-HT03-07", "CP-023 a CP-025", "Log", "Mutaciones M1 a M4 (88, 2, 2 y 3 fallidas) y grep de CA2; JSON por mutación en la misma carpeta.", "EV-HT03_mutaciones_2026-11-12.md"),
    ("EV-HT03-08", "CP-025", "Log", "Página por HTTP real: CV/SM 404, MINSUR 200, fallas de comprobación 503, sin sesión 307.", "EV-HT03_pagina-http_2026-11-12.md"),
]
for ident, caso, tipo, que, archivo in evid:
    p = EV_DIR / archivo
    poner(rg_ev, ident, {
        "Caso": caso, "Historia": "SIG-34", "Tipo": tipo, "Qué muestra": que, "Nombre de archivo": archivo,
        "Ubicación": "03_Evidencias/HT-03/", "Capturado por": QUIEN, "Fecha y hora (Lima)": FECHA,
        "Tamaño (KB)": f"{p.stat().st_size / 1024:.1f}", "SHA-256": hashlib.sha256(p.read_bytes()).hexdigest(),
        "Commit probado": COMMIT, "Estado": "Adjuntada", "Resultado del caso": "Aprobado",
        "Por qué falló (si falló)": "No aplica: el caso aprobó."})
guardar(wb, EVI)

# ---------------------------------------------------------------- RTM
RTM = QA / "05_Matriz_Trazabilidad_RTM" / "Matriz_de_Trazabilidad_RTM.xlsx"
wb = openpyxl.load_workbook(RTM)
portada(wb)
rt = wb["RTM"]
rtm = {
    "RQ-19": ("Ronda 2 (12/11): 28 rutas en 403 en CV y SM; mutación M1 detectada.", "RG-004, RG-060"),
    "RQ-20": ("Ronda 2 (12/11): sin 'CV' fijo; mutación M2 detectada.", "RG-027, RG-061"),
    "RQ-21": ("OBS-12 cerrada el 12/11 (503 si falla la comprobación). OBS-13 abierta: el bloque del proxy no corre "
              "en CI (8 omitidas). OBS-53 (503 en texto plano) para el PO. No bloquean.", "RG-028, RG-062, RG-063, RG-065"),
    "RQ-22": ("Ronda 2 (12/11): flag y rol oculto siguen decidiendo; guard 13/13.", "RG-029, RG-064"),
}
for ident, (obs, regs) in rtm.items():
    r = fila_de(rt, ident)
    rt.cell(r, col(rt, "Estado de ejecución")).value = "Aprobado"
    rt.cell(r, col(rt, "Defectos")).value = "Ninguno"
    rt.cell(r, col(rt, "Observación")).value = obs
    rt.cell(r, col(rt, "Casos de regresión")).value = regs
hi = wb["Historias"]
r = fila_de(hi, "SIG-34")
for k, v in {"Título": "Restringir el acceso al módulo de gases por espacio (subtareas SIG-202 a SIG-205, QA SIG-830)",
             "Épica": "EP-02 Análisis", "Estado en tablero": "Listo",
             "Subtarea: casos": "SIG-202 a SIG-205: Listo", "Subtarea: ejecución": "SIG-830: Listo",
             "Por qué no pasa": "No aplica: la historia pasa. OBS-13 (CI sin frontend) y OBS-53 (PO) no bloquean.",
             "Código en dev": "Sí: c07b6b42 en develop y main; jorge 50becfd4 igual a develop 1b4cf661 en "
                              "analisis-datos.controller.ts, modulo-activo.guard.ts y proxy.ts"}.items():
    hi.cell(r, col(hi, k)).value = v
guardar(wb, RTM)

"""Registra HU-40 (SIG-654 a SIG-657, ronda 2 del 24/11/2026) en los libros de QA.

Uso, desde esta carpeta:  py -3 registrar_HU-40.py
Es idempotente: si un ID ya existe, reescribe su fila. La ronda 1 (20/11) fue solo una auditoría
de código sin casos (Informe_QA_HU-40_2026-11-20.pdf); se registra en el historial de rondas.
"""
import hashlib
import json
from copy import copy
from pathlib import Path

import openpyxl

QA = Path(__file__).resolve().parent.parent
EV = QA / "03_Evidencias/HU-40"
F, C, RESP, H = "24/11/2026", "8a689490", "Jorge Luis Sacayco Rojas", "HU-40"
COMMIT = "8a689490 (qa_jorge; incluye origin/develop e3fc68cf y c01fcb88)"


def resumen(ruta):
    j = json.loads(ruta.read_text(encoding="utf-8"))
    por = {}
    for s in j["testResults"]:
        n = sum(a["status"] == "failed" for a in s["assertionResults"])
        if n:
            por[Path(s["name"].replace(chr(92), "/")).name] = n
        elif s.get("status") == "failed" and not s["assertionResults"]:
            por[Path(s["name"].replace(chr(92), "/")).name + " (no carga)"] = 1
    return {"ok": j["numPassedTests"], "fallos": j["numFailedTests"], "omitidas": j["numPendingTests"],
            "suites_fallidas": j["numFailedTestSuites"], "archivos": por}


def desglose(r):
    return ", ".join(f"{k.replace('.spec.ts', '')} {v}" for k, v in sorted(r["archivos"].items(), key=lambda x: -x[1])) or "sin fallos"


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
        c = ws.cell(r, i, v.replace("{r}", str(r)) if isinstance(v, str) else v)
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


jest = resumen(EV / "Jest_HU-40.json")
jest_env = resumen(EV / "Jest_HU-40_con-env.json")
obs = resumen(EV / "OBS_smtp-en-entorno.json")
sin = resumen(EV / "regresion/Regresion_sin-base.json")
con = resumen(EV / "regresion/Regresion_con-base.json")
pw = json.loads((EV / "Playwright_HU-40.json").read_text(encoding="utf-8"))["stats"]
assert (jest["ok"], jest["fallos"]) == (28, 0), jest
assert (jest_env["ok"], jest_env["fallos"]) == (27, 1), jest_env
assert (pw["expected"], pw["unexpected"]) == (8, 0), pw
NOTIF = "notificaciones.spec.ts"
sin_ajenos = {k: v for k, v in sin["archivos"].items() if k != NOTIF}
con_ajenos = {k: v for k, v in con["archivos"].items() if k != NOTIF}

# ───────────────────────── 02 Casos de prueba
ruta = QA / "02_Casos_de_Prueba/Casos_de_Prueba.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["Casos de Prueba"]
PW = "backend/qa/sigma/playwright_hu40/hu40.spec.js"
ENT = "Local: sigma_qa_hu40, API :3001, frontend :3002, buzón SMTP local con STARTTLS (127.0.0.1:2526), sin FCM"
casos = [
    ["CP-198", H, "RQ-76", "Funcional", "Alta", "Administrador de la organización (QA40A)",
     "QA40A con Ana Admin, Mario Monitor y Rita Rebote; QA40B con Bruno Admin (sembrar.cjs).",
     "1. Entrar como administrador a Administración → Notificaciones.\n2. Elegir «Vencimiento de EMO», marcar Correo y Push y los tres miembros.\n"
     "3. Escribir título y mensaje propios en la plantilla de correo y en la de push y guardar.\n4. Recargar.\n5. Leer la configuración de QA40B por API.",
     "Correo: «EMO QA40 · {{organizacion}}» / «Tu EMO vence el {{fecha}}. Agenda tu cita.»; push: «EMO por vencer» / «Vence el {{fecha}}.»",
     "«Configuración guardada.»; tras recargar siguen los canales, los destinatarios y las dos plantillas. QA40B conserva la regla inicial de EMO y solo ve a su miembro.",
     "Igual a lo esperado: la regla persiste y QA40B responde 200 con canales [] y el título inicial «Vencimiento de EMO».",
     "Aprobado", "Ninguno", "EV-HU40-07, EV-HU40-11, EV-HU40-13", RESP, F, PW, ENT, COMMIT],
    ["CP-199", H, "RQ-76", "Seguridad", "Alta", "Sin sesión / monitorista / administrador de otra organización",
     "Datos de CP-198.",
     "1. GET /api/notificaciones-organizacion/QA40A/configuracion sin sesión.\n2. Mismo GET y GET .../historial como monitorista de QA40A.\n"
     "3. GET y PUT .../QA40A/configuracion como administrador de QA40B.",
     "Cabecera X-Programa del espacio de cada usuario.",
     "401 sin sesión; 403 para el monitorista y para el administrador de otra organización; nada cambia.",
     "401, 403, 403, 403 y PUT rechazado (>= 400).", "Aprobado", "Ninguno", "EV-HU40-07, EV-HU40-11", RESP, F, PW, ENT, COMMIT],
    ["CP-200", H, "RQ-77", "Funcional", "Alta", "Miembro de la organización (monitorista)",
     "Datos de CP-198; Mario sin preferencias guardadas (recibe los canales de la regla).",
     "1. Entrar como Mario a Mis notificaciones.\n2. Desmarcar Correo en «Vencimiento de EMO».\n3. Recargar.\n4. Leer las preferencias de Rita por API.",
     "Evento EMO, canal correo.",
     "«Preferencia guardada.»; tras recargar Correo sigue desmarcado y Push marcado. Las preferencias de Rita no cambian (correo y push).",
     "Igual a lo esperado.", "Aprobado", "Ninguno", "EV-HU40-07, EV-HU40-11, EV-HU40-14", RESP, F, PW, ENT, COMMIT],
    ["CP-201", H, "RQ-78", "Integración", "Alta", "Plataforma de EMO (integración) y administrador",
     "Regla EMO de CP-198 y preferencia de Mario de CP-200. Clave NOTIFICACIONES_EMO_SECRET aleatoria de la corrida.",
     "1. POST /api/notificaciones-organizacion/integracion/emo sin clave.\n2. El mismo POST con la clave correcta.\n"
     "3. Esperar el despacho (cron de cada minuto, cola HT-34 en línea).\n4. Leer notificacion_envios y el buzón local.\n5. Abrir el historial en la pantalla.",
     "tenantId de QA40A, eventoId aleatorio, fecha 2026-12-01.",
     "401 sin clave y 202 con clave. 6 envíos (3 personas × 2 canales): correo de Ana aceptado con la plantilla y el nombre de la organización; "
     "correo de Mario omitido por su preferencia; correo de Rita rebotado (550); push de los tres omitido (FCM sin configurar). El buzón recibe solo el de Ana, por TLS y con X-Sigma-Notificacion = id del envío. La pantalla muestra las 6 filas con su motivo.",
     "Igual a lo esperado.", "Aprobado", "Ninguno", "EV-HU40-07, EV-HU40-08, EV-HU40-11, EV-HU40-12, EV-HU40-15", RESP, F, PW, ENT, COMMIT],
    ["CP-202", H, "RQ-78", "Integración", "Alta", "Adaptador de rebotes (integración) y administradores",
     "Envío por correo de Ana aceptado en CP-201. Claves aleatorias de la corrida.",
     "1. POST .../integracion/rebote sin clave, con la clave de EMO y con la de rebotes.\n2. Leer el envío.\n3. Ver el historial en pantalla.\n4. Como administrador de QA40B, leer su historial y el de QA40A.",
     "envioId del correo de Ana.",
     "401, 401 y 204; el envío pasa a «rebotado · smtp_rebote_posterior» y la pantalla dice «El proveedor informó un rebote posterior». QA40B ve su historial vacío y recibe 403 en el de QA40A.",
     "Igual a lo esperado.", "Aprobado", "Ninguno", "EV-HU40-07, EV-HU40-11, EV-HU40-16", RESP, F, PW, ENT, COMMIT],
    ["CP-203", H, "RQ-76, RQ-77, RQ-78", "Integración", "Alta", "Servicio (sin interfaz)",
     "PostgreSQL local; base desechable sigma_hu40_test con RLS y un rol sin BYPASSRLS (copia de npm run test:hu40).",
     "1. node qa/sigma/scripts_hu40/jest-hu40.mjs con QA_HU40_SIN_SMTP=1.\n2. Repetir sin QA_HU40_SIN_SMTP (SMTP_* del .env en el proceso).",
     "Suites notificaciones.spec.ts, push-notifications.service.spec.ts, rol-tenant-permisos.guard.spec.ts, endpoints-publicos.spec.ts y notificaciones.integration.spec.ts.",
     "28 de 28 en las dos configuraciones.",
     f"Sin SMTP_*: {jest['ok']} de 28. Con SMTP_* del .env: {jest_env['ok']} de 28; falla «distingue un error de transporte de un rebote y omite si falta configurar SMTP» "
     "porque la prueba crea ConfigService({}) y Nest lee process.env (OBS-83). El producto se comporta bien: CP-201 lo comprueba con SMTP real local.",
     "Aprobado", "Ninguno (OBS-83)", "EV-HU40-01 a EV-HU40-06, EV-HU40-09, EV-HU40-10", RESP, F,
     "src/modules/notificaciones-organizacion/notificaciones.spec.ts y notificaciones.integration.spec.ts (y 3 suites más)", "Local: sigma_hu40_test (desechable)", COMMIT],
]
for c in casos:
    agregar(ws, c)

ws = wb["Regresión"]
agregar(ws, ["RG-095", "Reprueba", "CP-203", H, "RQ-76 a RQ-78", "Media",
             "Las 5 suites de HU-40 en una sola ejecución de Jest, con y sin SMTP_* en el proceso.",
             "Detecta la dependencia de notificaciones.spec.ts con el entorno (OBS-83).", "Tras cambios en notificaciones-organizacion.", "OBS-83",
             "node qa/sigma/scripts_hu40/jest-hu40.mjs", "No aplica", "Aprobado con observación", F, RESP,
             f"Sin SMTP_*: {jest['ok']}/{jest['fallos']}. Con SMTP_* del .env: {jest_env['ok']}/{jest_env['fallos']}; aislado, notificaciones.spec.ts "
             f"con SMTP ficticio da {obs['ok']}/{obs['fallos']}.", "Sprint 3", "EV-HU40-01 a EV-HU40-06", "OBS-83"])
agregar(ws, ["RG-096", "Regresión", "Transversal", H, "CA-01 a CA-03", "Alta",
             f"Jest completo sin DATABASE_URL en el shell (las suites que cargan backend/.env usan sigma_db), en serie: {sin['ok']} aprobadas, "
             f"{sin['fallos']} fallidas, {sin['omitidas']} omitidas.",
             "Configuración por defecto, la del CI (ci.yml: npm run test:ci).", "Al cierre de sprint.", "OBS-80, OBS-83",
             "npx jest --ci --runInBand", "No aplica", "Aprobado con fallos ajenos" if sin_ajenos else "Aprobado", F, RESP,
             (f"notificaciones.spec.ts {sin['archivos'].get(NOTIF, 0)} (OBS-83). " if NOTIF in sin["archivos"] else "notificaciones.spec.ts sin fallos. ")
             + f"Ajenos a HU-40: {desglose({'archivos': sin_ajenos})} (OBS-80).", "Sprint 3", "EV-HU40-17", "OBS-59 (sigma_db sin migrar), OBS-80"])
agregar(ws, ["RG-097", "Regresión", "Transversal", H, "CA-01 a CA-03", "Alta",
             f"Jest completo con DATABASE_URL=sigma_qa_hu40 (migrada a 8a689490), en serie: {con['ok']} aprobadas, {con['fallos']} fallidas, {con['omitidas']} omitidas.",
             "Configuración de QA, con base migrada.", "Al cierre de sprint.", "OBS-80, OBS-83",
             "npx jest --ci --runInBand", "No aplica", "Aprobado con fallos ajenos" if con_ajenos else "Aprobado", F, RESP,
             (f"notificaciones.spec.ts {con['archivos'].get(NOTIF, 0)} (OBS-83). " if NOTIF in con["archivos"] else "notificaciones.spec.ts sin fallos. ")
             + f"Ajenos a HU-40: {desglose({'archivos': con_ajenos})} (OBS-80). detectores 2 son timeouts de 5 s por carga: aislado 22 de 22 "
             "(Detectores_aislado_con-base.json, OBS-73).", "Sprint 3", "EV-HU40-18", "OBS-73, OBS-80"])

def resumen_historia(rs, titulo, valores):
    """Agrega «Resultado por historia» con la fila de HU-40 debajo del último bloque; si ya existe, la reescribe."""
    try:
        r = fila(rs, H)
    except KeyError:
        L = ultima(rs)
        rs.cell(L + 2, 1, titulo)._style = copy(rs.cell(L - 1, 1)._style)
        r = L + 3
    modelo = r - 3 if rs.cell(r - 3, 1).value else r - 1
    for i, v in enumerate(valores, 1):
        c = rs.cell(r, i, v.replace("{r}", str(r)))
        c._style = copy(rs.cell(modelo, i)._style)


resumen_historia(wb["Resumen"], "Resultado por historia · actualización v3.5",
                 [H, "=COUNTIF('Casos de Prueba'!B:B,A{r})", "Aprobado con observaciones", "6 de 6 (CP-198 a CP-203); OBS-83 a OBS-85 no bloquean"])
portada(wb["Portada"], "3.5", "HU-40 ronda 2: CP-198 a CP-203 y RG-095 a RG-097")
guardar(wb, ruta)

# ───────────────────────── 03 Evidencias
ruta = QA / "03_Evidencias/Registro_de_Evidencias.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["Registro"]
evs = [
    ("EV-HU40-01", "CP-203", "Informe", "Reporte HTML de Jest de las 5 suites de HU-40 sin SMTP_*: 28 de 28.", "Jest_HU-40.html", ""),
    ("EV-HU40-02", "CP-203", "Log", "Salida JSON de Jest de la misma corrida, 28 de 28.", "Jest_HU-40.json", ""),
    ("EV-HU40-03", "CP-203", "Log", "Consola: base desechable creada, migraciones y borrado.", "Jest_HU-40.log", ""),
    ("EV-HU40-04", "RG-095", "Informe", "Reporte HTML de Jest con SMTP_* del .env: 27 de 28 (OBS-83).", "Jest_HU-40_con-env.html", ""),
    ("EV-HU40-05", "RG-095", "Log", "Salida JSON de la corrida con SMTP_* del .env, 27 de 28.", "Jest_HU-40_con-env.json", ""),
    ("EV-HU40-06", "RG-095", "Log", "notificaciones.spec.ts aislado con SMTP ficticio en el entorno: 14 de 15 (reproduce OBS-83).", "OBS_smtp-en-entorno.json", ""),
    ("EV-HU40-07", "CP-198 a CP-202", "Informe", "Reporte HTML de Playwright: 8 de 8.", "playwright/index.html", ""),
    ("EV-HU40-08", "CP-201", "Log", "Correo recibido por el buzón local: TLS, asunto de la plantilla y X-Sigma-Notificacion.", None, "buzon/"),
    ("EV-HU40-09", "CP-203", "Captura", "Extracto del reporte de Jest sin SMTP_* (resumen y primeras 4 de 28 filas).", "EV-HU40-09_captura-informe-jest.png", ""),
    ("EV-HU40-10", "RG-095", "Captura", "Reporte de Jest con SMTP_*: la prueba que falla y su mensaje.", "EV-HU40-10_captura-jest-con-env.png", ""),
    ("EV-HU40-11", "CP-198 a CP-202", "Captura", "Reporte de Playwright: contadores y las 8 pruebas.", "EV-HU40-11_captura-informe-playwright.png", ""),
    ("EV-HU40-12", "CP-202", "Captura", "Historial «Últimos 100 envíos» con aceptado, omitido y los dos tipos de rebote.", "EV-HU40-12_historial-recortado.png", ""),
    ("EV-HU40-13", "CP-198", "Captura", "Pantalla de configuración tras guardar la alerta EMO.", "EV-HU40-CP198_configuracion-guardada.png", ""),
    ("EV-HU40-14", "CP-200", "Captura", "Mis notificaciones de Mario con el correo de EMO desactivado.", "EV-HU40-CP200_mis-notificaciones.png", ""),
    ("EV-HU40-15", "CP-201", "Captura", "Historial de envíos tras el evento EMO.", "EV-HU40-CP201_historial-envios.png", ""),
    ("EV-HU40-16", "CP-202", "Captura", "Historial con el rebote posterior del correo de Ana.", "EV-HU40-CP202_rebote-posterior.png", ""),
    ("EV-HU40-17", "RG-096", "Log", f"Regresión completa sin DATABASE_URL: JSON de Jest ({sin['ok']} aprobadas, {sin['fallos']} fallidas).", "Regresion_sin-base.json", "regresion/"),
    ("EV-HU40-18", "RG-097", "Log", f"Regresión completa con sigma_qa_hu40: JSON de Jest ({con['ok']} aprobadas, {con['fallos']} fallidas).", "Regresion_con-base.json", "regresion/"),
]
for ev, caso, tipo, que, archivo, sub in evs:
    if archivo is None:
        archivo = sorted(p.name for p in (EV / "buzon").glob("*.json"))[0]
    b = (EV / sub / archivo).read_bytes()
    falla = ev in ("EV-HU40-04", "EV-HU40-05", "EV-HU40-06", "EV-HU40-10", "EV-HU40-17", "EV-HU40-18")
    agregar(ws, [ev, caso, H, tipo, que, archivo, f"03_Evidencias/HU-40/{sub}", RESP, F, f"{len(b) / 1024:.1f}",
                 hashlib.sha256(b).hexdigest(), C, "Adjuntada", "Aprobado",
                 "Fallos de la prueba con SMTP_* en el entorno (OBS-83) o ajenos a HU-40 (OBS-80)." if falla else "No aplica: el caso aprobó."])
portada(wb["Portada"], "3.2", "HU-40 ronda 2: EV-HU40-01 a EV-HU40-18")
guardar(wb, ruta)

# ───────────────────────── 04 Defectos
ruta = QA / "04_Defectos/Registro_de_Defectos.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["Observaciones"]
m = fila(ws, "OBS-82")
agregar(ws, ["OBS-83", "CP-203", H,
             "notificaciones.spec.ts › «distingue un error de transporte de un rebote y omite si falta configurar SMTP» falla si el proceso de Jest "
             "tiene SMTP_HOST, SMTP_USER y SMTP_PASS (por ejemplo, el .env local cargado por scripts/qa-hu40.mjs u otra suite): crea "
             "new ConfigService({}) y Nest lee process.env, así que obtiene «error» en vez de «omitido». El producto está bien; el CI no define SMTP_*.",
             "En la prueba, borrar SMTP_* de process.env en un beforeEach/afterEach o pasar a CanalesNotificacionService un ConfigService simulado (get → undefined).",
             RESP, F, "Abierta", "Prueba frágil", "Baja", "Dev (serujos, SIG-656)", None, None,
             "No bloquea HU-40: 28 de 28 sin SMTP_* y CP-201 comprueba el comportamiento con SMTP real local."], modelo=m)
agregar(ws, ["OBS-84", "CP-201", H,
             "Para producción faltan: aplicar 0142_notificaciones_organizacion.sql, configurar SMTP, FCM y las claves NOTIFICACIONES_EMO_SECRET y "
             "NOTIFICACIONES_REBOTE_SECRET, y un adaptador del proveedor de correo que valide su webhook antes de llamar a /integracion/rebote "
             "(no existe). Sin FCM, todo push queda «omitido · Push sin configurar».",
             "Nota para el despliegue; que el PO decida el proveedor de correo y si se hace el adaptador de rebotes en esta HU o en otra.",
             RESP, F, "Abierta", "Decisión del PO", "Media", "PO", None, None,
             "No es un defecto: los criterios no piden producción. QA probó SMTP real local (STARTTLS) y el receptor de rebotes con su clave."], modelo=m)
agregar(ws, ["OBS-85", "CP-201", H,
             "Los EMO viven fuera de SIGMA: el aviso de vencimiento de EMO solo llega si la otra plataforma llama a POST /notificaciones-organizacion/integracion/emo "
             "con la clave. Hoy ningún sistema lo hace; QA simuló esa llamada.",
             "Que el PO confirme quién integra la plataforma de EMO y cuándo.",
             RESP, F, "Abierta", "Decisión del PO", "Media", "PO", None, None, "No bloquea HU-40: el receptor cumple y queda registrado."], modelo=m)
hr = wb["Historial de rondas"]
def ronda(valores):
    """El ID de esta hoja es (ronda, historia): «Ronda 1» se repite entre historias."""
    r = next((x[0].row for x in hr.iter_rows(min_row=2) if x[0].value == valores[0] and x[1].value == valores[1]), ultima(hr) + 1)
    for i, v in enumerate(valores, 1):
        hr.cell(r, i, v)._style = copy(hr.cell(2, i)._style)


ronda(["Ronda 1", H, "20/11/2026", "eaee6cac (develop) y 3faad413 (jos)", "0", "0", "0", "0", "0", "0", "0", "Informe_QA_HU-40_2026-11-20.pdf",
       "Auditoría de código sin ejecución: no había código de SIG-654 a SIG-656 (NO APTA). Llegó después en e3fc68cf (23/11) y c01fcb88 (24/11)."])
ronda(["Ronda 2", H, F, COMMIT, "6", "6", "0", "0", "0", "0", "3", "EV-HU40-01 a EV-HU40-18",
       f"Jest 28/28 sin SMTP_* y 27/28 con ellos (OBS-83); Playwright 8/8 con SMTP local; regresión {sin['ok']}/{sin['fallos']} por defecto y "
       f"{con['ok']}/{con['fallos']} con base, fallos ajenos a HU-40 (OBS-80)."])
resumen_historia(wb["Resumen"], "Resultado por historia · actualización v3.4",
                 [H, "=COUNTIF(Defectos!C:C,A{r})", "0 abiertos",
                  "Sin defectos del producto; OBS-83 (Dev, prueba frágil), OBS-84 y OBS-85 (PO) abiertas, no bloquean"])
portada(wb["Portada"], "3.4", "HU-40 ronda 2: sin defectos; OBS-83 a OBS-85")
guardar(wb, ruta)

# ───────────────────────── 05 RTM
ruta = QA / "05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["RTM"]
NC = '=IF(TRIM(G{r})="",IF(A{r}="","",0),LEN(G{r})-LEN(SUBSTITUTE(G{r},",",""))+1)'
CB = '=IF(A{r}="","",IF(N(H{r})=0,"Sin cubrir","Cubierto"))'
for rq, txt, ca, sub, cps, obsv in [
    ("RQ-76", "CA-1 · Las notificaciones usan plantillas de correo y push por tenant, con destinatarios y canales que configura el administrador.",
     "HU-40 (código anterior HU-SA45) · CA-1", "SIG-654", "CP-198, CP-199, CP-203",
     "Plantilla y regla por organización; QA40B no ve ni cambia las de QA40A (403). Solo el administrador configura."),
    ("RQ-77", "CA-2 · Cada usuario dispone de sus preferencias de notificación.", "HU-40 (código anterior HU-SA45) · CA-2", "SIG-655",
     "CP-200, CP-201, CP-203", "La preferencia restringe los canales de la regla: el correo de Mario quedó «omitido · preferencia_del_usuario»."),
    ("RQ-78", "CA-3 · Los envíos y rebotes quedan registrados.", "HU-40 (código anterior HU-SA45) · CA-3", "SIG-656",
     "CP-201, CP-202, CP-203", "Aceptado, omitido, rebote inmediato (550) y rebote posterior registrados y visibles. Proveedores reales no probados (OBS-84)."),
]:
    agregar(ws, [rq, txt, ca, H, sub, "Alta", cps, NC, CB, "Aprobado", "Ninguno", obsv, "RG-095 a RG-097"])
ws = wb["Historias"]
m = fila(ws, "SIG-28")
r = agregar(ws, [H, "HU-40", "Configurar las notificaciones de la organización", "Avance 3 · Producto configurable e integraciones", "Listo (propuesto)",
                 "SIG-654: Listo · SIG-655: Listo · SIG-656: Listo", "SIG-657: Listo", "RQ-76, RQ-77, RQ-78"], modelo=m)
for col in range(9, 17):
    ws.cell(r, col, ws.cell(m, col).value.replace(f"A{m}", f"A{r}").replace(f"$A{m}", f"$A{r}")
            .replace(f"K{m}", f"K{r}").replace(f"M{m}", f"M{r}").replace(f"O{m}", f"O{r}")
            .replace(f"L{m}", f"L{r}").replace(f"N{m}", f"N{r}").replace(f"J{m}", f"J{r}").replace(f"I{m}", f"I{r}"))
    ws.cell(r, col)._style = copy(ws.cell(m, col)._style)
ws.cell(r, 17, "No aplica: la historia pasa (6 de 6 casos, 0 defectos). OBS-83 (Dev, prueba frágil con SMTP_* en el entorno), OBS-84 y OBS-85 (PO, "
               "despliegue e integración de EMO) abiertas, no bloquean. Regresión con fallos ajenos a HU-40 (OBS-80).")
ws.cell(r, 18, "Sí: e3fc68cf (23/11) y c01fcb88 (24/11, serujos) en origin/develop; probados en qa_jorge 8a689490.")
for col in (17, 18):
    ws.cell(r, col)._style = copy(ws.cell(m, col)._style)
portada(wb["Portada"], "3.4", "HU-40 ronda 2: RQ-76 a RQ-78 aprobados")
guardar(wb, ruta)
print("jest", jest["ok"], jest["fallos"], "| con env", jest_env["ok"], jest_env["fallos"], "| pw", pw)
print("sin base:", sin["ok"], sin["fallos"], sin["omitidas"], desglose(sin))
print("con base:", con["ok"], con["fallos"], con["omitidas"], desglose(con))

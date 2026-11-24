"""QA de HT-22 (SIG-51, subtareas SIG-270 a SIG-273) en los documentos de QA de SIGMA.

Uso, desde backend/qa/sigma:  py -3.13 scripts_ht22/actualizar_qa_ht22.py
Amplía Casos, Regresión, Observaciones, Historial, Evidencias y RTM, y crea el plan v2.4 desde v2.3.
Es idempotente: si una fila ya existe por su ID, la sobrescribe.
"""
import copy
import hashlib
from pathlib import Path

import docx
import openpyxl

QA = Path(__file__).resolve().parent.parent
EV = QA / "03_Evidencias" / "HT-22" / "SIG-273_QA_2026-11-23"
EV_REL = "03_Evidencias/HT-22/SIG-273_QA_2026-11-23/"
FECHA = "23/11/2026"
COMMIT = "f248e99d"
QUIEN = "Jorge Luis Sacayco Rojas"
HIST = "SIG-51"
ENTORNO = "Local · PostgreSQL 18.4, base desechable sigma_ht22_qa_test · app como sigma_app (RLS)"
PORTADA = (f"{FECHA} · alcance consolidado anterior y HT-22 aislamiento entre tenants (SIG-51, "
           "subtareas SIG-270 a SIG-273)")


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


def poner(ws, ident, datos):
    r = fila_de(ws, ident)
    if r is None:
        r = ultima(ws) + 1
        for c in range(1, ws.max_column + 1):
            o, d = ws.cell(r - 1, c), ws.cell(r, c)
            if o.has_style:
                d._style = copy.copy(o._style)
    ws.cell(r, 1).value = ident
    for k, v in datos.items():
        ws.cell(r, col(ws, k)).value = v
    return r


def portada(wb):
    if "Portada" in wb.sheetnames:
        wb["Portada"]["B8"].value = PORTADA


def guardar(wb, ruta):
    wb.calculation.fullCalcOnLoad = True
    wb.save(ruta)
    print("guardado", ruta.relative_to(QA))


# ------------------------------------------------------------------ casos
CASOS = [
    ("CP-187", "RQ-70", "Funcional", "Crítica",
     "Base desechable migrada con npm run db:migrate y npm run db:rol-app, como el workflow.",
     "1. npm run test:ht22 con HT22_ADMIN_DATABASE_URL a sigma_ht22_qa_test.\n2. Leer resumen.json: endpoints "
     "inventariados, probados, fuera de controladores y sin prueba.",
     "Dos tenants sintéticos A y B (marcas HT22A / HT22B) en las 75 tablas con tenant_id.",
     "La suite inventaría todas las rutas registradas en Nest y lanza al menos un intento en cada una; 0 rutas "
     "fuera de controladores y 0 sin prueba.",
     "432 de 432 endpoints probados; 0 fuera de controladores; 0 sin prueba; 75 de 75 tablas sembradas.",
     "Aprobado", "EV-CP-187; " + EV_REL + "suite-rls.html", "scripts/qa-ht22-aislamiento.ts (npm run test:ht22)"),
    ("CP-188", "RQ-70", "Funcional", "Alta",
     "Inventario generado por CP-187.",
     "1. Contar las rutas desde los decoradores @Controller/@Get/@Post/@Put/@Patch/@Delete de los "
     "*.controller.ts, sin usar la suite.\n2. Compararlas con inventario-endpoints.json.",
     "backend/src en f248e99d.",
     "Las rutas del código y las del inventario de la suite son las mismas.",
     "432 en el código y 432 en el inventario; 0 solo en el código y 0 solo en el inventario.",
     "Aprobado", "EV-CP-188; " + EV_REL + "inventario-independiente.html",
     EV_REL + "herramientas/inventario-independiente.mjs"),
    ("CP-189", "RQ-71", "Negativa", "Crítica",
     "Código de qa_jorge sin cambios; la suite limpia sale con 0 (CP-187).",
     "1. Quitar filtroPrograma(usuarios.programaId) de cambiarHibrido (equipo-trabajo.service.ts).\n2. npm run "
     "test:ht22.\n3. Revertir con git checkout.",
     "Mutación de una línea, revertida al terminar (git status limpio).",
     "La suite detecta la escritura cruzada y termina con código distinto de 0, lo que pone el job del CI en rojo.",
     "PATCH /equipo-trabajo/:id/hibrido: B 200, control 404, FUGA_ESCRITURA en usuarios; 1 fuga; salida 1.",
     "Aprobado", "EV-CP-189; " + EV_REL + "mutacion-fuga.html", "npm run test:ht22 (mutación manual)"),
    ("CP-190", "RQ-71", "Seguridad", "Alta",
     "Misma base; corrida limpia de CP-187.",
     "1. npm run test:ht22 -- --autoprueba (ataca con el owner, que por diseño entra en B).\n2. Comparar con la "
     "corrida limpia.",
     "Owner de plataforma con X-Programa de B.",
     "El oráculo marca como fuga el acceso del owner a B (si no, una corrida en verde no probaría nada) y la "
     "corrida normal no da falsos positivos.",
     "Autoprueba: 237 fugas detectadas, «AUTOPRUEBA OK», salida 0. Corrida normal: 461 intentos AISLADO, 0 fugas.",
     "Aprobado", "EV-CP-190; " + EV_REL + "autoprueba.html", "npm run test:ht22 -- --autoprueba"),
    ("CP-191", "RQ-71", "Negativa", "Media",
     "Ninguna.",
     "1. npm run test:ht22 con HT22_ADMIN_DATABASE_URL apuntando a sigma_db (sin «test» en el nombre).",
     "sigma_db local.",
     "La suite se niega a correr sin escribir nada y sale con código distinto de 0.",
     "«La base sigma_db no parece de prueba…»; salida 2; sin escrituras.",
     "Aprobado", "EV-CP-191; " + EV_REL + "negativos.html", "scripts/qa-ht22-aislamiento.ts"),
    ("CP-192", "RQ-72", "Funcional", "Alta",
     "Workflow .github/workflows/aislamiento-tenants.yml en qa_jorge (de ac8725fe).",
     "1. Revisar por código el disparo, el paso de la suite, la propagación del código de salida, el rol "
     "restringido, la base y los artefactos.",
     "aislamiento-tenants.yml y backend/package.json en f248e99d.",
     "Se dispara en todo pull_request sin filtros de rama ni ruta; la suite corre con RLS y su código de salida "
     "no se ignora; los reportes se adjuntan aunque falle.",
     "9 de 9 comprobaciones estáticas cumplen (pull_request sin filtros, sin continue-on-error, db:rol-app, base "
     "sigma_ht22_test, upload-artifact con if: always()).",
     "Aprobado", "EV-CP-192; " + EV_REL + "revision-workflow.html",
     EV_REL + "herramientas/revisar-workflow.mjs"),
    ("CP-193", "RQ-72", "Funcional", "Alta",
     "Acceso de lectura a GitHub Actions y a la protección de ramas del repositorio.",
     "1. Abrir un PR real y ver el run «HT-22 (aislamiento entre organizaciones)».\n2. Confirmar que es un "
     "required status check en develop y main.",
     "Repositorio Ceneris-team/Plataforma_San_Martin.",
     "El job corre en el PR y bloquea la fusión si falla.",
     "Prueba indirecta aceptada por el responsable de QA (23/11): los mismos pasos del workflow sobre develop "
     "931202b7 dieron salida 0 limpia y salida 1 con la fuga inyectada (SIG-272, 6e48fed9 en jorge), y aquí "
     "CP-189. Qué no se vio: el run en GitHub ni el required check; se revisan al cierre (OBS-75).",
     "Aprobado", "6e48fed9 (jorge): 03_Evidencias/HT-22/SIG-272_2026-11-23/resultado.md; EV-CP-189",
     "Workflow aislamiento-tenants.yml (pasos reproducidos en local)"),
]

REGRESION = [
    ("RG-083", "Regresión", "CP-187", "RQ-71", "Alta",
     "La misma suite con la app conectada como dueño (--sin-rls): qué aislamiento da solo el código.",
     "La regla de la skill: correr con la configuración del CI (RLS) y sin ella, y dar las dos cifras.",
     "OBS-76", "npm run test:ht22 -- --sin-rls",
     "Informativo: 11 fugas de la capa de aplicación (salida 1) que la RLS tapa; con RLS, 0 (CP-187).",
     EV_REL + "suite-sin-rls.html", "Ninguno"),
    ("RG-084", "Regresión", "Transversal", "RQ-70 a RQ-72", "Alta",
     "Jest completo con la configuración por defecto (backend/.env → sigma_db local, en paralelo).",
     "Comprobar que HT-22 (ac8725fe: equipo-trabajo.service.ts, endpoints-publicos.spec.ts) no rompe nada.",
     "OBS-73, OBS-59, OBS-78",
     "npx jest (y reejecución en serie de los 16 archivos que fallan; luego los 7 restantes con la base migrada)",
     "1629 aprobadas, 145 fallidas, 29 omitidas. En serie: 31 fallidas en 7 archivos (28 por columnas que faltan "
     "en sigma_db, OBS-59). Con la base migrada: 87 de 88; el fallo (qa-hu23-flota 1) es OBS-78. Ninguno de HT-22.",
     EV_REL + "regresion/reporte-jest-completo.html", "Timeouts por carga (OBS-73); sigma_db sin migrar (OBS-59)"),
    ("RG-085", "Regresión", "Transversal", "RQ-71", "Alta",
     "HT-21 (dependencia): sin contexto de tenant, 0 filas por los dos pools; controles positivos.",
     "HT-22 depende de la RLS de HT-21.",
     "Ninguno", "npm run test:ht21 sobre sigma_ht22_qa_test",
     "16 de 16 OK; sin contexto, 0 de 987 filas; salida 0.",
     EV_REL + "regresion/ht21.html", "Ninguno"),
    ("RG-086", "Regresión", "Transversal", "RQ-70", "Media",
     "Superficie pública del API (endpoints-publicos.spec.ts), que ac8725fe modificó.",
     "Cambió en el mismo commit que la suite y el workflow.",
     "Ninguno", "npx jest src/modules/auth/endpoints-publicos.spec.ts",
     "4 de 4 aprobadas.",
     EV_REL + "regresion/reporte-jest-completo.html", "Ninguno"),
]

OBSERVACIONES = [
    ("OBS-75", "CP-193",
     "CA-3 solo está verificado por revisión del YAML: no se vio un run real en un PR ni se confirmó que «HT-22 "
     "(aislamiento entre organizaciones)» sea un required status check en develop y main (repo privado, sin gh). "
     "Sin el check obligatorio, un job en rojo no impide fusionar.",
     "Decisión del 23/11: se acepta la prueba indirecta (SIG-272 en jorge, 6e48fed9) y el run real se revisa al "
     "finalizar todo; si falla, se corrige en ese momento.",
     "Aceptada", "Confirmación", "Media", "QA (al cierre)"),
    ("OBS-76", "RG-083",
     "Sin RLS (app como postgres) la suite encuentra 11 fugas en la capa de aplicación: GET /personal/export, "
     "/personal/proyectos-asignables, /programas; POST /ajustes-descanso, /proyectos/:id/basico/preview, "
     "/proyectos/:id/personal, /proyectos/:proyectoId/equipos; PATCH y DELETE /catalogos/opciones/:id; PATCH "
     "/equipos/alertas/calibracion/:id/leer; PATCH /informes/aprobar. Con RLS, 0.",
     "El aislamiento depende de que cada entorno conecte como sigma_app (despliegue de HT-21). Corregir los filtros "
     "como defensa en profundidad.",
     "Abierta", "Mejora técnica", "Media", "Dev"),
    ("OBS-77", "CP-187",
     "Control positivo parcial: A recibe 2xx en 225 de 432 endpoints y ve su propio marcador en 148; en el resto, "
     "un 404 de B no demuestra aislamiento. 5 escrituras responden 500 con B y con el control (POST/DELETE "
     "/push-tokens, POST /personal/import, /personal/sap/importar-excel, /cadenas-custodia/generar): "
     "UNDEFINED_VALUE de postgres.js por falta de validación.",
     "Ampliar valores válidos de la suite (AJUSTES/valorValido) y validar el cuerpo de esos 5 endpoints (400 en vez "
     "de 500).",
     "Abierta", "Mejora técnica", "Baja", "Dev"),
    ("OBS-78", "RG-084",
     "El sembrado de HT-22 inserta gas_lecturas con ids fijos 2201 y 2202 (datos-tenants.ts) sin avanzar "
     "gas_lecturas_id_seq. Si otra suite reutiliza la base, su INSERT choca con gas_lecturas_pkey "
     "(qa-hu23-flota CP-HU23-13). En el CI no ocurre: base nueva y la suite corre sola.",
     "Tras sembrar, hacer setval de la secuencia al máximo id, o dejar que la base asigne el id.",
     "Abierta", "Mejora técnica", "Baja", "Dev"),
]

EVIDENCIAS = [
    ("EV-CP-187", "CP-187", "Informe", "Suite con RLS: 432/432 endpoints, 461 intentos, 0 fugas, salida 0.", "suite-rls.html"),
    ("EV-CP-187b", "CP-187", "Captura", "Resumen de la suite con RLS.", "EV-CP-187_captura-suite-rls.png"),
    ("EV-CP-187c", "CP-187", "Log", "Resultados por intento de la corrida con RLS.", "rls/resultados.json"),
    ("EV-CP-188", "CP-188", "Informe", "Inventario independiente: 432 en el código y 432 en la suite.", "inventario-independiente.html"),
    ("EV-CP-188b", "CP-188", "Captura", "Resumen del inventario independiente.", "EV-CP-188_captura-inventario-independiente.png"),
    ("EV-CP-189", "CP-189", "Informe", "Fuga inyectada en cambiarHibrido: FUGA_ESCRITURA, salida 1.", "mutacion-fuga.html"),
    ("EV-CP-189b", "CP-189", "Captura", "Resumen de la corrida con la fuga inyectada.", "EV-CP-189_captura-fuga-inyectada.png"),
    ("EV-CP-189c", "CP-189", "Log", "Diff de la mutación (revertida).", "mutacion/diff-mutacion.txt"),
    ("EV-CP-190", "CP-190", "Informe", "Autoprueba: 237 fugas detectadas atacando con el owner.", "autoprueba.html"),
    ("EV-CP-190b", "CP-190", "Captura", "Resumen de la autoprueba.", "EV-CP-190_captura-autoprueba.png"),
    ("EV-CP-191", "CP-191", "Informe", "Base sin «test»: la suite se niega, salida 2.", "negativos.html"),
    ("EV-CP-191b", "CP-191", "Captura", "Log del caso negativo.", "EV-CP-191_captura-negativos.png"),
    ("EV-CP-192", "CP-192", "Informe", "Revisión del workflow: 9 de 9 comprobaciones; 2 pendientes en GitHub.", "revision-workflow.html"),
    ("EV-CP-192b", "CP-192", "Captura", "Tabla de comprobaciones del workflow.", "EV-CP-192_captura-revision-workflow.png"),
    ("EV-RG-083", "RG-083", "Informe", "Suite sin RLS: 11 fugas de la capa de aplicación.", "suite-sin-rls.html"),
    ("EV-RG-083b", "RG-083", "Captura", "Resumen de la suite sin RLS.", "EV-RG-083_captura-suite-sin-rls.png"),
    ("EV-RG-084", "RG-084", "Informe", "Jest completo por defecto: 1629 aprobadas, 145 fallidas, 29 omitidas.", "regresion/reporte-jest-completo.html"),
    ("EV-RG-084b", "RG-084", "Captura", "Cabecera del Jest completo.", "EV-RG-084_captura-jest-completo.png"),
    ("EV-RG-084c", "RG-084", "Informe", "Reejecución en serie de los 16 archivos: 361 aprobadas, 31 fallidas.", "regresion/reporte-jest-reejecucion-serie.html"),
    ("EV-RG-084d", "RG-084", "Informe", "Los 7 archivos restantes con la base migrada: 87 de 88.", "regresion/reporte-jest-base-migrada.html"),
    ("EV-RG-085", "RG-085", "Informe", "HT-21: 16 de 16 comprobaciones.", "regresion/ht21.html"),
]

# ------------------------------------------------------------------ Casos de Prueba
RUTA = QA / "02_Casos_de_Prueba" / "Casos_de_Prueba.xlsx"
wb = openpyxl.load_workbook(RUTA)
portada(wb)
ws = wb["Casos de Prueba"]
for (cp, rq, tipo, prio, pre, pasos, datos, esperado, obtenido, estado, evid, test) in CASOS:
    poner(ws, cp, {"Historia": HIST, "Requisito": rq, "Tipo": tipo, "Prioridad": prio,
                   "Rol / usuario": "Administrador del tenant A (atacante) frente al tenant B",
                   "Precondición": pre, "Pasos": pasos, "Datos de prueba": datos,
                   "Resultado esperado": esperado, "Resultado obtenido": obtenido, "Estado": estado,
                   "Defecto": "Ninguno" if estado == "Aprobado" else "Ninguno (bloqueado por acceso, OBS-75)",
                   "Evidencia": evid, "Ejecutado por": QUIEN, "Fecha": FECHA, "Test automatizado": test,
                   "Entorno": ENTORNO, "Commit probado": f"{COMMIT} (qa_jorge, incluye develop 931202b7)"})
rg = wb["Regresión"]
for (ident, nivel, caso, rq, prio, que, porque, defecto, script, obs, evid, entorno) in REGRESION:
    poner(rg, ident, {"Nivel": nivel, "Caso": caso, "Historia": HIST, "Requisito": rq, "Prioridad": prio,
                      "Qué verifica": que, "Por qué está en la suite": porque,
                      "Cuándo se ejecuta": "En cada PR (workflow) y al cierre de sprint.",
                      "Defecto relacionado": defecto, "Script (qa/automatizacion)": script,
                      "Resultado previo 07/10/2026": "No aplica",
                      "Resultado regresión": "Informativo" if ident == "RG-083" else (
                          "Aprobado con fallos ajenos" if ident == "RG-084" else "Aprobado"),
                      "Fecha": FECHA, "Ejecutado por": QUIEN, "Observación": obs, "Sprint": "Sprint 3",
                      "Evidencia": evid, "Fallos de entorno": entorno})
guardar(wb, RUTA)

# ------------------------------------------------------------------ Defectos
RUTA = QA / "04_Defectos" / "Registro_de_Defectos.xlsx"
wb = openpyxl.load_workbook(RUTA)
portada(wb)
ob = wb["Observaciones"]
for (ident, caso, texto, sug, estado, tipo, sev, resp) in OBSERVACIONES:
    poner(ob, ident, {"Caso": caso, "Historia": HIST, "Observación": texto, "Sugerencia": sug,
                      "Reportado por": QUIEN, "Fecha": FECHA, "Estado": estado, "Tipo": tipo,
                      "Severidad": sev, "Responsable": resp,
                      "Resolución": "No bloquea el cierre de SIG-273." if ident != "OBS-75"
                      else "Aceptada el 23/11 con prueba indirecta; el run en GitHub se revisa al cierre."})
hr = wb["Historial de rondas"]
r = next((i for i in range(2, hr.max_row + 1) if hr.cell(i, 2).value == HIST and hr.cell(i, 3).value == FECHA), None)
if r is None:
    r = ultima(hr) + 1
    for c in range(1, hr.max_column + 1):
        if hr.cell(r - 1, c).has_style:
            hr.cell(r, c)._style = copy.copy(hr.cell(r - 1, c)._style)
for k, v in {"Ronda": "Ronda 1", "Historia": HIST, "Fecha": FECHA, "Commit probado": COMMIT,
             "Casos ejecutados": "7", "Aprobados": "7", "Fallidos": "0", "Bloqueados": "0",
             "Defectos nuevos": "0", "Defectos cerrados": "0", "Observaciones nuevas": "4",
             "Evidencias": "EV-CP-187 a EV-CP-192, EV-RG-083 a EV-RG-085",
             "Comentario": "QA de HT-22 (SIG-273) en qa_jorge. CA-1 y CA-2 cumplen; CA-3 con prueba indirecta aceptada (OBS-75: run en GitHub al cierre). "
                           "Antecedente: SIG-272 verificado el 23/11 sobre develop 931202b7 (6e48fed9, en jorge)."}.items():
    hr.cell(r, col(hr, k)).value = v
guardar(wb, RUTA)

# ------------------------------------------------------------------ Evidencias
RUTA = QA / "03_Evidencias" / "Registro_de_Evidencias.xlsx"
wb = openpyxl.load_workbook(RUTA)
portada(wb)
re_ = wb["Registro"]
for ident, caso, tipo, que, archivo in EVIDENCIAS:
    p = EV / archivo
    assert p.exists() and p.stat().st_size > 0, p
    poner(re_, ident, {"Caso": caso, "Historia": HIST, "Tipo": tipo, "Qué muestra": que,
                       "Nombre de archivo": p.name, "Ubicación": EV_REL + (str(Path(archivo).parent) + "/" if "/" in archivo else ""),
                       "Capturado por": QUIEN, "Fecha y hora (Lima)": FECHA,
                       "Tamaño (KB)": f"{p.stat().st_size / 1024:.1f}",
                       "SHA-256": hashlib.sha256(p.read_bytes()).hexdigest(), "Commit probado": COMMIT,
                       "Estado": "Adjuntada",
                       "Resultado del caso": "Informativo" if caso == "RG-083" else "Aprobado",
                       "Por qué falló (si falló)": "No aplica: el caso aprobó." if caso != "RG-084"
                       else "Fallos ajenos a HT-22: timeouts (OBS-73), sigma_db sin migrar (OBS-59) y OBS-78."})
guardar(wb, RUTA)

# ------------------------------------------------------------------ RTM
RUTA = QA / "05_Matriz_Trazabilidad_RTM" / "Matriz_de_Trazabilidad_RTM.xlsx"
wb = openpyxl.load_workbook(RUTA)
portada(wb)
rt = wb["RTM"]
RTM = [
    ("RQ-70", "CA-1 · La suite recorre todos los endpoints registrados.", "CP-187, CP-188", 2, "Completa",
     "Aprobado", "432/432 por la suite y 432 = 432 contando desde el código. OBS-77: control positivo parcial.",
     "RG-084, RG-086"),
    ("RQ-71", "CA-2 · Cualquier acceso cruzado hace fallar el CI.", "CP-189, CP-190, CP-191", 3, "Completa",
     "Aprobado", "Fuga inyectada → salida 1; autoprueba 237 detectadas; base no desechable → salida 2. "
     "OBS-76 (sin RLS, 11 fugas), OBS-78.", "RG-083, RG-085"),
    ("RQ-72", "CA-3 · La suite se ejecuta en cada PR.", "CP-192, CP-193", 2, "Completa",
     "Aprobado", "YAML 9/9 y pasos del workflow reproducidos (salida 0 / 1). Prueba indirecta aceptada el 23/11; el run en GitHub y el required check se revisan al cierre (OBS-75).", "RG-085"),
]
for ident, req, casos, n, cob, estado, obs, regs in RTM:
    poner(rt, ident, {"Requisito del cliente": req, "Origen": "HT-22 (código anterior HT-SA13), catálogo #127",
                      "Historia": HIST, "ID en backlog": "HT-22", "Prioridad": "Alta",
                      "Casos que lo cubren": casos, "N casos": n, "Cobertura": cob,
                      "Estado de ejecución": estado, "Defectos": "Ninguno", "Observación": obs,
                      "Casos de regresión": regs})
hi = wb["Historias"]
poner(hi, HIST, {"HU": "HT-22", "Título": "Automatizar las pruebas de aislamiento entre tenants (SIG-270 a SIG-273)",
                 "Épica": "Avance 2 · Plataforma segura y multi-cliente",
                 "Estado en tablero": "Listo",
                 "Subtarea: casos": "SIG-270: Listo · SIG-271: Listo · SIG-272: Listo",
                 "Subtarea: ejecución": "SIG-273: Listo",
                 "Requisitos": "RQ-70, RQ-71, RQ-72", "N requisitos": 3, "Requisitos cubiertos": 3,
                 "Casos de la HU": 7, "Casos aprobados": 7, "Casos fallidos": 0, "Casos bloqueados": 0,
                 "Defectos abiertos": 0, "Veredicto": "APTO CON OBSERVACIONES",
                 "Por qué no pasa": "No aplica: la historia pasa. OBS-75 (run en GitHub al cierre) y OBS-76 a OBS-78 "
                                    "(Dev) no bloquean. Sin defectos del producto.",
                 "Código en dev": "Sí: 6fb1c664 y ac8725fe en develop 931202b7, incluido en qa_jorge f248e99d"})
guardar(wb, RUTA)

# ------------------------------------------------------------------ Resúmenes por historia
for ruta, hoja in [(QA / "02_Casos_de_Prueba" / "Casos_de_Prueba.xlsx", "Resumen"),
                   (QA / "04_Defectos" / "Registro_de_Defectos.xlsx", "Resumen")]:
    wb = openpyxl.load_workbook(ruta)
    ws = wb[hoja]
    filas = [r for r in range(1, ws.max_row + 1) if ws.cell(r, 1).value == "—"]
    ya = any(ws.cell(r, 1).value == HIST for r in range(1, ws.max_row + 1))
    if not ya and filas:
        ws.cell(filas[0], 1).value = HIST
        guardar(wb, ruta)
    else:
        print(hoja, ruta.name, "sin fila libre" if not ya else "ya tenía", HIST)

# ------------------------------------------------------------------ Plan v2.4
ORIGEN = QA / "01_Plan_de_Pruebas" / "SIGMA_PlanDePruebas_v2.3.docx"
DESTINO = QA / "01_Plan_de_Pruebas" / "SIGMA_PlanDePruebas_v2.4.docx"
d = docx.Document(ORIGEN)


def texto(p, nuevo):
    runs = p.runs
    runs[0].text = nuevo
    for x in runs[1:]:
        x._element.getparent().remove(x._element)


def copia_despues(ancla, modelo, nuevo):
    e = copy.deepcopy(modelo._element)
    ancla._element.addnext(e)
    q = docx.text.paragraph.Paragraph(e, ancla._parent)
    texto(q, nuevo)
    return q


def buscar(prefijo):
    for p in d.paragraphs:
        if p.text.startswith(prefijo):
            return p
    raise KeyError(prefijo)


if not any(p.text.startswith("Alcance HT 22") for p in d.paragraphs):
    copia_despues(buscar("SIG-34 · HT-03 (rondas 2 y 3)"), buscar("SIG-34 · HT-03 (rondas 2 y 3)"),
        "SIG-51 · HT-22 (aislamiento entre tenants): 7 de 7 casos aprobados (CP-187 a CP-193). "
        "Defectos del producto: 0. Suite con RLS: 432 de 432 endpoints, 461 intentos, 0 fugas; una fuga inyectada "
        "hace salir con 1. CA-3 con prueba indirecta; el run en GitHub se revisa al cierre (OBS-75).")
    h1 = buscar("Alcance HU 08")
    meta = buscar("SIG-374 a SIG-377")
    h2 = [p for p in d.paragraphs if p.text == "Entra en este plan"][-1]
    h2b = [p for p in d.paragraphs if p.text == "Cobertura agregada por QA"][-1]
    h2c = [p for p in d.paragraphs if p.text == "Queda fuera"][-1]
    normal = buscar("La lista muestra los estados")
    ultimo = d.paragraphs[-1]
    bloques = [
        (h1, "Alcance HT 22 Automatizar las pruebas de aislamiento entre tenants"),
        (meta, "SIG-270 a SIG-273 · Plataforma San Martin · Ejecución local en qa_jorge, commit f248e99d (incluye "
               "develop 931202b7), base desechable sigma_ht22_qa_test con la app como sigma_app."),
        (h2, "Entra en este plan"),
        (normal, "CA-1: la suite recorre todos los endpoints registrados (432) y siembra dos tenants en las 75 tablas con tenant_id."),
        (normal, "CA-2: cualquier lectura o escritura cruzada hace terminar la suite con código distinto de 0 y pone el CI en rojo."),
        (normal, "CA-3: el workflow aislamiento-tenants.yml corre en cada pull_request."),
        (h2b, "Cobertura agregada por QA"),
        (normal, "Inventario independiente desde los decoradores del código, para no validar la suite con su propio inventario."),
        (normal, "Mutación: quitar filtroPrograma de cambiarHibrido debe dar FUGA_ESCRITURA y salida 1; autoprueba del oráculo con el owner."),
        (normal, "Regresión en dos configuraciones: suite con RLS (la del CI) y sin RLS (11 fugas de la capa de aplicación, OBS-76); "
                 "Jest completo por defecto (145 fallos ajenos: OBS-73, OBS-59, OBS-78) y test:ht21 16/16."),
        (h2c, "Queda fuera"),
        (normal, "Producción y staging (los criterios hablan del CI). La corrida real en GitHub y el required check no se "
                 "revisan al finalizar todo, por decisión del 23/11 (OBS-75)."),
        (normal, "Trazabilidad: RQ-70, RQ-71 y RQ-72 (aprobados; RQ-72 con prueba indirecta). Defectos: ninguno. Observaciones: OBS-75, OBS-76, OBS-77, OBS-78."),
    ]
    ancla = ultimo
    for modelo, t in bloques:
        ancla = copia_despues(ancla, modelo, t)

    t = d.tables[1]
    plantilla = t.rows[-1]
    filas = [
        ("HT-22 / SIG-51", "Aislamiento entre tenants", "test:ht22 (ts-node)", "PostgreSQL local, RLS", "461 intentos", "0 fugas"),
        ("HT-22 / SIG-51", "Mutación y autoprueba", "test:ht22", "PostgreSQL local, RLS", "2 corridas", "Detectadas"),
        ("HT-22 / SIG-51", "CI en cada PR", "Revisión del YAML", "Repositorio", "9 de 9", "Aprobado (OBS-75)"),
        ("HT-22 / SIG-51", "Regresión", "Jest y test:ht21", "Por defecto y base migrada", "3 corridas", "Fallos ajenos"),
    ]
    ancla = plantilla._tr
    for valores in filas:
        nueva = copy.deepcopy(plantilla._tr)
        ancla.addnext(nueva)
        ancla = nueva
        fila = docx.table._Row(nueva, t)
        for celda, v in zip(fila.cells, valores):
            texto(celda.paragraphs[0], v)

    for r in d.tables[0].rows:
        if r.cells[0].text == "Versión":
            texto(r.cells[1].paragraphs[0], "2.4")
        if r.cells[0].text == "Fecha":
            texto(r.cells[1].paragraphs[0], "23/11/2026 · HT-22 aislamiento entre tenants (SIG-51) y alcance consolidado anterior")

    for s in d.sections:
        for parte in (s.footer, s.first_page_footer, s.header):
            for p in parte.paragraphs:
                for x in p.runs:
                    if "v2.3" in x.text:
                        x.text = x.text.replace("v2.3", "v2.4")
                    if "SIG-77 · Página" in x.text:
                        x.text = x.text.replace("SIG-77 · Página", "SIG-77, SIG-51 · Página")
                    elif x.text.rstrip().endswith("SIG-77"):
                        x.text = x.text.rstrip() + ", SIG-51 "
    d.save(DESTINO)
    print("guardado", DESTINO.name)


# ------------------------------------------------------------------ Bloque «Resultado por historia · v3.0»
def bloque_resumen(ruta, formula, c, d):
    wb = openpyxl.load_workbook(ruta)
    ws = wb["Resumen"]
    if any(ws.cell(r, 1).value == "Resultado por historia · actualización v3.0" for r in range(1, ws.max_row + 1)):
        print("Resumen v3.0 ya existe en", ruta.name)
        return
    titulos = [r for r in range(1, ws.max_row + 1) if str(ws.cell(r, 1).value or "").startswith("Resultado por historia · actualización")]
    t0 = titulos[-1]
    r = t0 + 3
    for desp in (0, 1):
        for cc in range(1, 8):
            o = ws.cell(t0 + desp, cc)
            if o.has_style:
                ws.cell(r + desp, cc)._style = copy.copy(o._style)
    ws.cell(r, 1).value = "Resultado por historia · actualización v3.0"
    ws.cell(r + 1, 1).value = HIST
    ws.cell(r + 1, 2).value = formula.format(fila=r + 1)
    ws.cell(r + 1, 3).value = c
    ws.cell(r + 1, 4).value = d
    guardar(wb, ruta)


bloque_resumen(QA / "02_Casos_de_Prueba" / "Casos_de_Prueba.xlsx", "=COUNTIF('Casos de Prueba'!B:B,A{fila})",
               "Aprobado con observaciones", "7 de 7 (CP-193 con prueba indirecta, OBS-75)")
bloque_resumen(QA / "04_Defectos" / "Registro_de_Defectos.xlsx", "=COUNTIF(Defectos!C:C,A{fila})",
               "0 abiertos", "Sin defectos del producto; OBS-75 aceptada; OBS-76 a OBS-78 abiertas (Dev)")


# ------------------------------------------------------------------ RTM: fórmulas en vez de valores fijos
from openpyxl.formula.translate import Translator

RUTA = QA / "05_Matriz_Trazabilidad_RTM" / "Matriz_de_Trazabilidad_RTM.xlsx"
wb = openpyxl.load_workbook(RUTA)
rt, hi = wb["RTM"], wb["Historias"]
mod_rt = fila_de(rt, "RQ-69")
for ident in ("RQ-70", "RQ-71", "RQ-72"):
    r = fila_de(rt, ident)
    for nombre in ("N casos", "Cobertura"):
        c = col(rt, nombre)
        o = rt.cell(mod_rt, c)
        rt.cell(r, c).value = Translator(o.value, origin=o.coordinate).translate_formula(rt.cell(r, c).coordinate)
mod_hi = fila_de(hi, "SIG-92")
r = fila_de(hi, HIST)
for nombre in ("N requisitos", "Requisitos cubiertos", "Casos de la HU", "Casos aprobados", "Casos fallidos",
               "Casos bloqueados", "Defectos abiertos", "Veredicto"):
    c = col(hi, nombre)
    o = hi.cell(mod_hi, c)
    if isinstance(o.value, str) and o.value.startswith("="):
        hi.cell(r, c).value = Translator(o.value, origin=o.coordinate).translate_formula(hi.cell(r, c).coordinate)
guardar(wb, RUTA)
# El modelo usa rangos relativos RTM!D2:D200; trasladarlos una fila los corre a D3:D201.
wb = openpyxl.load_workbook(RUTA)
hi = wb["Historias"]
r = fila_de(hi, HIST)
for c in range(1, hi.max_column + 1):
    v = hi.cell(r, c).value
    if isinstance(v, str) and v.startswith("="):
        hi.cell(r, c).value = v.replace("D3:D201", "D2:D200").replace("I3:I201", "I2:I200").replace("J3:J201", "J2:J200")
guardar(wb, RUTA)

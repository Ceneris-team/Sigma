"""Registra la ronda 2 de HU-18 (SIG-78): reprueba de DEF-19 y DEF-20 en qa/correcciones.

Uso, desde esta carpeta, después de actualizar_registros.py:  py actualizar_ronda2.py
"""
import hashlib
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

import openpyxl

from actualizar_registros import (CASOS, FECHA, HISTORIA, QA, QA_RESP, agregar, guardar,
                                  id_siguiente, regresion)

EV1 = QA / "03_Evidencias" / "HU-18"
EV = EV1 / "ronda2"
COMMIT = "b89c2fc4"
CORRECCION = {"DEF-19": "90daf02a", "DEF-20": "b89c2fc4"}


def estados():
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


def main():
    previo = json.loads((EV1 / "resultado.json").read_text(encoding="utf-8"))
    estado = estados()
    assert all(c[0] in estado for c in CASOS)
    import actualizar_registros as base
    base.EV = EV
    regs = [regresion("regresion-default", "Configuración por defecto (sin DATABASE_URL)"),
            regresion("regresion-postgres", "DATABASE_URL=clon de sigma_db con 0124 y 0125")]
    paths = {
        "casos": QA / "02_Casos_de_Prueba/Casos_de_Prueba.xlsx",
        "evidencias": QA / "03_Evidencias/Registro_de_Evidencias.xlsx",
        "defectos": QA / "04_Defectos/Registro_de_Defectos.xlsx",
        "rtm": QA / "05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx",
    }
    libros = {k: openpyxl.load_workbook(p) for k, p in paths.items()}
    casos = libros["casos"]["Casos de Prueba"]
    hoja_rg = libros["casos"]["Regresión"]
    ev = libros["evidencias"]["Registro"]
    defectos = libros["defectos"]["Defectos"]
    obs = libros["defectos"]["Observaciones"]
    historial = libros["defectos"]["Historial de rondas"]
    rtm = libros["rtm"]["RTM"]
    historias = libros["rtm"]["Historias"]
    assert not any(c.value == "Ronda 2" and historial.cell(c.row, 2).value == HISTORIA for c in historial["A"]), "Ronda 2 ya registrada"

    def evidencia(ident, caso, ruta, descripcion, resultado):
        agregar(ev, [ident, caso, HISTORIA, "Captura" if ruta.suffix == ".png" else "Informe", descripcion,
                     ruta.name, ruta.parent.relative_to(QA).as_posix() + "/", QA_RESP, FECHA,
                     round(ruta.stat().st_size / 1024, 1), hashlib.sha256(ruta.read_bytes()).hexdigest(),
                     COMMIT, "Adjuntada", resultado, "Ver diagnóstico del informe" if resultado == "Fallido" else "No aplica"])

    # Casos: el estado vigente es el de la ronda 2.
    ids = {c["prueba"]: c["id"] for c in previo["casos"]}
    for fila in range(2, casos.max_row + 1):
        ident = casos.cell(fila, 1).value
        prueba = next((p for p, i in ids.items() if i == ident), None)
        if not prueba:
            continue
        herr = "API" if prueba.startswith("test_") else "UI"
        res = estado[prueba]
        casos.cell(fila, 11).value = "Ronda 2: aserciones verificadas en el informe" if res == "Aprobado" else "Ronda 2: falla"
        if ident == ids["test_sig378_correo_con_rol_y_starttls"]:
            casos.cell(fila, 11).value = ("Ronda 2: el correo dice «Rol asignado: Analista de Gabinete.». "
                                          "Ronda 1: omitía el rol (DEF-19, corregido en 90daf02a).")
        casos.cell(fila, 12).value = res
        if res == "Aprobado" and casos.cell(fila, 13).value == "DEF-19":
            casos.cell(fila, 13).value = "DEF-19 (cerrado)"
        casos.cell(fila, 14).value = f"EV-HU18-R2-{herr}, 03_Evidencias/HU-18/ronda2/{'api.html' if herr == 'API' else 'playwright/index.html'}"
        casos.cell(fila, 19).value = COMMIT
    aprobados = sum(estado[c[0]] == "Aprobado" for c in CASOS)

    oid = id_siguiente(obs, "OBS-")
    obs_sigma, obs_bloqueo = f"OBS-{oid:02d}", f"OBS-{oid + 1:02d}"
    sigma = regresion("regresion-sigma_db", "Con backend/.env (sigma_db local, sin 0124 ni 0125)")
    agregar(obs, [obs_sigma, "Regresión", HISTORIA,
                  "Con backend/.env la regresión va contra sigma_db local, que no tiene 0124 ni 0125: qa-cp-sprint2.spec.ts falla 3 (CP-049, «no existe la relación invitaciones_organizacion») porque usuarios.service ya consulta esa tabla. "
                  + sigma["resumen"],
                  "Aplicar npm run db:migrate (0124 y 0125) en cada base antes de desplegar este código, incluida producción.",
                  QA_RESP, FECHA, "Abierta", "Entorno y despliegue", "Menor", "Dev", None, None,
                  "No es un defecto: con las migraciones aplicadas (clon) qa-cp-sprint2 pasa completo."])
    agregar(obs, [obs_bloqueo, "Regresión", "Transversal",
                  "bloqueo-login.spec.ts falló 6 pruebas por tiempo de espera de 5 s del beforeAll en la regresión completa con base de la ronda 2; aislado pasa 11 de 11 dos veces y en la ronda 1 pasó completo.",
                  "Subir el tiempo del hook o del test (jest.setTimeout) para la siembra con base de datos.",
                  QA_RESP, FECHA, "Abierta", "Prueba intermitente", "Menor", "QA", None, None,
                  "No es de HU-18 (HU-15). Reprueba aislada: 03_Evidencias/HU-18/ronda2/reprueba-bloqueo-login.html."])

    rg = id_siguiente(hoja_rg, "RG-")
    rg_ids = [f"RG-{rg + i:03d}" for i in range(len(regs))]
    atribucion = {"retencion.integration.spec.ts": "OBS-58", "bloqueo-login.spec.ts": obs_bloqueo}
    for i, r in enumerate(regs):
        faltan = [a for a in r["archivos"] if a not in atribucion]
        relacionado = ("Ninguno" if not r["fallos"] else
                       ", ".join(atribucion[a] for a in r["archivos"]) if not faltan else "Atribución pendiente")
        agregar(hoja_rg, [rg_ids[i], "Regresión", "Transversal", HISTORIA, "CA-01 a CA-04", "Alta", r["config"],
                          "Reprueba de DEF-19 y DEF-20", "Cierre de SIG-381 (ronda 2)", "DEF-19, DEF-20",
                          "npm run test:ci", "Fallido", "Fallido" if r["fallos"] else "Aprobado", FECHA, QA_RESP,
                          r["resumen"], "Sprint 2", f"03_Evidencias/HU-18/ronda2/{r['nombre']}.html", relacionado])
        evidencia(f"EV-HU18-R2-{r['nombre']}", rg_ids[i], EV / f"{r['nombre']}.html", r["resumen"],
                  "Fallido" if r["fallos"] else "Aprobado")
    evidencia("EV-HU18-R2-regresion-sigma_db", rg_ids[0], EV / "regresion-sigma_db.html", sigma["resumen"], "Fallido")
    evidencia("EV-HU18-R2-reprueba-bloqueo-login", rg_ids[1], EV / "reprueba-bloqueo-login.html",
              "bloqueo-login.spec.ts aislado con el clon: 11 de 11", "Aprobado")
    for herr, rel in (("API", "api.html"), ("UI", "playwright/index.html")):
        n = sum(estado[c[0]] == "Aprobado" for c in CASOS if c[2] == herr)
        t = sum(1 for c in CASOS if c[2] == herr)
        evidencia(f"EV-HU18-R2-{herr}", "Varios", EV / rel, f"Ronda 2 · {n} de {t} aprobadas", "Aprobado" if n == t else "Fallido")
    for png in sorted(EV.glob("captura-*.png")):
        evidencia(f"EV-HU18-R2-{png.stem}", "Varios", png, f"Extracto de {png.stem.replace('captura-', '')}", "Aprobado")

    for fila in range(2, defectos.max_row + 1):
        d = defectos.cell(fila, 1).value
        if d in CORRECCION:
            defectos.cell(fila, 16).value = "Cerrado"
            defectos.cell(fila, 17).value = FECHA
            defectos.cell(fila, 18).value = (str(defectos.cell(fila, 18).value)
                                             + f" Ronda 2: corregido por QA en qa/correcciones {CORRECCION[d]}; reprobado en {COMMIT}.")
            defectos.cell(fila, 19).value = ", ".join(rg_ids) + (" y test_sig378_correo_con_rol_y_starttls" if d == "DEF-19" else "")
    agregar(historial, ["Ronda 2", HISTORIA, FECHA, f"{CORRECCION['DEF-19']} + {CORRECCION['DEF-20']}", len(CASOS), aprobados,
                        len(CASOS) - aprobados, 0, 0, 2, 2, "03_Evidencias/HU-18/ronda2/",
                        "Correcciones de QA en qa/correcciones: DEF-19 (rol en el correo) y DEF-20 (lista blanca). "
                        + " ".join(r["resumen"] for r in regs)])
    for fila in range(2, rtm.max_row + 1):
        if rtm.cell(fila, 4).value == HISTORIA:
            rtm.cell(fila, 10).value = "Aprobado"
            if rtm.cell(fila, 11).value in ("DEF-19", "DEF-20"):
                rtm.cell(fila, 11).value = f"{rtm.cell(fila, 11).value} (cerrado)"
            rtm.cell(fila, 13).value = f"{rtm.cell(fila, 13).value}, {', '.join(rg_ids)}"
    for fila in range(2, historias.max_row + 1):
        if historias.cell(fila, 1).value == HISTORIA:
            historias.cell(fila, 5).value = "Listo (propuesto)"
            historias.cell(fila, 6).value = "SIG-378, SIG-379 y SIG-380 Listo"
            historias.cell(fila, 7).value = "SIG-381 Listo"
            historias.cell(fila, 17).value = ("Criterios aprobados tras la ronda 2 (DEF-19 y DEF-20 cerrados). "
                                              + " ".join(r["resumen"] for r in regs)
                                              + " OBS-58: fallo previo de retención, decide el PO. " + f"{obs_sigma}: migrar 0124 y 0125 antes de desplegar. {obs_bloqueo}: bloqueo-login intermitente.")
            historias.cell(fila, 18).value = "qa/correcciones b89c2fc4 (sobre jorge 3a3ce1a0); no está en develop."
    resumen = {
        "casos": ("Aprobado" if aprobados == len(CASOS) else "Fallido", f"{aprobados} de {len(CASOS)} (ronda 2)"),
        "defectos": ("0 abiertos", f"DEF-19 y DEF-20 cerrados en la ronda 2; OBS-57, OBS-58, {obs_sigma} y {obs_bloqueo} abiertas (no son defectos de HU-18)"),
    }
    for libro, (estado_txt, detalle) in resumen.items():
        hoja = libros[libro]["Resumen"]
        fila = max(c.row for c in hoja["A"] if c.value == HISTORIA)
        hoja.cell(fila, 3).value = estado_txt
        hoja.cell(fila, 4).value = detalle
    for k, wb in libros.items():
        guardar(wb, paths[k])
    salida = {**previo, "ronda2": {"commit": COMMIT, "correcciones": CORRECCION, "rg": rg_ids, "aprobados": aprobados,
                                   "total": len(CASOS), "regresion": regs, "sigma_db": sigma, "obs": [obs_sigma, obs_bloqueo],
                                   "casos": [{"id": ids[c[0]], "prueba": c[0], "estado": estado[c[0]]} for c in CASOS]}}
    (EV1 / "resultado.json").write_text(json.dumps(salida, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"aprobados": aprobados, "rg": rg_ids, "regresion": [r["resumen"] for r in regs]}, ensure_ascii=False))


if __name__ == "__main__":
    main()

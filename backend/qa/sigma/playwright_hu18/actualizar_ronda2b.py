"""Ronda 2b de HU-18: repite la regresión con base sobre un clon fiel y cierra OBS-58 y OBS-60 como entorno.

El primer clon de sigma_db se restauró con pg_restore, que crea las FK en orden alfabético: las
compuestas fk_*_tenant (NO ACTION) quedaban antes que las simples (ON DELETE SET NULL/CASCADE) y
bloqueaban borrados que en sigma_db sí funcionan. Se recrearon las 91 fk_*_tenant y la regresión
pasó completa. Uso, desde esta carpeta:  py actualizar_ronda2b.py
"""
import hashlib
import json

import openpyxl

import actualizar_registros as base
from actualizar_registros import FECHA, HISTORIA, QA, guardar, regresion

EV1 = QA / "03_Evidencias" / "HU-18"
EV = EV1 / "ronda2"
CONFIG = "DATABASE_URL=clon fiel de sigma_db con 0124 y 0125"


def main():
    base.EV = EV
    r = regresion("regresion-postgres", CONFIG)
    assert r["fallos"] == 0, r["resumen"]
    retencion_base = json.loads((EV / "base-retencion.json").read_text(encoding="utf-8"))
    assert retencion_base["numFailedTests"] == 0
    datos = json.loads((EV1 / "resultado.json").read_text(encoding="utf-8"))
    obs_sigma, obs_bloqueo = datos["ronda2"]["obs"]
    rg_pg = datos["ronda2"]["rg"][1]
    paths = {
        "casos": QA / "02_Casos_de_Prueba/Casos_de_Prueba.xlsx",
        "evidencias": QA / "03_Evidencias/Registro_de_Evidencias.xlsx",
        "defectos": QA / "04_Defectos/Registro_de_Defectos.xlsx",
        "rtm": QA / "05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx",
    }
    libros = {k: openpyxl.load_workbook(p) for k, p in paths.items()}

    rg = libros["casos"]["Regresión"]
    fila = next(c.row for c in rg["A"] if c.value == rg_pg)
    rg.cell(fila, 7).value = CONFIG
    rg.cell(fila, 13).value = "Aprobado"
    rg.cell(fila, 16).value = r["resumen"] + " Primera corrida con el clon sin reordenar: 7 fallos de entorno (OBS-58, " + obs_bloqueo + ")."
    rg.cell(fila, 19).value = f"OBS-58, {obs_bloqueo} (entorno, resueltas)"

    ev = libros["evidencias"]["Registro"]
    for archivo, ident, texto in (
        ("regresion-postgres.html", "EV-HU18-R2-regresion-postgres", r["resumen"]),
        ("captura-regresion-postgres.png", "EV-HU18-R2-captura-regresion-postgres", "Extracto de regresion-postgres"),
        ("base-retencion.html", "EV-HU18-R2-base-retencion", "Base eefd08ef con el clon fiel, retencion.integration.spec.ts: 11 de 11"),
    ):
        ruta = EV / archivo
        filas = [c.row for c in ev["A"] if c.value == ident]
        if not filas:
            base.agregar(ev, [ident, rg_pg, HISTORIA, "Captura" if ruta.suffix == ".png" else "Informe", texto, ruta.name,
                              "03_Evidencias/HU-18/ronda2/", base.QA_RESP, FECHA, 0, "", "eefd08ef", "Adjuntada", "Aprobado", "No aplica"])
            filas = [c.row for c in ev["A"] if c.value == ident]
        f = filas[-1]
        ev.cell(f, 5).value = texto
        ev.cell(f, 10).value = round(ruta.stat().st_size / 1024, 1)
        ev.cell(f, 11).value = hashlib.sha256(ruta.read_bytes()).hexdigest()
        ev.cell(f, 14).value = "Aprobado"
        ev.cell(f, 15).value = "No aplica"

    obs = libros["defectos"]["Observaciones"]
    cierres = {
        "OBS-58": ("El fallo de retencion.integration.spec.ts (1) salió del clon de QA, no del código: pg_restore creó "
                   "fk_notificaciones_espacio_ficha_id_tenant (NO ACTION) antes que notificaciones_espacio_ficha_id_fkey (SET NULL) "
                   "y el borrado de la ficha falló. En sigma_db, con el orden de las migraciones, pasa 11 de 11."),
         obs_bloqueo: ("Los 6 tiempos de espera de bloqueo-login.spec.ts salieron del clon recién restaurado: el autovacuum de "
                       "gas_lecturas retuvo la suite de migraciones anterior. En la repetición con el clon fiel, 0 fallos."),
    }
    for c in obs["A"]:
        if c.value in cierres:
            obs.cell(c.row, 4).value = cierres[c.value]
            obs.cell(c.row, 8).value = "Cerrada"
            obs.cell(c.row, 9).value = "Entorno"
            obs.cell(c.row, 11).value = "QA"
            obs.cell(c.row, 13).value = FECHA
            obs.cell(c.row, 14).value = (f"Se recrearon las 91 FK fk_*_tenant del clon para que se evalúen después de las simples, como en sigma_db. "
                                         f"Regresión con base: {r['ok']} aprobadas, 0 fallidas; retención en eefd08ef: 11 de 11. No es un defecto.")
            if c.value == "OBS-58":
                obs.cell(c.row, 5).value = ("Riesgo latente para Dev: en una base restaurada con pg_dump/pg_restore las FK compuestas "
                                            "pueden volver a bloquear borrados; valorar ON DELETE SET NULL (ficha_id) en las fk_*_tenant.")

    historial = libros["defectos"]["Historial de rondas"]
    f = max(c.row for c in historial["A"] if c.value == "Ronda 2")
    historial.cell(f, 13).value = (f"Correcciones de QA: DEF-19 y DEF-20. Regresión por defecto 836/0; con base (clon fiel) {r['ok']}/0. "
                                   f"OBS-58 y {obs_bloqueo} cerradas como entorno.")

    historias = libros["rtm"]["Historias"]
    for c in historias["A"]:
        if c.value == HISTORIA:
            historias.cell(c.row, 17).value = ("Criterios aprobados tras la ronda 2 (DEF-19 y DEF-20 cerrados). "
                                               f"Regresión por defecto: 836 aprobadas, 0 fallidas. Con base: {r['ok']} aprobadas, 0 fallidas. "
                                               f"{obs_sigma}: migrar 0124 y 0125 antes de desplegar.")
    rtm = libros["rtm"]["RTM"]
    for c in rtm["D"]:
        if c.value == HISTORIA:
            rtm.cell(c.row, 12).value = "Ninguna"
    resumen = libros["defectos"]["Resumen"]
    f = max(c.row for c in resumen["A"] if c.value == HISTORIA)
    resumen.cell(f, 4).value = f"DEF-19 y DEF-20 cerrados; OBS-56, OBS-58 y {obs_bloqueo} cerradas (entorno); OBS-57 y {obs_sigma} abiertas para Dev, no bloquean"

    for k, wb in libros.items():
        guardar(wb, paths[k])
    datos["ronda2"]["regresion"][1] = r
    datos["ronda2"]["retencion_base"] = "11 de 11"
    (EV1 / "resultado.json").write_text(json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(r["resumen"])


if __name__ == "__main__":
    main()

"""Ronda 2 de HU-08 (SIG-77): QA corrige DEF-21 en qa/correcciones y reprueba la regresión.

Uso, desde esta carpeta:  py -3 actualizar_ronda2.py
Lee 03_Evidencias/HU-08/ronda2/regresion-{sin,con}-bd.json. Se ejecuta una sola vez.
"""
import json
from pathlib import Path

import openpyxl

from actualizar_registros import (EV, FECHA, HISTORIA, QA, QA_RESP, agregar, guardar, id_siguiente, regresion,
                                  resultado_resumen)
import actualizar_registros as base

R2 = EV / "ronda2"
COMMIT = "1f9ad49b"
DEF = "DEF-21"


def main():
    base.EV = R2  # regresion() lee de la carpeta de la ronda 2
    regs = [
        regresion("regresion-sin-bd", "Configuración por defecto (sin DATABASE_URL, la del CI)"),
        regresion("regresion-con-bd", "DATABASE_URL=sigma_db local, en serie (--runInBand)"),
    ]
    base.EV = EV
    paths = {
        "casos": QA / "02_Casos_de_Prueba/Casos_de_Prueba.xlsx",
        "evidencias": QA / "03_Evidencias/Registro_de_Evidencias.xlsx",
        "defectos": QA / "04_Defectos/Registro_de_Defectos.xlsx",
        "rtm": QA / "05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx",
    }
    libros = {k: openpyxl.load_workbook(p) for k, p in paths.items()}
    hoja_rg = libros["casos"]["Regresión"]
    assert not any(str(c.value).startswith("RG-") and HISTORIA in str(hoja_rg.cell(c.row, 4).value) and
                   "ronda 2" in str(hoja_rg.cell(c.row, 9).value) for c in hoja_rg["A"]), "ronda 2 ya registrada"
    rg = id_siguiente(hoja_rg, "RG-")
    rg_ids = [f"RG-{rg + i:03d}" for i in range(len(regs))]
    ev = libros["evidencias"]["Registro"]

    def evidencia(ident, caso, nombre, descripcion, resultado):
        import hashlib
        p = R2 / nombre
        assert p.is_file() and p.stat().st_size, p
        agregar(ev, [ident, caso, HISTORIA, "Captura" if p.suffix == ".png" else "Informe", descripcion, p.name,
                     p.parent.relative_to(QA).as_posix() + "/", QA_RESP, FECHA, round(p.stat().st_size / 1024, 1),
                     hashlib.sha256(p.read_bytes()).hexdigest(), COMMIT, "Adjuntada", resultado,
                     "Ver diagnóstico del informe" if resultado == "Fallido" else "No aplica"])

    for i, r in enumerate(regs):
        ajenos = {k: v for k, v in r["archivos"].items() if k != "qa-cp-ejecucion.spec.ts"}
        assert "qa-cp-ejecucion.spec.ts" not in r["archivos"], r["archivos"]
        assert set(ajenos) <= {"qa-cp-sprint2.spec.ts", "exposicion-jornadas.spec.ts", "qa-cp-jornada.spec.ts"}, ajenos
        agregar(hoja_rg, [rg_ids[i], "Regresión", "Transversal", HISTORIA, "CA-01 a CA-04", "Alta", r["config"],
                          f"Reprueba de {DEF}", "Cierre de SIG-377 (ronda 2)",
                          DEF if i == 0 else f"{DEF}, OBS-59, OBS-43", "npx jest --runInBand", "Fallido",
                          "Fallido" if r["fallos"] else "Aprobado", FECHA, QA_RESP, r["resumen"], "Sprint 2",
                          f"03_Evidencias/HU-08/ronda2/{r['nombre']}.html",
                          "Ninguna" if not r["fallos"] else "OBS-59 (sigma_db sin 0124/0125, previo a HU-08)"
                          + (", OBS-43 (tiempo de espera por carga)" if "exposicion-jornadas.spec.ts" in ajenos or "qa-cp-jornada.spec.ts" in ajenos else "")])
        evidencia(f"EV-HU08-R2-{r['nombre']}", rg_ids[i], f"{r['nombre']}.html", r["resumen"],
                  "Fallido" if r["fallos"] else "Aprobado")
        evidencia(f"EV-HU08-R2-captura-{r['nombre']}", rg_ids[i], f"captura-{r['nombre']}.png",
                  f"Resumen de {r['nombre']} (ronda 2)", "Fallido" if r["fallos"] else "Aprobado")

    defectos = libros["defectos"]["Defectos"]
    fila = next(c.row for c in defectos["A"] if c.value == DEF)
    cab = {defectos.cell(1, c).value: c for c in range(1, defectos.max_column + 1)}
    defectos.cell(fila, cab["Estado"], "Cerrado")
    defectos.cell(fila, cab["Fecha cierre"], FECHA)
    col_com = next(c for k, c in cab.items() if k and k.startswith("Comentarios"))
    defectos.cell(fila, col_com, f"{defectos.cell(fila, col_com).value} Ronda 2: corregido por QA en qa/correcciones {COMMIT} "
                                  "(conteo 29, la ruta jornadas nombrada y sin permiso propio); reprobado en "
                                  f"{', '.join(rg_ids)}: qa-cp-ejecucion.spec.ts 27 de 27 en las dos configuraciones.")
    col_rep = next(c for k, c in cab.items() if k and k.startswith("Reprueba"))
    defectos.cell(fila, col_rep, f"{defectos.cell(fila, col_rep).value}, {', '.join(rg_ids)}")

    d, c = regs
    agregar(libros["defectos"]["Historial de rondas"], [
        "Ronda 2", HISTORIA, FECHA, f"cee99109 + {COMMIT}", 14, 14, 0, 0, 0, 1, 0, "03_Evidencias/HU-08/ronda2/",
        f"Corrección de QA: {DEF}. Regresión por defecto {d['ok']}/{d['fallos']}; con sigma_db {c['ok']}/{c['fallos']} "
        "(los fallos con base son previos a HU-08: OBS-59 y OBS-43)."])

    rtm = libros["rtm"]
    for row in rtm["RTM"].iter_rows(min_row=2):
        if row[3].value == HISTORIA:
            if row[10].value and DEF in str(row[10].value):
                row[10].value = f"{DEF} cerrado"
            row[12].value = f"{row[12].value}, {', '.join(rg_ids)}"
    for row in rtm["Historias"].iter_rows(min_row=2):
        if row[0].value == HISTORIA:
            row[4].value = "Listo (propuesto)"
            row[5].value = "SIG-374, SIG-375 y SIG-376 Listo"
            row[16].value = (f"Criterios aprobados tras la ronda 2 ({DEF} cerrado en qa/correcciones {COMMIT}). "
                             f"{d['resumen']} {c['resumen']} Observaciones OBS-61 a OBS-67 abiertas, no bloquean.")
            row[17].value = f"qa/correcciones {COMMIT} (sobre qa_jorge cee99109); no está en develop."
    for row in rtm["Fuente defectos"].iter_rows(min_row=2):
        if row[0].value == DEF:
            row[2].value = "Cerrado"
    resultado_resumen(libros["casos"]["Resumen"], "'Casos de Prueba'!B:B", "Aprobado", "14 de 14 (ronda 2)")
    resultado_resumen(libros["defectos"]["Resumen"], "Defectos!C:C", "0 abiertos",
                      f"{DEF} cerrado (ronda 2, {COMMIT}); OBS-61 a OBS-67 abiertas, no bloquean")
    for k, wb in libros.items():
        guardar(wb, paths[k])

    res = json.loads((EV / "resultado.json").read_text(encoding="utf-8"))
    res["ronda2"] = {"commit": COMMIT, "rg": rg_ids, "regresion": regs}
    (EV / "resultado.json").write_text(json.dumps(res, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"rg": rg_ids, "regresion": [r["resumen"] for r in regs]}, ensure_ascii=False))


if __name__ == "__main__":
    main()

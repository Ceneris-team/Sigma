"""Atribuye los fallos de OBS-80 (regresión de HU-31, 24/11/2026) en los libros de QA.

Uso, desde esta carpeta:  py -3 registrar_obs80_HU-31.py   (después de registrar_reprueba_HU-31.py)
Compara los 11 archivos que fallan en tres commits de qa_jorge, cada uno con su base migrada desde cero:
A 65d5f718 (sin e3fc68cf), B 2d9d72d7 (con e3fc68cf) y C 04b87280 (con e3fc68cf y c01fcb88).
"""
import hashlib
import json
from pathlib import Path

import openpyxl

from copy import copy

F, RESP = "24/11/2026", "Jorge Luis Sacayco Rojas"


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

QA = Path(__file__).resolve().parent.parent
O = QA / "03_Evidencias/HU-31/obs80"
CORRIDAS = [("EV-HU31-20", "A_65d5f718.json", "65d5f718", "A: 65d5f718, antes de e3fc68cf, base sigma_qa_obs80_a"),
            ("EV-HU31-21", "B_2d9d72d7.json", "2d9d72d7", "B: 2d9d72d7, con e3fc68cf, base sigma_qa_obs80_b"),
            ("EV-HU31-22", "head_04b87280.json", "04b87280", "C: 04b87280, con e3fc68cf y c01fcb88, base sigma_qa_hu31")]


def cifras(nombre):
    j = json.loads((O / nombre).read_text(encoding="utf-8"))
    return j["numPassedTests"], j["numFailedTests"]


res = {n: cifras(n) for _, n, _, _ in CORRIDAS}
assert res["A_65d5f718.json"][1] == 0 and res["B_2d9d72d7.json"][1] == 77 and res["head_04b87280.json"][1] == 77, res

ATRIBUCION = (
    "Atribuida el 24/11: los 77 fallos aparecen con e3fc68cf (serujos, 23/11). Con los 11 archivos aislados: 65d5f718 "
    f"{res['A_65d5f718.json'][0]}/0, 2d9d72d7 {res['B_2d9d72d7.json'][0]}/77 y 04b87280 {res['head_04b87280.json'][0]}/77; "
    "c01fcb88 no añade ninguno. Causas: (1) qa-ht03-acceso-espacio 62: ModulosActivosService ahora lee modulos, "
    "modulo_dependencias y organizaciones (HT-25) y la base mínima de la prueba no las tiene: 500; (2) politica-modulos.integration 6: "
    "la prueba nueva pasa un objeto como parámetro jsonb a cx.unsafe; (3) 4 integraciones (exportacion-excel, archivo-original, "
    "retencion, analisis-datos-configuracion): el trigger de 0143 copia los roles a roles_tenant y las pruebas crean roles con "
    "guiones, que su CHECK rechaza (OBS-81); (4) qa-hu16 CP-HU16-01 y qa-hu05 CP-048: guardar el umbral de un gas inexistente ya "
    "no da 404, lo crea si trae unidad o da 400 (OBS-82); (5) qa-hu16 CP-HU16-05 y qa-cp-importacion CP-003: fuente_norma del O2 "
    "cambió de texto a propósito; (6) qa-cp-sprint2 CP-050: notificaciones.service.ts trae 2 crons nuevos (HU-40). "
    "qa-hu23-flota 1 (timeout de 240 s) solo en la corrida completa: carga, OBS-73. Ningún fallo es de HU-31.")

ruta = QA / "04_Defectos/Registro_de_Defectos.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["Observaciones"]
r = fila(ws, "OBS-80")
ws.cell(r, 5, "Actualizar las pruebas (QA: qa-ht03, qa-hu16, qa-hu05, qa-cp-importacion, qa-cp-sprint2; Dev: politica-modulos y las "
              "4 integraciones) y decidir OBS-81 y OBS-82.")
ws.cell(r, 8, "Atribuida")
ws.cell(r, 14, ATRIBUCION)
m = fila(ws, "OBS-74")
agregar(ws, ["OBS-81", "RG-094", "SIG-92",
             "0143_roles_tenant.sql (e3fc68cf) copia todos los roles activos a roles_tenant al crear una organización, y roles_tenant exige "
             "nombre ^[a-z][a-z0-9_]{1,49}$. La tabla roles no tiene esa regla: un rol con guion o mayúscula impediría crear organizaciones. "
             "Hoy ningún rol real la incumple (0 en sigma_db y sigma_qa_hu31); sí las pruebas que crean roles qa-hu05-..., qa65-..., etc.",
             "Poner la misma regla en roles (o normalizar al copiar) y cambiar los nombres de rol de las 4 pruebas.",
             RESP, F, "Abierta", "Riesgo técnico", "Media", "Dev", None, None, "No bloquea HU-31. Fuera de HU-31: SIG-274 a SIG-276 (e3fc68cf)."],
        modelo=m)
agregar(ws, ["OBS-82", "RG-094", "SIG-92",
             "Guardar el umbral de un gas que no existe en el espacio ya no responde 404: lo registra en el catálogo si trae unidad y, si no, "
             "responde 400 (analisis-datos-umbrales.ts, e3fc68cf). CP-HU16-01 (HU-16) y CP-048 (HU-05) esperaban 404.",
             "Que el PO confirme el nuevo comportamiento; si se acepta, QA actualiza CP-HU16-01 y CP-048.",
             RESP, F, "Abierta", "Decisión del PO", "Media", "PO", None, None, "No bloquea HU-31. Fuera de HU-31: SIG-406 a SIG-408 (e3fc68cf)."],
        modelo=m)
h = wb["Historial de rondas"]
for row in h.iter_rows(min_row=2):
    if row[0].value == "Ronda 2" and row[1].value == "SIG-92":
        texto = str(row[12].value)
        if "OBS-81" not in texto:
            row[12].value = texto.replace("fallos ajenos a HU-31 (OBS-80).",
                                          "fallos ajenos a HU-31 (OBS-80): todos de e3fc68cf, atribuidos con 3 commits (OBS-81, OBS-82).")
        row[10].value = "4"
rs = wb["Resumen"]
rs.cell(fila(rs, "SIG-92"), 4, "DEF-22 cerrado el 24/11 (e3fc68cf); OBS-69 a OBS-74, OBS-81 y OBS-82 abiertas, OBS-80 atribuida; "
                               "OBS-79 cerrada. Ninguna bloquea")
portada(wb["Portada"], "3.3", "HU-31 (SIG-92) ronda 2: DEF-22 cerrado; OBS-79 a OBS-82")
guardar(wb, ruta)

ruta = QA / "03_Evidencias/Registro_de_Evidencias.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["Registro"]
for ev, archivo, commit, que in CORRIDAS:
    b = (O / archivo).read_bytes()
    ok, mal = res[archivo]
    agregar(ws, [ev, "RG-094", "SIG-92", "Log", f"OBS-80, los 11 archivos aislados en {que}: {ok} aprobadas, {mal} fallidas.", archivo,
                 "03_Evidencias/HU-31/obs80/", RESP, F, f"{len(b) / 1024:.1f}", hashlib.sha256(b).hexdigest(), commit, "Adjuntada",
                 "Aprobado", "No aplica: atribución de fallos ajenos a HU-31." if mal else "No aplica: el caso aprobó."])
portada(wb["Portada"], "3.1", "HU-31 (SIG-92) ronda 2: EV-HU31-11 a EV-HU31-22")
guardar(wb, ruta)

ruta = QA / "02_Casos_de_Prueba/Casos_de_Prueba.xlsx"
wb = openpyxl.load_workbook(ruta)
ws = wb["Regresión"]
for rg in ("RG-093", "RG-094"):
    r = fila(ws, rg)
    obs = str(ws.cell(r, 16).value)
    if "e3fc68cf" not in obs:
        ws.cell(r, 16, obs + " Atribución: todos aparecen con e3fc68cf (65d5f718 pasa los mismos 11 archivos sin fallos: 285 aprobadas); detalle en OBS-80.")
    ws.cell(r, 10, "OBS-80, OBS-81, OBS-82" if rg == "RG-094" else "OBS-79, OBS-80, OBS-81, OBS-82")
guardar(wb, ruta)
print("A", res["A_65d5f718.json"], "B", res["B_2d9d72d7.json"], "C", res["head_04b87280.json"])

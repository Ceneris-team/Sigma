"""Llena las hojas «Fuente casos» y «Fuente defectos» de la RTM desde sus libros de origen.

Las columnas de la hoja Historias cuentan sobre esas dos hojas, así que este script
se corre cada vez que cambia un caso o un defecto. Uso, desde esta carpeta:

    py sincronizar_rtm.py

Excel recalcula las fórmulas al abrir el libro.
"""
from pathlib import Path

import openpyxl

AQUI = Path(__file__).resolve().parent
RTM = AQUI / "Matriz_de_Trazabilidad_RTM.xlsx"
CASOS = AQUI.parent / "02_Casos_de_Prueba" / "Casos_de_Prueba.xlsx"
DEFECTOS = AQUI.parent / "04_Defectos" / "Registro_de_Defectos.xlsx"


def filas(hoja, col_id, col_historia, col_estado):
    """Devuelve (id, historia, estado) de cada fila con ID."""
    salida = []
    for fila in range(2, hoja.max_row + 1):
        ident = hoja.cell(fila, col_id).value
        if ident:
            salida.append((ident, hoja.cell(fila, col_historia).value, hoja.cell(fila, col_estado).value))
    return salida


def volcar(hoja, datos):
    """Reemplaza las tres primeras columnas sin tocar el encabezado ni la nota."""
    for fila in range(2, hoja.max_row + 1):
        for col in (1, 2, 3):
            hoja.cell(fila, col).value = None
    for i, registro in enumerate(datos, start=2):
        for col, valor in enumerate(registro, start=1):
            hoja.cell(i, col).value = valor


def sincronizar():
    casos = openpyxl.load_workbook(CASOS, read_only=True, data_only=False)["Casos de Prueba"]
    defectos = openpyxl.load_workbook(DEFECTOS, read_only=True, data_only=False)["Defectos"]
    libro = openpyxl.load_workbook(RTM)
    lista_casos = [f for f in filas(casos, 1, 2, 12) if str(f[0]).startswith("CP-")]
    lista_defectos = [f for f in filas(defectos, 1, 3, 16) if str(f[0]).startswith("DEF-")]
    volcar(libro["Fuente casos"], lista_casos)
    volcar(libro["Fuente defectos"], lista_defectos)
    libro.calculation.fullCalcOnLoad = True
    libro.save(RTM)
    print(f"RTM sincronizada: {len(lista_casos)} casos y {len(lista_defectos)} defectos.")


if __name__ == "__main__":
    sincronizar()

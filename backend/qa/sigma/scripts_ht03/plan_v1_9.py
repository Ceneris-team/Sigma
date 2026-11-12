"""Plan de pruebas v1.9: suma la ronda 2 de SIG-34 (HT-03) a partir de v1.8.

Uso, desde backend/qa/sigma:  py scripts_ht03/plan_v1_9.py
"""
import copy
from pathlib import Path

import docx

QA = Path(__file__).resolve().parent.parent
ORIGEN = QA / "01_Plan_de_Pruebas" / "SIGMA_PlanDePruebas_v1.8.docx"
DESTINO = QA / "01_Plan_de_Pruebas" / "SIGMA_PlanDePruebas_v1.9.docx"

d = docx.Document(ORIGEN)


def texto(p, nuevo):
    """Cambia el texto de un párrafo conservando el formato del primer run."""
    runs = p.runs
    runs[0].text = nuevo
    for r in runs[1:]:
        r._element.getparent().remove(r._element)


def insertar_despues(p, nuevo):
    e = copy.deepcopy(p._element)
    p._element.addnext(e)
    q = docx.text.paragraph.Paragraph(e, p._parent)
    texto(q, nuevo)
    return q


def buscar(prefijo):
    for p in d.paragraphs:
        if p.text.startswith(prefijo):
            return p
    raise KeyError(prefijo)


# Resumen por HU
insertar_despues(buscar("SIG-33 · HU-04 (reprueba"),
    "SIG-34 · HT-03 (ronda 2, tras HU-12, HU-22 y HU-23): 4 de 4 casos aprobados (CP-023 a CP-026). Defectos "
    "del producto: 0. Jest 151 de 151 con base y frontend; con la configuración del CI (sin frontend) 143 "
    "aprobadas y 8 omitidas, todas del bloque del proxy (OBS-13). Las cuatro mutaciones se detectan y la "
    "suite recorre las 28 rutas actuales. OBS-12 cerrada: el proxy responde 503 si no puede comprobar el "
    "módulo. OBS-53 (503 en texto plano) queda para el PO.")

# Alcance: entra
insertar_despues(buscar("SIG-33 · HU-04 · Registrar el destinatario"),
    "SIG-34 · HT-03 · Restringir el acceso al módulo de gases por espacio (subtareas SIG-202 a SIG-205, QA "
    "SIG-830), ronda 2: 403 en las 28 rutas del API en espacios sin el módulo, sin espacio 'CV' fijo, la "
    "página responde 404 o 503 según el caso y los flags por tenant deciden el acceso.")

# Alcance: queda fuera
insertar_despues(buscar("SIG-33 · HU-04: el clic"),
    "SIG-34 · HT-03: staging y producción (los criterios no los nombran) y el clic en el navegador: la página "
    "se comprobó por HTTP real con next dev y un backend simulado. Las exportaciones de fichas de gases de "
    "monitoreo.controller.ts son de otro módulo (campo) y no entran.")

# Tabla de resultados por HU
t = d.tables[1]
plantilla = [r for r in t.rows if r.cells[0].text.startswith("SIG-33")][-1]
filas = [
    ("SIG-34 · HT-03", "API y control de acceso", "Jest con PostgreSQL local", "Local", "151 de 151", "Sin defectos"),
    ("SIG-34 · HT-03", "Regresión como el CI", "Jest sin frontend", "Local", "143 + 8 omitidas", "OBS-13 abierta"),
    ("SIG-34 · HT-03", "Página por HTTP real", "next dev + curl", "Local", "10 de 10 peticiones", "OBS-12 cerrada"),
    ("SIG-34 · HT-03", "Mutaciones", "Jest + sed / git checkout", "Local", "4 de 4 detectadas", "Sin defectos"),
]
ancla = plantilla._tr
for valores in filas:
    nueva = copy.deepcopy(plantilla._tr)
    ancla.addnext(nueva)
    ancla = nueva
    fila = docx.table._Row(nueva, t)
    for celda, v in zip(fila.cells, valores):
        texto(celda.paragraphs[0], v)

# Portada
for r in d.tables[0].rows:
    if r.cells[0].text == "Versión":
        texto(r.cells[1].paragraphs[0], "1.9")
    if r.cells[0].text == "Fecha":
        texto(r.cells[1].paragraphs[0], "12/11/2026 · SIGMA Sprint 1 consolidado, HU-23, HU-22, HU-03, HT-92, "
              "HT-88, HT-90, reprueba de SIG-33 (HU-04) y ronda 2 de SIG-34 (HT-03)")

# Pie: solo el texto, el número de página es un campo
for s in d.sections:
    for parte in (s.footer, s.first_page_footer, s.header):
        for p in parte.paragraphs:
            for r in p.runs:
                if "v1.8" in r.text:
                    r.text = r.text.replace("v1.8", "v1.9")
                if "SIG-33 · Página" in r.text:
                    r.text = r.text.replace("SIG-33 · Página", "SIG-33, SIG-34 · Página")
                elif r.text.endswith("SIG-33"):
                    r.text = r.text + ", SIG-34"

d.save(DESTINO)
print("guardado", DESTINO.name)

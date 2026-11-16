"""Plan de Pruebas v1.7: suma la ronda 2 de HT-90 (SIG-828) sobre la v1.6. Uso: py plan_v1_7.py"""
import json
from copy import deepcopy
from pathlib import Path

import docx

QA = Path(__file__).resolve().parent.parent
ORIGEN = QA / "01_Plan_de_Pruebas" / "SIGMA_PlanDePruebas_v1.6.docx"
DESTINO = QA / "01_Plan_de_Pruebas" / "SIGMA_PlanDePruebas_v1.7.docx"
EVD = QA / "03_Evidencias" / "HT-90"


def reg(n):
    r = json.loads((EVD / n).read_text(encoding="utf-8"))
    return r["numTotalTests"], r["numPassedTests"], r["numFailedTests"], r["numPendingTests"]


def mil(n):
    return f"{n:,}".replace(",", " ")


JT, JP, _, _ = reg("jest.json")
CT, CP, CF, _ = reg("regresion-total-con-bd.json")
ST, SP, SF, SO = reg("regresion-total-sin-bd.json")

d = docx.Document(str(ORIGEN))
P = d.paragraphs


def buscar(inicio):
    return next(p for p in d.paragraphs if p.text.startswith(inicio))


def insertar_despues(p, texto):
    nuevo = deepcopy(p._p)
    p._p.addnext(nuevo)
    q = docx.text.paragraph.Paragraph(nuevo, p._parent)
    for r in q.runs[1:]:
        r._r.getparent().remove(r._r)
    q.runs[0].text = texto
    return q


insertar_despues(buscar("HT-88: 13 de 13 casos"),
                 f"HT-90 (SIG-828), ronda 2: 5 de 5 casos aprobados (CP-029 a CP-033). DEF-08 a DEF-12 cerrados: ningún nombre de persona llega al proveedor de IA "
                 f"y un programa con la IA apagada usa solo reglas. Jest {JP} de {JT}, sin it.failing. Regresión del backend con base {mil(CP)} de {mil(CT)} "
                 f"({CF} fallida: timeout de la prueba de volumen CP-HU23-13 de HU-23, ajena a HT-90, OBS-49); sin base {mil(SP)} y {mil(SO)} omitidas ({SF} fallidas). "
                 "Decide el PO: OBS-14 (autorización contractual), OBS-47 y OBS-49.")
insertar_despues(buscar("HT-88 · Refactor en parsers"),
                 "HT-90 · Privacidad en el asistente IA (subtareas SIG-759 a SIG-762, QA SIG-828): lo que sale hacia el proveedor de IA "
                 "(seudónimos, exclusión de textos libres e historial), el contexto según permisos y la IA apagada por programa.")
insertar_despues(buscar("HT-88: el parser de Hanwei"),
                 "HT-90: el interruptor de IA en la pantalla y producción (main no incluye 0dcaefe7, OBS-48), y el proveedor real: se verifica lo que sale del servidor con un proveedor simulado.")
p55 = buscar("Al cierre del Sprint 1 hay 9 defectos")
p55.runs[-1].text += " Actualización 11/11/2026: la ronda 2 de HT-90 cerró DEF-08 a DEF-12; sus pruebas corren sin it.failing."

t0 = d.tables[0]
for r in t0.rows:
    if r.cells[0].text == "Versión":
        r.cells[1].paragraphs[0].runs[0].text = "1.7"
        for x in r.cells[1].paragraphs[0].runs[1:]:
            x.text = ""
    if r.cells[0].text == "Fecha" and "HT-90" not in r.cells[1].text:
        c = r.cells[1].paragraphs[0]
        c.runs[-1].text = c.runs[-1].text.replace("HT-92 y HT-88", "HT-92, HT-88 y HT-90")
t1 = d.tables[1]
ultima = t1.rows[-1]._tr
nueva = deepcopy(ultima)
ultima.addnext(nueva)
fila = t1.rows[-1]
for celda, texto in zip(fila.cells, ["HT-90", "Privacidad del envío a la IA", "Jest con proveedor simulado", "Local", f"{JP} de {JT} (ronda 2)", "DEF-08 a DEF-12 cerrados"]):
    par = celda.paragraphs[0]
    par.runs[0].text = texto
    for x in par.runs[1:]:
        x.text = ""
for s in d.sections:
    for pie in (s.footer, s.first_page_footer, s.even_page_footer):
        for p in pie.paragraphs:
            for r in p.runs:
                if "v1.6" in r.text:
                    r.text = r.text.replace("v1.6", "v1.7").replace("SIG-742, HT-88", "SIG-742, HT-88, HT-90")
d.save(str(DESTINO))
print(DESTINO.name)

"""Crea SIGMA_PlanDePruebas_v2.6.docx a partir de la v2.5 agregando HU-40 (SIG-654 a SIG-657).

Uso, desde esta carpeta:  py -3 ampliar_plan_HU-40.py "<cifras de la regresión por defecto>" "<cifras con base>"
"""
import sys
from copy import deepcopy
from pathlib import Path

import docx

AQUI = Path(__file__).resolve().parent
d = docx.Document(AQUI / "SIGMA_PlanDePruebas_v2.5.docx")
REG_SIN, REG_CON = sys.argv[1], sys.argv[2]


def clonar_parrafo(modelo, despues_de, texto):
    nuevo = deepcopy(modelo._p)
    despues_de._p.addnext(nuevo)
    p = docx.text.paragraph.Paragraph(nuevo, modelo._parent)
    for r in p.runs[1:]:
        r._r.getparent().remove(r._r)
    if p.runs:
        p.runs[0].text = texto
    else:
        p.add_run(texto)
    return p


# Portada
t0 = d.tables[0]
for fila in t0.rows:
    if fila.cells[0].text == "Versión":
        fila.cells[1].paragraphs[0].runs[0].text = "2.6"
        for r in fila.cells[1].paragraphs[0].runs[1:]:
            r.text = ""
    if fila.cells[0].text == "Fecha":
        fila.cells[1].paragraphs[0].runs[0].text = "25/11/2026 · HU-40 notificaciones de la organización (SIG-654 a SIG-657) y alcance consolidado anterior"
        for r in fila.cells[1].paragraphs[0].runs[1:]:
            r.text = ""

# Resumen por HU: un párrafo nuevo después del de HT-16
par = d.paragraphs
ht16 = next(p for p in par if p.text.startswith("SIG-28 · HT-16"))
if not any(p.text.startswith("HU-40 · Notificaciones") for p in par):
    clonar_parrafo(ht16, ht16,
                   "HU-40 · Notificaciones de la organización (SIG-654 a SIG-657), ronda 2: 6 de 6 casos aprobados (CP-198 a CP-203). "
                   "Defectos del producto: 0. Jest 28 de 28 con y sin SMTP_* tras corregir la prueba frágil (OBS-83); Playwright 8 de 8 "
                   f"con SMTP local. Ronda 3 (25/11) en qa/correcciones 02d4a6d2: regresión por defecto {REG_SIN} y con base {REG_CON}, tras "
                   "actualizar las pruebas desfasadas por e3fc68cf y c01fcb88 (OBS-80) y los tiempos límite (OBS-73). "
                   "La ronda 1 (20/11) fue una auditoría sin código entregado.")

# Tabla resumen por HU: filas nuevas
t1 = d.tables[1]
if not any(f.cells[0].text.startswith("HU-40") for f in t1.rows):
    modelo = t1.rows[-1]
    for valores in [
        ["HU-40 / SIG-657", "Unitarias e integración con RLS", "Jest", "Local, base desechable sigma_hu40_test", "28 de 28", "Sin fallos, con y sin SMTP_*"],
        ["HU-40 / SIG-657", "Interfaz y API de extremo a extremo", "Playwright 1.56", "Local, sigma_qa_hu40 y SMTP local", "8 de 8", "Sin fallos"],
        ["HU-40 / SIG-657", "Regresión completa", "Jest", "Local, por defecto y con base (qa/correcciones)", f"{REG_SIN} / {REG_CON}", "Sin fallos"],
    ]:
        nueva = deepcopy(modelo._tr)
        t1._tbl.append(nueva)
        fila = t1.rows[-1]
        for celda, v in zip(fila.cells, valores):
            p = celda.paragraphs[0]
            p.runs[0].text = v
            for r in p.runs[1:]:
                r.text = ""

# Sección de alcance al final, clonando la de HT-16
if not any(p.text.startswith("Alcance HU 40") for p in d.paragraphs):
    par = d.paragraphs
    i0 = next(i for i, p in enumerate(par) if p.text.startswith("Alcance HT 16"))
    h1, normal, h2 = par[i0], par[i0 + 1], par[i0 + 2]
    bloques = [
        (h1, "Alcance HU 40 Configurar las notificaciones de la organización"),
        (normal, "SIG-654 a SIG-657 · Plataforma San Martin · Ronda 1 (20/11): auditoría de código, sin entrega. Ronda 2 (24/11) en qa_jorge 8a689490, "
                 "que incluye e3fc68cf y c01fcb88 de origin/develop. Entorno local: sigma_qa_hu40, buzón SMTP propio con STARTTLS y sin FCM."),
        (h2, "Entra en este plan"),
        (normal, "CA-1: el administrador configura destinatarios, canales y plantillas de correo y push de su organización; nadie más las ve ni las cambia."),
        (normal, "CA-2: cada usuario guarda sus preferencias por alerta y canal, y el despacho las respeta."),
        (normal, "CA-3: cada envío queda registrado con su resultado: aceptado, omitido, rebote inmediato del servidor SMTP y rebote posterior del proveedor."),
        (h2, "Cobertura agregada por QA"),
        (normal, "Prueba de extremo a extremo por la interfaz real con un buzón SMTP local que rechaza a un destinatario (550): demuestra el rebote inmediato y "
                 "el encabezado X-Sigma-Notificacion sin enviar correos reales. Claves de integración no intercambiables y aislamiento del historial entre dos organizaciones."),
        (normal, "Las 5 suites de la entrega en las dos configuraciones del proceso; con SMTP_* fallaba una prueba (OBS-83), corregida en qa/correcciones 94c62014. "
                 "Siete correcciones de pruebas de otras HU desfasadas por e3fc68cf y c01fcb88 dejan la regresión en verde (OBS-80)."),
        (h2, "Queda fuera"),
        (normal, "Proveedores reales (SMTP de producción, FCM) y el adaptador de rebotes del proveedor, que no existe (OBS-84). La integración real con la plataforma "
                 "de EMO, que vive fuera de SIGMA (OBS-85). Producción: los criterios no la piden."),
        (normal, "Trazabilidad: RQ-76, RQ-77 y RQ-78 (aprobados). Defectos: ninguno. Observaciones: OBS-84 y OBS-85 abiertas (PO); OBS-73, OBS-80 y OBS-83 cerradas; OBS-81 y OBS-82 siguen abiertas."),
    ]
    ultimo = d.paragraphs[-1]
    for modelo, texto in bloques:
        ultimo = clonar_parrafo(modelo, ultimo, texto)

# Pie de página
for s in d.sections:
    for pie in (s.footer, s.first_page_footer, s.even_page_footer):
        for p in pie.paragraphs:
            if p.runs and "v2.5" in p.runs[0].text:
                p.runs[0].text = p.runs[0].text.replace("v2.5", "v2.6").replace("SIG-51, SIG-28", "SIG-51, SIG-28, HU-40")

salida = AQUI / "SIGMA_PlanDePruebas_v2.6.docx"
d.save(salida)
print("ok", salida.name)

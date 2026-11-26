"""SS-33 (HT-16) · QA · convierte extractos de logs reales en una página HTML
para capturarla como evidencia. No resume ni altera el texto: copia líneas.

  py -I evidencia_html.py <salida.html> <titulo> <archivo>[:desde:hasta|:grep=patrón] ...
"""
import html
import re
import sys
from pathlib import Path

salida, titulo, *fuentes = sys.argv[1:]
bloques = []
for f in fuentes:
    ruta, _, filtro = f.partition("::")
    lineas = Path(ruta).read_text(encoding="utf-8", errors="replace").splitlines()
    if filtro.startswith("grep="):
        pat = re.compile(filtro[5:])
        lineas = [l for l in lineas if pat.search(l)]
    elif filtro:
        a, b = (int(x) for x in filtro.split(":"))
        lineas = lineas[a - 1 : b]
    cuerpo = []
    for l in lineas:
        e = html.escape(l)
        if re.search(r"NO COINCIDE|^FAIL|^FAILED|✕|Error:|^SOLO CADENA|CAMBIAN|FALLA\b|Tarma$|^ 01(22|29)_", l):
            e = f'<span class="m">{e}</span>'
        elif re.search(r"· OK$|✓|^PASS|^ *OK |exit=0|Fugas: 0|sin cambios|Migraciones OK", l):
            e = f'<span class="v">{e}</span>'
        cuerpo.append(e)
    bloques.append(
        f'<div class="f">{html.escape(Path(ruta).name)}</div><pre>' + "\n".join(cuerpo) + "</pre>"
    )
Path(salida).write_text(
    f"""<!doctype html><meta charset="utf-8"><title>{html.escape(titulo)}</title>
<style>body{{font:13px/1.35 Consolas,monospace;margin:14px;background:#fff;color:#111}}
h1{{font:600 15px Segoe UI,sans-serif;color:#0b2545;margin:0 0 8px}}
.f{{font:600 12px Segoe UI,sans-serif;background:#0b2545;color:#fff;padding:4px 8px;margin-top:10px}}
pre{{margin:0;padding:8px;border:1px solid #c9d3e0;background:#f6f8fb;white-space:pre-wrap}}
.m{{color:#b00020;font-weight:700}}.v{{color:#11702f}}</style>
<h1>{html.escape(titulo)}</h1>{''.join(bloques)}""",
    encoding="utf-8",
)
print(salida)

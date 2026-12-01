"""QA · SS-251 · SS-14: compara la regresión RG-117 con la línea base RG-116 (SS-22, 029680f8).

    py -I qa-ss14-comparar-regresion.py <RG-116.json> <RG-117 ci.json> <RG-117 modulo.json> <salida.json>

Escribe qué fallos son previos (también en RG-116), cuáles son nuevos y cuáles son de DEF-39.
"""
import json
import re
import sys


def fallos(ruta):
    j = json.load(open(ruta, encoding="utf-8"))
    out = set()
    for s in j["testResults"]:
        suite = re.split(r"[\\/]", s["name"])[-1]
        ko = [a for a in s["assertionResults"] if a["status"] == "failed"]
        for a in ko:
            out.add(f"{suite} › {a['fullName']}")
        if s["status"] == "failed" and not ko:
            out.add(f"{suite} › (la suite no carga)")
    return j, out


base_j, base = fallos(sys.argv[1])
ci_j, ci = fallos(sys.argv[2])
mod_j, mod = fallos(sys.argv[3])
def_39 = {f for f in mod if "hu03-norma-cliente-sql" in f}
nuevos_ci = sorted(ci - base)
nuevos_mod = sorted((mod - base) - def_39 - ci)
previos = len(ci & base)
resultado = "Aprobado" if not nuevos_ci and not nuevos_mod else "Fallido"
resumen = (f"{previos} fallos previos (iguales en RG-116), {len(nuevos_ci) + len(nuevos_mod)} nuevos"
           + (f" y {len(def_39)} de DEF-39 (fuera del patrón del CI)" if def_39 else ""))
json.dump({"linea_base": sys.argv[1], "resultado": resultado, "resumen": resumen, "previos": previos,
           "nuevos_ci": nuevos_ci, "nuevos_modulo": nuevos_mod, "def_39": sorted(def_39),
           "corregidos_desde_base": sorted(base - ci)[:50]},
          open(sys.argv[4], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(resultado, "·", resumen)
for f in nuevos_ci + nuevos_mod:
    print("  NUEVO:", f[:200])

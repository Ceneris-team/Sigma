# QA · SIGMA multiproyecto

SIGMA es una sola plataforma con varios proyectos aislados entre sí. El QA sigue
esa misma forma: **se prueba una vez lo que es compartido y por proyecto lo que
es de cada cliente**.

```
backend/qa/
├─ _marco/    Reglas comunes: nomenclatura, severidades, criterios de salida,
│             cómo se calcula la tasa. UNO solo para todo SIGMA.
├─ sigma/     Plataforma compartida · tablero SIG (SIGMA-SAAS)
│             identidad, espacios, permisos, multi-tenant, módulos comunes
└─ minsur/    Proyecto Minsur · tablero MIN (MINSUR - SIGMA)
              módulo Análisis de Datos de Gases
```

Cerro Verde y San Martín no tienen carpeta todavía: se crean el día que tengan
tablero y trabajo que pase por QA, copiando la estructura de `sigma/`.

Cada carpeta de alcance tiene los cinco entregables de la Matriz de
Responsabilidades (`01_Plan_de_Pruebas` … `05_Matriz_Trazabilidad_RTM`), ordenados
igual que en el OneDrive **Sigma - Multiproyectos**. Se suben esas cinco carpetas
tal cual; `_trabajo/` no se sube.

| Repo | OneDrive |
|---|---|
| `qa/minsur/01_…05_` | `Sigma - Multiproyectos/Minsur/QA/` |
| `qa/sigma/01_…05_` | carpeta de plataforma, por crear |

Antes de tocar nada, leer [`_marco/README.md`](_marco/README.md).

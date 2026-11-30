# SIGMA: alcances, 6 carpetas, identificadores y columnas de los libros

> Verifica siempre contra el repo: `backend/qa/_marco/README.md` prevalece. Si una columna real difiere de esta lista, usa la real y pásale a `actualizar_documentos.py` un `--mapeo` con los alias.

## Alcances y tableros

| Tablero | Alcance (`{raiz_qa}/<alcance>/`) | Nota |
|---|---|---|
| SIG | `sigma/` | Plataforma común. Columna «Proyecto» de los casos: Todos, San Martín, Cerro Verde o Minsur |
| MIN | `minsur/` | Proyecto Minsur |
| — | `cerro-verde/`, `san-martin/`… | Si existen en el repo |

- **El caso va donde vive el código que lo hace pasar.** Lo compartido se cita desde otro alcance como `SIG:CP-nnn`; no se copia.
- Marco §4: un alcance **no se da por probado** si `sigma/` tiene un defecto abierto Alto o Crítico en algo que ese proyecto usa → `dependencias_abiertas` en el JSON (fuerza PENDIENTE DE VALIDACIÓN).

## Estructura (6 carpetas; no inventes otras; si falta una, propón crearla)

```
backend/qa/
├─ _marco/                           reglas comunes (no se sube)
└─ <alcance>/
   ├─ README.md                      alcance, tablero, estado
   ├─ 01_Plan_de_Pruebas/            {PRY}_PlanDePruebas_vX.Y.docx
   ├─ 02_Casos_de_Prueba/            Casos_de_Prueba.xlsx (+ Plantilla_…)
   ├─ 03_Evidencias/                 Registro_de_Evidencias.xlsx + {HU}/ (reportes, capturas, json)
   ├─ 04_Defectos/                   Registro_de_Defectos.xlsx
   ├─ 05_Matriz_Trazabilidad_RTM/    Matriz_de_Trazabilidad_RTM.xlsx + sincronizar_rtm.py
   ├─ 06_Informes/                   Informe_QA_{CLAVE}_{HU}_vX.Y.pdf + Plantilla_Informe_QA.pdf
   └─ _trabajo/ · _local/            relevo y temporales; NO se suben
```

- Las 6 carpetas se suben tal cual a OneDrive `Sigma - Multiproyectos/<Proyecto>/QA/`; `_trabajo/` y `_local/` no.
- `.png` y `.html` bajo `backend/qa/` están en `.gitignore`: las evidencias que deban subirse se agregan con `git add -f`.
- Para el PDF de SIG y MIN, usa la [plantilla común incluida](../assets/plantilla-informe.html) en todos los niveles. El PDF revisable se genera en `_trabajo/` y se archiva en `06_Informes/` tras la aprobación de cierre.

## Identificadores

| Tipo | Formato | Dónde vive | Regla |
|---|---|---|---|
| Ticket | `SIG-742` | Jira | Referencia principal `{CLAVE}` |
| Historia | `HU-07` / `HT-92` | Jira / libros | Siempre junto a la clave: `SIG-742 · HU-07` |
| Criterio | `CA-01` | Análisis | Por HU |
| Requisito | `RQ-nn` | RTM | Continúa la RTM del alcance |
| Caso | `CP-nnn` | Casos de Prueba | Continúa el último CP del libro |
| Regresión | `RG-nnn` | hoja «Regresión» | El script asigna el siguiente |
| Evidencia | `EV-CP-nnn[-n]` | Registro de Evidencias | Una por archivo |
| Defecto | `DEF-nn` | Registro de Defectos | Continúa |
| Observación | `OBS-nn` | hoja «Observaciones» | Incluye decisiones del PO |
| Impedimento | `IMP-nn` | «Pendientes de entrega» | Dependencias/bloqueos |

Nombres de evidencia: `03_Evidencias/{HU}/` o `{CLAVE}_{HU}_Sprint{N}_{aaaa-mm-dd}.{md,json,pdf}`.

## Columnas de los libros (encabezados; el script los busca por nombre)

**02 `Casos_de_Prueba.xlsx`**
- «Casos de Prueba»: ID, Historia, Requisito, Tipo, Prioridad, Rol / usuario, Precondición, Pasos, Datos de prueba, Resultado esperado, Resultado obtenido, Estado, Defecto, Evidencia, Ejecutado por, Fecha, Test automatizado, Entorno, Commit probado (+ Proyecto en `sigma/`).
- «Regresión»: ID (RG-nnn), Caso… · «Escenarios Estrés y Carga» / «Pruebas No Funcionales» si hubo k6 (se actualizan a mano o con `--mapeo`).
- Estados válidos: Aprobado, Fallido, Bloqueado, Pendiente, No aplica.

**03 `Registro_de_Evidencias.xlsx`**: ID (EV-…), Caso, Historia, Tipo, Qué muestra, Nombre de archivo, Ubicación, Capturado por, Fecha y hora (Lima), Tamaño (KB), SHA-256, Commit probado, Estado, Resultado del caso, Por qué falló. Tamaño, SHA-256 y fecha los calcula el script desde el archivo real.

**04 `Registro_de_Defectos.xlsx`**: «Defectos» (DEF-nn, severidad, estado, Reprueba, fechas…), «Observaciones» (OBS-nn), «Pendientes de entrega» (IMP-nn), «Historial de rondas» (Ronda, Historia, Fecha, Commit, ejecutados, aprobados, fallidos, bloqueados, defectos nuevos/cerrados, observaciones nuevas, evidencias).

**05 `Matriz_de_Trazabilidad_RTM.xlsx`**
- «RTM»: ID Requisito, Requisito del cliente, Origen, Historia, ID en backlog, Prioridad, Casos que lo cubren, Estado de ejecución, Defectos, Observación, Casos de regresión. **N casos y Cobertura son fórmulas: no se escriben.**
- «Historias»: Historia, estado en tablero, subtareas, requisitos, veredicto, código en dev.
- «Fuente casos» / «Fuente defectos»: solo por `sincronizar_rtm.py`.

**Nunca se escribe** en «Portada», «Resumen» ni en celdas con fórmula.

## Scripts del repo que se reutilizan

| Script | Uso |
|---|---|
| `npm run test:reporte` / `test:evidencia` | Reporte HTML de Jest y evidencias |
| `npm run test:trazabilidad` | Cruce libro ↔ ejecución (tras actualizar los libros) |
| `npm run test:estres:k6` | Carga/estrés con k6 |
| `05_…/sincronizar_rtm.py` | Sincroniza «Fuente casos» / «Fuente defectos» |

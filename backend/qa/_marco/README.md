# Marco común de QA · SIGMA

Reglas que valen para todas las carpetas de `backend/qa/`. Cada carpeta de
alcance (`sigma/`, `minsur/`, …) escribe su propio plan, sus casos y su RTM,
pero **no redefine nada de lo que está aquí**: si una regla tiene que cambiar,
cambia en este archivo y para todos.

---

## 1. Qué va en cada carpeta

| Carpeta | Tablero | Qué se prueba ahí |
|---|---|---|
| `sigma/` | SIG (SIGMA-SAAS) | Lo que comparten todos los proyectos: identidad y acceso, espacios, permisos por rol, aislamiento entre programas, módulos comunes. |
| `minsur/` | MIN (MINSUR - SIGMA) | Lo que solo existe para Minsur: el módulo Análisis de Datos de Gases y su norma. |

Regla para decidir dónde va un caso: **va donde vive el código que lo hace
pasar.** Si el arreglo se hace en un módulo compartido, el caso es de `sigma/`
aunque el defecto lo haya encontrado Minsur.

**Lo compartido se prueba una vez.** La RTM de un proyecto no copia los casos de
`sigma/`: los cita como `SIG:CP-nnn`. Copiarlos daría dos resultados que con el
tiempo dicen cosas distintas.

**Varios programas dentro de `sigma/`: columna «Proyecto».** San Martín, Cerro
Verde y Minsur no tienen carpeta propia mientras no tengan tablero. Los casos y
la RTM de `sigma/` llevan una columna `Proyecto` con uno de: `Todos` (plataforma
común), `San Martín`, `Cerro Verde`, `Minsur`. Filtrar por esa columna da la
vista de un programa sin duplicar casos. Cuando un proyecto gane tablero, sus
filas se mudan a su carpeta con ese filtro.

**El aislamiento es la excepción.** Que un programa no vea los datos de otro se
rompe justamente *entre* proyectos, así que cada proyecto activo lleva en su RTM
al menos un caso propio que lo comprueba con sus datos reales.

---

## 2. Identificadores

Los dos tableros numeran sus historias por separado y **los números chocan**:
HU-01 es «importar el export de formato largo» en MIN y «calcular el TWA de cada
jornada» en SIG; HU-02 es Crowcon en MIN y alarmas por rango en SIG; HT-03 son
los permisos del módulo en MIN y la prueba de accesos en SIG.

Por eso:

1. **La referencia buena es la clave de Jira** (`MIN-39`, `SIG-27`). El HU-nn
   puede ir al lado como etiqueta legible, nunca solo.
2. En commits, la clave o el HU con su tablero: `(SIG HU-01, DEF-02)`, no
   `(HU-01, DEF-02)`.
3. Casos (`CP-nnn`), defectos (`DEF-nn`), observaciones (`OBS-nn`), requisitos
   (`RQ-nn`) y estrés (`PE-nn`) se numeran **dentro de su carpeta**. Fuera de
   ella se citan con prefijo: `MIN:DEF-02`, `SIG:CP-004`.
   Dentro de la carpeta van sin prefijo porque `qa-trazabilidad` busca
   `CP-\d+`.
4. Un requisito sin historia se escribe `Sin historia`. No se inventa un número:
   en una matriz de trazabilidad un ID falso es peor que un hueco, porque el
   hueco se ve.

---

## 3. Severidad

| Severidad | Cuándo |
|---|---|
| Crítica | Datos de un programa visibles para otro, pérdida de datos, o un cálculo normativo que da una exposición menor que la real. |
| Alta | Un requisito del cliente no se cumple y no hay alternativa en la pantalla. |
| Media | Se cumple con un rodeo, o falla en un caso poco frecuente. |
| Baja | Presentación, textos, nada que cambie un dato. |

Un fallo de aislamiento entre programas es siempre **Crítica**, aunque el dato
expuesto parezca inofensivo.

---

## 4. Criterios de salida

Una carpeta da su alcance por probado cuando:

- No hay defectos abiertos de severidad alta o crítica.
- Todos los casos de prioridad Crítica están ejecutados y aprobados.
- Ningún requisito de la RTM está sin casos que lo cubran, y ninguno está en Fallido.
- Los escenarios de estrés se ejecutaron contra metas **acordadas**.
  Una meta entre corchetes es una propuesta y no aprueba nada.
- La evidencia de cada ciclo está archivada en `03_Evidencias/`, con el sprint en el nombre del archivo.

Un requisito sin casos es un hueco de cobertura, no un requisito aprobado.
Un caso pendiente no es un caso que pasó.

**Un proyecto no puede darse por probado si `sigma/` tiene un defecto abierto
alto o crítico en algo que ese proyecto usa.**

---

## 5. Tasa de defectos

`defectos encontrados ÷ casos ejecutados` (no ÷ casos escritos), **por carpeta y
por corte**. No se suman carpetas: un defecto de la plataforma no debe inflar la
tasa de Minsur ni esconderse dentro de ella. Las observaciones no cuentan.

Cada vez que se presente la tasa hay que decir por qué se movió. Puede bajar
porque hay más casos ejecutados que salieron limpios y subir porque se
ejecutaron casos que destaparon defectos que ya estaban ahí. Ninguna de las dos
cosas habla de la calidad del producto.

---

## 6. Las pruebas automáticas

- `it.failing` en verde **significa que el defecto sigue ahí**. Al presentar un
  «N de N en verde», hay que decir cuántas están verdes por esa razón.
- El `describe` raíz no nombra ningún CP; cada `describe` hijo nombra uno solo.
- Las pruebas que escriben en la base usan un programa propio de usar y tirar,
  que se borra en un `finally`, y comprueban al final que no quedó nada.

---

## 7. Estructura de cada carpeta de alcance

```
<alcance>/
├─ README.md                 alcance, tablero, norma del cliente, estado
├─ 01_Plan_de_Pruebas/       ┐
├─ 02_Casos_de_Prueba/       │ lo que se sube a OneDrive, tal cual,
├─ 03_Evidencias/            │ una sola copia de cada archivo
├─ 04_Defectos/              │
├─ 05_Matriz_Trazabilidad_RTM/┘
└─ _trabajo/                 relevo entre sesiones y catálogo; no se sube
```

El plan de cada carpeta trae solo lo propio: alcance, norma del cliente,
riesgos y ambiente. Lo demás lo hereda de este marco.

Plantillas: los documentos de `minsur/` son la referencia de formato.

# Contexto · Los 5 entregables de QA

Módulo **Análisis de Datos de Gases** · Plataforma San Martín (Cerro Verde)
Corte: **30/09/2026** · Rama `main` · **actualizado al 09/10/2026 (MIN Sprint 2)**

> **Estado al 09/10/2026.** 54 de 54 casos aprobados, 35 de 35 requisitos aprobados,
> 211 de 211 pruebas de Jest en verde, y los nueve escenarios de estrés ejecutados contra
> metas **acordadas** (8 aprobados; PE-05 fallido → DEF-08, severidad media, abierto).
> DEF-07 salió de PE-01 y se corrigió el mismo día. Se cumplen los cinco criterios de
> salida; falta la firma de QA. Lo de abajo (§3 a §6) describe el corte del 30/09 y se
> conserva como historia: el estado vigente está en `../README.md`, en el Plan v1.2 y en
> las evidencias `*_MIN-Sprint2_2026-10-09.html` de `03_Evidencias`.

Documento de traspaso. Explica qué es cada entregable, dónde está, en qué estado
y qué queda abierto.

> **Riesgo abierto que afecta a los cinco entregables.** El cliente real del
> módulo es **Minsur**. Se está construyendo dentro de una copia del proyecto
> Cerro Verde porque el de Minsur todavía no existe, y eso arrastra el rótulo:
> el espacio es `CV`, los umbrales sembrados salen del **SSOst0026 §6.1.5.A**
> y la RTM cruza requisitos de Cerro Verde. Si Minsur tiene su propio estándar
> de gases, CP-018 y OBS-02 están verificando contra la norma equivocada y la
> trazabilidad apunta al cliente que no es. No es un problema de nombres: es
> de validez. Hay que resolverlo —o dejarlo escrito como riesgo aceptado— antes
> de que QA firme.

---

## 1. De dónde sale la lista

La **Matriz de Responsabilidades de Documentación** del proyecto asigna al rol
Aseguramiento de Calidad (QA) cinco entregables, uno por subcarpeta de `04_QA`
en el SharePoint del equipo:

| Subcarpeta | Qué pide la guía |
|---|---|
| `01_Plan_de_Pruebas` | Alcance, tipos (funcionales, E2E, estrés, regresión), herramientas y criterios de salida |
| `02_Casos_de_Prueba` | Casos funcionales, E2E de flujos críticos y escenarios de estrés, con su resultado esperado |
| `03_Evidencias` | Una subcarpeta por sprint o versión con capturas, videos, reportes de ejecución automatizada y resultados de estrés |
| `04_Defectos` | Registro de bugs con severidad, estado y en qué versión se corrigió. De aquí sale la tasa de defectos |
| `05_Matriz_Trazabilidad_RTM` | Cruce entre requerimiento del cliente, la historia que lo implementa, el caso de prueba y su resultado |

**QA del equipo: Jorge Luis Sacayco Rojas.** Scrum Master: Jareth. El tercer rol
que firma es el **Product Owner** — no hay líder técnico ni ingeniero de SSO
como roles del equipo, aunque el estándar normativo venga del cliente.

---

## 2. Dónde están los archivos

Ordenados igual que la carpeta `Minsur/QA` de OneDrive, una sola copia de cada uno:

```
backendqaminsur├─ 01_Plan_de_Pruebas           Plan_de_Pruebas.html
├─ 02_Casos_de_Prueba           Casos_de_Prueba.xlsx
├─ 03_Evidencias                Reporte_de_ejecucion_Jest.html
│                                Evidencia_CP-039_a_CP-047.html
│                                Evidencia_E2E_navegador_CP-023-047.html
├─ 04_Defectos                  Registro_de_Defectos.html
├─ 05_Matriz_Trazabilidad_RTM   Matriz_de_Trazabilidad_RTM.xlsx
└─ _trabajo                     no se sube: este relevo y el catálogo
```

| Archivo de trabajo | Ruta |
|---|---|
| Libro de trabajo de QA (catálogo) | `backend/qa/minsur/_trabajo/QA_Casos_de_Prueba_y_RTM.xlsx` |
| Libro con la corrida volcada | `backend/reportes/QA_Casos_de_Prueba_y_RTM_ejecutado.xlsx` |
| Reporte de Jest | `backend/reportes/reporte-jest.html` |

Los HTML se convierten a PDF con Ctrl+P; están maquetados para imprimir.

---

## 3. Qué es cada entregable

### 01 · Plan de Pruebas

Redactado a partir de lo ya documentado en el libro de casos. **Borrador sin
firmar**: lo firma el QA, y el QA es Jorge.

Once secciones: objetivo, alcance (con lo que queda fuera), referencias,
estrategia (niveles y tipos), ambiente, herramientas, criterios de entrada y
salida, cobertura, estado actual, riesgos y aprobaciones.

Cierra con un dato incómodo y real: **el módulo no cumple hoy los criterios de
salida** — dos defectos de severidad alta abiertos y dos de los tres casos
críticos sin ejecutar.

### 02 · Casos_de_Prueba.xlsx — el libro detallado

Cinco hojas: `Portada`, `Casos de Prueba`, `Pruebas de Estrés`, `Resumen`,
`Ejecución automática`.

**47 casos.** Cada uno con precondición, pasos, datos, resultado esperado,
resultado obtenido, estado, defecto, quién lo ejecutó y cuándo.

- Estado: **37 Aprobado · 4 Fallido · 6 Pendiente**
- Tipo: Funcional 27 · Negativa 6 · Límite 5 · **E2E 4** · Regresión 3 · Seguridad 2
- Prioridad: 3 Crítica · 23 Alta · 18 Media · 3 Baja
- Los tres críticos: **CP-015 y CP-020 aprobados; CP-027 pendiente**

El 30/09 se automatizaron once casos en dos tandas.

**Tanda 1**, en `qa-cp-importacion.spec.ts`: CP-003 (la jornada de cinco
archivos), CP-005 (el reporte de otro equipo), CP-006 (el CSV de Crowcon),
CP-009 (huecos y cobertura) y **CP-020**, que era crítico.

**Tanda 2**, en el nuevo `qa-cp-registro.spec.ts` y en CP-034 de
`qa-cp-importacion.spec.ts`: CP-021 (la nota de una hora), CP-022 (la nota de
un episodio de alarma), CP-031 (la caché del asistente que caduca), CP-034
(borrar una importación) y **CP-024 y CP-025, que salieron en rojo**. Los dos
rojos son reales y están fichados como DEF-03 y DEF-04; van como `it.failing`,
que es el modo que ya usaban DEF-01 y DEF-02, para que el día que se corrijan
la prueba salte sola.

Con las dos tandas quedan aprobados RQ-01, RQ-02, RQ-03, RQ-04, RQ-13, RQ-14,
RQ-21, RQ-25 y RQ-26; RQ-12 sube a Aprobado, y RQ-15 y RQ-16 pasan a Fallido.

La hoja `Pruebas de Estrés` tiene PE-01 a PE-09: cinco medidos el 30/09,
cuatro manuales pendientes, **ninguno aprobado** porque las metas siguen sin
acordar (ver §5).

### 03 · Evidencias

Dos archivos:

- **Reporte_de_ejecucion_Jest.html** — la corrida automatizada: 7 suites,
  **122 pruebas, 122 en verde**.
- **Evidencia_CP-039_a_CP-047.html** — evidencia del cambio de encuadre del eje
  de los gráficos: 9 casos, 8 aprobados, 1 pendiente, y un banco headless que
  verificó **1 056 opciones de gráfico contra 10 invariantes, 0 fallos**.

> **Cuidado al presentarlo.** El HTML de Jest dice 122/122 en verde y eso induce
> a creer que está todo probado. No se contradice con el libro —Jest cuenta
> pruebas técnicas, el libro cuenta casos de negocio— pero el número que vale
> ante el Scrum Master es el del libro: **37 de 47**.
>
> Y hay un detalle que conviene saber explicar: dos de esas 122 pruebas verdes
> son las de CP-024 y CP-025, que están en verde **porque el defecto sigue ahí**.
> Un `it.failing` pasa cuando su aserción falla. Verde no siempre quiere decir
> que el producto haga lo correcto.

### 04 · Registro de Defectos

Ocho fichas: **DEF-01, DEF-02, DEF-03, DEF-04** (defectos abiertos) y
**OBS-01 a OBS-04** (observaciones sobre casos que sí pasaron).

**Tasa de defectos: 9,8 %** — 4 sobre los **41 casos ejecutados** (37 aprobados
+ 4 fallidos), no sobre los 47 del libro. Los 6 pendientes no pueden aportar ni
negar defectos; meterlos en el denominador la bajaría a 8,5 % sin haber probado
nada más. Es una decisión, no un descuido: conviene poder defenderla.

Ojo al presentarla, porque el número ha ido en las dos direcciones y ninguna de
las dos veces por lo que parece: **6,7 % → 5,7 % → 9,8 %**. Bajó cuando se
ejecutaron cinco casos limpios (creció el denominador, el numerador seguía en 2)
y subió cuando se ejecutaron seis más y dos sacaron defectos que ya estaban ahí
sin ejecutar. Nada se rompió entre medias. La lectura correcta es que **la cifra
del 29/09 era optimista porque se había probado poco**, no que el módulo haya
empeorado.

### 05 · Matriz_de_Trazabilidad_RTM.xlsx — el cruce

Tres hojas: `Portada`, `RTM`, `Resumen` (solo cobertura).

**29 requisitos**, todos con al menos un caso. Estado de ejecución:
**21 Aprobado · 2 Parcial · 2 Pendiente · 4 Fallido**.

---

## 4. Los defectos: cuatro abiertos y uno corregido

Tres de los abiertos son de severidad **alta** (DEF-01, DEF-02, DEF-04) y uno
media (DEF-03); ninguno de los cuatro está corregido. **DEF-05 sí está
corregido y reverificado** (30/09), a falta de la firma de QA.

**DEF-01 — CP-035 · RQ-27 · Seguridad.** El endpoint que edita un umbral no
declara permiso propio: hereda el de la clase, `campo:fichas_revisar`, que es el
mismo que exige *consultar* la serie. Cualquiera que pueda abrir Análisis de
Datos puede mover un setpoint del SSOst0026. Corrección propuesta: permiso de
configuración separado del de consulta.

**DEF-02 — CP-013 · RQ-08 · Funcional.** El día del TWA se elige bien (gana el
24/08, el de mayor dosis con ≥6 h de cobertura), pero el **reparto** usa la
jornada del rango consultado en vez de la del día elegido. El mismo 24/08 da
**4.375 ppm** consultado solo y **2.1875 ppm** con el rango 24–25. El error va
**hacia abajo**: una jornada sobreexpuesta puede presentarse como conforme.
Corrección propuesta: usar `twa_cobertura`, que la consulta ya devuelve.

**DEF-03 — CP-024 · RQ-15 · Negativa.** La jornada se guarda sin el trabajador
que llevó el detector. El caso pide que no se pueda; el módulo lo permite a
propósito, porque el registro está pensado para llenarse por partes, y se limita
a marcar la jornada como *incompleta*. Eso avisa, pero no impide, y el aviso
solo se ve con la jornada abierta.

Este no se corrige escribiendo código: hay que **elegir un diseño**. O se rechaza
el guardado parcial —y se renuncia a llenar por partes—, o se mantiene y se
reescribe CP-024 para que verifique lo que sí importa: que una jornada sin
portador no pueda cerrarse ni entrar en el informe. La segunda encaja mejor con
cómo se trabaja en campo, pero exige que «cerrada» sea un estado de verdad y no
una etiqueta de pantalla. Es decisión de producto, no de QA.

**DEF-04 — CP-025 · RQ-16 · Funcional.** Una evacuación se puede declarar sin
decir a quién se comunicó, y la jornada se presenta como **«Completa»**. De los
dos datos que pide el caso, solo se vigila el primero: la regla de completitud
exige declarar la evacuación cuando hay alarma alta, pero nadie pide el
destinatario — ni el formulario ni la API. Es el dato que demuestra que el aviso
se dio, y el único con el que se mide la demora en avisar, que el propio
asistente calcula y recomienda comunicar.

**DEF-05 — PE-08 · RQ-01 · Integridad. CORREGIDO el 30/09.** Si el proceso moría
entre dos archivos del lote, la jornada se quedaba sin un export obligatorio y
el checklist de cobertura decía que estaba todo cubierto. Detalle y medición en
§5. Es el único de los cinco que no salió de un caso del libro sino de un
escenario de estrés, así que **no entra en la tasa de defectos** —que se calcula
sobre casos ejecutados— pero sí contaba para los criterios de salida.

La corrección: `cobertura()` vuelve a aplicar `faltantesBlackline` **sobre lo
guardado**, no solo sobre el lote que entra, y devuelve `jornadasIncompletas`
con el equipo y el nombre del archivo que falta. La pantalla dice «Una jornada
está a medias: falta un export obligatorio» en vez de la frase de antes.
Reverificado volviendo a correr PE-08 —mismo corte, mismas 96 lecturas fuera, y
ahora sí se señala— y fijado con seis pruebas de regresión en
`qa-cp-importacion.spec.ts`. **El panel no se abrió en un navegador**: verlo
exigiría dejar a propósito una jornada rota en la base.

DEF-02 y DEF-04 son los que conviene llevar primero a la reunión: el TWA es el
número con el que se declara si un trabajador estuvo dentro de límite, y el
destinatario del aviso es lo único que sostiene una evacuación declarada.

**OBS-01** (CP-004): el mensaje de rechazo lista las columnas esperadas pero no
dice cuál falta. **OBS-02** (CP-018): el 23.5 %vol de O₂ se cita a §6.1.5.A,
pero esa sección no define alarma alta de O₂ — el valor sale de la tabla de aire
tipo D. El número es correcto, la cita no.

**OBS-03** (CP-009, nueva el 30/09): cuando el silencio de un archivo empieza
antes del hueco real de la jornada y termina dentro de él, la pantalla no
informa de la parte que sí estaba cubierta por otro archivo: el descarte por
solape se lleva la fila entera, no solo el trozo que se pisa. El error va del
lado seguro —nunca hace desaparecer un hueco, solo deja de tranquilizar sobre
un tramo que sí tenía datos—, por eso es observación y no defecto. Queda
fijada como prueba en `qa-cp-importacion.spec.ts`.

**OBS-04** (CP-022, nueva el 30/09): la justificación de una **hora** se escribe,
se guarda y se ve en la tabla, pero **no llega al informe** — `reunirDatos` no
consulta `gas_justificaciones` en ningún momento. Lo que sí llega es la del
episodio de alarma, que es lo que CP-022 exige y por eso el caso pasa. Conviene
decidir en la reunión si la nota de hora tiene que imprimirse también, porque
hoy se puede escribir algo que no sale en ninguna parte salvo en pantalla.

---

## 5. Pruebas de estrés: seis medidas, ninguna aprobada

`backend/scripts/qa-estres.mjs`, registrado como `npm run test:estres`.

```bash
cd backend && npm run start:dev
```

```bash
cd backend; $env:QA_EMAIL="..."; $env:QA_PASSWORD="..."; npm run test:estres -- --minutos=2
```

- Credenciales **solo por entorno**, nunca como argumento: no quedan en el
  historial del terminal ni en el informe.
- Se niega a correr contra algo que no sea localhost sin `--si-no-es-local`:
  son 20 usuarios en paralelo y 10 PDF a la vez.
- Automatiza **PE-03** (serie de 30 días), **PE-04** (10 PDF concurrentes) y
  **PE-05** (20 usuarios / 15 min).
- **PE-07** y **PE-09** piden `--incluir=`: uno paga por llamada al proveedor de
  IA, el otro sube archivos.
- **PE-01, PE-02 y PE-06 quedan manuales a propósito**: escriben lecturas
  reales en la base de quien corra el script.
- **PE-08 tiene script propio**, `npm run test:estres:pe08`
  (`scripts/qa-pe08-corte.ts`). No cabe en `qa-estres.mjs` porque hay que
  **matar** el proceso que importa, y ese script habla por HTTP con el backend
  de quien lo corre: no puede tumbárselo. El suyo levanta su propio proceso
  importador y lo mata con SIGKILL. Crea un programa de usar y tirar y lo borra
  al terminar pase lo que pase; al final audita que no quedó nada y lo dice.
  Deja el resultado en `reportes/pe08-resultado.json`, y
  `npm run test:estres -- --incluir=PE-08` lo pasa a la hoja (se niega si la
  medición tiene más de 24 h).

**Las nueve metas están entre corchetes** (`[< 60 s]`, `[< 5 s API]`,
`[p95 < 3 s]`). Los corchetes significan «propuesto, sin acordar». Mientras
sigan así el script mide pero marca **Informativo**, nunca Aprobado. Acordarlas
con el Product Owner es criterio de entrada del ciclo no funcional.

**Ejecutado por primera vez de punta a punta el 30/09/2026.** Seis escenarios
medidos, **ninguno aprobado**: las metas siguen entre corchetes, así que todos
salen Informativo. **PE-08 salió en rojo el 30/09** —y ese rojo no dependía de
ninguna cifra por acordar, sino de integridad de datos—; se corrigió el mismo
día (DEF-05) y vuelve a pasar.

| Escenario | Medido | Meta propuesta |
|---|---|---|
| PE-03 serie de 30 días | peor 0.05 s, mediana 0.04 s | [< 5 s API] |
| PE-04 10 PDF a la vez | 10/10 correctos, el último a 0.39 s | [0 errores] |
| PE-05 20 usuarios / 2 min | 26 768 peticiones, p95 0.23 s, peor 0.94 s | [p95 < 3 s] |
| PE-07 3 análisis simultáneos | el más lento 0.04 s | [sin timeout] |
| PE-09 archivo fuera de norma | 50 MB → 413; CSV vacío → 400 | [rechazo controlado] |

Contra las metas *propuestas* los cinco pasarían con holgura. Cuatro avisos
antes de presentarlo como bueno:

1. Se midió en un portátil (12 núcleos, 8 GB) contra localhost, con 10
   importaciones en base. No es ambiente de QA ni volumen real.
2. PE-05 corrió **2 minutos, no 15**. Es ensayo, no la medición formal.
3. El PDF de PE-04 salió de 2 páginas: el rango tenía pocas alarmas. Es un
   suelo de coste, no el peor caso.
4. PE-07 no llamó al proveedor: sin `ANTHROPIC_API_KEY` contesta el motor de
   reglas local, así que ese 0.04 s no incluye la latencia de la IA.

### PE-08 · lo que deja una importación cortada (30/09, Fallido → DEF-05)

Se mató el proceso importador con SIGKILL en dos momentos distintos. Para
PostgreSQL eso es lo mismo que un `pm2 stop` o un corte de luz.

- **A media escritura de un archivo: no queda nada.** `guardarArchivo` envuelve
  el archivo entero en una transacción y se deshace sola. Quedaron 0
  importaciones y 0 lecturas. Esta mitad está bien y conviene decirlo.
- **Entre dos archivos del lote: queda la jornada a medias, y nadie avisa.** El
  lote son **cinco transacciones seguidas, no una**. Con el Device Report el
  último, quedaron 4 de 5 archivos: falta un obligatorio y con él **96 de 8 640
  lecturas (1,1 %)** que ningún otro export respalda. Y el checklist de
  cobertura muestra «*Los exports importados cubren todo lo que la plataforma
  sabe leer*».

La causa es estructural, no un olvido: `cobertura()` razona por **aportes**, y
el Device Log y el Device Report aportan lo mismo (`lecturas` y `eventos`), así
que por construcción no puede distinguir «llegaron los dos» de «llegó solo uno».
La validación que sí exige los tres (`faltantesBlackline`) solo corre **al
subir**; después nadie la vuelve a aplicar sobre lo que hay en base.

Era exactamente lo que anticipaba la observación del libro: «una importación a
medias deja una jornada que parece completa y no lo está». Quedó fichado como
**DEF-05** y **corregido el mismo día**: `cobertura()` vuelve a aplicar
`faltantesBlackline` sobre lo guardado y devuelve `jornadasIncompletas`. Al
repetir el corte, el módulo ya señala «QA-PE08-DETECTOR sin device-report» y
PE-08 pasa a Informativo.

Dos avisos sobre la cifra: las 96 lecturas dependen de cuánto se solapen los
tres exports en la fixture —en una jornada real puede ser bastante más— y no se
probó contra el backend real en marcha ni en producción, solo con un proceso
importador propio.

PE-09 se verificó aparte: no dejó ninguna importación en base.

**Dos defectos del propio script**, encontrados al ejecutarlo y ya corregidos
(no son del producto):

- `pedir()` consumía el cuerpo con `arrayBuffer()` y devolvía el mismo
  `Response`; `descubrir()` lo releía con `.json()` y abortaba con "Body has
  already been read". Es la razón de que nunca hubiera pasado del arranque.
- PE-07 mandaba `desde` con `toISOString()` (24 caracteres) y el DTO del
  asistente acota a 19: tres HTTP 400 antes de medir nada.

---

## 6. Qué queda abierto

1. **RQ-29 sin historia.** Dice `Sin HU (mejora de sprint)`. Nació durante la
   ejecución, no del backlog; está en los commits `903fcb5` y `33f3112`.
   No se le inventó número: un HU falso en una matriz de trazabilidad es peor
   que un hueco, porque el hueco se ve.
2. **03_Evidencias sin subcarpeta de sprint.** La guía pide una por sprint o
   versión. Falta saber el número.
3. **CP-047 pendiente por diseño.** Exige la jornada real del 24/08 en la ruta
   autenticada; toda la verificación se hizo con datos sintéticos.
4. **Cuatro defectos sin corregir ni reverificar.** DEF-03 está además
   bloqueado por una decisión de producto, no por falta de tiempo (ver §4).
   DEF-05 ya está corregido; le falta la firma de QA.
5. **El banco de 1 056 gráficos vive solo en un scratchpad**, no en el repo: la
   evidencia de CP-042, CP-043, CP-045 y CP-046 no es reproducible por QA hoy.
6. **Los 6 pendientes ya no se pueden automatizar desde el servicio.** Son
   CP-023, CP-026, CP-027, CP-028 (E2E de pantalla y PDF), CP-033 (de pantalla)
   y CP-047 (exige la jornada real del 24/08). Para cerrarlos hace falta
   navegador o el dato real, no más pruebas de Jest. **CP-027 es el único
   crítico que queda.**
7. **Tres escenarios de estrés siguen siendo manuales por diseño**: PE-01,
   PE-02 y PE-06. Los tres escriben lecturas reales en la base de quien corra
   el script. Y los cinco medidos siguen sin poder aprobarse mientras las metas
   no se acuerden; PE-08 ya se midió y salió en rojo (§5).
8. **El libro fuente `qa/minsur/_trabajo/QA_Casos_de_Prueba_y_RTM.xlsx` va por detrás** (15
   aprobados). El estado real vive en las carpetas `01_`…`05_` y en
   `reportes/..._ejecutado.xlsx`; el script de trazabilidad no toca el fuente
   a propósito, así que la firma de los casos ya aprobados sigue pendiente
   de volcarse al catálogo.

---

## 7. Trampas conocidas

**`npm run test:trazabilidad` revierte cuatro filas de la RTM.** El script deriva
el estado de cada requisito únicamente de la corrida de Jest, y CP-039 a CP-046
se aprobaron con el banco de invariantes, que no pasa por Jest. Para el script
esos casos no existen, así que RQ-12, RQ-23, RQ-24 y RQ-29 vuelven a figurar por
debajo de lo probado. No es un error: el script mide cobertura *automatizada* a
propósito.

Hay que corregirlas **a mano después de cada corrida**, y con los estados que
declaran los propios casos del libro, no en bloque. Al 30/09 quedan así:
RQ-12 **Aprobado** (CP-020 y CP-046 aprobados), RQ-23 **Aprobado** (CP-032 y
CP-045), RQ-24 **Parcial (1/2)** —CP-033 sigue pendiente— y RQ-29
**Parcial (5/6)** —falta CP-047—. Las dos últimas no son Aprobado: darlas por
aprobadas sería el error contrario, y igual de falso.

**Hay que pasarle el libro correcto.** Por defecto lee
`qa/minsur/_trabajo/QA_Casos_de_Prueba_y_RTM.xlsx`, que va por detrás (15 aprobados), y escribe
solo sobre celdas vacías o en «Pendiente»: lanzado así, los casos aprobados a
mano se perderían. Se corre con
`--libro=reportes/QA_Casos_de_Prueba_y_RTM_ejecutado.xlsx`, que es donde vive el
estado real.

**Los estados de la RTM estaban desfasados** hasta el 30/09. RQ-08 y RQ-27
figuraban como Pendiente teniendo sus casos en Fallido, que es esconder un
defecto. Ahora el estado de cada requisito se deriva de sus propios casos.

**El xlsx era uno solo hasta el 30/09.** Las hojas `Casos de Prueba` y `RTM`
convivían en el mismo libro. Se partió en dos porque las carpetas 02 y 05 son
entregables distintos. Cada portada nombra al otro archivo para que separarlos
no rompa la trazabilidad.

**Excel bloquea los archivos abiertos.** Si un `.xlsx` de `backend\qa\minsur\` está abierto,
cualquier script que lo reescriba falla con `EBUSY`. Los `~$archivo.xlsx` son
bloqueos de Excel y no deben subirse a SharePoint.

---

## 8. Convenciones del repo

- Commits en **español**, estilo conventional commit con asunto evocativo.
  Ejemplo: `test(analisis-datos): nueve casos más corren solos, DEF-02 queda
  firmado y la RTM se queda sin huecos`.
- **Sin líneas `Co-Authored-By`.**
- Windows, archivos en **CRLF**. `python` no está instalado; los arreglos de
  Excel se hacen con Node + ExcelJS.
- El pre-commit (`lint-staged`) puede arrastrar al commit cambios sin stagear.

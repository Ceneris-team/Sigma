# SS-57 · HT-33 · Motor de cálculos declarativos

## Comportamiento

Los agentes publican sus fórmulas como JSON dentro de su definición versionada.
El backend las evalúa antes de guardar las fichas de dosimetría, sonometría,
vibración, sílice, partículas y gases. Las fórmulas disponibles se encuentran en
`src/modules/agentes/calculos/catalogo-1.0.0.json`.

Cada resultado calculado guarda:

- Identificador y versión semántica de la fórmula.
- Huella SHA-256 de la definición completa, con serialización estable.
- Valor, unidad, entradas numéricas utilizadas y huellas de las dependencias.
- Identificador de la versión del agente de la ficha.

Los resultados están en `fichas_monitoreo.datos_agente.calculosVersionados`.
Los datos de prefill existentes los devuelven dentro de `datosAgente`. Al exportar
por los endpoints que usan `VersionAgenteExportService`, la evidencia acompaña a
la definición adjunta al PDF y a la hoja de definición oculta del Excel.

No se sustituyen mediciones del instrumento por valores calculados de otra
magnitud: el TWA de ruido calculado se almacena separado del TWA importado.
En la plantilla de vibración sí se recalculan los ejes AEQ por k y se actualizan
las celdas de `datosAgente.aeq8`, que son las que usa la cadena oficial.

## Fórmulas y unidades

| Resultado | Expresión | Entradas y restricciones |
| --- | --- | --- |
| NRR corregido para ponderación A | NRR − 7 | Orejeras y tapones por separado; solo con `ponderacion = A`. No se suma la protección de dos EPP. |
| Dosis de ruido (%) | 100 × (t / 8) × 2^((L − Lc) / q) | t en horas, L y Lc en dB(A), q positivo en dB. Lc y q son explícitos. |
| TWA de ruido (dB(A)) | Lc + (q / log10(2)) × log10(D / 100) | D es dosis porcentual positiva. Con Lc=90 y q=5 reproduce el coeficiente OSHA 16,61 con mayor precisión. |
| A(8), mano-brazo | √(ax² + ay² + az²) × √(t / 8) | Aceleraciones ponderadas por frecuencia en m/s²; t en horas. |
| A(8), cuerpo completo | max(1,4 ax; 1,4 ay; az) × √(t / 8) | Aceleraciones ponderadas por frecuencia en m/s²; t en horas. |
| AEQ por eje del formato actual | redondear(AEQ × k, 5) | Conserva la operación de `vibracion-pdf-extraccion.service.ts`. **No es el A(8) normalizado por duración.** |
| Caudal promedio | (flujo pre + flujo post) / 2 | L/min. |
| Volumen en litros | caudal promedio × tiempo | Tiempo en minutos. |
| Volumen en m³ | volumen en litros / 1000 | Conserva la cadena del esquema de polvo 1.0.0. |
| TWA de gases por jornada | dosis / (max(minutos / 60; 8) × 3600) | Dosis integrada en concentración·segundo. Conserva `twaDia` y la política HT-87; no usa la conversión logarítmica del ruido. |

Las fórmulas de gases están disponibles para agentes y verificadas contra el
cálculo vigente; esta tarea no cambia las consultas SQL del módulo Análisis de
gases ni su política de reparto. No se deduce el nivel criterio de un LMP, ni la
duración de exposición de una jornada contractual. Estas son magnitudes distintas.

Fuentes técnicas verificadas:

- NRR: https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.95AppB
- Dosis y TWA de ruido: https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.95AppA
- Mano-brazo: https://www.hse.gov.uk/pubns/priced/l140.pdf
- Cuerpo completo: https://www.hse.gov.uk/pubns/priced/l141.pdf
- AEQ, caudales y reparto de gases: código y contrato anteriores del repositorio.

Estas referencias documentan operaciones; no asignan una norma nueva a todos los
clientes. QA/PO debe validar la aplicación de la definición de cada agente.

## Gramática y seguridad

Una expresión admite únicamente un número finito, `{ "campo": "clave" }`, o un
objeto `{ "operacion": "division", "entradas": [...] }`. No admite cadenas de
código, llamadas, acceso a propiedades ni referencias remotas. No utiliza `eval`,
`Function`, VM, shell o importaciones dinámicas para ejecutar fórmulas.

Operaciones: suma, resta, producto, división, promedio, potencia, raíz, logaritmo
decimal, mínimo, máximo y redondeo. Cada operación tiene una aridad fija o acotada.
Se validan todos los nodos antes de evaluar; se limita a 100 fórmulas, 100 entradas
por operación, 500 nodos por fórmula y 24 niveles. Las dependencias deben estar
declaradas y ordenadas; se rechazan ciclos, claves reservadas, accesores y
propiedades ajenas al contrato.

Cada variable declara unidad y límites opcionales. Los números deben ser finitos.
La división por cero, los dominios inválidos de raíz/logaritmo, el desbordamiento
y los valores fuera del dominio se rechazan con un mensaje y HTTP 400 antes del
INSERT/UPDATE de la ficha.

Si faltan entradas, no se inventa un cero: se registra el destino pendiente y las
claves faltantes. Los derivados enviados por el navegador se eliminan y vuelven
a calcularse. Se mantiene el guardado de borradores incompletos.

## Adaptación a las fichas actuales

`calculos-ficha.util.ts` mantiene un mapeo explícito:

- `lpAeqT` → nivel equivalente.
- Duración numérica en `tiempoExposicion`, `periodoEvaluacion`, `tiempoExpDiaria`
  o `tiempoUsoDia` → horas de exposición. No convierte etiquetas libres como
  «Tiempo completo» ni asume que equivalgan a ocho horas.
- `aeq.ejeX/Y/Z` y `coeficienteFrecuencia.ejeX/Y/Z` → ejes y factores;
  acepta también `coeficienteFrecuencia.serie1` de las fichas anteriores.
- `flujoPre/flujoPost.f1/f2/f3` → promedio de las lecturas, con tres decimales,
  como el formulario actual. No confía en el promedio calculado por el cliente.
- `tiempoMuestreo` → minutos de muestreo.

Los registros tabulares de vibración sin duración/ejes explícitos no se colapsan
en una sola medición. Quedan pendientes las fórmulas que no tienen entradas;
los datos capturados continúan conservados. El catálogo no cambia formularios
ni añade una pantalla para editar expresiones.

## Publicación e históricos

Aplicar `0150_ss57_motor_calculos.sql` mediante `npm run db:migrate` en el ambiente
elegido. Está incluida en la cadena y en la preparación del PostgreSQL de CI.
No requiere instalar dependencias nuevas.

La migración publica una nueva versión de los agentes de código compatibles.
No modifica las filas de versiones publicadas ni los snapshots de fichas
anteriores. No asigna automáticamente estas fórmulas a formularios personalizados
del editor, cuyos campos pueden ser distintos.

Para editar una ficha, el cálculo toma exclusivamente su `agente_definicion`.
Para crearla, utiliza la definición vigente y envía su `agente_version_id` al
INSERT. El trigger de HU-26 comprueba de nuevo esa versión: si se publicó otra
entre ambas operaciones, rechaza la escritura. Reintentar tras recargar.

Para modificar una fórmula publicada, añadir una nueva revisión y una migración
de publicación; no editar `catalogo-1.0.0.json` ni reescribir las definiciones
históricas. La prueba de paridad entre JSON y SQL evita desplegar catálogos distintos.

## Verificación reproducible

Desde `backend`:

```powershell
npm.cmd run test:ht33
npm.cmd run typecheck
npm.cmd run build
npm.cmd run db:verificar-migraciones
```

`test:ht33` genera `reportes/ht33-jest.json`. Para ejecutar también PostgreSQL en
local, apuntar `HT33_TEST_DATABASE_URL` a **una base de pruebas dedicada** antes
del comando. La suite crea un esquema aleatorio y elimina solamente ese esquema
al terminar. No usar una base de producción para probar.

```powershell
$env:HT33_TEST_DATABASE_URL = 'postgresql://<usuario>:<clave>@localhost:<puerto>/<base_pruebas>'
npm.cmd run test:ht33
```

En GitHub Actions, la suite usa el PostgreSQL efímero de `ci.yml`. Sin una base
explícita en local, solo se omiten las seis pruebas SQL; las unitarias continúan.

Evidencia local y guía de retest: `backend/qa/sigma/03_Evidencias/SS-57_HT-33/`.
El cierre del DoD requiere además enlazar el PR, al menos una revisión aprobada,
la ejecución de CI del SHA entregado y la aprobación de QA/PO. La evidencia local
no sustituye esos controles ni acredita un despliegue.

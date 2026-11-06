# HT-91 · Jornada por día en rangos largos

## Regla de separación — SIG-763

La jornada corresponde al **día calendario del reloj del detector**, decisión confirmada para esta implementación. Se agrupa por equipo, gas y fecha local de las lecturas. No se convierten las fechas a la zona horaria del navegador y no se infieren turnos a partir de pausas.

La duración de cada jornada va de su primera a su última lectura. La cobertura medida conserva el cálculo de intervalos válidos: un hueco no se rellena como exposición medida. Dos bloques del mismo día pertenecen a la misma jornada; un bloque que cruza medianoche pertenece a dos días. No se extrapola la última lectura hasta medianoche ni se agrega exposición entre días. Un día sin lecturas no produce un TWA.

## Cálculo y respuesta — SIG-764

`serie()` devuelve `jornadas`, en orden de fecha, con horario, duración, cobertura, divisor TWA, TWA, límite base, factor Brief & Scala, límite ajustado y calidad de cada día.

Se mantienen las reglas de cálculo existentes: la dosis diaria se reparte sobre la duración de ese día con un mínimo de 8 h; el factor es 1 hasta 8 h y `(8/h) × ((24−h)/16)` después, conservando el piso existente de 0,1. La duración no se topa en 16 h ni se obtiene sumando días. No se modifica el estándar configurado.

Ejemplo con lecturas regulares de 4 ppm y un límite base de 10 ppm:

| Día | Jornada medida | Reparto TWA | TWA | Factor | Límite ajustado |
| --- | --- | --- | --- | --- | --- |
| 1 | 8 h | 8 h | 4 ppm | 1 | 10 ppm |
| 2 | 12 h | 12 h | 4 ppm | 0,5 | 5 ppm |
| 3 | 10 h | 10 h | 4 ppm | 0,7 | 7 ppm |

La curva acumulada reinicia cada día y utiliza su divisor diario. El muestreo para gráficos conserva extremos y puntos de inicio y cierre de cada día, además de cruces con su propio límite ajustado.

Para compatibilidad, `exposicion.twa` sigue siendo un escalar: corresponde al día disponible con mayor proporción de su límite ajustado; sin límite, al mayor TWA. `jornadaMin`, `jornadaHoras`, `factorJornada` y el límite escalar corresponden a esa misma referencia. Si ningún día tiene TWA disponible, se conserva como referencia el día con mayor cobertura.

La calidad de HU-14 se evalúa por día. Una jornada insuficiente aparece con motivo y sin TWA; no impide calcular otra jornada completa. Los gases de evaluación instantánea conservan ese tratamiento.

## Presentación — SIG-765

En rangos con varias jornadas, la pantalla muestra una tabla con todos los TWA diarios, duración, cobertura, ajuste y calidad. El indicador superior identifica la jornada de referencia.

El gráfico permite seleccionar el día calendario y utiliza únicamente sus datos, curva y límite ajustado. Los límites explícitos del export del detector conservan su tratamiento existente. El asistente recibe los resultados diarios y sus motivos de calidad para no interpretar la duración total del rango como una jornada.

## Comprobaciones — SIG-766

`exposicion-jornadas.spec.ts` comprueba tres días, independencia entre consulta individual y conjunta, coincidencia de curva y resumen, jornada de 20 h, cruce de medianoche, pausas dentro del día, datos insuficientes y gases instantáneos.

`qa-cp-jornada.spec.ts` ejecuta `serie()` con lecturas sembradas en transacciones reversibles: verifica los tres TWA, selección de referencia con su límite diario y convivencia de un día insuficiente con otro completo.

La regresión de 9 suites pasó con **263 pruebas**. Se ejecutó contra PostgreSQL local usando un esquema temporal aislado, eliminado al terminar. También pasaron la compilación del backend, la comprobación de tipos del frontend y ESLint sobre sus archivos modificados.

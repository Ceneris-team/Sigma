# HU-14 · Cobertura y cadencia insuficientes

## Criterios implementados (SIG-767)

| Criterio | Regla |
| --- | --- |
| Intervalo mínimo para indicadores de exposición | 60 minutos medidos por defecto. También debe haber transcurrido ese intervalo. Configurable mediante `GAS_INTERVALO_INDICADOR_MIN`. |
| Cadencia aceptable | Como máximo una lectura cada 5 minutos por defecto. Configurable mediante `GAS_CADENCIA_MAX_MIN`. Un intervalo de 10 minutos requiere advertencia y confirmación. |
| STEL confiable | Al menos 10 minutos medidos de la ventana móvil de 15 minutos y cadencia adecuada. |
| TWA confiable | Al menos 360 minutos medidos del día seleccionado y cadencia adecuada. |
| Tiempo sin lectura | No se extrapola como tiempo medido. La duración atribuida a una lectura se limita a 5 minutos y la última lectura no agrega tiempo posterior. |

Los valores de 60 y 5 minutos son los valores predeterminados de esta implementación, configurables por entorno; no se presentan como nuevos límites normativos. Los mínimos de 10 minutos y 6 horas proceden de la HU.

La malla gráfica de 5 minutos se conserva. La cadencia detectada se obtiene de las fechas reales, por equipo, gas y día, eliminando instantes repetidos y excluyendo pruebas. Se usa la mediana de intervalos de al menos un minuto cuando existen, para que las ráfagas de segundos durante una alarma no oculten una cadencia habitual lenta. Si solo existen intervalos de segundos, se usa su mediana. No se cuenta el silencio entre dos días como cadencia de una jornada.

## Detección e importación (SIG-768)

- La importación normal solicita primero una previsualización al endpoint existente `POST /analisis-datos/importar-lote`, con `previsualizar=true`. Se parsean los archivos sin persistirlos y se devuelve la revisión de cadencia.
- En Blackline se revisa la cadencia del export principal de lecturas, STEL (`tipo: largo`); Device Log y Device Report son complementarios y pueden ser irregulares por diseño. En Crowcon se revisa el CSV.
- Si hay cadencia insuficiente, la pantalla ofrece **Cancelar** o **Importar de todos modos**. La segunda opción envía `confirmarCadencia=true` con el mismo lote.
- El backend también exige confirmación: intentar guardar un archivo o lote con cadencia insuficiente sin esa opción responde 409 y `CADENCIA_REQUIERE_CONFIRMACION`, antes de escribir.
- La previsualización y la confirmación conservan la exigencia de los exports obligatorios por equipo. No habilitan importar un juego incompleto de Blackline.
- La serie devuelve `calidad`, y cada registro diario devuelve `calidadPorGas`. En ambos casos se incluyen tiempo medido, periodo, cadencia detectada, umbrales y motivos.

## Advertencias e indicadores (SIG-769)

Con tiempo insuficiente, el backend devuelve STEL y TWA como `null` y sus curvas de exposición vacías. La pantalla muestra el motivo y el mínimo requerido. Las lecturas, extremos instantáneos y alarmas observadas se conservan: la falta de cobertura no borra lo que el detector registró.

Cuando hay tiempo suficiente para mostrar indicadores, pero no se cumplen los mínimos de confiabilidad o la cadencia, los valores llevan la etiqueta **No confiable** y su explicación. Confirmar la importación no elimina esas advertencias. El registro de la jornada muestra los motivos del gas seleccionado.

El asistente de HU-20 recibe la calidad de la serie y comunica la insuficiencia sin presentar el periodo como un resultado normal ni solicitar una interpretación externa cuando faltan los mínimos para los indicadores.

## Verificación (SIG-770)

- `calidad-medicion.spec.ts`: valores predeterminados y configurables, fronteras de cobertura, cadencia lenta, duplicados, días separados, ráfagas, revisión sin escritura, confirmación y rechazo de juegos incompletos. Incluye cálculos SQL reales con lecturas sintéticas.
- `qa-cp-jornada.spec.ts`: respuesta real de la serie y del registro de jornada, ocultación de indicadores/curvas y confiabilidad con cadencia lenta.
- Regresión de parsers, importaciones, jornadas y asistente: `analisis-datos.parser.spec.ts`, `qa-cp-importacion.spec.ts`, `qa-cp-ia.spec.ts`, `qa-cp-ejecucion.spec.ts` y `analisis-datos-comunicacion.spec.ts`.

Las pruebas amplias de importación y jornada necesitan las tablas de gases de las migraciones 0074–0086. Se verificaron en un esquema temporal aislado, con transacciones que revierten los datos y eliminación del esquema al terminar. No se aplicaron esas migraciones sobre las tablas de negocio locales.

Resultado del 23/10/2026: **253 pruebas aprobadas en 8 suites**, sin omisiones. Build del backend, TypeScript del frontend y ESLint de los archivos de interfaz modificados correctos. La regresión incluye `qa-cp-exposicion.spec.ts` para conservar los cálculos de STEL/TWA.

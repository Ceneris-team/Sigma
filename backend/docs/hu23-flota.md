# HU-23 · Vista de flota por excepciones

La vista está en `/espacios/:codigo/analisis-datos/flota`, accesible desde
«Vista de flota» en Análisis de datos. El acceso usa los mismos controles de
sesión, módulo y permisos que las series de gases.

## Alcance y reglas

- Una fila por detector con lecturas válidas en el periodo inclusivo seleccionado. HU-22 incluye también las excepciones de calibración sin lecturas.
  Las lecturas de pruebas de gas no cuentan. Se admiten hasta 31 días por consulta.
- Alarmas: episodios calculados por la consulta existente de series, jornadas y
  reportes, con los mismos límites del programa. Los episodios que atraviesan
  el borde del periodo se recortan al calcular el tiempo.
- Horas fuera de límite: duración de la unión de los episodios del detector.
  Varios gases o niveles simultáneos no multiplican el tiempo. Una alarma sin
  duración medible cuenta como alarma y no inventa tiempo de exposición.
- Jornadas sin registrar: días con mediciones válidas que no tienen fila en
  `gas_registro_seguridad`. Varios gases del mismo día cuentan una sola jornada.
  No se presume actividad en días sin mediciones.
- Calibración: se consulta primero el catálogo de detectores y luego el
  inventario del mismo programa. En ambos se compara la serie sin distinguir
  mayúsculas ni espacios al inicio o al final. Si coinciden varias filas del
  inventario, se elige una sola: primero la serie exacta y luego por serie e ID
  en orden ascendente.
- Con fecha de próxima calibración, el estado se calcula al último día del
  rango. Es «Vencida» si la fecha es anterior a ese día, «Por vencer» si cae
  entre ese día y los 30 días siguientes, inclusive, y «Vigente» si es posterior.
  Si la fila del inventario no tiene fecha, se conserva su estado guardado.
  Si no hay coincidencia o el catálogo tiene una fila sin fecha, se muestra
  «Sin certificado».
- Se consideran excepciones: alarmas, tiempo fuera de límite, jornadas sin
  registro de seguridad, calibración vencida y falta de certificado.
  «Por vencer» por sí solo no activa el filtro.

Estas condiciones fueron confirmadas para esta historia. La pantalla muestra los
motivos de cada fila y permite desactivar «Solo excepciones» para revisar todos
los detectores del periodo. No representa detectores sin mediciones en el rango.

## API

`GET /monitoreo/analisis-datos/flota?desde=2026-10-01&hasta=2026-10-03&soloExcepciones=true`

La respuesta contiene `totalEquipos`, `equiposConExcepciones` y `equipos`, además
del rango. Cada detector incluye sus gases, el gas con más alarmas para abrir la
serie, los indicadores y los motivos. Se ejecuta una consulta agregada para toda
la flota y se envían únicamente los resúmenes. Los contadores globales se
conservan al filtrar.

Al abrir una fila se conservan el espacio, el detector, el gas y los dos días
completos del rango en la URL de la serie.

## Comprobación

Desde `backend`:

```powershell
npm test -- --runInBand 'flota|qa-ht03' --reporters=default --forceExit
```

Las pruebas de flota usan PostgreSQL en un esquema temporal que eliminan al
terminar. Incluyen flotas sin excepciones, varias condiciones simultáneas,
aislamiento por programa, pruebas de gas, bordes de fechas y 160 detectores con
144 lecturas cada uno. Sin `DATABASE_URL`, las pruebas de base quedan omitidas.

Verificación manual: seleccionar el periodo, alternar el filtro, comprobar los
motivos y abrir un detector para revisar los filtros de la serie.

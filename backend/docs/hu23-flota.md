# HU-23 · Vista de flota por excepciones

La vista está en `/espacios/:codigo/analisis-datos/flota`, accesible desde
«Vista de flota» en Análisis de datos. El acceso usa los mismos controles de
sesión, módulo y permisos que las series de gases.

## Alcance y reglas

- Una fila por detector con lecturas válidas en el periodo inclusivo seleccionado.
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
- Calibración: el detector se vincula por número de serie al inventario del mismo
  programa. Una fecha de próxima calibración anterior al último día seleccionado
  se muestra vencida; en los demás casos se conserva el estado del inventario.
  Sin coincidencia en el inventario se muestra «Sin certificado».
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

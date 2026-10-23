# HU-20 · Recomendación de comunicación

## Datos utilizados (SIG-779)

La consulta se limita al programa activo, equipo, gas y rango seleccionados. El servicio combina la serie calculada con los registros de seguridad de sus jornadas:

- Límites configurados, horas fuera de límite, pico, mínimo, TWA y STEL cuando corresponden al gas.
- Jornada calculada por el detector, horas de reparto y factor ya aplicado al límite TWA. No se presupone una jornada de ocho horas ni se recalcula el límite en el asistente.
- Número de lecturas, cobertura, huecos, lecturas negativas y justificaciones.
- Episodios reales de alarma del gas. Blackline incluye `High threshold detected`, `Low threshold detected` y `Peak reading`; los picos próximos del mismo episodio no se suman como alarmas independientes. Las pruebas se cuentan aparte y los eventos de fin no crean otro episodio.
- Destinatarios y horas de comunicación registrados. Si no hay destinatario, se indica expresamente; no se inventan nombres ni cargos.

Los nombres conocidos se sustituyen por seudónimos antes de enviar información al proveedor. Monitoristas y acompañantes no se envían. La respuesta se presenta con los nombres restaurados dentro del programa autorizado.

## Reglas de comunicación (SIG-780)

Estas son las reglas de priorización implementadas por el sistema. No sustituyen la decisión del responsable del área ni establecen medidas de control.

| Situación | Resultado y comunicación |
| --- | --- |
| Alarma real del detector o alarma alta en la jornada | Riesgo al menos alto. Comunicar el evento con su hora y valor al revisarlo; registrar destinatario y hora del aviso, aunque el promedio horario no exceda el límite. |
| TWA alcanza el límite, racha de tres horas fuera de límite o al menos 25 % de horas excedidas | Riesgo crítico. Comunicar el resultado antes del siguiente turno, con sus cifras y cobertura. |
| STEL alcanza el límite o hay horas fuera de límite | Riesgo al menos alto. Comunicar el resultado y los cruces registrados. |
| Sin lecturas o sin límites instantáneos ni evidencia de exposición excedida | Resultado orientativo, al menos moderado. Comunicar la información insuficiente antes de emitir conclusiones; no afirmar que el periodo fue seguro. |
| Cobertura menor al 50 %, lecturas negativas o TWA desde el 50 % del límite | Riesgo al menos moderado. Incluir las limitaciones del dato y, cuando corresponda, la deriva de cero del sensor. |
| Datos disponibles sin señales anteriores | Riesgo bajo. Informar el resultado en el reporte del periodo. |

Las condiciones de mayor riesgo prevalecen. Los detalles también señalan comunicaciones tardías, destinatarios ausentes y alarmas sin justificación. La IA puede elevar el riesgo calculado, pero no reducirlo. El conteo de alarmas en los hallazgos procede del código, incluso si el proveedor lo omite.

La salida contiene nivel de riesgo, resumen, hallazgos, recomendaciones con prioridad y sustento, y decisión sugerida. Ventilación, respiradores, EPP y otras medidas operativas quedan fuera del alcance; una respuesta que las proponga se descarta y se usa el motor local.

## Pantalla y caché (SIG-781)

- **Analizar con IA** solicita el análisis. Sin proveedor, ante un error o respuesta inválida, se muestran reglas locales y un aviso. Una serie sin lecturas se resuelve localmente sin enviar una solicitud al proveedor.
- Se guardan tanto los análisis de IA como los de reglas en `gas_analisis_ia`. La clave incluye programa, equipo, gas y rango; la huella incluye los hechos y la versión de reglas.
- Al abrir la serie se consulta únicamente la caché (`soloCache: true` en el endpoint existente). Si no hay un análisis vigente, se devuelve `null`, sin generar ni pagar una llamada nueva.
- Los mismos hechos conservan el análisis aunque cambie el proveedor. **Volver a analizar** ignora la caché. Cambiar los hechos también la invalida.
- Se muestran el motor utilizado, el indicador de resultado guardado y su fecha. Cambiar de serie remonta el asistente para no mezclar respuestas pendientes de otra selección.
- Un fallo de almacenamiento no impide entregar la recomendación, pero no permite garantizar su reutilización; queda registrado en el backend.

## Verificación (SIG-782)

`backend/src/modules/monitoreo/analisis-datos-comunicacion.spec.ts` cubre resultados normales, alarmas Blackline, información insuficiente, exposición, jornada de 12 h, respaldo local, respuestas inválidas, alcance de comunicación, caché, refresco y aislamiento entre programas.

Regresión relacionada: `qa-cp-ia.spec.ts` y `qa-cp-ejecucion.spec.ts`. Las pruebas de proveedores emplean respuestas simuladas: no consumen cuotas ni envían información a servicios externos.

Verificación del 23/10/2026: 112 pruebas aprobadas, build del backend correcto y comprobaciones de TypeScript y ESLint del frontend correctas. La persistencia se comprobó contra una tabla temporal de PostgreSQL local, incluyendo actualización de caché e aislamiento por programa. Esos dos casos solo se ejecutan cuando `DATABASE_URL` apunta a localhost; no escriben en las tablas de negocio. Se corrigió además una llamada a `toFixed` sin validar el tipo de la etiqueta en el gráfico de sonometría, que impedía comprobar los tipos del frontend.

Comando desde `backend`:

```powershell
npm test -- --runInBand --testPathPatterns='(analisis-datos-comunicacion|qa-cp-ia|qa-cp-ejecucion).spec.ts' --reporters=default
```

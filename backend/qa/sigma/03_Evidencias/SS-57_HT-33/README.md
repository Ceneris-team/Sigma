# SS-57 · HT-33 · Evidencia de desarrollo y retest

Estado: implementación local; pendiente revisión del PR, CI remoto y validación QA.

## Matriz de aceptación

| Criterio / tarea | Evidencia verificable |
| --- | --- |
| CA-01 / SS-167 | Catálogo JSON versionado con NRR, dosis, TWA, A(8), AEQ por eje, caudal y volumen; paridad con el catálogo publicado por la migración 0150. |
| CA-02 / T02 | Gramática cerrada sin ejecución de texto; pruebas de operaciones arbitrarias, contaminación de prototipos, getters, ciclos, límites de complejidad y dominios matemáticos. |
| CA-03 / SS-169 | Cada resultado conserva versión, SHA-256, entradas, unidad, dependencias y versión del agente. Pruebas PostgreSQL de persistencia, históricos y carrera de publicación. |
| CA-04 / SS-170 | Pruebas numéricas contra las ecuaciones actuales de AEQ, caudales y TWA de gases; casos de referencia independientes para NRR, dosis y A(8). Regresión del motor HT-42. |

## Evidencia local

Ver `HT33_resultados_locales.json` para los resultados ejecutados. No contiene
datos operativos ni credenciales. Se usaron datos sintéticos y un PostgreSQL 18
temporal independiente de la base de SIGMA. La prueba de carrera valida el rechazo
del INSERT; no se fuerza la aceptación de una definición obsoleta.

No se adjuntan capturas fabricadas ni se afirma que las pruebas locales sean un
run de GitHub Actions. El pipeline existente descubre las nuevas suites `.spec.ts`
y conserva su resumen como artefacto de backend del PR.

## Retest sugerido

1. Aplicar la migración 0150 en un entorno de pruebas y abrir un agente compatible
   en su historial: debe tener una nueva versión con `definicion.calculos`.
2. Crear una ficha de vibración con AEQ 0,2368 / 0,1757 / 0,3778 y factores
   1,4 / 1,4 / 1. Guardar y comprobar AEQ por k = 0,33152 / 0,24598 / 0,3778.
   Los tres valores deben aparecer en `datosAgente.aeq8` y en la cadena exportada.
3. Verificar que `calculosVersionados.resultados` incluye `formulaVersion`,
   `formulaHash`, `entradas`, `valor`, `unidad` y el identificador del agente.
4. En una ficha con entradas numéricas explícitas, verificar mano-brazo con
   ax=3, ay=4, az=0 y t=8 h: A(8)=5 m/s²; con t=2 h: A(8)=2,5 m/s².
   No confundirlo con los ejes AEQ por k del paso 2.
5. Ruido con L=90 dB(A), Lc=90, q=5 y t=8 h: dosis calculada=100 %.
   Con dosis=100 %, Lc=90 y q=5: TWA calculado=90 dB(A). El resultado no
   reemplaza una lectura importada de otro indicador.
6. Dejar entradas incompletas: se guarda el borrador, no aparecen derivados
   antiguos y `pendientes` enumera qué datos faltan.
7. Enviar una división por cero o una fórmula arbitraria desde una prueba del
   motor: se rechaza, no se ejecuta código. Las fórmulas del cliente no pueden
   reemplazar la definición publicada de la ficha.
8. Editar una ficha anterior a la migración: conserva su snapshot sin atribuirle
   fórmulas nuevas. En otra definición, probar que una ficha ya creada sigue
   usando su versión y que otro espacio no puede consultarla ni recalcularla.
9. Exportar PDF/Excel: revisar la definición adjunta/hoja oculta, incluida la
   trazabilidad de resultados cuando existe.

## Para completar el DoD en Jira

- PR hacia `develop`: pendiente de crear/enlazar por el equipo.
- Revisión aprobada: pendiente.
- SHA entregado y enlace al run CI de ese SHA: pendientes.
- Aprobación QA/PO de la matriz: pendiente.

Comentario sugerido:

> Se implementó HT-33 con fórmulas declarativas versionadas, evaluación segura
> sin eval y trazabilidad por resultado. Se agregó la migración 0150 sin alterar
> fichas históricas, integración en el guardado y evidencia en las exportaciones.
> Se adjuntan la matriz y resultados locales con datos sintéticos. Solicito
> retest de los cuatro criterios; falta enlazar el PR revisado y su CI antes de
> cerrar la tarea.

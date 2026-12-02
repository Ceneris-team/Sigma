# HU-15 — cobertura y cadencia insuficiente

Entrega de desarrollo: 01/12/2026, develop local. Aprobación de QA pendiente.

## Criterios definidos

Son reglas operativas de calidad del módulo, no límites normativos de gases.
La implementación central es `src/modules/analisis-gases/calidad-medicion.ts`.

| Comprobación | Regla y comportamiento |
|---|---|
| Disponibilidad mínima | Periodo y cobertura medida deben alcanzar `GAS_INTERVALO_INDICADOR_MIN`, 60 min por defecto. Menos de 60 no habilita indicadores; exactamente 60 sí. El aviso dice cuántos minutos se midieron, el periodo y el mínimo requerido. |
| Cobertura relativa | Si se supera el mínimo absoluto pero se midió menos del 50 % del periodo, se añade un motivo de cobertura insuficiente con minutos medidos/total. Exactamente 50 % no dispara este aviso. Reutiliza el criterio ya presente en el panel; no sustituye el cálculo de dosis ni las reglas de confiabilidad STEL/TWA. |
| Cadencia | Mediana de intervalos válidos entre lecturas de cada día. Las ráfagas de segundos no ocultan la cadencia habitual de minutos. Máximo `GAS_CADENCIA_MAX_MIN`, 5 min por defecto. Exactamente 5 cumple; más de 5 advierte y explica la separación observada y el máximo configurado. |
| Cadencia desconocida o inválida | Null, cero, negativos y valores no finitos no son adecuados; se muestra que no hay datos suficientes para determinarla. |
| STEL | Conserva el mínimo de 10 min medidos dentro de su ventana de 15 min y la validación de cadencia. |
| TWA | Conserva el mínimo de 360 min medidos y la validación de cadencia para considerarlo confiable. La disponibilidad mínima no equivale a confiabilidad de jornada. |

Las variables de política aceptan números mayores que cero y hasta 1440;
valores inválidos vuelven a sus valores por defecto. No hace falta migración.

## Detección sobre registros y presentación

El servicio de exposición ordena las marcas de tiempo y separa las jornadas.
Cada lectura cubre hasta la siguiente, con tope de cinco minutos; no se agregan
minutos después de la última ni a través de un cambio de día. Los cortes no se
rellenan como tiempo medido. La misma evaluación de calidad se utiliza en los
registros de Jornadas (`calidadPorGas`) y en las series del panel.

La nueva advertencia de cobertura relativa queda en `calidad.motivos`, por lo
que llega a los avisos agrupados del panel y a los motivos del gas seleccionado
en cada jornada, incluidos los usuarios de consulta. No se otorga permiso de
configuración al monitorista. Los avisos de importación por cadencia lenta y su
confirmación explícita se conservan.

No se afirma que un resultado sin avisos pruebe ausencia de riesgo. Tampoco se
ocultan las lecturas ni se modifican sus valores por emitir una advertencia.

## Evidencia de desarrollo

- Typecheck backend: aprobado.
- ESLint de los dos archivos backend modificados/nuevos: aprobado.
- Tres suites: `analisis-datos-calidad-jornada.spec.ts`, `calidad-medicion.spec.ts`
  y `analisis-datos-comunicacion.spec.ts`: **58 aprobadas, 6 omitidas** por falta
  de conexión SQL. Las omitidas no se cuentan como aprobadas.
- Comprobación adicional con SQL real `cteIntervalos`/`sqlExposicion` en
  PostgreSQL 18 temporal single-user: cuatro escenarios aprobados. Completo:
  360 min cubiertos/cadencia 5; incompleto: 55 min; corte en periodo de 120 min:
  cobertura menor de 60; cadencia de 10 min: detectada y cobertura 60 de 120.
  No se conectó a datos de negocio ni se certificó el despliegue o RLS.
- Las pruebas nuevas también cubren dos jornadas consecutivas con distinta
  calidad, el límite exacto de cobertura relativa, valores inválidos de cadencia
  y una cobertura baja aunque alcance el mínimo absoluto.

Comando reproducible desde backend, con DATABASE_URL de la base de pruebas:

```powershell
npx.cmd jest --runInBand --runTestsByPath src/modules/analisis-gases/analisis-datos-calidad-jornada.spec.ts src/modules/analisis-gases/calidad-medicion.spec.ts src/modules/analisis-gases/analisis-datos-comunicacion.spec.ts
```

## Qué queda para QA

Publicar por PR, revisar CI y desplegar los cambios. En su entorno, QA debe
comprobar datos completos, registros cortos, cortes prolongados y cadencia lenta;
verificar el motivo y sus cantidades en Panel y Jornadas con rol monitorista;
repetir al cambiar gas, fecha y espacio para comprobar el contexto. Con varios
avisos, desplegar las observaciones para comprobar que todos son consultables.

No se ejecutó navegador ni se modificó el veredicto de QA. La aceptación del PO,
la revisión del PR y CI en verde requieren sus evidencias reales.

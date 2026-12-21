# SS-25 / HU-25 · Evidencia de desarrollo

Fecha: 11 de diciembre de 2026. Rama: `feat/ss-25-importar-hanwei`.
Alcance: cambios y verificaciones locales; no es un acta de aprobación de QA,
un resultado de GitHub Actions ni una carga en producción.

## Archivo real

Se ejecutó el parser real sobre `DATOS_HANWEI.xls` completo. El archivo fuente y
su contenido no se modificaron. El informe sanitizado con SHA-256 y conciliación
está en [ss25-hanwei-muestra.json](ss25-hanwei-muestra.json).

| Comprobación | Resultado observado |
| --- | --- |
| Hoja y filas de origen | Sheet1, 60 240 filas de datos |
| Lecturas válidas | 50 198 |
| Filas sin gas configurado | 10 040; apartadas con motivo |
| Filas con Alarm OL y Value 0 | 2; apartadas de las concentraciones utilizables |
| Conciliación | 60 240 = 50 198 + 10 040 + 2 |
| Identificadores de lectura distintos | 50 195 antes de identificar el detector; tres repeticiones en origen |
| Detector | Serie coma descartada como identidad; requiere selección explícita |
| Operator | Controles no usados como nombre; valor fuente preservado en el original |
| Gases | NO2, NO, LEL, SO2, CO |
| Fechas | Hora local preservada; la fuente contiene fechas hasta 10/07/2027, pendientes de revisar con el responsable del detector |

## Comprobaciones ejecutadas

| Validación | Resultado |
| --- | --- |
| Backend: 10 suites relacionadas de parser, importación, identificación y regresión | 166 aprobadas, 0 fallidas; 12 snapshots aprobados |
| Backend: repetición final de las dos suites específicas Hanwei | 42 aprobadas, 0 fallidas |
| Frontend: suite completa `node --test` | 122 aprobadas, 0 fallidas; incluye las tres nuevas Hanwei |
| Backend: `npm.cmd run typecheck` | Salida 0 |
| Frontend: `npm.cmd run typecheck` | Salida 0 |
| Lint de los 10 archivos TS backend de SS-25 | 0 errores, 0 advertencias |
| Lint de los componentes frontend de SS-25 y sus pruebas nuevas | 0 errores, 0 advertencias |

Los tests usan libros XLS/XLSX generados desde el extracto real sanitizado y
casos de contenido inválido. La integración verifica la lectura real, resolución
del detector y argumentos entregados a persistencia; las escrituras de esa suite
se simulan. No se presenta como una importación real en PostgreSQL o producción.

Los reportes completos locales se encuentran en `backend/reportes/`:

- `ss25-pruebas.json`: diez suites backend.
- `ss25-especificas.json`: repetición final de Hanwei.
- `ss25-frontend-tests.log`: suite completa frontend.
- `ss25-eslint-final.json`: lint backend.

## Correspondencia con las subtareas

| Subtarea | Evidencia |
| --- | --- |
| SS-89 · Revisar y mapear el ejemplo | Archivo real, hash, extracto sanitizado y tabla de mapeo en `backend/docs/ss-25-hanwei.md` |
| SS-90 · Parser Hanwei | `analisis-datos-parser-hanwei.ts`, 50 198 lecturas válidas en la muestra completa |
| SS-91 · Integrar y mostrar errores | Entrada XLS habilitada en API y UI, identificación explícita cuando falta serie, nota visible incluso con lecturas importadas |
| SS-92 · Válidos, incompletos y no admitidos | Suites `hanwei-parser.spec.ts`, `hanwei-importacion.spec.ts` y `hanwei.test.mjs` |

## Pendientes de cierre

- Adjuntar PR con clave SS-25 y obtener revisión aprobada.
- Adjuntar el run de CI del commit publicado; no se ha acreditado aquí.
- Revisión funcional y veredicto del compañero de QA.
- Resolver el acceso del rol monitorista base conforme a la decisión del PO
  (OBS-208): el módulo conserva `campo:fichas_revisar`, que el rol base no incluye.

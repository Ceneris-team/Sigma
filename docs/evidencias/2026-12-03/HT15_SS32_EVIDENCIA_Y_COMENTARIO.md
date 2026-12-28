# HT-15 / SS-32 — Evidencia del pipeline y entrega a QA

> Registro histórico. Los scripts, resultados y comandos de esta entrega no describen el pipeline vigente. Ver [revisión SS-260](../SS-32-pre-qa.md).

**Fecha de verificación:** 03/12/2026, Lima. **Desarrollo:** Josmer Jauregui. **Rama:** develop.

**Base del checkout:** `08dc59cc0df5c7274a07aed85c3e2b7e468b1e04`. Las correcciones adicionales de workflows y evidencia están pendientes de commit/publicación. El antecedente de HT-15 es `eb49e132`.

## Comentario para pegar en Jira

> Adjunto la evidencia de HT-15 / SS-32. El workflow contempla lint, typecheck, pruebas y build de backend/frontend, además del control CI aprobado y el límite menor de 600 segundos. Aprobaron 19 pruebas locales del control y los reportes; tipos y builds locales también pasaron. Se añadió conservación de artifacts sanitizados con SHA y resultados. Esto no acredita todavía CI remoto completo ni protección efectiva de main: faltan el PR revisado, el run del SHA final en verde, su duración real y evidencia administrativa de protección. Se solicita validar esos puntos antes del cierre.

## Criterios y resultados

| Criterio | Evidencia disponible | Resultado local | Pendiente |
|---|---|---|---|
| PR ejecuta lint, tipos, pruebas y build de ambos proyectos | `.github/workflows/ci.yml`, instalación/preparación de PostgreSQL y etapas de ambos jobs | YAML válido; typecheck/build locales correctos; retest dirigido del backend y pruebas frontend aprobados según detalle | Run completo remoto del SHA entregado |
| Main exige CI aprobado y una revisión | Plantilla y `scripts/ci/verificar-main.mjs`, de solo lectura | Pruebas con metadatos sintéticos del control | Regla efectiva de main y PR/revisión reales |
| Duración dentro del límite | `scripts/ci/verificar-ejecucion.mjs`, verificación del intento actual | Frontera estricta menor de 600 s probada con datos sintéticos | Duración real de Actions, incluidas las colas consideradas por el criterio |

## Evidencia local

| Comprobación | Resultado | Límite de la evidencia |
|---|---|---|
| `scripts/ci/pipeline.test.mjs` | 15 aprobadas | Resultados, omisiones, cancelaciones, jobs faltantes, tiempos y configuración sintéticos |
| `scripts/ci/resumir-jest.test.mjs` | 4 aprobadas | Resumen completo/incompleto, trazabilidad y exclusión de datos privados |
| **Total de controles/reportes** | **19 aprobadas; 0 fallidas y 0 omitidas** | No contacta GitHub ni cambia protección de ramas |
| Typecheck y build backend/frontend | Correctos localmente | No es una instalación limpia ni ejecución remota |
| Frontend | 108 pruebas aprobadas | No son E2E |
| Retest backend de esta entrega | 489 aprobadas, 0 fallidas y 1 medición opcional omitida; 23 suites | Selección dirigida; no es regresión global en verde |
| Lint incremental backend modificado | 0 errores nuevos por regla respecto a HEAD | Se conservan 11 errores heredados en esos ocho archivos; no se declara lint global limpio |

Se corrigió la carga de la distribución de navegador de ExcelJS que impedía compilar el frontend y se actualizaron fixtures de PDF, fuente de norma, cobertura TWA, módulos, rutas y auditoría. La política de lint y los controles de seguridad no se desactivaron para generar los reportes.

La regresión amplia inicial tuvo 1.998 aprobadas, 97 fallidas, 36 omitidas y 1 pendiente de implementar. El retest dirigido acredita sus correcciones cubiertas, pero **no se ha acreditado toda la regresión posterior ni el CI remoto**. La carga de volumen de flota agotó su timeout local; las pruebas de enlaces/hook encontraron restricciones de Windows. [Regresión inicial](regresion-inicial.md) y [retest dirigido](retest-corregido.md).

Entorno local: Node 26.4.0 y dependencias ya instaladas, incluido Next 16.4.1. CI usa Node 24 y el lockfile; el manifiesto solicita Next 16.4.6. El build local no prueba el resultado de esa instalación limpia.

## Reportes descargables que generará CI al publicar esta entrega

| Workflow | Artifact | Contenido y retención |
|---|---|---|
| CI | `ci-backend-pruebas-<SHA>-<intento>` | Resumen Jest sanitizado; 30 días |
| CI | `ci-general-<SHA>-<intento>` | Resultado general y duración medida, o motivo de no aprobación; 30 días |
| Análisis de datos | `analisis-datos-pruebas-<SHA>-<intento>` | Resumen de las suites del módulo; 30 días |

Los reportes se conservan también cuando falla un paso. Un artifact descargable no significa CI aprobado. El resumen incluye SHA y run desde Actions y no copia tokens, cuerpos de respuestas ni datos completos de fixtures.

## Reproducción y retest

Desde la raíz:

```powershell
node --test scripts/ci/pipeline.test.mjs scripts/ci/resumir-jest.test.mjs
```

Para comprobar protección clásica con acceso de lectura administrativo ya configurado:

```powershell
$env:GITHUB_REPOSITORY = 'Ceneris-team/Sigma'
node scripts/ci/verificar-main.mjs
```

El verificador no aplica reglas y no imprime el token. Un error de acceso no demuestra que main esté protegida ni desprotegida. Para rulesets, adjuntar la configuración **efectiva**, su alcance/bypass y evidencia de una operación rechazada; guardar una plantilla no basta.

## Evidencias requeridas para cerrar

- [ ] SHA final publicado y PR hacia develop con al menos una revisión aprobada.
- [ ] Enlace al run de CI de ese SHA con backend/frontend, seguridad y control final en verde; conservar los demás checks exigidos.
- [ ] Artifact del control final y timestamps que acrediten el límite menor de 600 s.
- [ ] Captura/exportación sanitizada de la protección efectiva de main, aplicada según el plan del repositorio.
- [ ] Evidencia de rechazo sin revisión o con CI fallido y de autorización al cumplir ambos.
- [ ] Veredicto de QA/PO.

**Estado de cierre:** pendiente. No se aplicó protección administrativa ni se declara una ejecución remota en verde.

Referencias: [runbook de HT-15](../../runbooks/ci-main-ss32.md), [documentación CI](../../ci.md), [GitHub Actions](https://github.com/Ceneris-team/Sigma/actions).

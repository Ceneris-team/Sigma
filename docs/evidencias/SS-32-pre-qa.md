# SS-32 · Pre-QA de HT-15

Rama `fix/ht-15` sobre `2528a5df`. Cambios locales pendientes de integrar. Esta historia modifica GitHub Actions y reglas de ramas. No tiene un recorrido de interfaz de SIGMA.

| Criterio | Prueba o fuente | Resultado |
|---|---|---|
| CA-01 · DEF-61 | `scripts/ci/pipeline.test.mjs`, «SS-32: el PR comprueba ambos proyectos dentro de 600 segundos» | Falló antes del cambio por ausencia del chequeo de tipos. Después pasaron las 14 pruebas de `node --test scripts/ci/*.test.mjs`. Se comprobó la configuración, no una corrida remota. |
| CA-01 · aplicaciones | `npm --prefix frontend test` y `npm run typecheck` desde cada aplicación | 136 pruebas aprobadas y tipos correctos en ambos proyectos. Falta comprobar Jest completo, builds, migración y smoke juntos en Actions. |
| CA-02 · DEF-62 a DEF-64 | `scripts/ci/pipeline.test.mjs`, «SS-32: reglas sin excepciones, con aprobación y un único check vigente» | Plantillas correctas. API de GitHub `rules/branches/main` exige dos checks antiguos en la regla 26709676. `rules/branches/develop` devuelve una lista vacía. No se comprobó la lista administrativa de excepciones. |
| CA-03 · duración | `.github/workflows/ci.yml` | Límite de 10 minutos. Falta registrar duración y enlace del PR real. |
| DEF-65 | [Guía actualizada](../ci.md) | Se distingue la evidencia histórica de la corrida actual. |

Antes de cerrar, el administrador debe actualizar la regla de main y activar la de develop, sin excepciones. Comprobar en un PR controlado que un error de lint y una prueba fallida bloquean la fusión, que un PR verde sin revisión tampoco se puede integrar y que se exige una aprobación con el check verde. Adjuntar SHA, enlace del run, duración y revisión. No se realizaron pushes de prueba a ramas compartidas.

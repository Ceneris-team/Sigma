# HU-22 · Reprueba de CP-062 y CP-065 (DEF-13 y DEF-14)

- Historia: HU-22 Registrar catálogo de detectores
- Subtareas: SIG-800 (registro y almacenamiento de detectores) y SIG-816 (QA)
- Fecha: 24/11/2026 · Ejecutó: Jorge Luis Sacayco Rojas (QA)
- Rama y commit probados: `qa_jorge` `06cab9de`
- Commit de la corrección: `98f036fe` (serujos, 20/11/2026, «fix: integrar correcciones de QA y flujos de sincronización y firma»). El mensaje no cita SIG-800.
- Entorno: local, PostgreSQL `sigma_db` con las migraciones hasta 0145. API `nest start` en :3001 y Next en :3002. Playwright 1.56.1 con Edge.

## Qué se corrigió

| Defecto | Antes | Ahora |
|---|---|---|
| DEF-13 | `DetectoresImportacion.catalogo()` consultaba solo `equipos`, pero HU-22 guarda en `gas_detectores`. El detector registrado recibía 409 «no existe en el catálogo». | `catalogo()` une `equipos` y `gas_detectores` por serie normalizada. Si la serie está en ambos, se usa la del inventario. La confirmación del alta reutiliza ese catálogo, así que no crea un duplicado en `equipos`. |
| DEF-14 | `leerLote` exigía STEL, Device Log y Device Report antes de mirar si el archivo solo traía eventos (400). | El parser Blackline marca el Excel que solo trae eventos como `tipo: 'desconocido'`, y así queda fuera del juego obligatorio. Se importa por `importar-lote` y por `importar`, actualiza el último bump y no crea lecturas. |

Archivos: `importacion/detectores-importacion.ts`, `importacion/importacion.service.ts` y `importacion/parsers/analisis-datos-parser-blackline.ts`. `backend/docs/hu22-detectores.md` documenta las dos reglas. Para DEF-14 se corrigió el código, sin esperar la decisión del PO.

## Resultado

| Suite | Resultado | Archivo |
|---|---|---|
| Jest con base: `detectores*`, `qa-hu22-detectores`, `qa-hu03-identificacion` (6 suites) | **167 de 167** | `jest-hu22.json` |
| Playwright `playwright_hu22/hu22.spec.js`, corrida completa | **28 de 29**, sin `test.fail`; las 5 de la reprueba pasan | `playwright/index.html`, `playwright-resultado.json` |
| Playwright CP-055 aislado, después de la siembra | 5 de 5, y 6 de 6 repitiendo la prueba del líder | consola |

| Prueba | Defecto | Estado |
|---|---|---|
| CP-062 · la revisión previa reconoce al detector ya registrado | DEF-13 | Aprobada |
| CP-062 · importar sin confirmar nada actualiza su último bump | DEF-13 | Aprobada |
| CP-062 · en pantalla no pide registrar otra vez un detector del catálogo | DEF-13 | Aprobada |
| CP-065 · un archivo solo con eventos de bump, sin lecturas, actualiza el catálogo | DEF-14 | Aprobada |
| CP-065 · el endpoint de un solo archivo actualiza eventos sin lecturas | DEF-14 | Aprobada |
| RG-036 y RG-037 (integración, Jest) | Los dos | Aprobadas |
| CP-HU03-12 · un detector del catálogo de HU-22 se reconoce al importar (HU-03, Jest) | DEF-13 | Aprobada |

Captura `EV-CP-062_importar-sin-alta.png`: el lote de QA-CAT-3, ya registrado, se importa en la pantalla Importar sin pedir el alta.

### Ajustes de QA al script

- **CP-062 en pantalla:** con HU-06 (`f3ce0d7c`) la importación dejó el modal del panel y ahora vive en `/analisis-datos/importar`, con el botón «Importar lote». QA ajustó ese paso en `hu22.spec.js`. No es un defecto.
- **`test.fail` de DEF-13 y DEF-14:** los quitó el desarrollador en `98f036fe`.
- **CP-055, fallo intermitente:** en una corrida, con el API recién levantado, dio «No se pudo contactar al servidor». En otra, la prueba del líder recibió 403 «Entra desde un espacio para acceder al módulo.». La causa: `ProgramaContextoService` guarda los espacios en caché durante 60 s (`CACHE_TTL_MS`), y `sembrar.cjs` crea QA22A directamente en la base con un ID nuevo. Si la prueba corre en ese primer minuto, el contexto queda en null. En aislamiento pasa 5 de 5, y 6 de 6 al repetir la prueba del líder. No es de HU-22. Conviene esperar 60 s después de sembrar.

## Mutaciones

Se revirtió cada parte de la corrección y se corrieron las suites afectadas. Después se restauró el código (`git checkout`, `git status` limpio en `src/`).

| Mutación | Cambio | Pruebas que fallan | Archivo |
|---|---|---|---|
| M1 | `catalogo()` ignora `gas_detectores` | 4: RG-036, RG-037 y las dos de CP-HU03-12 | `mutacion-M1-catalogo-solo-equipos.json` |
| M2 | Se quita `tipo: 'desconocido'` del archivo solo de eventos | 1: RG-037 | `mutacion-M2-eventos-como-export.json` |

Las dos mutaciones se detectan.

## Veredicto

CP-062 y CP-065 quedan aprobados en la reprueba, y DEF-13 y DEF-14 se cierran. HU-22 queda **apta con observaciones**, con 19 de 19 casos. CP-055 sigue aprobado, porque su fallo intermitente viene de la caché y de la siembra. Siguen abiertas OBS-21, OBS-22, OBS-23 y OBS-25 (PO), OBS-24 (Dev) y OBS-26.

En HU-03, el Jest de CP-077 (CP-HU03-12) ya pasa. RG-043 en Playwright queda para la reprueba de HU-03, porque `playwright_hu03` todavía usa el modal anterior a HU-06. HU-03 sigue además con DEF-15.

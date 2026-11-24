# HU-03 · Reprueba de CP-077 y CP-086 (DEF-13)

- Historia: HU-03 Identificar el detector al importar
- Subtareas: SIG-784 (identificación y asociación al detector) y SIG-819 (QA)
- Fecha: 24/11/2026 · Ejecutó: Jorge Luis Sacayco Rojas (QA)
- Rama y commit probados: `qa_jorge` `0f633a4f`
- Commit de la corrección: `98f036fe` (serujos, 20/11/2026). El mensaje no cita SIG-784.
- Entorno: local, PostgreSQL `sigma_db`. API `nest start` en :3001 y Next en :3002. Playwright 1.56.1 con Edge.

## Qué se corrigió

DEF-13 era el mismo defecto de HU-22: la importación consultaba solo `equipos` y no veía los detectores registrados en `gas_detectores`. Ahora `DetectoresImportacion.catalogo()` une los dos registros. Detalle en `03_Evidencias/HU-22/reprueba_2026-11-24/`.

## Resultado

| Suite | Resultado | Archivo |
|---|---|---|
| Jest `qa-hu03-identificacion.spec.ts` con base | **39 de 39**, sin `it.failing` | `jest-hu03.json` |
| Playwright `playwright_hu03/hu03.spec.js` | **17 de 17** y 1 fallo esperado (DEF-15) | `playwright/index.html`, `playwright-resultado.json` |

| Caso | Prueba | Estado |
|---|---|---|
| CP-077 | CP-HU03-12: Blackline registrado en `gas_detectores` no pide datos (Jest) | Aprobada |
| CP-077 | CP-HU03-12: Crowcon registrado en `gas_detectores` aparece para elegirlo (Jest) | Aprobada |
| CP-086 | Blackline del catálogo se importa sin pedir datos (Playwright, RG-043) | Aprobada |
| CP-086 | Crowcon del catálogo aparece para elegirlo (Playwright, RG-043) | Aprobada |
| CP-082 | La serie de otro instrumento se explica antes de ofrecer un alta imposible (RG-044) | Fallo esperado: DEF-15 sigue abierto |

La mutación M1 de la reprueba de HU-22 (el catálogo vuelve a ser solo `equipos`) hace fallar las dos pruebas de CP-HU03-12 (EV-HU22-08).

Captura `EV-CP-086_blackline-catalogo-importa.png`: el lote de H22-BL, registrado solo en el catálogo de HU-22, se importa en la pantalla Importar sin pedir el alta.

## Ajustes de QA al script

Con HU-06 (`f3ce0d7c`) la importación dejó el modal del panel y pasó a `/analisis-datos/importar`. Se adaptó `hu03.spec.js` a esa pantalla:

- El formulario es la sección `subir-archivos-titulo`, y el botón «Enviar» ahora se llama «Importar lote».
- Antes el modal se cerraba al importar. Ahora el formulario vuelve a «1 · Marca del detector».
- «Cancelar» ahora es «Volver a los archivos».
- CP-078 ve la serie en el panel, no recargando la pantalla Importar.
- `playwright.config.js` apunta a :3002, como el de HU-22.
- `sembrar.cjs` espera 61 s para que el API refresque su caché de espacios (sin eso responde 403 «Entra desde un espacio»).

## Veredicto

CP-077 y CP-086 quedan aprobados y DEF-13 queda cerrado también en HU-03. SIG-784 pasa a Listo.

HU-03 sigue **NO APTA**, con 20 de 21 casos: CP-082 falla por DEF-15 (SIG-785). Se cierra cuando pase RG-044.

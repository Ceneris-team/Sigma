# HT-03 · Ronda 3 · Correcciones de OBS-13 y OBS-53

Fecha: 12/11/2026. Rama `qa/correcciones` (desde `jorge` a8f694a9). Ejecutó: QA (SIG-830).

| Observación | Subtarea | Commit | Qué cambia |
|---|---|---|---|
| OBS-13 | SIG-205 | `381c265f` | `analisis-datos.yml` instala el frontend, se dispara con `frontend/proxy.ts`, `frontend/lib/modulos-rutas.ts` y `frontend/package-lock.json`, y define `QA_EXIGIR_FRONTEND`. Con esa variable, `qa-ht03-acceso-espacio.spec.ts` falla si falta `frontend/node_modules` en vez de omitir el bloque proxy.ts |
| OBS-53 | SIG-204 | `d0bcd3ba` | `frontend/lib/pagina-error.ts` (página autocontenida con el tema Lumina Glass, Reintentar y Volver al inicio, texto escapado); `proxy.ts` la usa para el 503; `app/not-found.tsx` da al 404 el mismo diseño |

## Jest

| Corrida | Configuración | Resultado | Archivo |
|---|---|---|---|
| Ronda 3 completa | `QA_EXIGIR_FRONTEND=1`, base y frontend | **154 de 154** (151 anteriores + 3 nuevas del 503) | `EV-HT03_jest-ronda3_2026-11-12.json` / `.html` |
| Candado | `QA_EXIGIR_FRONTEND=1`, sin frontend (como un CI sin el paso nuevo) | qa-ht03-acceso-espacio.spec.ts **no arranca** («SIG-205: QA_EXIGIR_FRONTEND está definido pero falta frontend/node_modules…»); las otras 2 suites, 18 de 18 | `EV-HT03_jest-candado-sin-frontend_2026-11-12.json` |
| Local de siempre | sin la variable, sin frontend | 143 aprobadas y 8 omitidas (igual que antes: en local y en ci.yml no cambia nada) | — |

Mutación M5 (quitar el escape de `escaparHtml`): 1 fallida («la página de error escapa el HTML de sus textos»). La prueba con un código malicioso en la URL no la detecta por sí sola porque el código llega codificado (`%3Cimg…`) y `rutaEspacio` lo vuelve a codificar: el escape es la segunda capa.

## Página por HTTP real y navegador

`next dev -p 3002` con `BACKEND_INTERNAL_URL` apuntando al backend simulado (el mismo de EV-HT03-08).

| Petición | Estado | Contenido |
|---|---|---|
| `/espacios/CV/analisis-datos`, `/espacios/cv/…`, `/espacios/SM/…` | 404 | «Página no disponible» con el diseño de SIGMA |
| `/espacios/MINSUR/analisis-datos` | 200 | La pantalla de gases |
| `/espacios/CV/inicio` | 200 | Control |
| `/espacios/LENTO/…`, `/FALLA/…`, `/RARO/…` | 503 no-store | Página de SIGMA; Reintentar → la misma ruta; Volver al inicio → `/espacios/<X>/inicio` |
| `/espacios/%3Cimg%20src%3Dx%3E/analisis-datos` | 404 | Sin `<img` en el cuerpo |
| `/no-existe` | 404 | El mismo 404 con diseño |
| `/espacios/CV/analisis-datos` sin cookie | 307 | `/login?next=…` |

Capturas del navegador: `EV-HT03_navegador-503_2026-11-12.jpg` y `EV-HT03_navegador-404_2026-11-12.jpg`.
Al terminar se apagaron el servidor y el simulado y `.claude/launch.json` quedó como estaba.

## Lo que falta comprobar

La corrida real en GitHub Actions: tras el push, el job «Análisis de datos» debe mostrar el paso «Dependencias del frontend» y 0 omitidas en qa-ht03.

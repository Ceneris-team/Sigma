# HT-03 · Ronda 2 · Página por HTTP real (CA3, OBS-12)

Fecha: 12/11/2026. Rama `jorge`, commit `50becfd4`. Ejecutó: QA (SIG-830).

Montaje (local, nada queda en el repositorio):
- `next dev -p 3002` en `frontend/` con `BACKEND_INTERNAL_URL=http://127.0.0.1:3998`.
- Backend simulado en 3998 que responde `GET /configuracion-espacio/:codigo/navegacion`:
  MINSUR con `inicio` y `analisis_datos`; CV y SM solo con `inicio`;
  LENTO no responde; FALLA responde 500; RARO responde `{"modulos":null}`.
- Cookie `sigma_token` con un JWT de rol `higienista` (el proxy solo lo decodifica).
- El registro del simulado confirma que el proxy consultó cada espacio.
- Al terminar se apagaron el servidor y el simulado; `git status` quedó limpio.

| Petición | Estado | Tiempo | Cache-Control | Esperado |
|---|---|---|---|---|
| `/espacios/CV/analisis-datos` | **404** | 0,86 s | no-store | 404 |
| `/espacios/cv/analisis-datos` (minúsculas) | **404** | 0,06 s | no-store | 404 |
| `/espacios/SM/analisis-datos` | **404** | 0,06 s | no-store | 404 |
| `/espacios/CV/analisis-datos/` (barra final) | 308 y luego **404** | — | — | 404 |
| `/espacios/MINSUR/analisis-datos` | **200** | 11,5 s (primera compilación) | no-store | 200 |
| `/espacios/CV/inicio` (control: `inicio` encendido) | 200 | 0,12 s | no-store | 200 |
| `/espacios/LENTO/analisis-datos` (sin respuesta) | **503** | 2,03 s | no-store | 503 (antes 200, OBS-12) |
| `/espacios/FALLA/analisis-datos` (500) | **503** | 0,01 s | no-store | 503 |
| `/espacios/RARO/analisis-datos` (respuesta inválida) | **503** | 0,01 s | no-store | 503 |
| `/espacios/CV/analisis-datos` sin cookie | 307 a `/login?next=%2Fespacios%2FCV%2Fanalisis-datos` | — | — | 307 |

Resultado: CA3 cumple y **OBS-12 queda cerrada**: con la comprobación caída
el proxy ya no sirve la página (el 23/10 respondía 200 a los 2,1 s).

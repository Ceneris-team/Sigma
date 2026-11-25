# HT-22 · Intentos cruzados entre tenants

- **generado**: 2026-11-25T22:17:14.981Z
- **modo**: rls
- **base**: sigma_mutd_n7d_test
- **endpointsInventariados**: 459
- **endpointsProbados**: 2
- **rutasFueraDeControladores**: []
- **rutasSinPrueba**: []
- **intentos**: 2
- **intentosLectura**: 1
- **intentosEscritura**: 1
- **endpointsQueLlegaronAlServicio**: 2
- **estadosConB**: {"200":1,"204":1}
- **fugas**: 1
- **endpointsDondeAVeSusDatos**: 1
- **endpointsDondeAResponde2xx**: 2

## Fugas (1)

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `PATCH /equipos/alertas/calibracion/:id/leer` | B | 204 | 204 | FUGA_ESCRITURA | cambió B en: alertas_vencimiento |

## Todos los intentos

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `GET /equipos/alertas/calibracion` | B | 200 | 200 | AISLADO |  |
| `PATCH /equipos/alertas/calibracion/:id/leer` | B | 204 | 204 | FUGA_ESCRITURA | cambió B en: alertas_vencimiento |

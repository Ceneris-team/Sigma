# HT-22 · Intentos cruzados entre tenants

- **generado**: 2026-11-30T15:06:03.564Z
- **modo**: rls
- **base**: sigma_ss43_test
- **endpointsInventariados**: 459
- **endpointsProbados**: 1
- **rutasFueraDeControladores**: []
- **rutasSinPrueba**: []
- **intentos**: 2
- **intentosLectura**: 0
- **intentosEscritura**: 2
- **endpointsQueLlegaronAlServicio**: 0
- **estadosConB**: {"400":2}
- **fugas**: 0
- **endpointsDondeAVeSusDatos**: 0
- **endpointsDondeAResponde2xx**: 0

## Fugas (0)

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| — | | | | | |

## Todos los intentos

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `PATCH /usuarios/:id` | B | 400 | 400 | AISLADO |  |
| `PATCH /usuarios/:id` | ruta-A | 400 | 400 | AISLADO |  |

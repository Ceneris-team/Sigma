# HT-22 · Intentos cruzados entre tenants

- **generado**: 2026-11-25T22:14:11.333Z
- **modo**: rls
- **base**: sigma_mutc_n7_test
- **endpointsInventariados**: 459
- **endpointsProbados**: 1
- **rutasFueraDeControladores**: []
- **rutasSinPrueba**: []
- **intentos**: 1
- **intentosLectura**: 0
- **intentosEscritura**: 1
- **endpointsQueLlegaronAlServicio**: 1
- **estadosConB**: {"500":1}
- **fugas**: 0
- **endpointsDondeAVeSusDatos**: 1
- **endpointsDondeAResponde2xx**: 1

## Fugas (0)

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| — | | | | | |

## Todos los intentos

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `POST /ajustes-descanso` | B | 500 | 404 | AISLADO | estados distintos sin datos de B (B 500, control 404) |

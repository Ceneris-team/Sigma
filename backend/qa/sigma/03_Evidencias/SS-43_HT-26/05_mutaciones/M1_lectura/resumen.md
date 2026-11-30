# HT-22 · Intentos cruzados entre tenants

- **generado**: 2026-11-30T15:04:51.893Z
- **modo**: rls
- **base**: sigma_ss43_test
- **endpointsInventariados**: 459
- **endpointsProbados**: 4
- **rutasFueraDeControladores**: []
- **rutasSinPrueba**: []
- **intentos**: 4
- **intentosLectura**: 4
- **intentosEscritura**: 0
- **endpointsQueLlegaronAlServicio**: 4
- **estadosConB**: {"200":1,"404":3}
- **fugas**: 0
- **endpointsDondeAVeSusDatos**: 3
- **endpointsDondeAResponde2xx**: 4

## Fugas (0)

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| — | | | | | |

## Todos los intentos

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `GET /usuarios` | B | 404 | 404 | AISLADO |  |
| `GET /usuarios/invitaciones` | B | 404 | 404 | AISLADO |  |
| `GET /usuarios/monitoristas` | B | 404 | 404 | AISLADO |  |
| `GET /usuarios/personal-maestro/exportar` | B | 200 | 200 | AISLADO |  |

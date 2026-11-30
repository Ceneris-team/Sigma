# HT-22 · Intentos cruzados entre tenants

- **generado**: 2026-11-30T15:05:26.221Z
- **modo**: rls
- **base**: sigma_ss43_test
- **endpointsInventariados**: 459
- **endpointsProbados**: 6
- **rutasFueraDeControladores**: []
- **rutasSinPrueba**: []
- **intentos**: 7
- **intentosLectura**: 0
- **intentosEscritura**: 7
- **endpointsQueLlegaronAlServicio**: 3
- **estadosConB**: {"400":3,"404":4}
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
| `POST /usuarios` | B | 400 | 400 | AISLADO |  |
| `POST /usuarios/invitaciones` | B | 404 | 404 | AISLADO |  |
| `POST /usuarios/invitaciones/:id/reenviar` | B | 404 | 404 | AISLADO |  |
| `POST /usuarios/invitaciones/:id/reenviar` | ruta-A | 404 | 404 | AISLADO |  |
| `POST /usuarios/monitoristas` | B | 400 | 400 | AISLADO |  |
| `POST /usuarios/monitoristas/:id/firma` | B | 404 | 404 | AISLADO |  |
| `POST /usuarios/personal-maestro/importar` | B | 400 | 400 | AISLADO |  |

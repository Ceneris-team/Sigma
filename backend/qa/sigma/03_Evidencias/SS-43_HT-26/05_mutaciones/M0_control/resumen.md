# HT-22 · Intentos cruzados entre tenants

- **generado**: 2026-11-30T15:04:00.874Z
- **modo**: rls
- **base**: sigma_ss43_test
- **endpointsInventariados**: 459
- **endpointsProbados**: 18
- **rutasFueraDeControladores**: []
- **rutasSinPrueba**: []
- **intentos**: 22
- **intentosLectura**: 4
- **intentosEscritura**: 18
- **endpointsQueLlegaronAlServicio**: 10
- **estadosConB**: {"200":1,"400":7,"403":3,"404":11}
- **fugas**: 0
- **endpointsDondeAVeSusDatos**: 4
- **endpointsDondeAResponde2xx**: 7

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
| `POST /usuarios` | B | 400 | 400 | AISLADO |  |
| `POST /usuarios/invitaciones` | B | 404 | 404 | AISLADO |  |
| `POST /usuarios/invitaciones/:id/reenviar` | B | 404 | 404 | AISLADO |  |
| `POST /usuarios/invitaciones/:id/reenviar` | ruta-A | 404 | 404 | AISLADO |  |
| `POST /usuarios/monitoristas` | B | 400 | 400 | AISLADO |  |
| `POST /usuarios/monitoristas/:id/firma` | B | 404 | 404 | AISLADO |  |
| `POST /usuarios/personal-maestro/importar` | B | 400 | 400 | AISLADO |  |
| `PATCH /usuarios/:id` | B | 400 | 400 | AISLADO |  |
| `PATCH /usuarios/:id` | ruta-A | 400 | 400 | AISLADO |  |
| `PATCH /usuarios/:id/contrasena` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `PATCH /usuarios/:id/rol` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `PATCH /usuarios/monitoristas/:id` | B | 400 | 400 | AISLADO |  |
| `PATCH /usuarios/monitoristas/:id` | ruta-A | 400 | 400 | AISLADO |  |
| `DELETE /usuarios/:id` | B | 403 | 404 | AISLADO | estados distintos sin datos de B (B 403, control 404) |
| `DELETE /usuarios/invitaciones/:id` | B | 404 | 404 | AISLADO |  |
| `DELETE /usuarios/invitaciones/:id` | ruta-A | 404 | 404 | AISLADO |  |
| `DELETE /usuarios/monitoristas/:id` | B | 404 | 404 | AISLADO |  |
| `DELETE /usuarios/monitoristas/:id/firma` | B | 404 | 404 | AISLADO |  |

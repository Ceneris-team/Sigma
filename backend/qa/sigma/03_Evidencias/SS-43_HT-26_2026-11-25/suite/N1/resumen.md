# HT-22 · Intentos cruzados entre tenants

- **generado**: 2026-11-25T22:08:15.448Z
- **modo**: rls
- **base**: sigma_mutc_n1_test
- **endpointsInventariados**: 459
- **endpointsProbados**: 6
- **rutasFueraDeControladores**: []
- **rutasSinPrueba**: []
- **intentos**: 6
- **intentosLectura**: 3
- **intentosEscritura**: 3
- **endpointsQueLlegaronAlServicio**: 6
- **estadosConB**: {"200":2,"201":1,"404":3}
- **fugas**: 0
- **endpointsDondeAVeSusDatos**: 5
- **endpointsDondeAResponde2xx**: 5

## Fugas (0)

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| — | | | | | |

## Todos los intentos

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `GET /clientes` | B | 200 | 200 | AISLADO |  |
| `GET /clientes/:id` | B | 404 | 404 | AISLADO |  |
| `GET /clientes/admin` | B | 200 | 200 | AISLADO |  |
| `POST /clientes` | B | 201 | 201 | AISLADO |  |
| `PATCH /clientes/:id` | B | 404 | 404 | AISLADO |  |
| `DELETE /clientes/:id` | B | 404 | 404 | AISLADO |  |

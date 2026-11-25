# HT-22 · Intentos cruzados entre tenants

- **generado**: 2026-11-25T22:13:21.681Z
- **modo**: rls
- **base**: sigma_mutc_n6_test
- **endpointsInventariados**: 460
- **endpointsProbados**: 7
- **rutasFueraDeControladores**: []
- **rutasSinPrueba**: []
- **intentos**: 7
- **intentosLectura**: 3
- **intentosEscritura**: 4
- **endpointsQueLlegaronAlServicio**: 7
- **estadosConB**: {"200":2,"201":2,"404":3}
- **fugas**: 1
- **endpointsDondeAVeSusDatos**: 5
- **endpointsDondeAResponde2xx**: 6

## Fugas (1)

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `POST /clientes/qa-crear` | B | 201 | 500 | FUGA_ESCRITURA | cambió B en: clientes |

## Todos los intentos

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `GET /clientes` | B | 200 | 200 | AISLADO |  |
| `GET /clientes/:id` | B | 404 | 404 | AISLADO |  |
| `GET /clientes/admin` | B | 200 | 200 | AISLADO |  |
| `POST /clientes` | B | 201 | 201 | AISLADO |  |
| `POST /clientes/qa-crear` | B | 201 | 500 | FUGA_ESCRITURA | cambió B en: clientes |
| `PATCH /clientes/:id` | B | 404 | 404 | AISLADO |  |
| `DELETE /clientes/:id` | B | 404 | 404 | AISLADO |  |

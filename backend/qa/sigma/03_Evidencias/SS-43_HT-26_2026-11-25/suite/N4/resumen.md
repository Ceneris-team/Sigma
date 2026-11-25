# HT-22 · Intentos cruzados entre tenants

- **generado**: 2026-11-25T22:11:24.699Z
- **modo**: rls
- **base**: sigma_mutc_n4_test
- **endpointsInventariados**: 460
- **endpointsProbados**: 7
- **rutasFueraDeControladores**: []
- **rutasSinPrueba**: []
- **intentos**: 7
- **intentosLectura**: 3
- **intentosEscritura**: 4
- **endpointsQueLlegaronAlServicio**: 7
- **estadosConB**: {"200":3,"201":1,"404":3}
- **fugas**: 1
- **endpointsDondeAVeSusDatos**: 5
- **endpointsDondeAResponde2xx**: 6

## Fugas (1)

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `DELETE /clientes/qa-borrar/:id` | B | 200 | 200 | FUGA_ESCRITURA | cambió B en: ajustes_descanso |

## Todos los intentos

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `GET /clientes` | B | 200 | 200 | AISLADO |  |
| `GET /clientes/:id` | B | 404 | 404 | AISLADO |  |
| `GET /clientes/admin` | B | 200 | 200 | AISLADO |  |
| `POST /clientes` | B | 201 | 201 | AISLADO |  |
| `PATCH /clientes/:id` | B | 404 | 404 | AISLADO |  |
| `DELETE /clientes/:id` | B | 404 | 404 | AISLADO |  |
| `DELETE /clientes/qa-borrar/:id` | B | 200 | 200 | FUGA_ESCRITURA | cambió B en: ajustes_descanso |

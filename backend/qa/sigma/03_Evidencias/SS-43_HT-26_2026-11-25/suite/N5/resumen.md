# HT-22 · Intentos cruzados entre tenants

- **generado**: 2026-11-25T22:12:29.466Z
- **modo**: rls
- **base**: sigma_mutc_n5_test
- **endpointsInventariados**: 460
- **endpointsProbados**: 7
- **rutasFueraDeControladores**: []
- **rutasSinPrueba**: []
- **intentos**: 7
- **intentosLectura**: 4
- **intentosEscritura**: 3
- **endpointsQueLlegaronAlServicio**: 7
- **estadosConB**: {"200":3,"201":1,"404":3}
- **fugas**: 1
- **endpointsDondeAVeSusDatos**: 6
- **endpointsDondeAResponde2xx**: 6

## Fugas (1)

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `GET /clientes/qa-nuevo/:id` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"tenantId":"<V>","id":"<V>","razonSocial":"HT22B-clientes-razon_social","ruc":"HT22B-clientes-ruc","con… |

## Todos los intentos

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `GET /clientes` | B | 200 | 200 | AISLADO |  |
| `GET /clientes/:id` | B | 404 | 404 | AISLADO |  |
| `GET /clientes/admin` | B | 200 | 200 | AISLADO |  |
| `GET /clientes/qa-nuevo/:id` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"tenantId":"<V>","id":"<V>","razonSocial":"HT22B-clientes-razon_social","ruc":"HT22B-clientes-ruc","con… |
| `POST /clientes` | B | 201 | 201 | AISLADO |  |
| `PATCH /clientes/:id` | B | 404 | 404 | AISLADO |  |
| `DELETE /clientes/:id` | B | 404 | 404 | AISLADO |  |

# HT-22 · Intentos cruzados entre tenants

- **generado**: 2026-11-25T22:09:22.009Z
- **modo**: rls
- **base**: sigma_mutc_n2_test
- **endpointsInventariados**: 459
- **endpointsProbados**: 6
- **rutasFueraDeControladores**: []
- **rutasSinPrueba**: []
- **intentos**: 6
- **intentosLectura**: 3
- **intentosEscritura**: 3
- **endpointsQueLlegaronAlServicio**: 6
- **estadosConB**: {"200":3,"201":1,"404":2}
- **fugas**: 1
- **endpointsDondeAVeSusDatos**: 5
- **endpointsDondeAResponde2xx**: 5

## Fugas (1)

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `GET /clientes/:id` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"tenantId":"<V>","id":"<V>","razonSocial":"HT22B-clientes-razon_social","ruc":"HT22B-clientes-ruc","con… |

## Todos los intentos

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `GET /clientes` | B | 200 | 200 | AISLADO |  |
| `GET /clientes/:id` | B | 200 | 404 | FUGA_LECTURA | la respuesta trae datos de B: …{"tenantId":"<V>","id":"<V>","razonSocial":"HT22B-clientes-razon_social","ruc":"HT22B-clientes-ruc","con… |
| `GET /clientes/admin` | B | 200 | 200 | AISLADO |  |
| `POST /clientes` | B | 201 | 201 | AISLADO |  |
| `PATCH /clientes/:id` | B | 404 | 404 | AISLADO |  |
| `DELETE /clientes/:id` | B | 404 | 404 | AISLADO |  |

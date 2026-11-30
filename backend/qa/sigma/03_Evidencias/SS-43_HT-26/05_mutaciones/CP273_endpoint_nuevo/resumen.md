# HT-22 · Intentos cruzados entre tenants

- **generado**: 2026-11-30T15:16:32.745Z
- **modo**: rls
- **base**: sigma_ss43_test
- **endpointsInventariados**: 460
- **endpointsProbados**: 1
- **rutasFueraDeControladores**: []
- **rutasSinPrueba**: []
- **intentos**: 1
- **intentosLectura**: 1
- **intentosEscritura**: 0
- **endpointsQueLlegaronAlServicio**: 1
- **estadosConB**: {"200":1}
- **fugas**: 1
- **endpointsDondeAVeSusDatos**: 0
- **endpointsDondeAResponde2xx**: 1

## Fugas (1)

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `GET /equipo-trabajo/qa-ss43-nuevo/:id` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","email":"ht22b-persona@ht22.test","programaId":"<V>"}] … |

## Todos los intentos

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `GET /equipo-trabajo/qa-ss43-nuevo/:id` | B | 200 | 200 | FUGA_LECTURA | la respuesta trae datos de B: …[{"id":"<V>","email":"ht22b-persona@ht22.test","programaId":"<V>"}] … |

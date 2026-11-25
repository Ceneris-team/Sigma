# HT-22 · Intentos cruzados entre tenants

- **generado**: 2026-11-25T22:16:16.603Z
- **modo**: rls
- **base**: sigma_mutd_n7c_test
- **endpointsInventariados**: 459
- **endpointsProbados**: 1
- **rutasFueraDeControladores**: []
- **rutasSinPrueba**: []
- **intentos**: 1
- **intentosLectura**: 0
- **intentosEscritura**: 1
- **endpointsQueLlegaronAlServicio**: 1
- **estadosConB**: {"500":1}
- **fugas**: 1
- **endpointsDondeAVeSusDatos**: 0
- **endpointsDondeAResponde2xx**: 1

## Fugas (1)

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `PATCH /informes/aprobar` | B | 500 | 404 | FUGA_ESCRITURA | cambió B en: informe_versiones |

## Todos los intentos

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `PATCH /informes/aprobar` | B | 500 | 404 | FUGA_ESCRITURA | cambió B en: informe_versiones |
